// Class logs (Vertex only): trainers log each PRIME class they teach, the campus team approves
// it, HQ keeps the syllabus. Since migration 035 this is what Vertex shows as PRIME delivery;
// the dlv_* views turn the logs into the shape the PRIME page, PDFs and weekly email read.
//
//   GET  /api/delivery?view=mine&term=2027-even     trainer: their LMS classes (time table), their
//                                                   logs, the batches and syllabus to log against
//   GET  /api/delivery?view=syllabi                 every syllabus, with topics (anyone signed in)
//   GET  /api/delivery?view=review&status=pending|decided&campus=ID
//                                                   campus team / HQ: logs to approve, or decided
//   GET  /api/delivery?view=overview&term=&campus=  campus team / HQ: each batch against its
//                                                   syllabus, each trainer against the LMS
//   GET  /api/delivery?view=batch&term=&campus=&program=&year=
//                                                   one batch: syllabus topic by topic, and its logs
//   GET  /api/delivery?view=count                   logs waiting for the viewer's approval
//   POST /api/delivery { action: 'log', id?, lmsSessionId?, campusId, program, admissionYear,
//                        section, date, start, end, minutes, topicId | topicTitle, subtopics,
//                        questions, present, total, notes }           trainer: log or edit a class
//   POST /api/delivery { action: 'delete', id }                       trainer: remove a log
//   POST /api/delivery { action: 'review', ids, decision: approve|reject|reopen, note }
//   POST /api/delivery { action: 'syllabus', id?, track, program, semester, name, plannedHours,
//                        topics: [{ id?, unit, title, subtopics, plannedHours, targetQuestions }] }
//   POST /api/delivery { action: 'archive', id }                      HQ: retire a syllabus
//
// Who: trainers log only their own classes (their LMS classes, or extra classes at their
// campuses) and change a log until it is approved. The campus team approves logs at their
// campuses; HQ and super admins at every campus, and only they edit the syllabus.

import { type Viewer, json, managesTeam, normalizeEmail, seesCampus, sessionViewer } from './_auth';
import { db, together, PROGRAM_RANK } from './_db';
import { currentApp, forApp } from './_app';
import {
  PRIME_CODING_SQL,
  PROGRAMS,
  SEMESTERS,
  TRACKS,
  type Term,
  batchInSemester,
  indiaToday,
  semesterOf,
  semesterRunsIn,
  termById,
  termOf,
} from './_classlogs';

export const config = { runtime: 'edge' };

const CAMPUSES = `(select campus_id, min(campus) as name from students
  where campus_id is not null group by campus_id)`;

/** "9:20:" or "09:20:00" from the LMS → "09:20"; null when it is not a time. */
function clock(value: unknown): string | null {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim()
    ? value.trim().replace(/\s+/g, ' ').slice(0, max)
    : null;

const intOrNull = (value: unknown, min: number, max: number): number | null | 'bad' => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : 'bad';
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Logs can go back to the start of the 2026-27 academic year, not before. */
const EARLIEST = '2026-07-01';

const isStaffReviewer = (viewer: Viewer) => viewer.role !== 'trainer';
const scopeOf = (viewer: Viewer) => viewer.campusIds; // null = every campus

/** The term asked for, or the current one. */
const termParam = (url: URL): Term =>
  termById(url.searchParams.get('term')) ?? termOf(indiaToday());

/** The fields of a log as the pages show it. */
const LOG_FIELDS = `
  l.id, l.trainer_email as "trainerEmail", coalesce(st.name, l.trainer_email) as trainer,
  l.campus_id as "campusId", coalesce(c.name, 'Campus ' || l.campus_id) as campus,
  l.program, l.admission_year as "admissionYear", l.section, l.track,
  l.class_date::text as date, to_char(l.start_time, 'HH24:MI') as start,
  to_char(l.end_time, 'HH24:MI') as "end", l.minutes, l.lms_session_id as "lmsSessionId",
  l.syllabus_id as "syllabusId", s.name as syllabus, s.semester, l.topic_id as "topicId",
  l.topic_title as topic, l.subtopics, l.questions, l.present, l.total, l.notes, l.status,
  l.reviewed_by as "reviewedBy", coalesce(rv.name, l.reviewed_by) as "reviewerName",
  (extract(epoch from l.reviewed_at) * 1000)::float8 as "reviewedAt", l.review_note as "reviewNote",
  (extract(epoch from l.created_at) * 1000)::float8 as "createdAt",
  (extract(epoch from l.updated_at) * 1000)::float8 as "updatedAt",
  a.minutes as "lmsMinutes", a.present as "lmsPresent", a.marked as "lmsMarked",
  a.start_time as "lmsStart"`;

/** Logs with their trainer, reviewer, campus, syllabus and LMS class (start cleaned in logRow). */
const LOG_SELECT = (where: string) => `
  select ${LOG_FIELDS}
  from class_logs l
  left join staff st on st.email = l.trainer_email
  left join staff rv on rv.email = l.reviewed_by
  left join ${CAMPUSES} c on c.campus_id = l.campus_id
  left join syllabi s on s.id = l.syllabus_id
  left join att_sessions a on a.id = l.lms_session_id
  where ${where}`;

function logRow(row: Record<string, unknown>) {
  return {
    ...row,
    campusId: Number(row.campusId),
    admissionYear: Number(row.admissionYear),
    minutes: Number(row.minutes),
    semester: row.semester === null || row.semester === undefined ? null : Number(row.semester),
    lmsSessionId: row.lmsSessionId === null ? null : Number(row.lmsSessionId),
    lmsStart: clock(row.lmsStart),
    subtopics: (row.subtopics as string[] | null) ?? [],
  };
}

// --- Syllabi -----------------------------------------------------------------------------

async function syllabi() {
  const [list, topics, used] = await together([
    db().query(
      `select s.id, s.track, s.program, s.semester, s.name, s.planned_hours, s.active,
              coalesce(su.name, s.updated_by) as updated_by,
              (extract(epoch from s.updated_at) * 1000)::float8 as updated_at
       from syllabi s left join staff su on su.email = s.updated_by
       where s.active order by s.track, ${PROGRAM_RANK('s.program')}, s.semester`
    ),
    db()`select t.id, t.syllabus_id, t.position, t.unit, t.title, t.subtopics,
                t.planned_hours::float8 as planned_hours, t.target_questions
         from syllabus_topics t join syllabi s on s.id = t.syllabus_id and s.active
         order by t.syllabus_id, t.position`,
    db()`select topic_id, count(*)::int as logs from class_logs
         where topic_id is not null group by 1`,
  ]);
  const logs = new Map(used.map((row) => [String(row.topic_id), Number(row.logs)]));
  return list.map((row) => {
    const own = topics.filter((topic) => topic.syllabus_id === row.id);
    const topicHours = own.reduce((sum, topic) => sum + (Number(topic.planned_hours) || 0), 0);
    return {
      id: String(row.id),
      track: String(row.track),
      program: String(row.program),
      semester: Number(row.semester),
      name: String(row.name),
      plannedHours:
        row.planned_hours !== null ? Number(row.planned_hours) : Math.round(topicHours) || null,
      ownPlannedHours: row.planned_hours !== null ? Number(row.planned_hours) : null,
      updatedBy: row.updated_by ? String(row.updated_by) : null,
      updatedAt: row.updated_at ? Number(row.updated_at) : null,
      topics: own.map((topic) => ({
        id: String(topic.id),
        position: Number(topic.position),
        unit: topic.unit ? String(topic.unit) : null,
        title: String(topic.title),
        subtopics: (topic.subtopics as string[]) ?? [],
        plannedHours: topic.planned_hours === null ? null : Number(topic.planned_hours),
        targetQuestions: topic.target_questions === null ? null : Number(topic.target_questions),
        logs: logs.get(String(topic.id)) ?? 0,
      })),
    };
  });
}

interface TopicInput {
  id?: unknown;
  unit?: unknown;
  title?: unknown;
  subtopics?: unknown;
  plannedHours?: unknown;
  targetQuestions?: unknown;
}

async function saveSyllabus(viewer: Viewer, body: Record<string, unknown>): Promise<Response> {
  if (!managesTeam(viewer))
    return json(403, { error: 'Only HQ and super admins edit the syllabus.' });
  const track = TRACKS.find((item) => item === body.track) ?? 'coding';
  const program = PROGRAMS.find((item) => item === body.program);
  if (!program) return json(400, { error: 'Choose B.Tech, BCA or MCA.' });
  const semester = Number(body.semester);
  if (!Number.isInteger(semester) || semester < 1 || semester > SEMESTERS[program]) {
    return json(400, { error: `${program} has semesters 1 to ${SEMESTERS[program]}.` });
  }
  const name = text(body.name, 120) ?? `${program} Semester ${semester}`;
  const plannedHours = intOrNull(body.plannedHours, 0, 2000);
  if (plannedHours === 'bad')
    return json(400, { error: 'Planned hours: a whole number up to 2000.' });

  const input = Array.isArray(body.topics) ? (body.topics as TopicInput[]) : [];
  if (input.length > 300) return json(400, { error: 'A syllabus can have up to 300 topics.' });
  const topics: {
    id: string | null;
    unit: string | null;
    title: string;
    subtopics: string[];
    plannedHours: number | null;
    targetQuestions: number | null;
  }[] = [];
  for (const [index, item] of input.entries()) {
    const title = text(item.title, 200);
    if (!title) return json(400, { error: `Topic ${index + 1} needs a name.` });
    const hours = Number(item.plannedHours);
    const questions = intOrNull(item.targetQuestions, 0, 2000);
    if (questions === 'bad')
      return json(400, { error: `"${title}": target questions must be a whole number.` });
    topics.push({
      id: typeof item.id === 'string' && /^[0-9a-f-]{36}$/.test(item.id) ? item.id : null,
      unit: text(item.unit, 120),
      title,
      subtopics: (Array.isArray(item.subtopics) ? item.subtopics : [])
        .map((value) => text(value, 160))
        .filter((value): value is string => Boolean(value))
        .slice(0, 40),
      plannedHours:
        item.plannedHours === null || item.plannedHours === undefined || item.plannedHours === ''
          ? null
          : Number.isFinite(hours) && hours >= 0 && hours <= 500
            ? Math.round(hours * 10) / 10
            : null,
      targetQuestions: questions,
    });
  }
  if (!topics.length) return json(400, { error: 'Add at least one topic.' });

  const me = normalizeEmail(viewer.user);
  let id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (id) {
    const [existing] = await db()`select id from syllabi where id = ${id} and active`;
    if (!existing) return json(404, { error: 'That syllabus no longer exists. Reload the page.' });
  }
  const [clash] = await db()`
    select id, name from syllabi
    where active and track = ${track} and program = ${program} and semester = ${semester}
      and (${id}::uuid is null or id <> ${id}::uuid)`;
  if (clash) {
    return json(409, {
      error: `${program} semester ${semester} already has a syllabus ("${clash.name}"). Edit that one instead.`,
    });
  }

  // Topics taken out of the syllabus: only those no class has been logged against.
  if (id) {
    const keep = topics.map((topic) => topic.id).filter(Boolean) as string[];
    const blocked = await db()`
      select t.title, count(l.id)::int as logs from syllabus_topics t
      join class_logs l on l.topic_id = t.id
      where t.syllabus_id = ${id} and not (t.id = any(${keep}::uuid[]))
      group by t.title`;
    if (blocked.length) {
      return json(409, {
        error: `Classes are logged against ${blocked
          .map((row) => `"${row.title}" (${row.logs})`)
          .join(
            ', '
          )}, so ${blocked.length === 1 ? 'it stays' : 'they stay'} in the syllabus. Rename a topic instead of removing it.`,
      });
    }
  }

  const sql = db();
  if (!id) {
    const [created] = await sql`
      insert into syllabi (track, program, semester, name, planned_hours, created_by, updated_by)
      values (${track}, ${program}, ${semester}, ${name}, ${plannedHours}, ${me}, ${me})
      returning id`;
    id = String(created.id);
  }
  const keepIds = topics.map((topic) => topic.id).filter(Boolean) as string[];
  await sql.transaction([
    sql`update syllabi set track = ${track}, program = ${program}, semester = ${semester},
          name = ${name}, planned_hours = ${plannedHours}, updated_by = ${me}, updated_at = now()
        where id = ${id}`,
    sql`delete from syllabus_topics where syllabus_id = ${id} and not (id = any(${keepIds}::uuid[]))`,
    ...topics.map((topic, index) =>
      topic.id
        ? sql`update syllabus_topics set position = ${index + 1}, unit = ${topic.unit},
                title = ${topic.title}, subtopics = ${topic.subtopics}::text[],
                planned_hours = ${topic.plannedHours}, target_questions = ${topic.targetQuestions}
              where id = ${topic.id} and syllabus_id = ${id}`
        : sql`insert into syllabus_topics (syllabus_id, position, unit, title, subtopics,
                planned_hours, target_questions)
              values (${id}, ${index + 1}, ${topic.unit}, ${topic.title}, ${topic.subtopics}::text[],
                ${topic.plannedHours}, ${topic.targetQuestions})`
    ),
    // Logs keep their topic's current name.
    sql`update class_logs l set topic_title = t.title from syllabus_topics t
        where l.topic_id = t.id and t.syllabus_id = ${id} and l.topic_title <> t.title`,
  ]);
  return json(200, { ok: true, id });
}

async function archiveSyllabus(viewer: Viewer, body: Record<string, unknown>) {
  if (!managesTeam(viewer))
    return json(403, { error: 'Only HQ and super admins edit the syllabus.' });
  const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (!id) return json(400, { error: 'Which syllabus?' });
  await db()`update syllabi set active = false, updated_by = ${normalizeEmail(viewer.user)},
               updated_at = now() where id = ${id}`;
  return json(200, { ok: true });
}

// --- Trainer: my classes -------------------------------------------------------------------

async function mine(viewer: Viewer, url: URL): Promise<Response> {
  const term = termParam(url);
  const today = indiaToday();
  const to = term.to < today ? term.to : today;
  const me = normalizeEmail(viewer.user);
  const campusIds = viewer.campusIds ?? [];
  const [sessions, logs, batches, sections, campusNames] = await together([
    db().query(
      `select a.id, a.lecture_date::text as date, a.start_time, a.minutes, a.subject,
              a.campus_id, coalesce(c.name, 'Campus ' || a.campus_id) as campus,
              s.program, s.admission_year, a.marked, a.present
       from att_sessions a
       left join students s on s.lms_user_id = a.first_student
       left join ${CAMPUSES} c on c.campus_id = a.campus_id
       where a.faculty_id = any($1::int[]) and ${PRIME_CODING_SQL}
         and a.lecture_date between $2::date and $3::date
       order by a.lecture_date desc, a.start_time desc`,
      [viewer.facultyIds, term.from, to]
    ),
    db().query(
      `${LOG_SELECT(`l.trainer_email = $1 and l.class_date between $2::date and $3::date`)}
       order by l.class_date desc, l.start_time desc nulls last`,
      [me, term.from, term.to]
    ),
    db().query(
      `select campus_id, min(campus) as campus, program, admission_year, count(*)::int as students
       from students
       where campus_id = any($1::int[]) and program = any($2::text[]) and admission_year is not null
         and not coalesce(is_inactive, false)
       group by campus_id, program, admission_year`,
      [campusIds, PROGRAMS]
    ),
    db()`select distinct section from class_logs
         where trainer_email = ${me} and section is not null order by section`,
    db().query(`select campus_id as id, name from ${CAMPUSES} c where campus_id = any($1::int[])`, [
      campusIds,
    ]),
  ]);

  const logged = new Map(
    logs.filter((row) => row.lmsSessionId !== null).map((row) => [Number(row.lmsSessionId), row])
  );
  return json(200, {
    term,
    today,
    linked: viewer.facultyIds.length > 0,
    campuses: campusNames.map((row) => ({ id: Number(row.id), name: String(row.name) })),
    classes: sessions.map((row) => {
      const log = logged.get(Number(row.id));
      return {
        lmsSessionId: Number(row.id),
        date: String(row.date),
        start: clock(row.start_time),
        minutes: row.minutes === null ? null : Number(row.minutes),
        subject: String(row.subject ?? ''),
        campusId: row.campus_id === null ? null : Number(row.campus_id),
        campus: String(row.campus ?? ''),
        program: row.program ? String(row.program) : null,
        admissionYear: row.admission_year === null ? null : Number(row.admission_year),
        marked: Number(row.marked ?? 0),
        present: Number(row.present ?? 0),
        logId: log ? String(log.id) : null,
        status: log ? String(log.status) : null,
      };
    }),
    logs: logs.map(logRow),
    batches: batches
      .map((row) => {
        const program = String(row.program);
        const admissionYear = Number(row.admission_year);
        return {
          campusId: Number(row.campus_id),
          campus: String(row.campus ?? ''),
          program,
          admissionYear,
          semester: semesterOf(admissionYear, term),
          students: Number(row.students),
        };
      })
      .filter((row) => row.semester >= 1 && row.semester <= (SEMESTERS[row.program] ?? 8))
      .sort(
        (a, b) =>
          a.campus.localeCompare(b.campus) ||
          PROGRAMS.indexOf(a.program) - PROGRAMS.indexOf(b.program) ||
          b.admissionYear - a.admissionYear
      ),
    sections: sections.map((row) => String(row.section)),
    syllabi: await syllabi(),
  });
}

/** Minutes between two "HH:MM" times, or null. */
function between(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  return toMinutes(end) - toMinutes(start);
}

async function saveLog(viewer: Viewer, body: Record<string, unknown>): Promise<Response> {
  if (viewer.role !== 'trainer') return json(403, { error: 'Only trainers log classes.' });
  const me = normalizeEmail(viewer.user);
  const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  let existing: Record<string, unknown> | undefined;
  if (id) {
    [existing] = await db()`select * , class_date::text as day from class_logs where id = ${id}`;
    if (!existing || existing.trainer_email !== me)
      return json(404, { error: 'That log is not yours.' });
    if (existing.status === 'approved') {
      return json(409, { error: 'This class is already approved and can no longer be changed.' });
    }
  }

  // Where and when: from the LMS time table for an LMS class, as typed for an extra class.
  let lmsSessionId: number | null = null;
  let campusId: number;
  let program: string;
  let admissionYear: number;
  let date: string;
  const lmsId = existing ? existing.lms_session_id : body.lmsSessionId;
  if (lmsId !== null && lmsId !== undefined && lmsId !== '') {
    const [session] = await db().query(
      `select a.id, a.lecture_date::text as date, a.campus_id, s.program, s.admission_year
       from att_sessions a left join students s on s.lms_user_id = a.first_student
       where a.id = $1 and a.faculty_id = any($2::int[])`,
      [Number(lmsId), viewer.facultyIds]
    );
    if (!session) return json(404, { error: 'That LMS class is not one of yours.' });
    lmsSessionId = Number(session.id);
    date = String(session.date);
    campusId = Number(session.campus_id);
    // The LMS knows the batch from its students; a trainer may correct it (a mixed class).
    program = PROGRAMS.find((item) => item === body.program) ?? String(session.program ?? '');
    admissionYear = Number(body.admissionYear) || Number(session.admission_year);
  } else {
    campusId = Number(body.campusId);
    if (!seesCampus(viewer, campusId)) return json(403, { error: 'Choose one of your campuses.' });
    program = String(body.program ?? '');
    admissionYear = Number(body.admissionYear);
    date = String(body.date ?? '');
    if (!DAY.test(date)) return json(400, { error: 'Choose the date of the class.' });
  }
  if (!PROGRAMS.includes(program))
    return json(400, { error: 'Choose the batch: B.Tech, BCA or MCA.' });
  if (!Number.isInteger(admissionYear) || admissionYear < 2015 || admissionYear > 2035) {
    return json(400, { error: 'Choose the batch (the year it was admitted).' });
  }
  if (date > indiaToday())
    return json(400, { error: 'A class can be logged on the day or after.' });
  if (date < EARLIEST) return json(400, { error: 'Classes before July 2026 are not logged here.' });

  const start = clock(body.start);
  const end = clock(body.end);
  let minutes = Number(body.minutes);
  const span = between(start, end);
  if (span !== null) {
    if (span <= 0) return json(400, { error: 'The class must end after it starts.' });
    minutes = span;
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    return json(400, { error: 'Class length: between 1 minute and 10 hours.' });
  }

  // What was taught: a syllabus topic of this program, or a topic typed by the trainer.
  let syllabusId: string | null = null;
  let topicId: string | null = null;
  let topicTitle: string | null = null;
  let track = 'coding';
  if (typeof body.topicId === 'string' && /^[0-9a-f-]{36}$/.test(body.topicId)) {
    const [topic] = await db()`
      select t.id, t.title, s.id as syllabus_id, s.program, s.track from syllabus_topics t
      join syllabi s on s.id = t.syllabus_id where t.id = ${body.topicId}`;
    if (!topic)
      return json(400, { error: 'That topic is no longer in the syllabus. Reload the page.' });
    if (topic.program !== program) {
      return json(400, {
        error: `That topic is from the ${topic.program} syllabus, not ${program}.`,
      });
    }
    syllabusId = String(topic.syllabus_id);
    topicId = String(topic.id);
    topicTitle = String(topic.title);
    track = String(topic.track);
  } else {
    topicTitle = text(body.topicTitle, 200);
    if (!topicTitle) return json(400, { error: 'Choose the topic you taught, or type it.' });
  }
  const subtopics = (Array.isArray(body.subtopics) ? body.subtopics : [])
    .map((value) => text(value, 160))
    .filter((value): value is string => Boolean(value))
    .slice(0, 20);
  const questions = intOrNull(body.questions, 0, 500);
  const present = intOrNull(body.present, 0, 1000);
  const total = intOrNull(body.total, 0, 1000);
  if (questions === 'bad')
    return json(400, { error: 'Questions solved: a whole number up to 500.' });
  if (present === 'bad' || total === 'bad') {
    return json(400, { error: 'Students: whole numbers up to 1000.' });
  }
  if (present !== null && total !== null && present > total) {
    return json(400, { error: 'Students present cannot be more than the class strength.' });
  }
  const section = text(body.section, 40);
  const notes =
    typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null;

  // The same extra class twice (same day, batch, start time) is a repeat.
  if (lmsSessionId === null) {
    const [repeat] = await db()`
      select id from class_logs
      where trainer_email = ${me} and lms_session_id is null and class_date = ${date}::date
        and campus_id = ${campusId} and program = ${program} and admission_year = ${admissionYear}
        and coalesce(section, '') = coalesce(${section}, '')
        and start_time is not distinct from ${start}::time
        and (${id}::uuid is null or id <> ${id}::uuid)`;
    if (repeat)
      return json(409, { error: 'You have already logged this class. Edit that log instead.' });
  }

  try {
    if (id) {
      await db()`
        update class_logs set campus_id = ${campusId}, program = ${program},
          admission_year = ${admissionYear}, section = ${section}, track = ${track},
          class_date = ${date}::date, start_time = ${start}::time, end_time = ${end}::time,
          minutes = ${minutes}, syllabus_id = ${syllabusId}, topic_id = ${topicId},
          topic_title = ${topicTitle}, subtopics = ${subtopics}::text[], questions = ${questions},
          present = ${present}, total = ${total}, notes = ${notes},
          status = 'pending', reviewed_by = null, reviewed_at = null, review_note = null,
          updated_at = now()
        where id = ${id}`;
      return json(200, { ok: true, id });
    }
    const [created] = await db()`
      insert into class_logs (trainer_email, campus_id, program, admission_year, section, track,
        class_date, start_time, end_time, minutes, lms_session_id, syllabus_id, topic_id,
        topic_title, subtopics, questions, present, total, notes)
      values (${me}, ${campusId}, ${program}, ${admissionYear}, ${section}, ${track}, ${date}::date,
        ${start}::time, ${end}::time, ${minutes}, ${lmsSessionId}, ${syllabusId}, ${topicId},
        ${topicTitle}, ${subtopics}::text[], ${questions}, ${present}, ${total}, ${notes})
      returning id`;
    return json(200, { ok: true, id: String(created.id) });
  } catch (error) {
    if (/class_logs_lms_session_id_key|duplicate key/.test(String(error))) {
      return json(409, { error: 'This LMS class is already logged. Edit that log instead.' });
    }
    throw error;
  }
}

async function deleteLog(viewer: Viewer, body: Record<string, unknown>) {
  if (viewer.role !== 'trainer') return json(403, { error: 'Only trainers remove their logs.' });
  const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (!id) return json(400, { error: 'Which log?' });
  const [row] = await db()`
    delete from class_logs
    where id = ${id} and trainer_email = ${normalizeEmail(viewer.user)} and status <> 'approved'
    returning id`;
  if (!row)
    return json(409, { error: 'Only your own logs that are not approved yet can be removed.' });
  return json(200, { ok: true });
}

// --- Approvals ------------------------------------------------------------------------------

async function review(viewer: Viewer, url: URL): Promise<Response> {
  const scope = scopeOf(viewer);
  const campus = Number(url.searchParams.get('campus')) || null;
  const decided = url.searchParams.get('status') === 'decided';
  if (campus !== null && !seesCampus(viewer, campus))
    return json(403, { error: 'Not your campus.' });
  const rows = await db().query(
    `${LOG_SELECT(`($1::int[] is null or l.campus_id = any($1::int[]))
       and ($2::int is null or l.campus_id = $2)
       and ${decided ? `l.status <> 'pending' and l.reviewed_at > now() - interval '45 days'` : `l.status = 'pending'`}`)}
     order by ${decided ? 'l.reviewed_at desc' : 'l.class_date, l.start_time nulls last'}
     limit 500`,
    [scope, campus]
  );
  return json(200, { logs: rows.map(logRow) });
}

async function pendingCount(viewer: Viewer): Promise<Response> {
  if (viewer.role === 'trainer') {
    const [row] = await db()`
      select count(*) filter (where status = 'rejected')::int as rejected from class_logs
      where trainer_email = ${normalizeEmail(viewer.user)}`;
    return json(200, { pending: 0, rejected: Number(row?.rejected ?? 0) });
  }
  const [row] = await db().query(
    `select count(*)::int as pending from class_logs
     where status = 'pending' and ($1::int[] is null or campus_id = any($1::int[]))`,
    [scopeOf(viewer)]
  );
  return json(200, { pending: Number(row?.pending ?? 0), rejected: 0 });
}

async function decide(viewer: Viewer, body: Record<string, unknown>): Promise<Response> {
  if (!isStaffReviewer(viewer)) return json(403, { error: 'Trainers do not approve logs.' });
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .filter((value): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value))
    .slice(0, 300);
  if (!ids.length) return json(400, { error: 'Choose the logs to approve or reject.' });
  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'reopen') {
    return json(400, { error: 'Approve, reject or reopen?' });
  }
  const note = text(body.note, 500);
  if (decision === 'reject' && !note) {
    return json(400, { error: 'Say why, so the trainer can correct it.' });
  }
  const status =
    decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'pending';
  const rows = await db().query(
    `update class_logs set status = $1,
       reviewed_by = case when $1 = 'pending' then null else $2 end,
       reviewed_at = case when $1 = 'pending' then null else now() end,
       review_note = case when $1 = 'pending' then null else $3 end
     where id = any($4::uuid[]) and ($5::int[] is null or campus_id = any($5::int[]))
     returning id`,
    [status, normalizeEmail(viewer.user), note, ids, scopeOf(viewer)]
  );
  return json(200, { ok: true, changed: rows.length });
}

// --- Overview -------------------------------------------------------------------------------

async function overview(viewer: Viewer, url: URL): Promise<Response> {
  const term = termParam(url);
  const today = indiaToday();
  const to = term.to < today ? term.to : today;
  const campus = Number(url.searchParams.get('campus')) || null;
  if (campus !== null && !seesCampus(viewer, campus))
    return json(403, { error: 'Not your campus.' });
  const scope = campus !== null ? [campus] : scopeOf(viewer);

  const [batches, logStats, lmsStats, trainerStats, unlinked, campusNames] = await together([
    db().query(
      `select campus_id, program, admission_year, count(*)::int as students
       from students
       where ($1::int[] is null or campus_id = any($1::int[])) and campus_id is not null
         and program = any($2::text[]) and admission_year is not null
         and not coalesce(is_inactive, false)
       group by 1, 2, 3`,
      [scope, PROGRAMS]
    ),
    // Logs this term per batch.
    db().query(
      `select campus_id, program, admission_year,
              count(*) filter (where status = 'approved')::int as approved,
              count(*) filter (where status = 'pending')::int as pending,
              count(*) filter (where status = 'rejected')::int as rejected,
              coalesce(sum(minutes) filter (where status = 'approved'), 0)::int as approved_minutes,
              coalesce(sum(minutes) filter (where status = 'pending'), 0)::int as pending_minutes,
              coalesce(sum(questions) filter (where status = 'approved'), 0)::int as questions,
              count(distinct topic_id) filter (where status = 'approved')::int as topics_done,
              count(distinct topic_id) filter (where status <> 'rejected')::int as topics_logged,
              round(100.0 * sum(present) filter (where status = 'approved') /
                    nullif(sum(total) filter (where status = 'approved' and present is not null), 0))::int as attendance,
              max(class_date)::text as last_class,
              string_agg(distinct coalesce(st.name, l.trainer_email), ', ') as trainers
       from class_logs l left join staff st on st.email = l.trainer_email
       where l.track = 'coding' and l.class_date between $2::date and $3::date
         and ($1::int[] is null or l.campus_id = any($1::int[]))
       group by 1, 2, 3`,
      [scope, term.from, term.to]
    ),
    // PRIME coding classes on the LMS time table this term per batch, and how many are logged.
    db().query(
      `select a.campus_id, s.program, s.admission_year, count(*)::int as classes,
              count(l.id)::int as logged, coalesce(sum(a.minutes), 0)::int as minutes
       from att_sessions a
       join students s on s.lms_user_id = a.first_student
       left join class_logs l on l.lms_session_id = a.id
       where ${PRIME_CODING_SQL.replace(/subject/g, 'a.subject')}
         and a.lecture_date between $2::date and $3::date
         and ($1::int[] is null or a.campus_id = any($1::int[]))
       group by 1, 2, 3`,
      [scope, term.from, to]
    ),
    // Per trainer this term: their logs, and their LMS classes (by their faculty accounts).
    db().query(
      `with t as (
         select email, name, campus_ids, lms_faculty_ids from staff
         where active and role = 'trainer'
           and ($1::int[] is null or campus_ids && $1::int[])),
       logs as (
         select l.trainer_email as email,
                count(*) filter (where status = 'approved')::int as approved,
                count(*) filter (where status = 'pending')::int as pending,
                count(*) filter (where status = 'rejected')::int as rejected,
                count(*) filter (where lms_session_id is null)::int as extra,
                coalesce(sum(minutes) filter (where status = 'approved'), 0)::int as approved_minutes,
                coalesce(sum(minutes) filter (where status = 'pending'), 0)::int as pending_minutes,
                coalesce(sum(questions) filter (where status = 'approved'), 0)::int as questions,
                max(class_date)::text as last_log
         from class_logs l
         where class_date between $2::date and $3::date
           and ($1::int[] is null or campus_id = any($1::int[]))
         group by 1),
       lms as (
         select t.email, count(a.id)::int as classes, count(l.id)::int as logged,
                count(a.id) filter (where l.id is null and a.lecture_date < $4::date - 2)::int as overdue
         from t join att_sessions a on a.faculty_id = any(t.lms_faculty_ids)
         left join class_logs l on l.lms_session_id = a.id
         where ${PRIME_CODING_SQL.replace(/subject/g, 'a.subject')}
           and a.lecture_date between $2::date and $4::date
           and ($1::int[] is null or a.campus_id = any($1::int[]))
         group by 1)
       select t.email, t.name, t.campus_ids, t.lms_faculty_ids,
              coalesce(logs.approved, 0) as approved, coalesce(logs.pending, 0) as pending,
              coalesce(logs.rejected, 0) as rejected, coalesce(logs.extra, 0) as extra,
              coalesce(logs.approved_minutes, 0) as approved_minutes,
              coalesce(logs.pending_minutes, 0) as pending_minutes,
              coalesce(logs.questions, 0) as questions, logs.last_log,
              coalesce(lms.classes, 0) as lms_classes, coalesce(lms.logged, 0) as lms_logged,
              coalesce(lms.overdue, 0) as overdue
       from t left join logs using (email) left join lms using (email)
       order by t.name nulls last, t.email`,
      [scope, term.from, term.to, to]
    ),
    // LMS faculty teaching PRIME coding here this term who are not linked to a trainer yet.
    db().query(
      `select a.faculty_id as id, min(a.faculty) as name, array_agg(distinct a.campus_id) as campus_ids,
              count(*)::int as classes
       from att_sessions a
       where a.faculty_id is not null and ${PRIME_CODING_SQL.replace(/subject/g, 'a.subject')}
         and a.lecture_date between $2::date and $3::date
         and ($1::int[] is null or a.campus_id = any($1::int[]))
         and not exists (select 1 from staff st where st.active and st.role = 'trainer'
                         and a.faculty_id = any(st.lms_faculty_ids))
       group by a.faculty_id order by count(*) desc`,
      [scope, term.from, to]
    ),
    db().query(
      `select campus_id as id, name from ${CAMPUSES} c where $1::int[] is null or campus_id = any($1::int[])`,
      [scope]
    ),
  ]);

  const allSyllabi = await syllabi();
  const syllabusFor = (program: string, semester: number) =>
    allSyllabi.find(
      (item) => item.track === 'coding' && item.program === program && item.semester === semester
    ) ?? null;
  const names = new Map(campusNames.map((row) => [Number(row.id), String(row.name)]));
  const key = (row: Record<string, unknown>) =>
    `${row.campus_id}|${row.program}|${row.admission_year}`;
  const logBy = new Map(logStats.map((row) => [key(row), row]));
  const lmsBy = new Map(lmsStats.map((row) => [key(row), row]));

  const batchRows = batches
    .map((row) => {
      const program = String(row.program);
      const admissionYear = Number(row.admission_year);
      const semester = semesterOf(admissionYear, term);
      const syllabus = syllabusFor(program, semester);
      const logs = logBy.get(key(row));
      const lms = lmsBy.get(key(row));
      return {
        campusId: Number(row.campus_id),
        campus: names.get(Number(row.campus_id)) ?? `Campus ${row.campus_id}`,
        program,
        admissionYear,
        semester,
        students: Number(row.students),
        syllabus: syllabus
          ? {
              id: syllabus.id,
              name: syllabus.name,
              topics: syllabus.topics.length,
              plannedHours: syllabus.plannedHours,
            }
          : null,
        approved: Number(logs?.approved ?? 0),
        pending: Number(logs?.pending ?? 0),
        rejected: Number(logs?.rejected ?? 0),
        approvedHours: Math.round((Number(logs?.approved_minutes ?? 0) / 60) * 10) / 10,
        pendingHours: Math.round((Number(logs?.pending_minutes ?? 0) / 60) * 10) / 10,
        questions: Number(logs?.questions ?? 0),
        topicsDone: Number(logs?.topics_done ?? 0),
        topicsLogged: Number(logs?.topics_logged ?? 0),
        attendance:
          logs?.attendance === null || logs?.attendance === undefined
            ? null
            : Number(logs.attendance),
        lastClass: logs?.last_class ? String(logs.last_class) : null,
        trainers: logs?.trainers ? String(logs.trainers) : null,
        lmsClasses: Number(lms?.classes ?? 0),
        lmsLogged: Number(lms?.logged ?? 0),
        lmsHours: Math.round((Number(lms?.minutes ?? 0) / 60) * 10) / 10,
      };
    })
    // Batches in a semester of their program this term, and any other batch with classes.
    .filter(
      (row) =>
        (row.semester >= 1 && row.semester <= (SEMESTERS[row.program] ?? 8)) ||
        row.approved + row.pending + row.lmsClasses > 0
    )
    .sort(
      (a, b) =>
        a.campus.localeCompare(b.campus) ||
        PROGRAMS.indexOf(a.program) - PROGRAMS.indexOf(b.program) ||
        b.admissionYear - a.admissionYear
    );

  return json(200, {
    term,
    today,
    canEditSyllabus: managesTeam(viewer),
    batches: batchRows,
    trainers: trainerStats.map((row) => ({
      email: String(row.email),
      name: row.name ? String(row.name) : String(row.email),
      campuses: ((row.campus_ids as number[]) ?? []).map(
        (id) => names.get(Number(id)) ?? `Campus ${id}`
      ),
      linked: ((row.lms_faculty_ids as number[]) ?? []).length > 0,
      approved: Number(row.approved),
      pending: Number(row.pending),
      rejected: Number(row.rejected),
      extra: Number(row.extra),
      approvedHours: Math.round((Number(row.approved_minutes) / 60) * 10) / 10,
      pendingHours: Math.round((Number(row.pending_minutes) / 60) * 10) / 10,
      questions: Number(row.questions),
      lastLog: row.last_log ? String(row.last_log) : null,
      lmsClasses: Number(row.lms_classes),
      lmsLogged: Number(row.lms_logged),
      overdue: Number(row.overdue),
    })),
    unlinkedFaculty: unlinked.map((row) => ({
      id: Number(row.id),
      name: String(row.name ?? ''),
      campuses: ((row.campus_ids as number[]) ?? []).map(
        (id) => names.get(Number(id)) ?? `Campus ${id}`
      ),
      classes: Number(row.classes),
    })),
    syllabi: allSyllabi
      .filter((item) => semesterRunsIn(item.semester, term))
      .map((item) => ({
        id: item.id,
        track: item.track,
        program: item.program,
        semester: item.semester,
        name: item.name,
        batch: batchInSemester(item.semester, term),
      })),
  });
}

async function batchDetail(viewer: Viewer, url: URL): Promise<Response> {
  const term = termParam(url);
  const campus = Number(url.searchParams.get('campus'));
  const program = PROGRAMS.find((item) => item === url.searchParams.get('program'));
  const year = Number(url.searchParams.get('year'));
  if (!campus || !program || !year) return json(400, { error: 'Which batch?' });
  if (!seesCampus(viewer, campus)) return json(403, { error: 'Not your campus.' });
  const semester = semesterOf(year, term);
  const logs = await db().query(
    `${LOG_SELECT(`l.campus_id = $1 and l.program = $2 and l.admission_year = $3
       and l.class_date between $4::date and $5::date`)}
     order by l.class_date desc, l.start_time desc nulls last`,
    [campus, program, year, term.from, term.to]
  );
  const syllabus =
    (await syllabi()).find(
      (item) => item.track === 'coding' && item.program === program && item.semester === semester
    ) ?? null;
  return json(200, { term, semester, syllabus, logs: logs.map(logRow) });
}

// --- Handler ----------------------------------------------------------------------------------

async function handler(request: Request): Promise<Response> {
  if (!process.env.DATABASE_URL || currentApp() !== 'vertex')
    return json(404, { error: 'Not here' });
  const viewer = await sessionViewer(request, { trainers: true });
  if (!viewer) return json(401, { error: 'Login required' });
  try {
    if (request.method === 'GET') {
      const url = new URL(request.url);
      const view = url.searchParams.get('view');
      if (view === 'syllabi') return json(200, { syllabi: await syllabi() });
      if (view === 'count') return await pendingCount(viewer);
      if (view === 'mine') {
        if (viewer.role !== 'trainer')
          return json(403, { error: 'Only trainers have classes to log.' });
        return await mine(viewer, url);
      }
      if (viewer.role === 'trainer')
        return json(403, { error: 'Trainers see only their own classes.' });
      if (view === 'review') return await review(viewer, url);
      if (view === 'overview') return await overview(viewer, url);
      if (view === 'batch') return await batchDetail(viewer, url);
      return json(400, { error: 'Unknown view' });
    }
    if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (body.action === 'log') return await saveLog(viewer, body);
    if (body.action === 'delete') return await deleteLog(viewer, body);
    if (body.action === 'review') return await decide(viewer, body);
    if (body.action === 'syllabus') return await saveSyllabus(viewer, body);
    if (body.action === 'archive') return await archiveSyllabus(viewer, body);
    return json(400, { error: 'Unknown action' });
  } catch (error) {
    console.error('[delivery]', error);
    return json(503, { error: 'Could not reach the class logs. Try again in a minute.' });
  }
}

export default forApp(handler);
