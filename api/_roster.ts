// The student list from the database (see db/migrations and scripts/import-students.ts),
// shaped as the `Student` objects the app already uses. Contact details stay server-side.

import type { Handles, PlatformId } from '../src/lib/coding-profiles/types';
import type { Student } from '../src/lib/students/types';
import { type App, currentApp } from './_app';
import { type Viewer, seesCampus } from './_auth';
import { db } from './_db';

export const PLATFORMS: PlatformId[] = [
  'leetcode',
  'geeksforgeeks',
  'hackerrank',
  'codeforces',
  'codechef',
  'github',
];

const COLUMNS = `id, username, campus_id, name, campus, program, admission_year, invalid_handles,
  leetcode, geeksforgeeks, hackerrank, codeforces, codechef, github,
  is_debarred, debarred_reason, debarred_until::text as debarred_until, is_inactive, inactive_reason,
  (select coalesce(array_agg(c.cohort order by c.cohort_id), '{}') from student_cohorts c
    where c.lms_user_id = students.lms_user_id) as cohorts,
  (select case when bool_or(p.full_time) then 'full-time' when count(*) > 0 then 'internship' end
    from placements p where p.lms_user_id = students.lms_user_id and not p.withdrawn) as placement,
  (select t.track from student_tracks t where t.lms_user_id = students.lms_user_id) as track`;

/** Profile checks still standing (api/student.ts POST), when the table exists. */
const CHECKS = `(select coalesce(json_object_agg(v.platform, json_build_object('handle', v.handle,
    'at', v.checked_at, 'by', coalesce(v.checked_name, v.checked_by))), '{}')
  from profile_checks v where v.student_id = students.id) as checks`;

/**
 * Whether the profile_checks table exists (db/migrations/033_profile_checks.sql). Until it is
 * created, students load as before and nobody is offered the checks. Asked again every minute
 * while missing; once found, kept.
 */
const checksFound: Partial<Record<App, boolean>> = {};
const checksAskedAt: Partial<Record<App, number>> = {};
export async function profileChecksReady(): Promise<boolean> {
  // Vertex and Converge have their own databases but may share a running server.
  const app = currentApp();
  if (checksFound[app] || Date.now() - (checksAskedAt[app] ?? 0) < 60_000) {
    return Boolean(checksFound[app]);
  }
  checksAskedAt[app] = Date.now();
  try {
    const [row] = await db()`select to_regclass('public.profile_checks') is not null as ready`;
    checksFound[app] = Boolean(row?.ready);
  } catch {
    checksFound[app] = false;
  }
  return Boolean(checksFound[app]);
}

const columns = (checks: boolean) => (checks ? `${COLUMNS}, ${CHECKS}` : COLUMNS);

type Row = Record<string, unknown>;

const text = (value: unknown) => (value == null ? null : String(value));

function toStudent(row: Row, staff: boolean, checksReady = false): Student {
  const handles: Handles = {};
  for (const platform of PLATFORMS) {
    if (row[platform]) handles[platform] = String(row[platform]);
  }
  const student: Student = {
    id: String(row.id),
    slug: String(row.username),
    name: String(row.name),
    campus: String(row.campus),
    course: String(row.program),
    batch: row.admission_year ? String(row.admission_year) : 'Not specified',
    handles,
    invalid: (row.invalid_handles as PlatformId[]) ?? [],
  };
  // LMS opportunity cohorts (Super 100 and others): staff only.
  if (staff && Array.isArray(row.cohorts) && row.cohorts.length) {
    student.cohorts = row.cohorts.map(String);
  }
  // Offers from the LMS and special tracks (Centre of Excellence): staff only.
  if (staff && (row.placement === 'full-time' || row.placement === 'internship')) {
    student.placement = row.placement;
  }
  if (staff && row.track) student.track = String(row.track);
  if (staff && checksReady) student.canCheck = true;
  // Profile checks still standing: the username is the one that was checked. Who checked is
  // for staff; the tick itself shows on the public profile too.
  const checks = (row.checks ?? {}) as Record<string, { handle: string; at: string; by: string }>;
  for (const platform of PLATFORMS) {
    const check = checks[platform];
    const handle = handles[platform];
    if (!check || !handle || handle.toLowerCase() !== String(check.handle).toLowerCase()) continue;
    student.verified ??= {};
    student.verified[platform] = staff
      ? { at: String(check.at), by: String(check.by) }
      : { at: String(check.at) };
  }
  if (staff && (row.is_debarred || row.is_inactive)) {
    student.status = {};
    if (row.is_debarred) {
      student.status.debarred = {
        reason: text(row.debarred_reason),
        until: text(row.debarred_until),
      };
    }
    if (row.is_inactive) student.status.inactive = { reason: text(row.inactive_reason) };
  }
  return student;
}

/**
 * Programs Vertex leaves out everywhere: Sunstone does not run PRIME for them (a few Diploma
 * students the LMS lists). Used as `program is distinct from all (...)` in the SQL below.
 */
export const LEFT_OUT_PROGRAMS = ['Diploma'];
export const NOT_LEFT_OUT = (column = 'program') =>
  `(${column} is null or not (${column} = any(array[${LEFT_OUT_PROGRAMS.map((name) => `'${name}'`).join(', ')}])))`;

/** Everyone on the platform that this staff member may see (campus staff: their campuses). */
export async function listStudents(viewer: Viewer): Promise<Student[]> {
  const checks = await profileChecksReady();
  const rows = await db().query(
    `select ${columns(checks)} from students
     where on_platform and ($1::int[] is null or campus_id = any($1::int[]))
       and ${NOT_LEFT_OUT()}
     order by name`,
    [viewer.campusIds]
  );
  return rows.map((row) => toStudent(row, true, checks));
}

/**
 * One student by username or an old profile address. Staff who may see the student's campus
 * get the staff view (LMS standing, students without coding profiles). Everyone else gets the
 * public view: only students who linked a coding profile, and nothing about LMS standing.
 */
export async function findStudent(slug: string, viewer: Viewer | null): Promise<Student | null> {
  const checks = await profileChecksReady();
  const [row] = await db().query(
    `select ${columns(checks)}, form_submitted_at is not null as linked from students
     where on_platform and (lower(username) = lower($1) or $1 = any(legacy_slugs))
     limit 1`,
    [slug]
  );
  if (!row) return null;
  const staff =
    viewer !== null && seesCampus(viewer, row.campus_id == null ? null : Number(row.campus_id));
  if (!staff && !row.linked) return null;
  return toStudent(row, staff, checks);
}

export const hasDatabase = () => Boolean(process.env.DATABASE_URL);

/**
 * Marks a student's coding profiles as checked (or takes the check back), for staff who may
 * see the student's campus. Only platforms where the student has a usable username count; the
 * username is kept with the check. Returns the student as staff see them, or an error.
 */
export async function checkProfiles(
  viewer: Viewer,
  slug: string,
  platforms: PlatformId[],
  verified: boolean
): Promise<{ student: Student } | { status: number; error: string }> {
  if (!(await profileChecksReady())) {
    return { status: 503, error: 'Profile checks switch on after the database update.' };
  }
  const [row] = await db().query(
    `select id, campus_id, invalid_handles, ${PLATFORMS.join(', ')} from students
     where on_platform and (lower(username) = lower($1) or $1 = any(legacy_slugs))
     limit 1`,
    [slug]
  );
  if (!row) return { status: 404, error: 'Student not found' };
  if (!seesCampus(viewer, row.campus_id == null ? null : Number(row.campus_id))) {
    return { status: 403, error: 'You can only check students of your own campuses' };
  }
  const invalid = (row.invalid_handles as string[] | null) ?? [];
  const chosen = platforms.filter(
    (platform) => PLATFORMS.includes(platform) && row[platform] && !invalid.includes(platform)
  );
  if (!chosen.length) return { status: 400, error: 'No coding profile to check here' };
  if (verified) {
    await db().query(
      `insert into profile_checks (student_id, platform, handle, checked_by, checked_name)
       select $1, p.platform, p.handle, $4, $5
       from unnest($2::text[], $3::text[]) as p(platform, handle)
       on conflict (student_id, platform) do update set handle = excluded.handle,
         checked_by = excluded.checked_by, checked_name = excluded.checked_name,
         checked_at = now()`,
      [
        row.id,
        chosen,
        chosen.map((platform) => String(row[platform])),
        viewer.user,
        viewer.name ?? viewer.user,
      ]
    );
  } else {
    await db().query(
      `delete from profile_checks where student_id = $1 and platform = any($2::text[])`,
      [row.id, chosen]
    );
  }
  const student = await findStudent(slug, viewer);
  return student ? { student } : { status: 404, error: 'Student not found' };
}
