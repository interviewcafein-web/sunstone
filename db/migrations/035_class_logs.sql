-- Class logs in Vertex (api/delivery.ts): trainers sign in and log each class they teach (topic
-- from the syllabus, questions solved, students present), matched to the LMS time table where
-- the class is on it; the campus team approves each log. HQ uploads the syllabus per program
-- and semester. This replaces the delivery tracker as what Vertex shows.
--
-- The delivery tracker copy (scripts/sync-delivery.ts) is still made every night, but into
-- trk_* tables that nothing on screen reads. The dlv_* names the dashboard, PDFs, weekly email
-- and Ask Vertex read (api/_coding.ts, api/assessments.ts, api/_programs.ts, api/_ask-tools.ts)
-- become views over the class logs, for the current term (January-June or July-December).

-- The tracker copy, kept behind the scenes.
alter table if exists dlv_classes rename to trk_classes;
alter table if exists dlv_targets rename to trk_targets;
alter table if exists dlv_topics rename to trk_topics;
drop view if exists dlv_classes_counted;
create or replace view trk_classes_counted as select * from trk_classes where not duplicate;

-- Trainers: a fourth role, that only sees the class log pages. lms_faculty_ids are the trainer's
-- LMS faculty accounts (time_table.professor_id, att_sessions.faculty_id); some have two.
alter table staff drop constraint if exists staff_role_check;
alter table staff add constraint staff_role_check
  check (role in ('super_admin', 'hq', 'campus', 'trainer'));
alter table staff add column if not exists lms_faculty_ids integer[] not null default '{}';

-- The syllabus: one per track, program and semester, the same at every campus.
create table if not exists syllabi (
  id             uuid primary key default gen_random_uuid(),
  track          text not null default 'coding' check (track in ('coding', 'aptitude', 'communication')),
  program        text not null,
  semester       integer not null check (semester between 1 and 8),
  name           text not null,
  -- Hours planned for the semester per section; null adds up the topics' hours.
  planned_hours  integer check (planned_hours between 0 and 2000),
  active         boolean not null default true,
  created_by     text,
  created_at     timestamptz not null default now(),
  updated_by     text,
  updated_at     timestamptz not null default now()
);
create unique index if not exists syllabi_one_active_idx on syllabi (track, program, semester) where active;

create table if not exists syllabus_topics (
  id                uuid primary key default gen_random_uuid(),
  syllabus_id       uuid not null references syllabi (id) on delete cascade,
  position          integer not null,
  unit              text,
  title             text not null,
  subtopics         text[] not null default '{}',
  planned_hours     numeric(5, 1),
  target_questions  integer
);
create index if not exists syllabus_topics_syllabus_idx on syllabus_topics (syllabus_id, position);

-- One row per class a trainer taught. lms_session_id is the LMS time table entry it matches
-- (att_sessions.id); null for a class that is not on the LMS (an extra class).
create table if not exists class_logs (
  id              uuid primary key default gen_random_uuid(),
  trainer_email   text not null,
  campus_id       integer not null,
  program         text not null,
  admission_year  integer not null,
  section         text,
  track           text not null default 'coding',
  class_date      date not null,
  start_time      time,
  end_time        time,
  minutes         integer not null check (minutes between 1 and 600),
  lms_session_id  integer unique,
  syllabus_id     uuid references syllabi (id) on delete set null,
  topic_id        uuid references syllabus_topics (id) on delete set null,
  -- The topic as it was named when logged (or typed, for a topic outside the syllabus).
  topic_title     text not null,
  subtopics       text[] not null default '{}',
  questions       integer check (questions between 0 and 500),
  present         integer check (present >= 0),
  total           integer check (total >= 0),
  notes           text,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by     text,
  reviewed_at     timestamptz,
  review_note     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists class_logs_campus_idx on class_logs (campus_id, class_date);
create index if not exists class_logs_trainer_idx on class_logs (trainer_email, class_date);
create index if not exists class_logs_status_idx on class_logs (status, campus_id);

-- The views the dashboard reads, in the tracker copy's shape. Term: January-June (even
-- semesters) or July-December (odd), India dates. A batch admitted in year Y is in semester
-- (academic year - Y) * 2 + 1 from July and + 2 from January.
create or replace view dlv_classes as
select l.id, l.class_date, trim(c.code) as campus_code, l.program, l.admission_year as batch_year,
       -- Targets are per batch (the syllabus is), so classes are too: the real section stays
       -- on the log for the Delivery page.
       null::text as section, coalesce(st.name, l.trainer_email) as trainer, s.name as curriculum,
       l.topic_title as topic, t.position as topic_order, l.subtopics[1] as subtopic, l.minutes,
       l.present, l.total,
       case l.status when 'approved' then 'VERIFIED' when 'rejected' then 'REJECTED'
                     else 'PENDING VERIFICATION' end as status,
       false as duplicate, l.questions as problems
from class_logs l
join campuses c on c.id = l.campus_id and c.code is not null
left join staff st on st.email = l.trainer_email
left join syllabi s on s.id = l.syllabus_id
left join syllabus_topics t on t.id = l.topic_id
where l.track = 'coding'
  and l.class_date >= case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 7
                           then make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int, 7, 1)
                           else make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int, 1, 1) end;

create or replace view dlv_classes_counted as select * from dlv_classes;

-- This term's syllabi (odd semesters from July, even from January), with the batch in each.
create or replace view dlv_topics as
select s.name as curriculum, s.program,
       array[extract(year from (now() at time zone 'Asia/Kolkata'))::int
             - case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 7 then 0 else 1 end
             - (s.semester - 1) / 2] as batch_years,
       t.title as topic, t.position as topic_order, cardinality(t.subtopics) as subtopics
from syllabi s join syllabus_topics t on t.syllabus_id = s.id
where s.active and s.track = 'coding'
  and s.semester % 2 = case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 7 then 1 else 0 end;

-- Hours planned this term per campus and batch: the syllabus of the batch's semester.
create or replace view dlv_targets as
with term as (
  select extract(year from (now() at time zone 'Asia/Kolkata'))::int
           - case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 7 then 0 else 1 end as academic_year,
         case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 7 then 1 else 2 end as half
),
batches as (
  select st.campus_id, st.program, st.admission_year, count(*)::int as students
  from students st
  where st.program in ('B.Tech', 'BCA', 'MCA') and st.admission_year is not null and not coalesce(st.is_inactive, false)
  group by 1, 2, 3
),
plan as (
  select s.program, s.semester,
         coalesce(s.planned_hours, (select round(sum(t.planned_hours))::int from syllabus_topics t where t.syllabus_id = s.id)) as hours
  from syllabi s where s.active and s.track = 'coding'
)
select trim(c.code) as campus_code, b.program, b.admission_year as batch_year, null::text as section,
       b.students, p.hours as planned_hours, p.hours as allocated_hours
from batches b
cross join term
join campuses c on c.id = b.campus_id and c.code is not null
join plan p on p.program = b.program and p.semester = (term.academic_year - b.admission_year) * 2 + term.half
