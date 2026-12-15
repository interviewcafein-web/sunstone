// Records staff sign-ins, sign-outs and daily use for the Team page's Login Activity
// (db/migrations/034_staff_activity.sql). Recording never gets in the way: if the tables are
// missing (migration not applied yet) or the database is busy, the request carries on.

import { db } from './_db';
import { normalizeEmail } from './_auth';

export type Client = 'web' | 'app';

/** "Chrome on Windows", "Vertex app on Android": enough to tell devices apart. */
export function deviceOf(request: Request): string | null {
  const agent = request.headers.get('user-agent') ?? '';
  if (!agent) return null;
  const os = /Android/i.test(agent)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(agent)
      ? 'iPhone'
      : /Windows/i.test(agent)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(agent)
          ? 'Mac'
          : /CrOS/i.test(agent)
            ? 'Chromebook'
            : /Linux/i.test(agent)
              ? 'Linux'
              : null;
  const browser = /Expo|okhttp|CFNetwork|Darwin/i.test(agent)
    ? 'Vertex app'
    : /Edg\//.test(agent)
      ? 'Edge'
      : /OPR\/|Opera/.test(agent)
        ? 'Opera'
        : /Firefox\//.test(agent)
          ? 'Firefox'
          : /Chrome\//.test(agent)
            ? 'Chrome'
            : /Safari\//.test(agent)
              ? 'Safari'
              : null;
  return [browser, os].filter(Boolean).join(' on ') || agent.slice(0, 60);
}

/** The app sends its session as a Bearer token; the website as a cookie. */
export const clientOf = (request: Request): Client =>
  /^Bearer\s/i.test(request.headers.get('authorization') ?? '') ? 'app' : 'web';

/** A sign-in or sign-out. */
export async function recordEvent(
  request: Request,
  email: string,
  kind: 'login' | 'logout',
  method: string | null,
  client: Client = clientOf(request)
) {
  if (!email.includes('@')) return;
  await db()`
    insert into staff_events (email, kind, method, client, device)
    values (${normalizeEmail(email)}, ${kind}, ${method}, ${client}, ${deviceOf(request)})`.catch(
    () => undefined
  );
}

/** A section of the site, from a path: "/campuses", "/s" (a student), "/" (Home). */
export function sectionOf(path: unknown): string | null {
  if (typeof path !== 'string' || !path.startsWith('/')) return null;
  const first = path.split(/[?#]/)[0].split('/')[1] ?? '';
  if (!/^[a-z0-9-]{0,30}$/i.test(first)) return null;
  return `/${first.toLowerCase()}`;
}

/**
 * Someone is using Vertex now: counts towards today's row. Minutes since the last heartbeat
 * are added when it came within ten minutes (one spell of use), otherwise one minute starts a
 * new spell. `section` adds one visit to that section.
 */
export async function recordActive(email: string, client: Client, section: string | null) {
  if (!email.includes('@')) return;
  const address = normalizeEmail(email);
  const pages = section ? JSON.stringify({ [section]: 1 }) : '{}';
  await db()`
    insert into staff_activity_days (email, day, client, pages)
    values (${address}, (now() at time zone 'Asia/Kolkata')::date, ${client}, ${pages}::jsonb)
    on conflict (email, day) do update set
      last_seen = now(),
      active_minutes = staff_activity_days.active_minutes + case
        when now() - staff_activity_days.last_seen <= interval '10 minutes'
          then greatest(0, ceil(extract(epoch from now() - staff_activity_days.last_seen) / 60))::int
        else 1 end,
      client = case when staff_activity_days.client = excluded.client
        then excluded.client else 'both' end,
      pages = case when ${section}::text is null then staff_activity_days.pages
        else jsonb_set(staff_activity_days.pages, array[${section}::text],
          to_jsonb(coalesce((staff_activity_days.pages ->> ${section}::text)::int, 0) + 1)) end`.catch(
    () => undefined
  );
}
