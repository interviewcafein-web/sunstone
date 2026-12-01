// Vertex's University Exams for every campus (Campuses → Academics → University Exams): internal
// exams (midterms, end-terms) per campus × program × batch × semester × Mid/End, from the LMS copy
// (exm_*, scripts/sync-exams.ts, synced from EXAMS_FROM = Jan 2026). For each: how many enrolled
// students appeared (coverage), the average, the pass rate (40%+) and how many students fall in each
// score band (0–39, 40–59, 60–79, 80–100) by their own average across that exam's subjects; the
// 80–100 band is the COE / TCS NQT pool. BE counts as B.Tech. Many end-terms are graded in
// letters (A, B, S…) with no marks: they count as sat, but not toward averages or bands.
//
// Saved once as a snapshot ('uniexams') and narrowed to the viewer's campuses on each request.

import { type Viewer } from './_auth';
import { db, together } from './_db';
import { snapshot, type WaitUntil } from './_snapshot';

export interface ExamGroup {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  semester: number;
  kind: 'Mid' | 'End';
  /** Students who sat it; those with numeric marks (letter-graded exams have none), those at
   *  40%+ and the average of their averages (%, null when only letter grades). */
  appeared: number;
  marked: number;
  passed: number;
  avg: number | null;
  bands: [number, number, number, number];
  subjects: number;
  first_date: string | null;
  last_date: string | null;
}

export interface BatchSize {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  students: number;
}

export interface UniExams {
  groups: ExamGroup[];
  sizes: BatchSize[];
  /** Marks are synced from this date: earlier semesters are not in Vertex. */
  from: string;
  syncedAt: string | null;
}

const PROGRAM = `case when program = 'BE' then 'B.Tech' else program end`;

export async function uniExams(): Promise<UniExams> {
  const roster = `roster as (
       select lms_user_id, campus_id, campus, ${PROGRAM} as program, admission_year from students
       where on_platform and campus_id is not null and admission_year is not null
         and program in ('B.Tech', 'BE', 'BCA', 'MCA'))`;
  const [groups, sizes, synced] = await together([
    db().query(
      `with ${roster},
       -- Exams where nobody scored above 0 hold placeholders, not marks.
       scored as (select exam_id from exm_marks group by exam_id having max(marks) > 0),
       marks as (
         select r.campus_id, r.campus, r.program, r.admission_year, x.semester,
                case when x.exam_type ~* 'end' then 'End' else 'Mid' end as kind,
                m.lms_user_id, e.subject, e.exam_date,
                -- A real mark: numeric marking, and not a stand-in 0 for a letter grade or "#N/A".
                case when coalesce(e.grades_type, 'numeric_grades') <> 'text_based_grades'
                       and m.marks is not null and e.max_marks > 0
                       and e.id in (select exam_id from scored)
                       and (m.grade_text is null or m.grade_text ~ '^[[:space:]]*[0-9.]+[[:space:]]*$'
                            or m.marks > 0)
                     then least(m.marks / e.max_marks * 100, 100) end as pct,
                -- Sat the exam: a mark, or a letter grade (not absent, not "#N/A").
                (m.marks is not null and m.marks > 0)
                  or (m.grade_text ~ '^[[:space:]]*[0-9.]+[[:space:]]*$' and e.id in (select exam_id from scored))
                  or (m.grade_text ~* '^[[:space:]]*[a-z][a-z+]{0,2}[[:space:]]*$'
                      and m.grade_text !~* '^[[:space:]]*ab') as sat
         from exm_marks m
         join exm_exams e on e.id = m.exam_id
         join exm_examinations x on x.id = e.examination_id
         join roster r using (lms_user_id)
         where x.semester is not null and coalesce(e.kind, 'other') not in ('mock_pi', 'mock_gd')),
       per as (
         select campus_id, campus, program, admission_year, semester, kind, lms_user_id,
                avg(pct) as pct, bool_or(sat) as sat
         from marks
         group by 1, 2, 3, 4, 5, 6, 7
         having bool_or(sat)),
       info as (
         select campus_id, program, admission_year, semester, kind,
                count(distinct lower(subject))::int as subjects,
                min(exam_date)::text as first_date, max(exam_date)::text as last_date
         from marks group by 1, 2, 3, 4, 5)
       select p.campus_id, min(p.campus) as campus, p.program, p.admission_year, p.semester, p.kind,
              count(*)::int as appeared, count(p.pct)::int as marked,
              count(*) filter (where p.pct >= 40)::int as passed,
              round(avg(p.pct), 1)::float as avg,
              count(*) filter (where p.pct < 40)::int as b0,
              count(*) filter (where p.pct >= 40 and p.pct < 60)::int as b1,
              count(*) filter (where p.pct >= 60 and p.pct < 80)::int as b2,
              count(*) filter (where p.pct >= 80)::int as b3,
              max(i.subjects) as subjects, max(i.first_date) as first_date,
              max(i.last_date) as last_date
       from per p join info i using (campus_id, program, admission_year, semester, kind)
       group by p.campus_id, p.program, p.admission_year, p.semester, p.kind
       order by 2, 3, 4, 5, 6`
    ),
    db().query(
      `with ${roster}
       select campus_id, min(campus) as campus, program, admission_year, count(*)::int as students
       from roster group by campus_id, program, admission_year`
    ),
    db()`select ran_at::text as ran_at from sync_state where name = 'exams'`,
  ]);
  return {
    groups: groups.map((row) => ({
      campus_id: Number(row.campus_id),
      campus: String(row.campus ?? ''),
      program: String(row.program),
      admission_year: Number(row.admission_year),
      semester: Number(row.semester),
      kind: row.kind === 'End' ? 'End' : 'Mid',
      appeared: Number(row.appeared),
      marked: Number(row.marked),
      passed: Number(row.passed),
      avg: row.avg == null ? null : Number(row.avg),
      bands: [Number(row.b0), Number(row.b1), Number(row.b2), Number(row.b3)],
      subjects: Number(row.subjects ?? 0),
      first_date: row.first_date ? String(row.first_date) : null,
      last_date: row.last_date ? String(row.last_date) : null,
    })),
    sizes: sizes.map((row) => ({
      campus_id: Number(row.campus_id),
      campus: String(row.campus ?? ''),
      program: String(row.program),
      admission_year: Number(row.admission_year),
      students: Number(row.students),
    })),
    from: process.env.EXAMS_FROM ?? '2026-01-01',
    syncedAt: synced[0] ? String(synced[0].ran_at) : null,
  };
}

export const uniExamsSnapshot = (context?: WaitUntil) => snapshot('uniexams', uniExams, context);

export function narrowExams(data: UniExams, viewer: Viewer, campusId: number | null): UniExams {
  const keep = (row: { campus_id: number }) =>
    (viewer.campusIds === null || viewer.campusIds.includes(row.campus_id)) &&
    (campusId === null || row.campus_id === campusId);
  return { ...data, groups: data.groups.filter(keep), sizes: data.sizes.filter(keep) };
}
