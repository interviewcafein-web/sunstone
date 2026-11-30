// Vertex's PRIME ELQ (employability) training: the PRIME Aptitude and PRIME Communication
// subjects, beside PRIME Coding Domain. Served by api/prime.ts (GET /api/prime?part=elq).
//
// Coding's syllabus and delivery come from the delivery tracker, which has no ELQ. ELQ comes
// from the LMS itself: the subjects, their syllabus (modules and lectures), tests and results
// from the elq_* copy (ELQ=1 scripts/sync-assessments.ts), and classes, hours, faculty and
// attendance from the timetable copy (scripts/sync-attendance.ts). Planned hours are HQ's
// (prime_planned_hours, subject 'ELQ Aptitude' / 'ELQ Communication'), else the LMS credits
// at HOURS_PER_CREDIT.
//
// Everything is worked out for every campus, saved once as a snapshot ('elq') and narrowed to
// the viewer's campuses on each request.

import { type Viewer } from './_auth';
import { db, together } from './_db';
import { HOURS_PER_CREDIT } from './_prime';
import { scorePct } from './assessments';
import { snapshot, type WaitUntil } from './_snapshot';

export type ElqTrack = 'apt' | 'comm';

/** The subject name HQ's planned hours are saved under (prime_planned_hours.subject). */
export const ELQ_SUBJECT: Record<ElqTrack, string> = {
  apt: 'ELQ Aptitude',
  comm: 'ELQ Communication',
};

const NOW = `(now() at time zone 'Asia/Kolkata')`;

/** The PRIME coding programs (as on the PRIME Coding page). */
const PROGRAMS = `('B.Tech', 'BE', 'BCA', 'MCA')`;

/**
 * An ELQ subject in the timetable (class sessions name their subject by hand): PRIME aptitude
 * or communication ("Prime Aptitude", "PRIME (Communication)", "B.Tech 24 Prime Communication
 * SRMU"…). Kept in step with ELQ_SUBJECTS in scripts/_school.ts.
 */
const IS_ELQ = (column: string) => `(${column} ~* 'pri[mne]{2}' and ${column} ~* 'apti|communic')`;
const TRACK = (column: string) => `(case when ${column} ~* 'apti' then 'apt' else 'comm' end)`;

const KEY = 'campus_id, campus, program, admission_year, track';
const JOIN_KEY = 'campus_id, program, admission_year, track';

/** One campus, program, batch and track (Aptitude or Communication). */
export interface ElqGroup {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  track: ElqTrack;
  /** The LMS subject names. */
  subjects: string[];
  /** Students enrolled in the subject, and the class sections it is taught to. */
  students: number;
  sections: number;
  /** Syllabus: modules (topics) and lectures (sub-topics); modules with a test released. */
  modules: number;
  lectures: number;
  modules_started: number;
  /** Tests and assignments made, released so far, and the student × test pairs. */
  created: number;
  published: number;
  assigned: number;
  attempted: number;
  avg_score: number | null;
  /** Classes held (timetable), hours, sections taught, faculty and attendance. */
  classes: number;
  total_hours: number | null;
  hours_per_section: number | null;
  taught_sections: number;
  trainers: string | null;
  last_class: string | null;
  attendance: number | null;
  credits: number | null;
  /** Planned hours per section: HQ's, else credits × HOURS_PER_CREDIT (set per request). */
  planned_hours?: number | null;
  planned_source?: 'hq' | 'credits' | null;
}

/** One syllabus module (topic) of a group, and how far its tests have been released. */
export interface ElqModule {
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  module: string;
  position: number | null;
  lectures: number;
  /** Tests in the module, and those released to these students so far. */
  tests: number;
  published: number;
  first_release: string | null;
  last_release: string | null;
  assigned: number;
  attempted: number;
  avg_score: number | null;
}

/** One test of a group (its section copies together, by name). */
export interface ElqTest {
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  name: string;
  category: string;
  module: string | null;
  released: string | null;
  assigned: number;
  attempted: number;
  avg_score: number | null;
}

/** One faculty member's ELQ classes at a campus and batch. */
export interface ElqTrainer {
  trainer: string;
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  classes: number;
  hours: number;
  sections: number;
  last_class: string | null;
}

export interface ElqTrackScores {
  released: number;
  submitted: number;
  avg: number | null;
  classes: number | null;
  attended: number | null;
}

/** A student's ELQ: tests and attendance in each track. */
export interface ElqStudent {
  slug: string;
  name: string;
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  apt: ElqTrackScores | null;
  comm: ElqTrackScores | null;
}

export interface ElqRows {
  groups: ElqGroup[];
  modules: ElqModule[];
  tests: ElqTest[];
  trainers: ElqTrainer[];
  students: ElqStudent[];
  syncedAt: string | null;
}

const roster = `roster as (
       select lms_user_id, username, name, campus_id, campus, program, admission_year from students
       where on_platform and campus_id is not null and admission_year is not null
         and program in ${PROGRAMS})`;
const enrol = `enrol as (
       select distinct r.lms_user_id, r.campus_id, r.campus, r.program, r.admission_year,
              c.track, c.id as course_id, cs.section_id
       from elq_courses c
       join elq_course_sections cs on cs.course_id = c.id
       join elq_section_students ss on ss.section_id = cs.section_id
       join roster r on r.lms_user_id = ss.lms_user_id)`;
const assigned = `assigned as (
       select e.campus_id, e.program, e.admission_year, e.track, e.lms_user_id, r.test_id,
              r.course_id, r.release_at
       from enrol e
       join elq_test_releases r on r.section_id = e.section_id and r.course_id = e.course_id
       where r.visible and r.release_at <= ${NOW})`;

const int = (value: unknown) => (value == null ? null : Number(value));

/** Everything, for every campus (narrowed per viewer by the caller). */
export async function elqRows(): Promise<ElqRows> {
  const [groups, modules, tests, trainers, students, synced] = await together([
    db().query(
      `with ${roster}, ${enrol}, ${assigned},
       grp as (
         select e.campus_id, e.campus, e.program, e.admission_year, e.track,
                count(distinct e.lms_user_id)::int as students,
                count(distinct e.section_id)::int as sections,
                array_agg(distinct c.name order by c.name) as subjects
         from enrol e join elq_courses c on c.id = e.course_id
         group by 1, 2, 3, 4, 5),
       grp_course as (select distinct ${JOIN_KEY}, course_id from enrol),
       made as (
         select g.campus_id, g.program, g.admission_year, g.track,
                count(distinct lower(t.name))::int as created, max(c.credits)::int as credits
         from grp_course g
         join elq_courses c on c.id = g.course_id
         left join elq_test_placements p on p.course_id = g.course_id
         left join elq_tests t on t.id = p.test_id
         group by 1, 2, 3, 4),
       mods as (
         select g.campus_id, g.program, g.admission_year, g.track,
                count(distinct lower(m.name))::int as modules
         from grp_course g join elq_modules m on m.course_id = g.course_id
         group by 1, 2, 3, 4),
       lecs as (
         select g.campus_id, g.program, g.admission_year, g.track,
                count(distinct lower(l.title))::int as lectures
         from grp_course g join elq_lectures l on l.course_id = g.course_id
         group by 1, 2, 3, 4),
       work as (
         select a.campus_id, a.program, a.admission_year, a.track,
                count(distinct lower(t.name))::int as published,
                count(distinct (a.lms_user_id, a.test_id))::int as assigned,
                count(distinct (a.lms_user_id, a.test_id)) filter (where tr.submitted)::int as attempted,
                round(avg(${scorePct('tr', 't')}) filter (where tr.submitted))::int as avg_score,
                count(distinct lower(m.name))::int as modules_started
         from assigned a
         join elq_tests t on t.id = a.test_id
         left join elq_test_results tr on tr.test_id = a.test_id and tr.lms_user_id = a.lms_user_id
         left join elq_test_placements p on p.test_id = a.test_id and p.course_id = a.course_id
         left join elq_modules m on m.id = p.module_id
         group by 1, 2, 3, 4),
       att as (
         select r.campus_id, r.program, r.admission_year, ${TRACK('a.subject')} as track,
                round(100.0 * sum(a.present) / nullif(sum(a.sessions), 0))::int as attendance
         from att_student_subject a join roster r on r.lms_user_id = a.lms_user_id
         where ${IS_ELQ('a.subject')}
         group by 1, 2, 3, 4),
       slots as (
         select r.campus_id, r.campus, r.program, r.admission_year, ${TRACK('s.subject')} as track,
                coalesce(s.section_id, 0) as section_id, s.lecture_date, s.start_time,
                max(coalesce(s.minutes, 60)) as minutes, min(s.faculty) as faculty
         from att_sessions s join roster r on r.lms_user_id = s.first_student
         where ${IS_ELQ('s.subject')}
         group by 1, 2, 3, 4, 5, 6, 7, 8),
       taught as (
         select ${KEY}, count(distinct section_id)::int as taught_sections,
                count(*)::int as classes,
                round(sum(minutes) / 60.0, 1)::float as total_hours,
                round(sum(minutes) / 60.0 / greatest(count(distinct section_id), 1), 1)::float
                  as hours_per_section,
                string_agg(distinct faculty, ', ') as trainers, max(lecture_date)::text as last_class
         from slots group by ${KEY}),
       keys as (select ${KEY} from grp union select ${KEY} from taught)
       select k.campus_id, k.campus, k.program, k.admission_year, k.track,
              coalesce(g.subjects, '{}') as subjects,
              coalesce(g.students, 0) as students, coalesce(g.sections, 0) as sections,
              coalesce(mods.modules, 0) as modules, coalesce(lecs.lectures, 0) as lectures,
              coalesce(work.modules_started, 0) as modules_started,
              coalesce(made.created, 0) as created, coalesce(work.published, 0) as published,
              coalesce(work.assigned, 0) as assigned, coalesce(work.attempted, 0) as attempted,
              work.avg_score,
              coalesce(taught.classes, 0) as classes, taught.total_hours, taught.hours_per_section,
              coalesce(taught.taught_sections, 0) as taught_sections, taught.trainers,
              taught.last_class, att.attendance, made.credits
       from keys k
       left join grp g using (${KEY})
       left join taught using (${KEY})
       left join made using (${JOIN_KEY})
       left join mods using (${JOIN_KEY})
       left join lecs using (${JOIN_KEY})
       left join work using (${JOIN_KEY})
       left join att using (${JOIN_KEY})
       order by k.campus, k.program, k.admission_year, k.track`
    ),
    // The syllabus topic by topic: each module, its lectures and tests, and how many of those
    // tests have been released to the group's students.
    db().query(
      `with ${roster}, ${enrol}, ${assigned},
       grp_course as (select distinct ${JOIN_KEY}, course_id from enrol),
       mod as (
         select g.campus_id, g.program, g.admission_year, g.track, m.id, m.course_id,
                lower(m.name) as key, m.name, m.position
         from grp_course g join elq_modules m on m.course_id = g.course_id),
       lec as (
         select m.campus_id, m.program, m.admission_year, m.track, m.key,
                count(distinct lower(l.title))::int as lectures
         from mod m join elq_lectures l on l.module_id = m.id group by 1, 2, 3, 4, 5),
       made as (
         select m.campus_id, m.program, m.admission_year, m.track, m.key,
                count(distinct lower(t.name))::int as tests
         from mod m
         join elq_test_placements p on p.module_id = m.id and p.course_id = m.course_id
         join elq_tests t on t.id = p.test_id
         group by 1, 2, 3, 4, 5),
       given as (
         select a.campus_id, a.program, a.admission_year, a.track, lower(m.name) as key,
                count(distinct lower(t.name))::int as published,
                min(a.release_at)::date::text as first_release,
                max(a.release_at)::date::text as last_release,
                count(distinct (a.lms_user_id, a.test_id))::int as assigned,
                count(distinct (a.lms_user_id, a.test_id)) filter (where tr.submitted)::int as attempted,
                round(avg(${scorePct('tr', 't')}) filter (where tr.submitted))::int as avg_score
         from assigned a
         join elq_tests t on t.id = a.test_id
         join elq_test_placements p on p.test_id = a.test_id and p.course_id = a.course_id
         join elq_modules m on m.id = p.module_id
         left join elq_test_results tr on tr.test_id = a.test_id and tr.lms_user_id = a.lms_user_id
         group by 1, 2, 3, 4, 5)
       select m.campus_id, m.program, m.admission_year, m.track, min(m.name) as module,
              min(m.position) as position, coalesce(max(lec.lectures), 0) as lectures,
              coalesce(max(made.tests), 0) as tests, coalesce(max(given.published), 0) as published,
              max(given.first_release) as first_release, max(given.last_release) as last_release,
              coalesce(max(given.assigned), 0) as assigned,
              coalesce(max(given.attempted), 0) as attempted, max(given.avg_score) as avg_score
       from mod m
       left join lec using (campus_id, program, admission_year, track, key)
       left join made using (campus_id, program, admission_year, track, key)
       left join given using (campus_id, program, admission_year, track, key)
       group by m.campus_id, m.program, m.admission_year, m.track, m.key
       order by 1, 2, 3, 4, 6 nulls last, 5`
    ),
    // Each test released so far (section copies together, by name).
    db().query(
      `with ${roster}, ${enrol}, ${assigned}
       select a.campus_id, a.program, a.admission_year, a.track, min(t.name) as name,
              min(t.category) as category, min(m.name) as module,
              min(a.release_at)::date::text as released,
              count(distinct (a.lms_user_id, a.test_id))::int as assigned,
              count(distinct (a.lms_user_id, a.test_id)) filter (where tr.submitted)::int as attempted,
              round(avg(${scorePct('tr', 't')}) filter (where tr.submitted))::int as avg_score
       from assigned a
       join elq_tests t on t.id = a.test_id
       left join elq_test_placements p on p.test_id = a.test_id and p.course_id = a.course_id
       left join elq_modules m on m.id = p.module_id
       left join elq_test_results tr on tr.test_id = a.test_id and tr.lms_user_id = a.lms_user_id
       group by a.campus_id, a.program, a.admission_year, a.track, lower(t.name)
       order by 1, 2, 3, 4, 8 desc nulls last`
    ),
    db().query(
      `with ${roster},
       slots as (
         select r.campus_id, r.program, r.admission_year, ${TRACK('s.subject')} as track,
                coalesce(s.section_id, 0) as section_id, s.lecture_date, s.start_time,
                max(coalesce(s.minutes, 60)) as minutes, min(s.faculty) as faculty
         from att_sessions s join roster r on r.lms_user_id = s.first_student
         where ${IS_ELQ('s.subject')} and s.faculty is not null
         group by 1, 2, 3, 4, 5, 6, 7)
       select faculty as trainer, campus_id, program, admission_year, track,
              count(*)::int as classes, round(sum(minutes) / 60.0, 1)::float as hours,
              count(distinct section_id)::int as sections, max(lecture_date)::text as last_class
       from slots group by 1, 2, 3, 4, 5
       order by 2, 3, 4, 5, 6 desc`
    ),
    db().query(
      `with ${roster}, ${enrol}, ${assigned},
       tests as (
         select a.lms_user_id, a.track, count(distinct a.test_id)::int as released,
                count(distinct a.test_id) filter (where tr.submitted)::int as submitted,
                round(avg(${scorePct('tr', 't')}) filter (where tr.submitted))::int as avg
         from assigned a
         join elq_tests t on t.id = a.test_id
         left join elq_test_results tr on tr.test_id = a.test_id and tr.lms_user_id = a.lms_user_id
         group by 1, 2),
       att as (
         select a.lms_user_id, ${TRACK('a.subject')} as track, sum(a.sessions)::int as classes,
                sum(a.present)::int as attended
         from att_student_subject a join roster r on r.lms_user_id = a.lms_user_id
         where ${IS_ELQ('a.subject')}
         group by 1, 2),
       both_ as (
         select coalesce(t.lms_user_id, a.lms_user_id) as lms_user_id,
                coalesce(t.track, a.track) as track, coalesce(t.released, 0) as released,
                coalesce(t.submitted, 0) as submitted, t.avg, a.classes, a.attended
         from tests t full join att a using (lms_user_id, track))
       select r.username, r.name, r.campus_id, r.campus, r.program, r.admission_year,
              jsonb_object_agg(b.track, jsonb_build_object('released', b.released,
                'submitted', b.submitted, 'avg', b.avg, 'classes', b.classes,
                'attended', b.attended)) as tracks
       from both_ b join roster r using (lms_user_id)
       group by 1, 2, 3, 4, 5, 6
       order by 4, 5, 6, 2`
    ),
    db()`select ran_at::text as ran_at from sync_state where name = 'elq'`,
  ]);

  return {
    groups: groups.map((row) => ({
      ...row,
      campus_id: Number(row.campus_id),
      admission_year: Number(row.admission_year),
      credits: int(row.credits),
    })) as ElqGroup[],
    modules: modules.map((row) => ({
      ...row,
      campus_id: Number(row.campus_id),
      admission_year: Number(row.admission_year),
      position: int(row.position),
    })) as ElqModule[],
    tests: tests.map((row) => ({
      ...row,
      campus_id: Number(row.campus_id),
      admission_year: Number(row.admission_year),
    })) as ElqTest[],
    trainers: trainers.map((row) => ({
      ...row,
      campus_id: Number(row.campus_id),
      admission_year: Number(row.admission_year),
    })) as ElqTrainer[],
    students: students.map((row) => {
      const tracks = (row.tracks ?? {}) as Record<string, ElqTrackScores>;
      return {
        slug: String(row.username),
        name: String(row.name),
        campus_id: Number(row.campus_id),
        campus: String(row.campus ?? ''),
        program: String(row.program ?? ''),
        admission_year: Number(row.admission_year),
        apt: tracks.apt ?? null,
        comm: tracks.comm ?? null,
      };
    }),
    syncedAt: synced[0] ? String(synced[0].ran_at) : null,
  };
}

export const elqRowsSnapshot = (context?: WaitUntil) => snapshot('elq', elqRows, context);

/** The saved rows narrowed to the campuses a viewer may see (and one campus if asked). */
export function narrowElq(rows: ElqRows, viewer: Viewer, campusId: number | null): ElqRows {
  const keep = (row: { campus_id: number }) =>
    (viewer.campusIds === null || viewer.campusIds.includes(row.campus_id)) &&
    (campusId === null || row.campus_id === campusId);
  return {
    groups: rows.groups.filter(keep),
    modules: rows.modules.filter(keep),
    tests: rows.tests.filter(keep),
    trainers: rows.trainers.filter(keep),
    students: rows.students.filter(keep),
    syncedAt: rows.syncedAt,
  };
}

/** HQ's planned hours per section, else the LMS credits × HOURS_PER_CREDIT. */
export async function withPlanned(groups: ElqGroup[], campusIds: number[] | null) {
  const rows = await db().query(
    `select campus_id, program, admission_year, subject, hours::float as hours
     from prime_planned_hours
     where subject = any($1::text[]) and ($2::int[] is null or campus_id = any($2::int[]))`,
    [Object.values(ELQ_SUBJECT), campusIds]
  );
  const set = new Map(
    rows.map((row) => [
      `${row.campus_id}|${row.program}|${row.admission_year}|${row.subject}`,
      Number(row.hours),
    ])
  );
  return groups.map((group) => {
    const hq = set.get(
      `${group.campus_id}|${group.program}|${group.admission_year}|${ELQ_SUBJECT[group.track]}`
    );
    return {
      ...group,
      planned_hours: hq ?? (group.credits ? group.credits * HOURS_PER_CREDIT : null),
      planned_source: hq != null ? ('hq' as const) : group.credits ? ('credits' as const) : null,
    };
  });
}
