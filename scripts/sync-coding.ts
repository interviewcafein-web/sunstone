// Nightly refresh of every student's coding numbers (the students table's one-line summary per
// platform: solved, rating, last active, weekly activity), saved to platform_stats. Runs on
// GitHub Actions after the LMS sync, calling the platforms directly, so staff pages only read
// the saved numbers instead of each browser re-checking every username through Vercel.
//
//   npm run db:sync-coding                 (DATABASE_URL from .env.local)
//   npm run db:sync-coding -- --limit 20   (a few usernames, to try it)
//   npm run db:sync-coding -- --activity-only   (only the Home feed's activity: LeetCode
//                                                problems and GitHub, numbers left as they are)
//   npm run db:sync-coding -- --each 3     (a few from each platform)
//
// Each platform is paced as the website paces it (src/lib/coding-profiles/summaries.ts). A
// username a platform reports as not found keeps no new numbers; one that fails for another
// reason (slow, rate limited) keeps its last saved numbers.
//
// It also records what changed since the last run in coding_activity (db/migrations/
// 031_student_activity.sql), for the student timeline (api/timeline.ts): more problems solved
// or contributions, a new contest rating, the problems a LeetCode user newly got accepted, and,
// with a GITHUB_TOKEN, each GitHub user's repositories, recent commits and deployments
// (scripts/_github-activity.ts). Until that table exists this part is skipped.

import { neon } from '@neondatabase/serverless';

import { githubActivity } from './_github-activity';

import { fetchDirectly, postJson, request } from '../src/lib/coding-profiles/adapters';
import { PLATFORM_IDS } from '../src/lib/coding-profiles/platforms';
import { fetchPlatformSummary, type PlatformSummary } from '../src/lib/coding-profiles/summaries';
import { ProfileError, type PlatformId } from '../src/lib/coding-profiles/types';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (add it to .env.local).');
const sql = neon(url);
fetchDirectly();

const limitAt = process.argv.indexOf('--limit');
const limit = limitAt > 0 ? Number(process.argv[limitAt + 1]) : Infinity;
const eachAt = process.argv.indexOf('--each');
const each = eachAt > 0 ? Number(process.argv[eachAt + 1]) : Infinity;

// Every username on a student still on the platform, once (several students can share one).
const rows = await sql.query(
  `select distinct p.platform, p.handle from students s
   cross join lateral (values ${PLATFORM_IDS.map((id) => `('${id}', s.${id})`).join(', ')}) as p(platform, handle)
   where s.on_platform and p.handle is not null and p.handle <> ''
     and not (p.platform = any(s.invalid_handles))
   order by p.platform, p.handle`
);
const taken = new Map<string, number>();
const targets = rows
  .map((row) => ({ platform: row.platform as PlatformId, handle: String(row.handle) }))
  .filter((target) => {
    taken.set(target.platform, (taken.get(target.platform) ?? 0) + 1);
    return taken.get(target.platform)! <= each;
  })
  .slice(0, limit);

// --- The timeline: what changed since the last run -------------------------------------------

/** The numbers saved last time, to compare with. */
const previous = new Map<string, PlatformSummary>(
  (
    await sql.query(
      `select platform, handle, summary from platform_stats where summary is not null`
    )
  ).map((row) => [`${row.platform}:${row.handle}`, row.summary as PlatformSummary])
);

interface ActivityRow {
  platform: PlatformId;
  handle: string;
  kind: 'progress' | 'rating' | 'solved' | 'repo' | 'commit' | 'deploy';
  ref: string;
  at: string;
  title?: string;
  url?: string;
  value_before?: number;
  value_after?: number;
  detail?: Record<string, unknown>;
}

/** Whether coding_activity exists (false until the migration is applied). */
let recording = true;
/** Usernames that already have problems or repos recorded, so their history is not refetched. */
const recordedBefore = new Set<string>();
try {
  for (const row of await sql.query(
    `select distinct platform, handle from coding_activity where kind in ('solved', 'repo')`
  )) {
    recordedBefore.add(`${row.platform}:${row.handle}`);
  }
} catch (error: any) {
  if (error?.code !== '42P01') throw error;
  recording = false;
  console.log('coding_activity does not exist yet: changes are not recorded this run.');
}

let activity: ActivityRow[] = [];
let recordedCount = 0;
async function flushActivity() {
  if (!recording || !activity.length) return;
  // One row per key: LeetCode lists a problem once per accepted submission, and Postgres
  // refuses to update the same row twice in one statement. The earliest time is kept.
  const byKey = new Map<string, ActivityRow>();
  for (const row of activity) {
    const key = `${row.platform}|${row.handle}|${row.kind}|${row.ref}`;
    const seen = byKey.get(key);
    if (!seen || (row.kind === 'solved' && row.at < seen.at)) byKey.set(key, row);
    else if (row.kind !== 'solved') byKey.set(key, row);
  }
  const batch = [...byKey.values()];
  activity = [];
  await sql.query(
    `insert into coding_activity (platform, handle, kind, ref, at, title, url, value_before,
       value_after, detail)
     select x.platform, x.handle, x.kind, x.ref, x.at, x.title, x.url, x.value_before,
       x.value_after, x.detail
     from jsonb_to_recordset($1::jsonb) as x(platform text, handle text, kind text, ref text,
       at timestamptz, title text, url text, value_before numeric, value_after numeric,
       detail jsonb)
     on conflict (platform, handle, kind, ref) do update set
       value_after = excluded.value_after, at = excluded.at, title = excluded.title,
       detail = excluded.detail
     where coding_activity.kind in ('progress', 'rating', 'repo', 'deploy')`,
    [JSON.stringify(batch)]
  );
  recordedCount += batch.length;
}

const ratingOf = (summary?: PlatformSummary) => {
  const match = summary?.detail?.match(/^Rating (\d+)/);
  return match ? Number(match[1]) : null;
};

/** Usernames to look up recent problems or repos for, after the numbers are saved. */
const extras: { platform: PlatformId; handle: string }[] = [];

/** Compares a new summary with the last saved one and notes what changed. */
function noteChanges(platform: PlatformId, handle: string, summary: PlatformSummary) {
  if (!recording) return;
  const key = `${platform}:${handle}`;
  const old = previous.get(key);
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  if (old && summary.value > old.value) {
    activity.push({
      platform,
      handle,
      kind: 'progress',
      ref: today,
      at: now,
      value_before: old.value,
      value_after: summary.value,
    });
  }
  const [before, after] = [ratingOf(old), ratingOf(summary)];
  if (before !== null && after !== null && before !== after) {
    activity.push({
      platform,
      handle,
      kind: 'rating',
      ref: today,
      at: now,
      value_before: before,
      value_after: after,
    });
  }
  // Problems (LeetCode) or repos (GitHub): when something changed, or never looked up before.
  const changed = !old || summary.value > old.value;
  if (platform === 'leetcode' && (changed || !recordedBefore.has(key))) {
    extras.push({ platform, handle });
  }
}

const LEETCODE_RECENT = `query recent($u: String!) {
  recentAcSubmissionList(username: $u, limit: 20) { title titleSlug timestamp lang }
}`;

/** LeetCode's last 20 accepted problems. */
async function leetcodeSolved(handle: string): Promise<ActivityRow[]> {
  const payload = await request('https://leetcode.com/graphql', {
    init: postJson({ query: LEETCODE_RECENT, variables: { u: handle } }),
  });
  const list: any[] = payload?.data?.recentAcSubmissionList ?? [];
  return list
    .filter((item) => item?.titleSlug && Number(item.timestamp) > 0)
    .map((item) => ({
      platform: 'leetcode' as const,
      handle,
      kind: 'solved' as const,
      ref: String(item.titleSlug),
      at: new Date(Number(item.timestamp) * 1000).toISOString(),
      title: String(item.title ?? item.titleSlug),
      url: `https://leetcode.com/problems/${item.titleSlug}/`,
      detail: item.lang ? { language: String(item.lang) } : undefined,
    }));
}

const started = Date.now();
const tally = new Map<string, { saved: number; notFound: number; failed: number }>();
const count = (platform: string, key: 'saved' | 'notFound' | 'failed') => {
  const entry = tally.get(platform) ?? { saved: 0, notFound: 0, failed: 0 };
  entry[key] += 1;
  tally.set(platform, entry);
};

/** Saved in batches, as the website saves them (api/cache.ts). */
let pending: { platform: PlatformId; handle: string; summary: PlatformSummary }[] = [];
async function flush() {
  if (!pending.length) return;
  const batch = pending;
  pending = [];
  await sql.query(
    `insert into platform_stats (platform, handle, summary, summary_at)
     select x.platform, x.handle, x.summary, now()
     from jsonb_to_recordset($1::jsonb) as x(platform text, handle text, summary jsonb)
     on conflict (platform, handle)
     do update set summary = excluded.summary, summary_at = excluded.summary_at`,
    [JSON.stringify(batch)]
  );
}

/** A rate limit or a slow answer clears up; try those twice more, waiting longer each time. */
async function summaryOf(platform: PlatformId, handle: string): Promise<PlatformSummary> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchPlatformSummary(platform, handle);
    } catch (error) {
      const passing =
        error instanceof ProfileError &&
        (error.kind === 'rate_limited' || error.kind === 'network');
      if (!passing || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
    }
  }
}

const activityOnly = process.argv.includes('--activity-only');
if (activityOnly) {
  // Every LeetCode user's recent problems; GitHub follows below for everyone anyway.
  for (const target of targets) if (target.platform === 'leetcode') extras.push(target);
}
console.log(
  activityOnly
    ? 'Activity only: numbers are left as they are.'
    : `Refreshing ${targets.length} usernames…`
);
await Promise.all(
  (activityOnly ? [] : targets).map(async ({ platform, handle }) => {
    try {
      const summary = await summaryOf(platform, handle);
      noteChanges(platform, handle, summary);
      pending.push({ platform, handle, summary });
      count(platform, 'saved');
      if (pending.length >= 100) await flush();
      if (activity.length >= 200) await flushActivity();
    } catch (error) {
      count(
        platform,
        error instanceof ProfileError && error.kind === 'not_found' ? 'notFound' : 'failed'
      );
    }
  })
);
await flush();

// Recent problems and repos, a few at a time (one call each), then everything recorded.
if (recording && extras.length) {
  console.log(`Looking up recent problems for ${extras.length} LeetCode usernames…`);
  const queue = [...extras];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          activity.push(...(await leetcodeSolved(next.handle)));
          if (activity.length >= 200) await flushActivity();
        } catch {
          // A slow or failed lookup only means fewer items on the timeline today.
        }
      }
    })
  );
}
await flushActivity();

// GitHub: every user's repositories, recent commits and deployments, 20 users a call.
const githubToken = process.env.GITHUB_TOKEN;
if (recording && githubToken) {
  const handles = [
    ...new Set(targets.filter((target) => target.platform === 'github').map((t) => t.handle)),
  ];
  console.log(`Looking up GitHub activity for ${handles.length} usernames…`);
  const result = await githubActivity(handles, githubToken, async (rows) => {
    activity.push(...rows);
    if (activity.length >= 200) await flushActivity();
  });
  await flushActivity();
  console.log(
    `  GitHub: ${result.users} users, ${result.rows} items${result.limited ? ' (stopped at the rate limit)' : ''}.`
  );
}
if (recording) console.log(`Recorded ${recordedCount} timeline items.`);

let saved = 0;
for (const [platform, entry] of [...tally].sort()) {
  saved += entry.saved;
  console.log(
    `  ${platform.padEnd(14)} ${entry.saved} saved, ${entry.notFound} not found, ${entry.failed} failed`
  );
}
console.log(
  `Saved ${saved} of ${targets.length} in ${Math.round((Date.now() - started) / 60000)} min.`
);
// Nothing at all saved means something is wrong with the job, not with a few usernames.
if (!activityOnly && targets.length && saved === 0) process.exit(1);
