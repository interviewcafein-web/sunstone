-- Coding profile checks: campus staff (their campuses) and HQ (every campus) confirm that a
-- student's username on a platform is really theirs. A check holds the username as it was
-- when checked, so if the student later changes it the tick goes until someone checks again.

create table if not exists profile_checks (
  student_id   bigint not null references students (id) on delete cascade,
  platform     text not null,
  handle       text not null,
  checked_by   text not null,
  checked_name text,
  checked_at   timestamptz not null default now(),
  primary key (student_id, platform)
);

create index if not exists profile_checks_checked_at_idx on profile_checks (checked_at desc);
