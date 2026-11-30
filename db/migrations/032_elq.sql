-- PRIME ELQ (Employability: Aptitude and Communication) on Vertex: the LMS subjects ("Prime
-- Aptitude", "Prime Communication"…), their syllabus (modules, lectures), tests, releases and
-- results. A copy apart from the PRIME coding one (lms_*), so the coding numbers never take in
-- ELQ tests. Filled by `ELQ=1 npm run db:sync-assessments` (scripts/sync-assessments.ts).

create table if not exists elq_courses (like lms_courses including all);
-- 'apt' (Aptitude) or 'comm' (Communication), from the subject's name.
alter table elq_courses add column if not exists track text not null default 'comm';
create table if not exists elq_modules (like lms_modules including all);
create table if not exists elq_lectures (like lms_lectures including all);
create table if not exists elq_tests (like lms_tests including all);
create table if not exists elq_test_placements (like lms_test_placements including all);
create table if not exists elq_test_releases (like lms_test_releases including all);
create table if not exists elq_course_sections (like lms_course_sections including all);
create table if not exists elq_section_students (like lms_section_students including all);
create table if not exists elq_test_results (like lms_test_results including all);
