-- The student timeline (api/timeline.ts): what the nightly coding sync (scripts/sync-coding.ts)
-- saw change on a coding platform, so the feed shows each change as it happened rather than
-- only the latest numbers in platform_stats. Keyed by username, as platform_stats is; the
-- timeline joins it to students through their usernames.
--
-- kind:
--   progress  more problems solved (GitHub: more contributions); one row per day, ref = the day
--   rating    a new contest rating; one row per day, ref = the day
--   solved    a problem accepted (LeetCode's recent accepted list); ref = the problem's slug
--   repo      a GitHub repository (only when the sync has a GITHUB_TOKEN); ref = its name,
--             at = when it was created, detail = language, description, live link, stars
--   commit    a commit on the default branch of one of those repositories; ref = the commit
--   deploy    the repository's latest deployment (Vercel, Netlify, Pages…); ref = repo:id

create table if not exists coding_activity (
  platform      text not null,
  handle        text not null,
  kind          text not null,
  ref           text not null,
  -- When it happened (the problem's or repo's own time when known, else when the sync saw it).
  at            timestamptz not null,
  title         text,
  url           text,
  value_before  numeric,
  value_after   numeric,
  -- Anything else worth showing: { "language": "Java" }, { "description": "…" }.
  detail        jsonb,
  recorded_at   timestamptz not null default now(),
  primary key (platform, handle, kind, ref)
);

create index if not exists coding_activity_at_idx on coding_activity (at desc);
create index if not exists coding_activity_handle_idx on coding_activity (platform, handle, at desc);
