// GET /api/timeline: what students have been doing, newest first, as a feed for the Students
// page (and one student's page, with ?student=username). Signed-in staff only; campus staff get
// only their campuses' students.
//
// Everything is read from what the database already holds, so nothing calls out to the coding
// platforms here:
//   - each platform's activity in its last eight completed weeks (platform_stats.summary.weeks),
//   - problems solved, contests and certificates from profiles saved when staff opened them,
//   - PRIME Mock Tests one by one, and practice (assignments, tests, MCQs) one line per day,
//   - AMCAT sittings, job and internship offers, internal exams (one line per exam event),
//   - and, once db/migrations/031_student_activity.sql is applied, what the nightly coding sync
//     saw change (coding_activity): more problems solved, a new rating, new GitHub repos.
//
// Filters are the Students page's: campus, course, batch, q (name), placed, group; plus
// kind (coding, github, tests, amcat, offers, exams; comma separated) and the cursor `before`
// from the previous page's `next`; exclude (kinds to leave out, e.g. week). No contact details
// are read or sent.
//
// ?part=projects answers the Students page's GitHub totals per campus, program and batch.
// ?part=trending answers the Home page's right-hand column instead (TrendingResponse): problems
// and contests many students did, busy projects and new launches on GitHub, languages, the
// latest offers and top recruiters, campuses by coding activity, and the most active students.

import type {
  TimelineEvent,
  TimelineResponse,
  ProjectsResponse,
  TrendingResponse,
} from '../src/lib/students/timeline';
import { json, sessionViewer } from './_auth';
import { db } from './_db';
import { forApp } from './_app';
import { NOT_LEFT_OUT } from './_roster';

export const config = { runtime: 'edge' };

const PLATFORMS = ['leetcode', 'geeksforgeeks', 'hackerrank', 'codeforces', 'codechef', 'github'];
const CATEGORIES = ['coding', 'github', 'tests', 'amcat', 'offers', 'exams'];
const MOCK_TEST = `(t.category = 'amcat_mock' or t.name ~* '(^|[^a-z])mock')`;
/** LMS times are India time with no zone. */
const IST = (column: string) => `(${column} at time zone 'Asia/Kolkata')`;
const platformCategory = (column: string) =>
  `case when ${column} = 'github' then 'github' else 'coding' end`;

/** The students in scope ($1–$8), and their usable coding usernames with saved numbers. */
export const ROSTER = `
  roster as (
    select s.lms_user_id, s.username, s.name, s.campus, s.program, s.admission_year,
      s.leetcode, s.geeksforgeeks, s.hackerrank, s.codeforces, s.codechef, s.github,
      s.invalid_handles
    from students s
    where s.on_platform and ${NOT_LEFT_OUT('s.program')}
      and ($1::int[] is null or s.campus_id = any($1::int[]))
      and ($2::text is null or s.campus = $2)
      and ($3::text is null or s.program = $3)
      and ($4::text is null or s.admission_year::text = $4
        or ($4 = 'Not specified' and s.admission_year is null))
      and ($5::text is null or s.name ilike '%' || $5 || '%' escape '\\')
      and ($6::text is null or case $6
        when 'none' then not exists (select 1 from placements p
          where p.lms_user_id = s.lms_user_id and not p.withdrawn)
        when 'full-time' then exists (select 1 from placements p
          where p.lms_user_id = s.lms_user_id and not p.withdrawn and p.full_time)
        when 'internship' then exists (select 1 from placements p
            where p.lms_user_id = s.lms_user_id and not p.withdrawn)
          and not exists (select 1 from placements p
            where p.lms_user_id = s.lms_user_id and not p.withdrawn and p.full_time)
        else exists (select 1 from placements p
          where p.lms_user_id = s.lms_user_id and not p.withdrawn) end)
      and ($7::text is null or case when $7 like 'coe:%'
        then exists (select 1 from student_tracks t
          where t.lms_user_id = s.lms_user_id and ($7 = 'coe:' or t.track = substr($7, 5)))
        else exists (select 1 from student_cohorts c
          where c.lms_user_id = s.lms_user_id and c.cohort = $7) end)
      and ($8::text is null or lower(s.username) = lower($8) or $8 = any(s.legacy_slugs))
  ),
  handles as (
    select r.lms_user_id, p.platform, p.handle from roster r
    cross join lateral (values ${PLATFORMS.map((id) => `('${id}', r.${id})`).join(', ')})
      as p(platform, handle)
    where p.handle is not null and p.handle <> '' and not (p.platform = any(r.invalid_handles))
  )`;

/** Every event source, with the same columns, filtered by kind and the cursor ($9–$12). */
export const EVENTS = `
  stats as (
    select h.lms_user_id, h.platform, h.handle, ps.summary, ps.summary_at, ps.profile,
      ps.profile_at
    from handles h join platform_stats ps on ps.platform = h.platform and ps.handle = h.handle
  ),
  weeks as (
    -- summary.weeks: the last N completed weeks (Monday–Sunday UTC) before summary_at.
    select st.*, w.n::int as n,
      date_trunc('week', st.summary_at at time zone 'UTC')
        - (jsonb_array_length(st.summary->'weeks') - w.i + 1) * interval '1 week' as week_start
    from stats st
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(st.summary->'weeks') = 'array' then st.summary->'weeks' else '[]' end
    ) with ordinality as w(n, i)
    where w.n ~ '^[0-9]+$' and w.n::int > 0
  ),
  events as (
    select 'w:' || lms_user_id || ':' || platform || ':' || to_char(week_start, 'YYYY-MM-DD') as id,
      (week_start + interval '1 week' - interval '1 second') at time zone 'UTC' as at,
      lms_user_id, ${platformCategory('platform')} as category, 'week' as kind, platform,
      null::text as title, null::text as url, n::numeric as value, n,
      jsonb_build_object('handle', handle, 'week', to_char(week_start, 'YYYY-MM-DD'),
        'total', summary->'value', 'rating', summary->'detail') as extra
    from weeks

    union all
    -- Problems solved, from profiles staff have opened (accepted submissions only), each
    -- problem once (its first accepted submission in the list).
    (select distinct on (st.lms_user_id, st.platform, lower(r.item->>'title'))
      's:' || st.lms_user_id || ':' || st.platform || ':' || (r.item->>'time') || ':' || r.i,
      to_timestamp((r.item->>'time')::bigint), st.lms_user_id, ${platformCategory('st.platform')},
      'solved', st.platform, r.item->>'title', r.item->>'url', null::numeric, 1,
      jsonb_strip_nulls(jsonb_build_object('handle', st.handle, 'language', r.item->>'language',
        'difficulty', r.item->>'difficulty'))
    from stats st cross join lateral jsonb_array_elements(
      case when jsonb_typeof(st.profile->'recent') = 'array' then st.profile->'recent' else '[]' end
    ) with ordinality as r(item, i)
    where r.item->>'time' ~ '^[0-9]+$'
      and (st.profile->>'recentKind' = 'solved' or r.item->>'status' is null
        or r.item->>'status' ~* '^(accepted|ok|solved|correct)')
      -- CodeChef dates it cannot read come back as the moment the profile was fetched.
      and not (st.platform = 'codechef'
        and abs(extract(epoch from st.profile_at) - (r.item->>'time')::bigint) < 300)
    order by st.lms_user_id, st.platform, lower(r.item->>'title'), (r.item->>'time')::bigint)

    union all
    select 'c:' || st.lms_user_id || ':' || st.platform || ':' || (h->>'time'),
      to_timestamp((h->>'time')::bigint), st.lms_user_id, ${platformCategory('st.platform')},
      'contest', st.platform, h->>'title', null, (h->>'rating')::numeric, 1,
      jsonb_strip_nulls(jsonb_build_object('handle', st.handle, 'rank', h->'rank'))
    from stats st cross join lateral jsonb_array_elements(
      case when jsonb_typeof(st.profile->'rating'->'history') = 'array'
        then st.profile->'rating'->'history' else '[]' end
    ) h
    where h->>'time' ~ '^[0-9]+$' and h->>'rating' ~ '^-?[0-9.]+$'

    union all
    select 'x:' || st.lms_user_id || ':' || st.platform || ':' || md5(c->>'name'),
      to_timestamp((c->>'completedAt')::bigint), st.lms_user_id, ${platformCategory('st.platform')},
      'certificate', st.platform, c->>'name', c->>'url', null, 1,
      jsonb_strip_nulls(jsonb_build_object('handle', st.handle, 'type', c->>'kind'))
    from stats st cross join lateral jsonb_array_elements(
      case when jsonb_typeof(st.profile->'certificates') = 'array'
        then st.profile->'certificates' else '[]' end
    ) c
    where c->>'completedAt' ~ '^[0-9]+$'

    union all
    -- PRIME Mock Tests, one by one.
    select 't:' || r.test_id || ':' || r.lms_user_id, ${IST('r.submitted_at')}, r.lms_user_id,
      'tests', 'mock', null, t.name, null,
      round((case when r.graded is false and coalesce(r.marks, 0) = 0 then null
        else 100 * r.marks / nullif(coalesce(r.max_marks, t.max_marks), 0) end)), 1,
      jsonb_strip_nulls(jsonb_build_object(
        'marks', case when r.graded is false and coalesce(r.marks, 0) = 0 then null else r.marks end,
        'max', coalesce(r.max_marks, t.max_marks), 'attempts', r.attempts))
    from lms_test_results r
    join lms_tests t on t.id = r.test_id
    join roster ro on ro.lms_user_id = r.lms_user_id
    where r.submitted and r.submitted_at is not null and ${MOCK_TEST}

    union all
    -- Practice (topic assignments, practice tests, MCQs): one line per student per day.
    select 'p:' || r.lms_user_id || ':' || r.submitted_at::date, max(${IST('r.submitted_at')}),
      r.lms_user_id, 'tests', 'practice', null, null, null,
      round(avg((case when r.graded is false and coalesce(r.marks, 0) = 0 then null
        else 100 * r.marks / nullif(coalesce(r.max_marks, t.max_marks), 0) end))), count(*)::int,
      jsonb_build_object(
        'names', to_jsonb((array_agg(t.name order by r.submitted_at desc))[1:3]),
        'assignments', count(*) filter (where t.category = 'assignment'),
        'tests', count(*) filter (where t.category = 'test'),
        'mcqs', count(*) filter (where t.category = 'mcq'),
        'ungraded', count(*) filter (where r.graded is false and coalesce(r.marks, 0) = 0))
    from lms_test_results r
    join lms_tests t on t.id = r.test_id
    join roster ro on ro.lms_user_id = r.lms_user_id
    where r.submitted and r.submitted_at is not null and not ${MOCK_TEST}
    group by r.lms_user_id, r.submitted_at::date

    union all
    select 'a:' || a.id, ${IST('a.taken_at')}, a.lms_user_id, 'amcat', 'amcat', null,
      a.test_name, null,
      (select round(avg(100 * (x->>'score')::numeric / (x->>'total')::numeric))
        from jsonb_array_elements(a.sections) x
        where x->>'score' ~ '^[0-9.]+$' and x->>'total' ~ '^[0-9.]+$' and (x->>'total')::numeric > 0),
      1, jsonb_build_object('sections', a.sections, 'status', a.status)
    from amcat_sittings a join roster ro on ro.lms_user_id = a.lms_user_id
    where a.taken_at is not null

    union all
    select 'o:' || p.lms_user_id || ':' || p.opportunity_id,
      (p.selected_on + time '12:00') at time zone 'Asia/Kolkata', p.lms_user_id, 'offers',
      case when p.full_time then 'offer' else 'internship' end, null, p.company, null,
      p.total_lpa, 1,
      jsonb_strip_nulls(jsonb_build_object('designation', p.designation, 'stipend', p.stipend,
        'months', p.months, 'category', p.category, 'withdrawn', nullif(p.withdrawn, false)))
    from placements p join roster ro on ro.lms_user_id = p.lms_user_id
    where p.selected_on is not null

    union all
    -- Internal exams: one line per exam event (Midterm, End-term) with its subjects.
    select 'e:' || m.lms_user_id || ':' || coalesce(x.examination_id, -x.id),
      max(${IST('m.graded_at')}), m.lms_user_id, 'exams', 'exam', null,
      coalesce(min(e.title), min(x.title)), null,
      round(avg(100 * m.marks / nullif(x.max_marks, 0))), count(*)::int,
      jsonb_strip_nulls(jsonb_build_object('type', min(e.exam_type), 'semester', min(e.semester),
        'subjects', jsonb_agg(jsonb_build_object('subject', coalesce(x.subject, x.title),
          'pct', round(100 * m.marks / nullif(x.max_marks, 0))) order by x.subject)))
    from exm_marks m
    join exm_exams x on x.id = m.exam_id
    left join exm_examinations e on e.id = x.examination_id
    join roster ro on ro.lms_user_id = m.lms_user_id
    where m.graded_at is not null and m.marks is not null
      and coalesce(x.kind, 'other') not in ('mock_pi', 'mock_gd')
    group by m.lms_user_id, coalesce(x.examination_id, -x.id)
  )`;

/** What the nightly coding sync recorded (db/migrations/031_student_activity.sql). */
export const RECORDED = `
  recorded as (
    select 'r:' || h.lms_user_id || ':' || ca.platform || ':' || ca.kind || ':' || ca.ref as id,
      ca.at, h.lms_user_id, ${platformCategory('ca.platform')} as category, ca.kind,
      ca.platform, ca.title, ca.url, ca.value_after as value, 1 as n,
      jsonb_strip_nulls(coalesce(ca.detail, '{}') || jsonb_build_object('handle', ca.handle,
        'before', ca.value_before)) as extra
    from coding_activity ca
    join handles h on h.platform = ca.platform and h.handle = ca.handle
  )`;

/**
 * A student's photo ($alias is a roster row): their own photo on a coding platform (saved with
 * the profile, or by the nightly sync), else their GitHub photo, else null (the page draws an
 * illustrated face). Platform placeholder images are skipped.
 */
const PHOTO = (alias: string) => `(
  coalesce(
    (select z.photo from (
      select coalesce(nullif(ps.profile->>'avatar', ''), nullif(ps.summary->>'avatar', '')) as photo,
        array_position(array['leetcode', 'codeforces', 'geeksforgeeks', 'hackerrank', 'codechef'],
          ps.platform) as rank
      from handles ph join platform_stats ps on ps.platform = ph.platform and ps.handle = ph.handle
      where ph.lms_user_id = ${alias}.lms_user_id and ps.platform <> 'github'
    ) z
    where z.photo ~ '^https://'
      and z.photo !~* '(default_avatar|gravatar\\.jpg|no-?(title|avatar)|user_web|/default)'
    order by z.rank limit 1),
    (select 'https://avatars.githubusercontent.com/' || ph.handle || '?size=96' from handles ph
      where ph.lms_user_id = ${alias}.lms_user_id and ph.platform = 'github' limit 1)
  ))`;

const page = (source: string) => `
  select ev.*, ro.username, ro.name, ro.campus, ro.program, ro.admission_year,
    ${PHOTO('ro')} as photo
  from (
    select * from ${source}
    where ($9::text[] is null or category = any($9::text[]))
      and ($13::text[] is null or not (kind = any($13::text[])))
      and (at, id collate "C") < ($10::timestamptz, $11::text collate "C")
    order by at desc, id collate "C" desc
    limit $12
  ) ev
  join roster ro on ro.lms_user_id = ev.lms_user_id
  order by ev.at desc, ev.id collate "C" desc`;

/** Highlights: activity on each platform in the last completed week, and the last 7 days. */
const HIGHLIGHTS = (withRecorded: boolean) => `
  , last_week as (
    select * from weeks
    where week_start = date_trunc('week', now() at time zone 'UTC') - interval '1 week'
  )
  select 'platform' as part, platform as key, sum(n)::int as total,
    count(distinct lms_user_id)::int as students, null::text as username, null::text as name,
    null::text as campus, null::text as photo
  from last_week group by platform
  union all
  select * from (
    select 'student', null, sum(lw.n)::int, count(*)::int, ro.username, ro.name, ro.campus,
      ${PHOTO('ro')}
    from last_week lw join roster ro on ro.lms_user_id = lw.lms_user_id
    group by ro.lms_user_id, ro.username, ro.name, ro.campus
    order by 3 desc limit 10
  ) top
  union all
  select 'recent', category, sum(n)::int, count(distinct lms_user_id)::int, null, null, null,
    null
  from (
    select category, n, lms_user_id from events
    where at > now() - interval '7 days' and kind <> 'week'
    ${withRecorded ? `union all select category, n, lms_user_id from recorded where at > now() - interval '7 days'` : ''}
  ) recent
  group by category
  union all
  select 'week', to_char(date_trunc('week', now() at time zone 'UTC') - interval '1 week',
    'YYYY-MM-DD'), null, (select count(*)::int from roster), null, null, null, null`;

/** The Home page's trending column: each part a small ranked list, from the same sources. */
/** Exported for checks in scripts. */
export const TRENDING = (withRecorded: boolean) => `
  , pool as (
    select at, lms_user_id, kind, platform, title, url, value, n, extra from events
    where at > now() - interval '90 days' and kind <> 'week'
    ${withRecorded ? `union all select at, lms_user_id, kind, platform, title, url, value, n, extra from recorded where at > now() - interval '90 days'` : ''}
  ),
  last_week as (
    select * from weeks
    where week_start = date_trunc('week', now() at time zone 'UTC') - interval '1 week'
  )
  select * from (
    select 'problem' as part, p.title as key, p.platform as sub, count(distinct p.lms_user_id)::int as n,
      jsonb_build_object('url', max(p.url)) as data
    from pool p where p.kind = 'solved' and p.at > now() - interval '14 days' and p.title is not null
    group by p.title, p.platform order by 4 desc, 2 limit 6
  ) a
  union all select * from (
    select 'project', p.title, null, count(*)::int,
      jsonb_build_object('url', max(p.extra->>'repoUrl'), 'live', max(p.extra->>'live'),
        'language', max(p.extra->>'language'), 'slug', ro.username, 'photo', ${PHOTO('ro')}, 'name', ro.name,
        'campus', ro.campus)
    from pool p join roster ro on ro.lms_user_id = p.lms_user_id
    where p.kind = 'commit' and p.at > now() - interval '7 days'
    group by p.title, ro.lms_user_id, ro.username, ro.name, ro.campus order by 4 desc limit 5
  ) b
  union all select * from (
    select 'launch', p.title, p.extra->>'environment', 1,
      jsonb_build_object('url', p.url, 'at', p.at, 'slug', ro.username, 'photo', ${PHOTO('ro')}, 'name', ro.name,
        'campus', ro.campus)
    from pool p join roster ro on ro.lms_user_id = p.lms_user_id
    where p.kind = 'deploy' and p.at > now() - interval '30 days'
      and coalesce(p.extra->>'state', 'success') in ('success', 'active')
    order by p.at desc limit 5
  ) c
  union all select * from (
    select 'language', p.extra->>'language', null, count(distinct p.lms_user_id)::int, null::jsonb
    from pool p
    where p.kind in ('commit', 'repo', 'deploy') and p.at > now() - interval '30 days'
      and p.extra->>'language' is not null
    group by 2 order by 4 desc limit 8
  ) d
  union all select * from (
    select 'offer', p.title, p.kind, 1,
      jsonb_build_object('lpa', p.value, 'role', p.extra->>'designation', 'at', p.at,
        'slug', ro.username, 'photo', ${PHOTO('ro')}, 'name', ro.name, 'campus', ro.campus)
    from pool p join roster ro on ro.lms_user_id = p.lms_user_id
    where p.kind in ('offer', 'internship') and p.at > now() - interval '45 days'
      and p.at <= now() + interval '1 day' and p.extra->>'withdrawn' is null
    order by p.at desc limit 6
  ) e
  union all select * from (
    select 'recruiter', p.title, null, count(*)::int, null::jsonb
    from pool p where p.kind in ('offer', 'internship') and p.title is not null
      and p.extra->>'withdrawn' is null
    group by p.title order by 4 desc, 2 limit 5
  ) f
  union all select * from (
    select 'campus', ro.campus, null, sum(lw.n)::int,
      jsonb_build_object('active', count(distinct lw.lms_user_id),
        'students', (select count(*) from roster r2 where r2.campus = ro.campus))
    from last_week lw join roster ro on ro.lms_user_id = lw.lms_user_id
    group by ro.campus order by 4 desc limit 5
  ) g
  union all select * from (
    select 'contest', p.title, p.platform, count(distinct p.lms_user_id)::int, null::jsonb
    from pool p where p.kind = 'contest' and p.at > now() - interval '14 days' and p.title is not null
    group by p.title, p.platform order by 4 desc limit 4
  ) h
  union all select * from (
    select 'rising', ro.username, null, sum(lw.n)::int,
      jsonb_build_object('name', ro.name, 'campus', ro.campus, 'photo', ${PHOTO('ro')})
    from last_week lw join roster ro on ro.lms_user_id = lw.lms_user_id
    group by ro.lms_user_id, ro.username, ro.name, ro.campus order by 4 desc limit 5
  ) i`;

/**
 * GitHub work per campus, program and batch (the Students page's "Coding Across Campuses"):
 * repositories, live projects (a deployment, or a live link on the repo), and commits in the
 * last 30 days, from what the nightly sync recorded (coding_activity).
 */
/** Exported for checks in scripts. */
export const PROJECTS_SQL = `with ${ROSTER}, ${RECORDED},
     repos as (
       select r.lms_user_id, r.title as repo,
         bool_or(r.kind = 'deploy' or r.extra->>'live' is not null) as live
       from recorded r where r.kind in ('repo', 'deploy', 'commit') and r.title is not null
       group by r.lms_user_id, r.title
     ),
     commits as (
       select lms_user_id, count(*)::int as n from recorded
       where kind = 'commit' and at > now() - interval '30 days' group by lms_user_id
     )
     select ro.campus, ro.program, ro.admission_year,
       count(distinct rp.lms_user_id)::int as builders,
       count(rp.repo)::int as repos,
       count(rp.repo) filter (where rp.live)::int as live,
       coalesce((select sum(c.n) from commits c join roster r2 on r2.lms_user_id = c.lms_user_id
         where r2.campus = ro.campus and r2.program = ro.program
           and r2.admission_year is not distinct from ro.admission_year), 0)::int as commits,
       (select count(*) from commits c join roster r2 on r2.lms_user_id = c.lms_user_id
         where r2.campus = ro.campus and r2.program = ro.program
           and r2.admission_year is not distinct from ro.admission_year)::int as committers
     from repos rp join roster ro on ro.lms_user_id = rp.lms_user_id
     group by ro.campus, ro.program, ro.admission_year`;

async function projects(values: unknown[]): Promise<ProjectsResponse> {
  const sql = db();
  const recording = Boolean(
    (await sql.query(`select to_regclass('coding_activity') is not null as ok`))[0]?.ok
  );
  if (!recording) return { recording, groups: [] };
  const rows = await sql.query(PROJECTS_SQL, values);
  return {
    recording,
    groups: rows.map((row) => ({
      campus: String(row.campus),
      course: String(row.program),
      batch: row.admission_year ? String(row.admission_year) : 'Not specified',
      builders: row.builders,
      repos: row.repos,
      live: row.live,
      commits: row.commits,
      committers: row.committers,
    })),
  };
}

const studentOf = (data: Record<string, any>) => ({
  slug: String(data.slug),
  name: String(data.name),
  campus: String(data.campus),
  photo: data.photo ?? undefined,
});

async function trending(values: unknown[]): Promise<TrendingResponse> {
  const sql = db();
  const recording = Boolean(
    (await sql.query(`select to_regclass('coding_activity') is not null as ok`))[0]?.ok
  );
  const rows = await sql.query(
    `with ${ROSTER}, ${EVENTS}${recording ? `, ${RECORDED}` : ''} ${TRENDING(recording)}`,
    values
  );
  const part = (name: string) => rows.filter((row) => row.part === name);
  return {
    problems: part('problem').map((row) => ({
      title: row.key,
      platform: row.sub,
      url: row.data?.url ?? undefined,
      students: row.n,
    })),
    projects: part('project').map((row) => ({
      repo: row.key,
      commits: row.n,
      url: row.data.url ?? undefined,
      live: row.data.live ?? undefined,
      language: row.data.language ?? undefined,
      student: studentOf(row.data),
    })),
    launches: part('launch').map((row) => ({
      repo: row.key,
      url: row.data.url ?? undefined,
      at: new Date(row.data.at).toISOString(),
      environment: row.sub ?? undefined,
      student: studentOf(row.data),
    })),
    languages: part('language').map((row) => ({ name: row.key, students: row.n })),
    offers: part('offer').map((row) => ({
      company: row.key,
      at: new Date(row.data.at).toISOString(),
      lpa: row.data.lpa == null ? undefined : Number(row.data.lpa),
      role: row.data.role ?? undefined,
      internship: row.sub === 'internship',
      student: studentOf(row.data),
    })),
    recruiters: part('recruiter').map((row) => ({ company: row.key, offers: row.n })),
    campuses: part('campus').map((row) => ({
      campus: row.key,
      submissions: row.n,
      active: Number(row.data.active),
      students: Number(row.data.students),
    })),
    contests: part('contest').map((row) => ({
      title: row.key,
      platform: row.sub,
      students: row.n,
    })),
    rising: part('rising').map((row) => ({
      slug: row.key,
      name: row.data.name,
      campus: row.data.campus,
      photo: row.data.photo ?? undefined,
      total: row.n,
    })),
    recording,
  };
}

const text = (value: string | null) => (value && value.trim() ? value.trim() : null);

function toEvent(row: Record<string, any>): TimelineEvent {
  return {
    id: String(row.id),
    at: new Date(row.at).toISOString(),
    category: row.category,
    kind: row.kind,
    platform: row.platform ?? undefined,
    title: row.title ?? undefined,
    url: row.url ?? undefined,
    value: row.value == null ? undefined : Number(row.value),
    count: Number(row.n ?? 1),
    extra: row.extra ?? {},
    student: {
      slug: String(row.username),
      name: String(row.name),
      campus: String(row.campus),
      course: String(row.program),
      batch: row.admission_year ? String(row.admission_year) : 'Not specified',
      photo: row.photo ?? undefined,
    },
  };
}

async function handler(request: Request): Promise<Response> {
  const viewer = await sessionViewer(request);
  if (!viewer) return json(401, { error: 'Login required' });
  if (!process.env.DATABASE_URL) return json(200, { events: [], next: null, recording: false });

  const params = new URL(request.url).searchParams;
  const limit = Math.min(100, Math.max(10, Number(params.get('limit')) || 40));
  const kinds = (params.get('kind') ?? '').split(',').filter((kind) => CATEGORIES.includes(kind));
  const exclude = (params.get('exclude') ?? '')
    .split(',')
    .filter((kind) => /^[a-z]{2,20}$/.test(kind));
  const before = params.get('before');
  const [beforeAt, beforeId] = before ? before.split('~') : [];
  const cursorAt = beforeAt && !Number.isNaN(Date.parse(beforeAt)) ? beforeAt : 'infinity';
  const q = text(params.get('q'));
  const values = [
    viewer.campusIds,
    text(params.get('campus')),
    text(params.get('course')),
    text(params.get('batch')),
    q && q.replace(/[\\%_]/g, (char) => `\\${char}`),
    text(params.get('placed')),
    text(params.get('group')),
    text(params.get('student')),
    kinds.length ? kinds : null,
    cursorAt,
    // Ids are compared as text: '~' sorts after every id character, so the first page has all.
    cursorAt === 'infinity' ? '~' : (beforeId ?? '~'),
    limit + 1,
    // Kinds to leave out (the Home feed leaves out the weekly 'week' summaries).
    exclude.length ? exclude : null,
  ];
  const first = !before;

  try {
    if (params.get('part') === 'projects') {
      return json(200, await projects(values.slice(0, 8)), { 'Cache-Control': 'no-store' });
    }
    if (params.get('part') === 'trending') {
      return json(200, await trending(values.slice(0, 8)), { 'Cache-Control': 'no-store' });
    }
    const sql = db();
    const [eventRows, recordedRows, highlightRows] = await Promise.all([
      sql.query(`with ${ROSTER}, ${EVENTS} ${page('events')}`, values),
      // The table exists once 031_student_activity.sql is applied; until then, nothing.
      sql
        .query(`with ${ROSTER}, ${RECORDED} ${page('recorded')}`, values)
        .then((rows) => ({ rows, recording: true }))
        .catch((error) => {
          if (error?.code === '42P01') return { rows: [], recording: false };
          throw error;
        }),
      first && !text(params.get('student'))
        ? sql
            .query(`select to_regclass('coding_activity') is not null as ok`)
            .then(([row]) =>
              sql.query(
                `with ${ROSTER}, ${EVENTS}${row?.ok ? `, ${RECORDED}` : ''} ${HIGHLIGHTS(Boolean(row?.ok))}`,
                values.slice(0, 8)
              )
            )
        : Promise.resolve(null),
    ]);

    const merged = [...eventRows, ...recordedRows.rows]
      .map(toEvent)
      .sort((a, b) => b.at.localeCompare(a.at) || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0));
    const events = merged.slice(0, limit);
    const last = events.at(-1);
    const body: TimelineResponse = {
      events,
      next: merged.length > limit && last ? `${last.at}~${last.id}` : null,
      recording: recordedRows.recording,
    };
    if (highlightRows) {
      body.highlights = {
        week: String(highlightRows.find((row) => row.part === 'week')?.key ?? ''),
        students: Number(highlightRows.find((row) => row.part === 'week')?.students ?? 0),
        platforms: highlightRows
          .filter((row) => row.part === 'platform')
          .map((row) => ({ platform: row.key, total: row.total, students: row.students }))
          .sort((a, b) => b.total - a.total),
        top: highlightRows
          .filter((row) => row.part === 'student')
          .map((row) => ({
            slug: row.username,
            name: row.name,
            campus: row.campus,
            photo: row.photo ?? undefined,
            total: row.total,
          })),
        recent: highlightRows
          .filter((row) => row.part === 'recent')
          .map((row) => ({ category: row.key, total: row.total, students: row.students })),
      };
    }
    return json(200, body, { 'Cache-Control': 'no-store' });
  } catch (error) {
    console.error('[timeline]', error);
    return json(503, { error: 'The timeline could not be loaded. Try again shortly.' });
  }
}

export default forApp(handler);
