// POST /api/logout -> clears the session cookie (the app simply forgets its token, then calls
// this so the sign-out is recorded for the Team page's Login Activity).

import { json, sessionCookie, sessionViewer } from './_auth';
import { recordEvent } from './_activity';
import { forApp } from './_app';

export const config = { runtime: 'edge' };

async function handler(request: Request): Promise<Response> {
  const viewer = await sessionViewer(request, { trainers: true });
  if (viewer) await recordEvent(request, viewer.user, 'logout', null);
  return json(200, { ok: true }, { 'Set-Cookie': sessionCookie(request, '', 0) });
}

export default forApp(handler);
