// The Team page: who has access and to what. Super admins and HQ only.
//
//   GET  /api/team                                          members + campuses to choose from
//   GET  /api/team?view=activity&from=YYYY-MM-DD&to=YYYY-MM-DD
//                         sign-ins, sign-outs and days of use in that range (India dates)
//   GET  /api/team?view=faculty   LMS faculty who taught PRIME coding classes this academic year,
//                                 to link a trainer to their LMS account(s)
//   POST /api/team { action: 'save', email, name, designation, mobile, role, campusIds,
//                    facultyIds }                                     add or change someone
//   POST /api/team { action: 'remove', email }                        end someone's access
//
// Super admins and HQ can add, change and remove HQ and campus staff. Nobody can change a
// super admin here (BUILT_IN_SUPER_ADMINS are fixed in code), or their own access.

import {
  BUILT_IN_SUPER_ADMINS,
  type Role,
  type Viewer,
  forgetStaff,
  isEmail,
  json,
  managesTeam,
  normalizeEmail,
  sessionViewer,
} from './_auth';
import { db } from './_db';
import { notificationEmail, sendEmail, welcomeEmail } from './_email';
import { ROLE_LABELS } from '../src/lib/roles';
import { currentApp, forApp } from './_app';
import { PRIME_CODING_SQL } from './_classlogs';

export const config = { runtime: 'edge' };

/** Roles a super admin or HQ member may give. */
const ASSIGNABLE: Role[] = ['hq', 'campus', 'trainer'];

async function campuses() {
  const rows = await db()`
    select campus_id as id, campus as name, count(*)::int as students
    from students where on_platform and campus_id is not null
    group by campus_id, campus order by campus`;
  return rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    students: Number(row.students),
  }));
}

/** Why this person cannot be changed by the viewer, or null when they can. */
async function lockedReason(viewer: Viewer, email: string): Promise<string | null> {
  if (email === normalizeEmail(viewer.user)) return 'You cannot change your own access.';
  if (BUILT_IN_SUPER_ADMINS.includes(email)) return 'Super admins cannot be changed here.';
  const [row] = await db()`select role from staff where email = ${email}`;
  if (row?.role === 'super_admin') return 'Super admins cannot be changed here.';
  return null;
}

async function list(viewer: Viewer): Promise<Response> {
  const rows = await db()`
    select email, name, role, campus_ids, added_by, picture, designation, mobile, lms_faculty_ids,
           (extract(epoch from added_at) * 1000)::float8 as added_at,
           (extract(epoch from last_login_at) * 1000)::float8 as last_login_at
    from staff where active
    order by case role when 'super_admin' then 0 when 'hq' then 1 when 'campus' then 2 else 3 end,
             email`;
  // When each person last used Vertex (any page, web or app), not just when they last signed
  // in: a session lasts days, so the sign-in date alone makes active people look idle. Empty
  // until migration 034 creates the table.
  const seen = new Map<string, number>();
  try {
    const recent = await db()`
      select email, (extract(epoch from max(last_seen)) * 1000)::float8 as last_seen
      from staff_activity_days group by email`;
    for (const row of recent) seen.set(String(row.email), Number(row.last_seen));
  } catch {
    // No activity table yet: fall back to the sign-in time.
  }
  const me = normalizeEmail(viewer.user);
  const members = rows.map((row) => {
    const email = String(row.email);
    const superAdmin = row.role === 'super_admin' || BUILT_IN_SUPER_ADMINS.includes(email);
    return {
      email,
      name: row.name ? String(row.name) : null,
      picture: row.picture ? String(row.picture) : null,
      designation: row.designation ? String(row.designation) : null,
      mobile: row.mobile ? String(row.mobile) : null,
      role: superAdmin ? 'super_admin' : row.role,
      campusIds: (row.campus_ids as number[]) ?? [],
      facultyIds: ((row.lms_faculty_ids as number[] | null) ?? []).map(Number),
      addedBy: row.added_by ? String(row.added_by) : null,
      addedAt: row.added_at,
      lastLoginAt: row.last_login_at,
      lastActiveAt: Math.max(seen.get(email) ?? 0, Number(row.last_login_at) || 0) || null,
      editable: !superAdmin && email !== me,
    };
  });
  // Built-in super admins appear even before they have a row.
  for (const email of BUILT_IN_SUPER_ADMINS) {
    if (!members.some((member) => member.email === email)) {
      members.unshift({
        email,
        name: null,
        picture: null,
        designation: null,
        mobile: null,
        role: 'super_admin',
        campusIds: [],
        facultyIds: [],
        addedBy: 'built-in',
        addedAt: null,
        lastLoginAt: null,
        lastActiveAt: seen.get(email) ?? null,
        editable: false,
      });
    }
  }
  return json(200, { members, campuses: await campuses(), assignable: ASSIGNABLE, me });
}

/**
 * LMS faculty who taught PRIME coding classes since last July (att_sessions), with where and
 * how many, so a trainer can be linked to their LMS account(s) on the Team page.
 */
async function faculty(): Promise<Response> {
  const rows = await db().query(
    `select faculty_id as id, min(faculty) as name, array_agg(distinct campus_id) as campus_ids,
            count(*)::int as classes, max(lecture_date)::text as last_class
     from att_sessions
     where faculty_id is not null and campus_id is not null and ${PRIME_CODING_SQL}
       and lecture_date >= make_date(extract(year from current_date - interval '6 months')::int, 7, 1)
     group by faculty_id order by min(faculty)`
  );
  const linked = await db()`
    select email, name, lms_faculty_ids from staff where active and role = 'trainer'`;
  const owner = new Map<number, string>();
  for (const row of linked) {
    for (const id of (row.lms_faculty_ids as number[]) ?? []) {
      owner.set(Number(id), String(row.name ?? row.email));
    }
  }
  return json(200, {
    faculty: rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name ?? ''),
      campusIds: ((row.campus_ids as number[]) ?? []).map(Number),
      classes: Number(row.classes),
      lastClass: row.last_class ? String(row.last_class) : null,
      linkedTo: owner.get(Number(row.id)) ?? null,
    })),
  });
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Login Activity (api/_activity.ts): every sign-in and sign-out in the range and each day
 * someone used Vertex. `available` is false until migration 034 has been applied.
 */
async function activity(url: URL): Promise<Response> {
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const to = DAY.test(url.searchParams.get('to') ?? '') ? url.searchParams.get('to')! : today;
  let from = DAY.test(url.searchParams.get('from') ?? '')
    ? url.searchParams.get('from')!
    : new Date(Date.parse(to) - 29 * 86_400_000).toISOString().slice(0, 10);
  // At most a year at a time.
  if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000) {
    from = new Date(Date.parse(to) - 366 * 86_400_000).toISOString().slice(0, 10);
  }
  try {
    const [events, days] = await Promise.all([
      db()`
        select email, kind, method, client, device,
               (extract(epoch from at) * 1000)::float8 as at
        from staff_events
        where (at at time zone 'Asia/Kolkata')::date between ${from}::date and ${to}::date
        order by at desc limit 5000`,
      db()`
        select email, day::text as day, active_minutes, pages, client,
               (extract(epoch from first_seen) * 1000)::float8 as first_seen,
               (extract(epoch from last_seen) * 1000)::float8 as last_seen
        from staff_activity_days
        where day between ${from}::date and ${to}::date
        order by day desc`,
    ]);
    // When tracking started, so the page can say there is no record before it.
    const [since] = await db()`
      select (extract(epoch from least((select min(at) from staff_events),
                   (select min(first_seen) from staff_activity_days))) * 1000)::float8 as at`;
    return json(200, {
      available: true,
      from,
      to,
      since: since?.at ? Number(since.at) : null,
      events: events.map((row) => ({
        email: String(row.email),
        kind: row.kind as 'login' | 'logout',
        method: row.method ? String(row.method) : null,
        client: row.client ? String(row.client) : null,
        device: row.device ? String(row.device) : null,
        at: Number(row.at),
      })),
      days: days.map((row) => ({
        email: String(row.email),
        day: String(row.day),
        minutes: Number(row.active_minutes),
        pages: (row.pages ?? {}) as Record<string, number>,
        client: row.client ? String(row.client) : null,
        firstSeen: Number(row.first_seen),
        lastSeen: Number(row.last_seen),
      })),
    });
  } catch (error) {
    // The tables do not exist yet (migration 034 not applied).
    if (/staff_events|staff_activity_days/.test(String(error))) {
      return json(200, { available: false, from, to, since: null, events: [], days: [] });
    }
    throw error;
  }
}

async function save(viewer: Viewer, body: Record<string, unknown>): Promise<Response> {
  const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
  if (!isEmail(email)) return json(400, { error: 'Enter a valid email address.' });
  const role = body.role as Role;
  if (!ASSIGNABLE.includes(role)) {
    return json(400, { error: 'Choose HQ, Campus team or Trainer access.' });
  }
  const name =
    typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : null;

  const designation =
    typeof body.designation === 'string' && body.designation.trim()
      ? body.designation.trim().slice(0, 80)
      : null;
  const mobile =
    typeof body.mobile === 'string' && body.mobile.trim() ? body.mobile.trim().slice(0, 20) : null;
  if (mobile && !/^\+?[\d\s-]{10,16}$/.test(mobile)) {
    return json(400, { error: 'Enter a valid mobile number.' });
  }

  const locked = await lockedReason(viewer, email);
  if (locked) return json(403, { error: locked });

  let campusIds: number[] = [];
  if (role === 'campus' || role === 'trainer') {
    const wanted = Array.isArray(body.campusIds) ? body.campusIds.map(Number) : [];
    const known = new Set((await campuses()).map((campus) => campus.id));
    campusIds = [...new Set(wanted)].filter((id) => known.has(id));
    if (!campusIds.length) return json(400, { error: 'Choose at least one campus.' });
  }
  // A trainer's LMS faculty account(s), so their LMS classes show up for them to log.
  const facultyIds =
    role === 'trainer' && Array.isArray(body.facultyIds)
      ? [...new Set(body.facultyIds.map(Number))]
          .filter((id) => Number.isInteger(id) && id > 0)
          .slice(0, 5)
      : [];

  // Someone new (or coming back after removal) gets the welcome email.
  const [before] = await db()`select active from staff where email = ${email}`;
  const isNew = !before?.active;

  await db()`
    insert into staff (email, name, role, campus_ids, added_by, active, designation, mobile,
                       lms_faculty_ids)
    values (${email}, ${name}, ${role}, ${campusIds}::int[], ${normalizeEmail(viewer.user)}, true,
            ${designation}, ${mobile}, ${facultyIds}::int[])
    on conflict (email) do update set
      name = coalesce(excluded.name, staff.name),
      designation = coalesce(excluded.designation, staff.designation),
      mobile = coalesce(excluded.mobile, staff.mobile),
      role = excluded.role,
      campus_ids = excluded.campus_ids,
      lms_faculty_ids = excluded.lms_faculty_ids,
      active = true,
      added_by = case when staff.active then staff.added_by else excluded.added_by end,
      updated_at = now()`;
  forgetStaff(email);

  let welcomed = false;
  if (isNew) {
    const names = new Map((await campuses()).map((campus) => [campus.id, campus.name]));
    const [row] = await db()`select name from staff where email = ${email}`;
    const details = {
      name: (row?.name as string | null) ?? name,
      email,
      roleLabel: ROLE_LABELS[role],
      campuses: campusIds.map((id) => names.get(id) ?? `Campus ${id}`),
      addedBy: viewer.name ?? normalizeEmail(viewer.user),
    };
    await sendEmail({
      to: email,
      // Converge's own welcome (its branding and address); Vertex's is about Vertex, and a
      // trainer's about logging their classes.
      ...(currentApp() === 'converge'
        ? convergeWelcome(details)
        : role === 'trainer'
          ? trainerWelcome(details)
          : welcomeEmail(details)),
    })
      .then(() => (welcomed = true))
      .catch((error) => console.error('[team] welcome email', error));
  }
  return json(200, { ok: true, welcomed });
}

async function remove(viewer: Viewer, body: Record<string, unknown>): Promise<Response> {
  const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
  if (!isEmail(email)) return json(400, { error: 'Enter a valid email address.' });
  const locked = await lockedReason(viewer, email);
  if (locked) return json(403, { error: locked });

  await db()`update staff set active = false, updated_at = now() where email = ${email}`;
  await db()`delete from login_codes where email = ${email}`;
  forgetStaff(email);
  return json(200, { ok: true });
}

async function handler(request: Request): Promise<Response> {
  if (!process.env.DATABASE_URL) return json(404, { error: 'No database configured' });
  const viewer = await sessionViewer(request);
  if (!viewer) return json(401, { error: 'Login required' });
  if (!managesTeam(viewer))
    return json(403, { error: 'Only super admins and HQ manage the team.' });

  try {
    if (request.method === 'GET') {
      const url = new URL(request.url);
      if (url.searchParams.get('view') === 'activity') return await activity(url);
      if (url.searchParams.get('view') === 'faculty') return await faculty();
      return await list(viewer);
    }
    if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (body.action === 'save') return await save(viewer, body);
    if (body.action === 'remove') return await remove(viewer, body);
    return json(400, { error: 'Unknown action' });
  } catch (error) {
    console.error('[team]', error);
    return json(503, { error: 'Could not update the team. Try again in a minute.' });
  }
}

/** Welcome for a trainer: what to do in Vertex and how to sign in. */
function trainerWelcome({
  name,
  email,
  campuses,
  addedBy,
}: {
  name?: string | null;
  email: string;
  campuses: string[];
  addedBy?: string | null;
}) {
  const first = name?.trim().split(/\s+/)[0];
  return notificationEmail({
    title: 'Log your PRIME classes in Vertex',
    body: `${first ? `Hi ${first},` : 'Hi there,'}\n\n${addedBy ? `${addedBy} added you` : 'You have been added'} as a PRIME trainer in Sunstone PRIME Vertex, for ${campuses.join(', ')}.\n\nAfter each class, open My Classes and log it: the syllabus topic you taught, the questions solved and anything worth noting. Your classes from the LMS time table are listed for you; a class that is not on the LMS can be added too. Your campus team approves each log.\n\nSign in with ${email}: continue with Google, or enter the email and you will get a 6-digit code. No password needed.`,
    link: '/delivery',
    level: 'info',
    sender: addedBy ?? null,
  });
}

/** Welcome to Converge: who added them, what they can see, and where to sign in. */
function convergeWelcome({
  name,
  roleLabel,
  campuses,
  addedBy,
}: {
  name?: string | null;
  roleLabel: string;
  campuses: string[];
  addedBy?: string | null;
}) {
  const first = name?.trim().split(/\s+/)[0];
  const scope = campuses.length ? campuses.join(', ') : 'every campus';
  return notificationEmail({
    title: 'Welcome to Converge',
    body: `${first ? `Hi ${first},` : 'Hi there,'}\n\n${addedBy ? `${addedBy} gave you` : 'You now have'} access to Converge, where every Sunstone PRIME BBA and MBA student's PRIME domain and communication and aptitude tests, AMCAT, internal exams, attendance and Super 100 come together in one place.\n\nYour access: ${roleLabel}, ${scope}.\n\nSign in with this email address: you will get a 6-digit code by email, no password needed.`,
    link: '/login',
    level: 'info',
    sender: addedBy ?? null,
  });
}

export default forApp(handler);
