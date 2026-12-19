// Vertex's Programs view (Campuses → Programs): every campus × program × batch (admission year),
// for comparing programs across campuses: PRIME Coding Domain against its syllabus and hours,
// PRIME ELQ (Aptitude, Communication), and the university's own subjects (classes, attendance,
// internal exams), with placements. Served by api/prime.ts (GET /api/prime?part=programs).
//
// BE counts as B.Tech (the same 4-year program under another name).
//
// The rows carry sums, not just averages, so the page can add campuses and batches up correctly
// (a big batch counts for more). Saved once as a snapshot ('programs') for everyone and narrowed to
// the viewer's campuses on each request.
//
// Where each number comes from:
//   Coding syllabus and hours  trainers' class logs this term (dlv_* views): topics with approved classes out
//                              of the curriculum's topics; verified hours against target hours
//   ELQ syllabus and hours     the ELQ copy (api/_elq.ts): LMS topics with a test out; timetable
//                              hours
//   Attendance and class hours the LMS timetable (att_*): PRIME coding, ELQ and every other subject
//                              (the university's), hours = classes × the subject's class length
//   Tests and exams            PRIME coding tests (lms_*), ELQ tests (elq_*), university internal
//                              exams (exm_*: midterms and end-terms, not mock PI / GD)

import { type Viewer } from './_auth';
import { db, together } from './_db';
import { elqRows } from './_elq';
import { scorePct } from './assessments';
import { snapshot, type WaitUntil } from './_snapshot';

const NOW = `(now() at time zone 'Asia/Kolkata')`;
const PROGRAMS = `('B.Tech', 'BE', 'BCA', 'MCA')`;

/** Kept in step with api/_coding.ts (coding) and api/_elq.ts (ELQ). */
const IS_CODING = (column: string) =>
  `((${column} ~* '(^|[^a-z])pri[mne]{2}([^a-z]|$)' and ${column} ~* 'domain|coding|tech'
     and ${column} !~* 'apti|comm') or ${column} ~* 'competitive coding')`;
const IS_ELQ = (column: string) => `(${column} ~* 'pri[mne]{2}' and ${column} ~* 'apti|communic')`;
/** Any PRIME subject (coding, ELQ or another PRIME class); everything else is the university's. */
const IS_PRIME = (column: string) =>
  `(${column} ~* '(^|[^a-z])pri[mne]{2}([^a-z]|$)' or ${column} ~* 'competitive coding' or ${IS_ELQ(column)})`;

/** Classes a group's students were marked for, how many they attended, and the hours. */
export interface ClassSums {
  /** Students with any such class. */
  students: number;
  sessions: number;
  present: number;
  /** Hours of class summed over those students. */
  hours: number;
}

/** A sum and how many values went into it, for averages that add up across groups. */
export interface Mean {
  sum: number;
  n: number;
}

export interface ProgramRow {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  students: number;
  coding: {
    classes: ClassSums;
    /** Class logs this term: planned and approved hours (all sections), topics taught / in the syllabus. */
    target_hours: number;
    verified_hours: number;
    topics_done: number;
    topics: number;
    /** PRIME coding tests: each student's average score. */
    tests: Mean;
  };
  elq: {
    classes: ClassSums;
    /** Timetable hours, all sections. */
    taught_hours: number;
    topics_started: number;
    topics: number;
    tests: Mean;
  };
  university: {
    classes: ClassSums;
    subjects: number;
    /** Internal exams (midterms, end-terms): each student's average %. */
    exams: Mean;
  };
  placed: { full_time: number; internship: number };
}

const blankClasses = (): ClassSums => ({ students: 0, sessions: 0, present: 0, hours: 0 });
const num = (value: unknown) => (value == null ? 0 : Number(value));
/** BE is B.Tech under another name (4 years, same PRIME curriculum): one program here. */
const programOf = (program: unknown) => (String(program) === 'BE' ? 'B.Tech' : String(program));
const PROGRAM_SQL = `case when program = 'BE' then 'B.Tech' else program end`;

const keyOf = (
  row: { campus_id: unknown; program: unknown; admission_year: unknown } | Record<string, unknown>
) => `${row.campus_id}|${programOf(row.program)}|${row.admission_year}`;

export async function programRows(): Promise<{ rows: ProgramRow[]; syncedAt: string }> {
  const roster = `roster as (
       select lms_user_id, campus_id, campus, ${PROGRAM_SQL} as program, admission_year
       from students
       where on_platform and campus_id is not null and admission_year is not null
         and program in ${PROGRAMS})`;
  // One request for all of them (a read-only transaction), then ELQ.
  const [groups, classes, subjects, exams, codingTests, placed, codes, targets, taught, topics] =
    await together([
      db().query(
        `with ${roster}
       select campus_id, min(campus) as campus, program, admission_year, count(*)::int as students
       from roster group by 1, 3, 4`
      ),
      // Each student's classes by kind, then summed per group (students counted once per kind).
      db().query(
        `with ${roster},
       len as (select subject, avg(coalesce(minutes, 60)) as minutes from att_sessions group by subject),
       kind as (
         select a.lms_user_id,
                case when ${IS_ELQ('a.subject')} then 'elq'
                     when ${IS_CODING('a.subject')} then 'coding'
                     when ${IS_PRIME('a.subject')} then 'prime'
                     else 'university' end as kind,
                sum(a.sessions) as sessions, sum(a.present) as present,
                sum(a.sessions * coalesce(l.minutes, 60)) / 60.0 as hours
         from att_student_subject a left join len l using (subject)
         where a.lms_user_id in (select lms_user_id from roster)
         group by 1, 2)
       select r.campus_id, r.program, r.admission_year, k.kind,
              count(distinct k.lms_user_id)::int as students, sum(k.sessions)::int as sessions,
              sum(k.present)::int as present, round(sum(k.hours), 1)::float as hours
       from kind k join roster r using (lms_user_id)
       group by 1, 2, 3, 4`
      ),
      db().query(
        `with ${roster}
       select r.campus_id, r.program, r.admission_year, count(distinct lower(a.subject))::int as subjects
       from att_student_subject a join roster r using (lms_user_id)
       where not ${IS_PRIME('a.subject')}
       group by 1, 2, 3`
      ),
      db().query(
        `with ${roster},
       per as (
         select m.lms_user_id, avg(least(m.marks / nullif(e.max_marks, 0) * 100, 100)) as pct
         from exm_marks m join exm_exams e on e.id = m.exam_id
         where m.marks is not null and coalesce(e.kind, 'other') not in ('mock_pi', 'mock_gd')
           and m.lms_user_id in (select lms_user_id from roster)
         group by 1)
       select r.campus_id, r.program, r.admission_year, round(sum(p.pct), 1)::float as sum,
              count(*)::int as n
       from per p join roster r using (lms_user_id)
       group by 1, 2, 3`
      ),
      db().query(
        `with ${roster},
       given as (
         select distinct rl.test_id, ss.lms_user_id
         from lms_test_releases rl
         join lms_section_students ss on ss.section_id = rl.section_id
         where rl.visible and rl.release_at <= ${NOW}
           and ss.lms_user_id in (select lms_user_id from roster)),
       per as (
         select g.lms_user_id, avg(${scorePct('tr', 't')}) as pct
         from given g join lms_tests t on t.id = g.test_id
         join lms_test_results tr on tr.test_id = g.test_id and tr.lms_user_id = g.lms_user_id
         where tr.submitted
         group by 1)
       select r.campus_id, r.program, r.admission_year, round(sum(p.pct), 1)::float as sum,
              count(p.pct)::int as n
       from per p join roster r using (lms_user_id)
       where p.pct is not null
       group by 1, 2, 3`
      ),
      db().query(
        `with ${roster}
       select r.campus_id, r.program, r.admission_year,
              count(distinct p.lms_user_id) filter (where p.full_time)::int as full_time,
              count(distinct p.lms_user_id) filter (where not p.full_time)::int as internship
       from placements p join roster r using (lms_user_id)
       where not p.withdrawn
       group by 1, 2, 3`
      ),
      // Class logs this term by campus code, program and batch: hours and topics.
      db()`select id, trim(code) as code from campuses where code is not null`,
      db()`select campus_code, program, batch_year, sum(planned_hours)::int as planned
           from dlv_targets group by 1, 2, 3`,
      db()`select campus_code, program, batch_year,
                  round(coalesce(sum(minutes) filter (where status = 'VERIFIED' and minutes between 1 and 600), 0) / 60.0, 1)::float as verified,
                  count(distinct lower(topic)) filter (where status = 'VERIFIED' and minutes between 1 and 600 and topic is not null)::int as topics_done
           from dlv_classes_counted group by 1, 2, 3`,
      db()`select program, unnest(batch_years) as batch_year, count(distinct lower(topic))::int as topics
           from dlv_topics group by 1, 2`,
    ]);
  const elq = await elqRows();

  const rows = new Map<string, ProgramRow>();
  for (const group of groups) {
    rows.set(keyOf(group), {
      campus_id: Number(group.campus_id),
      campus: String(group.campus ?? ''),
      program: String(group.program),
      admission_year: Number(group.admission_year),
      students: Number(group.students),
      coding: {
        classes: blankClasses(),
        target_hours: 0,
        verified_hours: 0,
        topics_done: 0,
        topics: 0,
        tests: { sum: 0, n: 0 },
      },
      elq: {
        classes: blankClasses(),
        taught_hours: 0,
        topics_started: 0,
        topics: 0,
        tests: { sum: 0, n: 0 },
      },
      university: { classes: blankClasses(), subjects: 0, exams: { sum: 0, n: 0 } },
      placed: { full_time: 0, internship: 0 },
    });
  }

  for (const row of classes) {
    const target = rows.get(keyOf(row));
    if (!target || row.kind === 'prime') continue;
    const sums: ClassSums = {
      students: num(row.students),
      sessions: num(row.sessions),
      present: num(row.present),
      hours: num(row.hours),
    };
    if (row.kind === 'coding') target.coding.classes = sums;
    else if (row.kind === 'elq') target.elq.classes = sums;
    else target.university.classes = sums;
  }
  for (const row of subjects) {
    const target = rows.get(keyOf(row));
    if (target) target.university.subjects = num(row.subjects);
  }
  for (const row of exams) {
    const target = rows.get(keyOf(row));
    if (target) target.university.exams = { sum: num(row.sum), n: num(row.n) };
  }
  for (const row of codingTests) {
    const target = rows.get(keyOf(row));
    if (target) target.coding.tests = { sum: num(row.sum), n: num(row.n) };
  }
  for (const row of placed) {
    const target = rows.get(keyOf(row));
    if (target) target.placed = { full_time: num(row.full_time), internship: num(row.internship) };
  }

  // Delivery tracker, by campus code → id.
  const idOf = new Map(codes.map((row) => [String(row.code), Number(row.id)]));
  const topicsOf = new Map<string, number>();
  for (const row of topics) {
    const key = `${programOf(row.program)}|${row.batch_year}`;
    topicsOf.set(key, Math.max(topicsOf.get(key) ?? 0, num(row.topics)));
  }
  const dlvKey = (row: Record<string, unknown>) => {
    const id = idOf.get(String(row.campus_code).trim());
    return id === undefined ? null : `${id}|${programOf(row.program)}|${row.batch_year}`;
  };
  for (const row of targets) {
    const key = dlvKey(row);
    const target = key && rows.get(key);
    if (target) target.coding.target_hours += num(row.planned);
  }
  for (const row of taught) {
    const key = dlvKey(row);
    const target = key && rows.get(key);
    if (!target) continue;
    target.coding.verified_hours += num(row.verified);
    target.coding.topics_done += num(row.topics_done);
  }
  for (const target of rows.values()) {
    if (target.coding.target_hours || target.coding.verified_hours) {
      target.coding.topics = topicsOf.get(`${target.program}|${target.admission_year}`) ?? 0;
    }
  }

  // ELQ: both tracks of a batch together.
  for (const group of elq.groups) {
    const target = rows.get(keyOf(group));
    if (!target) continue;
    target.elq.taught_hours += group.total_hours ?? 0;
    target.elq.topics_started += group.modules_started;
    target.elq.topics += group.modules;
    if (group.avg_score != null && group.attempted) {
      target.elq.tests.sum += group.avg_score * group.attempted;
      target.elq.tests.n += group.attempted;
    }
  }

  return {
    rows: [...rows.values()].sort(
      (a, b) =>
        a.program.localeCompare(b.program) ||
        b.admission_year - a.admission_year ||
        a.campus.localeCompare(b.campus)
    ),
    syncedAt: new Date().toISOString(),
  };
}

export const programRowsSnapshot = (context?: WaitUntil) =>
  snapshot('programs', programRows, context);

/** The saved rows narrowed to the campuses a viewer may see (and one campus if asked). */
export function narrowPrograms(rows: ProgramRow[], viewer: Viewer, campusId: number | null) {
  return rows.filter(
    (row) =>
      (viewer.campusIds === null || viewer.campusIds.includes(row.campus_id)) &&
      (campusId === null || row.campus_id === campusId)
  );
}
