// GET /api/student?s={username}: one student, for the profile and coding-card pages.
// The full list (/api/students) needs a login; a student's own share link does not, so it
// gets exactly one row and nothing about anyone else. Old profile addresses (from before
// usernames) still resolve; the response carries the current one in `slug`.
//
// Signed-in staff who may see the student's campus also get LMS standing (debarred,
// inactive) and students who have not linked any coding profile yet; nobody else does.
//
// POST /api/student { slug, platforms, verified }: staff mark a student's coding profiles as
// checked (verified: true) or take the check back. Campus staff: their campuses; HQ: every
// campus (api/_roster.ts checkProfiles).

import type { PlatformId } from '../src/lib/coding-profiles/types';
import type { Student } from '../src/lib/students/types';
import { json, sessionViewer } from './_auth';
import { checkProfiles, findStudent, hasDatabase } from './_roster';
import { sheetStudents } from './students';
import { forApp } from './_app';

export const config = { runtime: 'edge' };

async function handler(request: Request): Promise<Response> {
  if (request.method === 'POST') return check(request);
  const slug = new URL(request.url).searchParams.get('s') ?? '';
  const viewer = await sessionViewer(request);

  let student: Student | null | undefined;
  if (hasDatabase()) {
    try {
      student = slug ? await findStudent(slug, viewer) : null;
    } catch (error) {
      console.error('[student]', error);
      return new Response(JSON.stringify({ error: 'Could not load the profile.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
  } else {
    const students = await sheetStudents();
    if (students instanceof Response) return students;
    student = students.find((candidate) => candidate.slug === slug);
  }

  return new Response(JSON.stringify(student ? { student } : { error: 'Student not found' }), {
    status: student ? 200 : 404,
    headers: {
      'Content-Type': 'application/json',
      // Staff and public answers differ for the same URL, so with the database (a fast
      // lookup) nothing is cached at the CDN. The sheet fallback is slow to read, so its
      // answers, which are the same for everyone, are cached for a minute.
      'Cache-Control': hasDatabase()
        ? 'no-store'
        : 'public, max-age=0, s-maxage=60, stale-while-revalidate=120',
    },
  });
}

/** Staff mark a student's coding profiles as checked, or take the check back. */
async function check(request: Request): Promise<Response> {
  const viewer = await sessionViewer(request);
  if (!viewer) return json(401, { error: 'Login required' });
  if (!hasDatabase()) return json(503, { error: 'Profile checks need the database' });
  const body = (await request.json().catch(() => null)) as {
    slug?: unknown;
    platforms?: unknown;
    verified?: unknown;
  } | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  const platforms = Array.isArray(body?.platforms)
    ? (body.platforms.filter((item) => typeof item === 'string') as PlatformId[])
    : [];
  if (!slug || !platforms.length || typeof body?.verified !== 'boolean') {
    return json(400, { error: 'Choose the student, the profiles and verified true or false' });
  }
  try {
    const result = await checkProfiles(viewer, slug, platforms, body.verified);
    return 'error' in result ? json(result.status, { error: result.error }) : json(200, result);
  } catch (error) {
    console.error('[student check]', error);
    return json(503, { error: 'The check could not be saved. Try again shortly.' });
  }
}

export default forApp(handler);
