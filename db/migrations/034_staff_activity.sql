-- Staff sign-in tracking for the Team page's Login Activity (api/_activity.ts, api/team.ts).
--
-- staff_events: every sign-in and sign-out, with how (Google, emailed code, password), from
-- where (website or the Vertex app) and a short description of the device. A session that
-- simply runs out (7 days) has no sign-out event.
--
-- staff_activity_days: one row per person per day (India time) they used Vertex: when they
-- were first and last seen, roughly how many minutes they were active (the website sends a
-- heartbeat every few minutes while a page is open and in view; the app counts when opened),
-- and how often they opened each section ({"/campuses": 4, "/students": 2}).

create table if not exists staff_events (
  id      bigint generated always as identity primary key,
  email   text not null,
  kind    text not null check (kind in ('login', 'logout')),
  method  text,
  client  text,
  device  text,
  at      timestamptz not null default now()
);

create index if not exists staff_events_at_idx on staff_events (at desc);
create index if not exists staff_events_email_idx on staff_events (email, at desc);

create table if not exists staff_activity_days (
  email           text not null,
  day             date not null,
  first_seen      timestamptz not null default now(),
  last_seen       timestamptz not null default now(),
  active_minutes  integer not null default 1,
  pages           jsonb not null default '{}'::jsonb,
  client          text,
  primary key (email, day)
);

create index if not exists staff_activity_days_day_idx on staff_activity_days (day desc);
