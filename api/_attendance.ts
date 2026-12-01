// Vertex's Attendance for every campus (Campuses → Academics → Attendance): this term's and last
// term's classes from the LMS timetable copy (att_sessions), per campus × program × batch ×
// subject, with the faculty who took them. A class with nobody present is counted apart
// (attendance most likely not entered) and left out of the rates. Each subject is PRIME Coding, ELQ Aptitude, ELQ
// Communication, another PRIME class, or the university's own. A class counts for the batch of
// the first student it marked (classes are held per section, so one batch). Also the last twelve
// weeks of attendance per campus batch (att_student_week: every class).
//
// BE counts as B.Tech. Saved once as a snapshot ('attendance') and narrowed to the viewer's
// campuses on each request.

import { type Viewer } from './_auth';
import { db, together } from './_db';
import { snapshot, type WaitUntil } from './_snapshot';

export type AttendanceKind = 'coding' | 'apt' | 'comm' | 'prime' | 'university';

export interface SubjectRow {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  term: 'current' | 'previous';
  subject: string;
  kind: AttendanceKind;
  /** Classes with anyone present. */
  classes: number;
  /** Classes on the timetable with nobody present: attendance most likely not entered, so left
   *  out of the rates. */
  unmarked: number;
  /** Attendance marks (students × classes) and how many were present. */
  marked: number;
  present: number;
  /** Faculty who took its classes, most classes first. */
  faculty: string[];
  last_class: string | null;
}

export interface WeekRow {
  campus_id: number;
  program: string;
  admission_year: number;
  week: string;
  marked: number;
  present: number;
}

export interface AttendanceAll {
  subjects: SubjectRow[];
  weeks: WeekRow[];
  /** Where this term and last term start (IST). */
  terms: { current: string; previous: string };
  syncedAt: string | null;
}

const PROGRAM = `case when program = 'BE' then 'B.Tech' else program end`;
/** Kept in step with api/_programs.ts. */
const KIND = (column: string) => `case
  when ${column} ~* 'pr+i[mne]{2}' and ${column} ~* 'apti' then 'apt'
  when ${column} ~* 'pr+i[mne]{2}' and ${column} ~* 'communic' then 'comm'
  when (${column} ~* '(^|[^a-z])pr+i[mne]{2}([^a-z]|$)' and ${column} ~* 'domain|coding|tech'
        and ${column} !~* 'apti|comm') or ${column} ~* 'competitive coding' then 'coding'
  when ${column} ~* '(^|[^a-z])pr+i[mne]{2}([^a-z]|$)' then 'prime'
  else 'university' end`;

/** Terms run July–December and January–June. */
export function termStarts(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const year = ist.getUTCFullYear();
  const odd = ist.getUTCMonth() >= 6;
  return {
    current: odd ? `${year}-07-01` : `${year}-01-01`,
    previous: odd ? `${year}-01-01` : `${year - 1}-07-01`,
  };
}

export async function attendanceAll(): Promise<AttendanceAll> {
  const terms = termStarts();
  const roster = `roster as (
       select lms_user_id, campus_id, campus, ${PROGRAM} as program, admission_year from students
       where on_platform and campus_id is not null and admission_year is not null
         and program in ('B.Tech', 'BE', 'BCA', 'MCA'))`;
  const [subjects, weeks, synced] = await together([
    db().query(
      `with ${roster},
       classes as (
         select r.campus_id, r.campus, r.program, r.admission_year,
                case when a.lecture_date >= $1::date then 'current' else 'previous' end as term,
                lower(trim(a.subject)) as key, a.subject, ${KIND('a.subject')} as kind,
                a.faculty, a.marked, a.present, a.lecture_date
         from att_sessions a join roster r on r.lms_user_id = a.first_student
         where a.lecture_date >= $2::date and a.subject is not null and a.marked > 0),
       teachers as (
         select campus_id, program, admission_year, term, key,
                array_agg(faculty order by n desc) as faculty
         from (select campus_id, program, admission_year, term, key, faculty, count(*) as n
               from classes where faculty is not null
               group by 1, 2, 3, 4, 5, 6) t
         group by 1, 2, 3, 4, 5)
       select c.campus_id, min(c.campus) as campus, c.program, c.admission_year, c.term,
              min(c.subject) as subject, min(c.kind) as kind,
              count(*) filter (where c.present > 0)::int as classes,
              count(*) filter (where c.present = 0)::int as unmarked,
              coalesce(sum(c.marked) filter (where c.present > 0), 0)::int as marked,
              coalesce(sum(c.present), 0)::int as present,
              max(c.lecture_date)::text as last_class, min(t.faculty) as faculty
       from classes c
       left join teachers t using (campus_id, program, admission_year, term, key)
       group by c.campus_id, c.program, c.admission_year, c.term, c.key
       having count(*) filter (where c.present > 0) >= 2
       order by 2, 3, 4, 5, 6`,
      [terms.current, terms.previous]
    ),
    db().query(
      `with ${roster}
       select r.campus_id, r.program, r.admission_year, w.week::text as week,
              sum(w.sessions)::int as marked, sum(w.present)::int as present
       from att_student_week w join roster r using (lms_user_id)
       where w.week >= (date_trunc('week', current_date) - interval '12 weeks')::date
         and w.week < date_trunc('week', current_date)::date
       group by 1, 2, 3, 4
       order by 1, 2, 3, 4`
    ),
    db()`select ran_at::text as ran_at from sync_state where name = 'attendance'`,
  ]);
  return {
    subjects: subjects.map((row) => ({
      campus_id: Number(row.campus_id),
      campus: String(row.campus ?? ''),
      program: String(row.program),
      admission_year: Number(row.admission_year),
      term: row.term === 'current' ? 'current' : 'previous',
      subject: String(row.subject ?? '').trim(),
      kind: String(row.kind) as AttendanceKind,
      classes: Number(row.classes),
      unmarked: Number(row.unmarked),
      marked: Number(row.marked),
      present: Number(row.present),
      // A Postgres array is a JS array here; keep the first few names.
      faculty: Array.isArray(row.faculty)
        ? (row.faculty as unknown[])
            .map((name) => String(name).trim())
            .filter(Boolean)
            .slice(0, 4)
        : [],
      last_class: row.last_class ? String(row.last_class) : null,
    })),
    weeks: weeks.map((row) => ({
      campus_id: Number(row.campus_id),
      program: String(row.program),
      admission_year: Number(row.admission_year),
      week: String(row.week),
      marked: Number(row.marked),
      present: Number(row.present),
    })),
    terms,
    syncedAt: synced[0] ? String(synced[0].ran_at) : null,
  };
}

export const attendanceSnapshot = (context?: WaitUntil) =>
  snapshot('attendance', attendanceAll, context);

export function narrowAttendance(
  data: AttendanceAll,
  viewer: Viewer,
  campusId: number | null
): AttendanceAll {
  const keep = (row: { campus_id: number }) =>
    (viewer.campusIds === null || viewer.campusIds.includes(row.campus_id)) &&
    (campusId === null || row.campus_id === campusId);
  return { ...data, subjects: data.subjects.filter(keep), weeks: data.weeks.filter(keep) };
}
