// The form a trainer fills in for one class: an LMS class (date, time, batch and attendance
// come from the time table) or an extra class not on the LMS. Sent to the campus team for
// approval; a log can be changed until it is approved.

import { useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Clock3, Loader2, Send, Users } from 'lucide-react';

import {
  batchLabel,
  dayText,
  minutesText,
  syllabusFor,
  useSaveLog,
  type ClassLog,
  type LmsClass,
  type MineResponse,
} from '@/lib/delivery';
import { cn } from '@/lib/utils';
import { Dialog, ErrorNote, field, label, primaryButton, quietButton } from './ui';

export type LogSource =
  | { kind: 'lms'; lms: LmsClass }
  | { kind: 'extra' }
  | { kind: 'edit'; log: ClassLog };

const OTHER = '__other';

/** The semester a batch is in on a date (as api/_classlogs.ts). */
export function semesterOn(admissionYear: number, day: string) {
  const year = Number(day.slice(0, 4));
  const july = Number(day.slice(5, 7)) >= 7;
  const academicYear = july ? year : year - 1;
  return (academicYear - admissionYear) * 2 + (july ? 1 : 2);
}

const addMinutes = (start: string | null, minutes: number | null) => {
  if (!start || !minutes) return '';
  const total = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + minutes;
  if (total >= 24 * 60) return '';
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
const span = (start: string, end: string) =>
  start && end
    ? Number(end.slice(0, 2)) * 60 +
      Number(end.slice(3, 5)) -
      (Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)))
    : null;
const numberOrNull = (value: string) => (value.trim() === '' ? null : Number(value));

export function LogForm({
  data,
  source,
  onClose,
  onSaved,
}: {
  data: MineResponse;
  source: LogSource;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const save = useSaveLog();
  const lms =
    source.kind === 'lms'
      ? source.lms
      : source.kind === 'edit' && source.log.lmsSessionId !== null
        ? (data.classes.find((item) => item.lmsSessionId === source.log.lmsSessionId) ?? null)
        : null;
  const log = source.kind === 'edit' ? source.log : null;
  const fromLms = lms !== null || (log !== null && log.lmsSessionId !== null);

  const firstBatch = data.batches[0];
  const [campusId, setCampusId] = useState<number>(
    log?.campusId ?? lms?.campusId ?? firstBatch?.campusId ?? data.campuses[0]?.id ?? 0
  );
  const [program, setProgram] = useState(
    log?.program ?? lms?.program ?? firstBatch?.program ?? 'B.Tech'
  );
  const [admissionYear, setAdmissionYear] = useState<number>(
    log?.admissionYear ?? lms?.admissionYear ?? firstBatch?.admissionYear ?? 0
  );
  const [section, setSection] = useState(log?.section ?? '');
  const [date, setDate] = useState(log?.date ?? lms?.date ?? data.today);
  const [start, setStart] = useState(log?.start ?? lms?.start ?? '');
  const [end, setEnd] = useState(log?.end ?? addMinutes(lms?.start ?? null, lms?.minutes ?? null));
  const [topicId, setTopicId] = useState<string>(log ? (log.topicId ?? OTHER) : '');
  const [topicTitle, setTopicTitle] = useState(log && !log.topicId ? log.topic : '');
  const [subtopics, setSubtopics] = useState<string[]>(log?.subtopics ?? []);
  const [extraSubtopic, setExtraSubtopic] = useState('');
  const [questions, setQuestions] = useState(log?.questions?.toString() ?? '');
  const [present, setPresent] = useState(
    log?.present?.toString() ?? (lms ? String(lms.present) : '')
  );
  const [total, setTotal] = useState(log?.total?.toString() ?? (lms ? String(lms.marked) : ''));
  const [notes, setNotes] = useState(log?.notes ?? '');
  const [allSemesters, setAllSemesters] = useState(false);

  const campusBatches = data.batches.filter((batch) => batch.campusId === campusId);
  const semester = admissionYear ? semesterOn(admissionYear, date) : 0;
  const syllabus = syllabusFor(data.syllabi, program, semester);
  // The topics to choose from: this semester's syllabus, or every syllabus of the program.
  const groups = useMemo(() => {
    const lists = allSemesters
      ? data.syllabi
          .filter((item) => item.program === program)
          .sort((a, b) => a.semester - b.semester)
      : syllabus
        ? [syllabus]
        : [];
    return lists.map((item) => ({
      syllabus: item,
      units: item.topics.reduce<{ unit: string; topics: typeof item.topics }[]>((units, topic) => {
        const unit = topic.unit ?? '';
        const last = units[units.length - 1];
        if (last && last.unit === unit) last.topics.push(topic);
        else units.push({ unit, topics: [topic] });
        return units;
      }, []),
    }));
  }, [allSemesters, data.syllabi, program, syllabus]);
  const topic = data.syllabi.flatMap((item) => item.topics).find((item) => item.id === topicId);
  // A logged topic from another semester's syllabus stays visible when editing.
  const topicElsewhere =
    topic && !groups.some((group) => group.syllabus.topics.some((item) => item.id === topic.id));
  const minutes = span(start, end);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(
      {
        id: log?.id,
        lmsSessionId: lms?.lmsSessionId ?? log?.lmsSessionId ?? null,
        campusId,
        program,
        admissionYear,
        section,
        date,
        start,
        end,
        minutes: minutes ?? 0,
        topicId: topicId && topicId !== OTHER ? topicId : null,
        topicTitle: topicId === OTHER ? topicTitle : '',
        subtopics,
        questions: numberOrNull(questions),
        present: numberOrNull(present),
        total: numberOrNull(total),
        notes,
      },
      {
        onSuccess: () => {
          onSaved(
            log
              ? 'Saved. The log goes back to your campus team for approval.'
              : 'Logged and sent to your campus team for approval.'
          );
          onClose();
        },
      }
    );
  };

  const title = log ? 'Edit Class Log' : fromLms ? 'Log This Class' : 'Add a Class Not on the LMS';

  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {log?.status === 'rejected' && log.reviewNote && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300">
            <b>Sent back by {log.reviewerName ?? 'your campus team'}:</b> {log.reviewNote}
          </p>
        )}

        {fromLms ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm dark:bg-slate-800/40">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-slate-400" aria-hidden />
                {dayText(date)}
              </span>
              {lms?.start && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="size-4 text-slate-400" aria-hidden />
                  {lms.start} · {minutesText(lms.minutes)} on the LMS
                </span>
              )}
              {lms && (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-4 text-slate-400" aria-hidden />
                  {lms.present} of {lms.marked} present
                </span>
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {lms?.campus ?? log?.campus} · from the LMS time table
              {lms?.subject ? ` (${lms.subject})` : ''}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="log-campus" className={label}>
                Campus
              </label>
              <select
                id="log-campus"
                value={campusId}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  setCampusId(id);
                  const first = data.batches.find((batch) => batch.campusId === id);
                  if (first) {
                    setProgram(first.program);
                    setAdmissionYear(first.admissionYear);
                  }
                }}
                className={field}
              >
                {data.campuses.map((campus) => (
                  <option key={campus.id} value={campus.id}>
                    {campus.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="log-date" className={label}>
                Date
              </label>
              <input
                id="log-date"
                type="date"
                required
                min="2026-07-01"
                max={data.today}
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={field}
              />
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="log-batch" className={label}>
              Batch {semester > 0 && <span className="text-slate-400">· semester {semester}</span>}
            </label>
            <select
              id="log-batch"
              required
              value={`${program}|${admissionYear}`}
              onChange={(event) => {
                const [nextProgram, year] = event.target.value.split('|');
                setProgram(nextProgram);
                setAdmissionYear(Number(year));
                setTopicId('');
                setSubtopics([]);
              }}
              className={field}
            >
              {!campusBatches.some(
                (batch) => batch.program === program && batch.admissionYear === admissionYear
              ) &&
                admissionYear > 0 && (
                  <option value={`${program}|${admissionYear}`}>
                    {batchLabel(program, admissionYear)}
                  </option>
                )}
              {!admissionYear && <option value="|0">Choose the batch</option>}
              {campusBatches.map((batch) => (
                <option
                  key={`${batch.program}|${batch.admissionYear}`}
                  value={`${batch.program}|${batch.admissionYear}`}
                >
                  {batchLabel(batch.program, batch.admissionYear)} · semester {batch.semester} ·{' '}
                  {batch.students} students
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="log-section" className={label}>
              Section <span className="text-slate-400">(optional)</span>
            </label>
            <input
              id="log-section"
              list="log-sections"
              value={section}
              maxLength={40}
              onChange={(event) => setSection(event.target.value)}
              placeholder="e.g. A"
              className={field}
            />
            <datalist id="log-sections">
              {data.sections.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="log-start" className={label}>
              Started
            </label>
            <input
              id="log-start"
              type="time"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="log-end" className={label}>
              Ended
            </label>
            <input
              id="log-end"
              type="time"
              required
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className={field}
            />
          </div>
          <div>
            <span className={label}>Length</span>
            <p
              className={cn(
                'rounded-lg border border-transparent py-2 text-sm font-semibold',
                minutes !== null && minutes <= 0 && 'text-red-700'
              )}
            >
              {minutes === null
                ? '–'
                : minutes <= 0
                  ? 'Ends before it starts'
                  : minutesText(minutes)}
              {lms?.minutes && minutes !== null && minutes > 0 && minutes !== lms.minutes && (
                <span className="block text-xs font-normal text-amber-700">
                  LMS says {minutesText(lms.minutes)}
                </span>
              )}
            </p>
          </div>
        </div>

        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="log-topic" className="text-xs font-medium text-slate-600">
              Topic taught
              {syllabus && !allSemesters && (
                <span className="text-slate-400"> · {syllabus.name}</span>
              )}
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={allSemesters}
                onChange={(event) => setAllSemesters(event.target.checked)}
                className="accent-brand-700"
              />
              Show other semesters
            </label>
          </div>
          <select
            id="log-topic"
            required
            value={topicId}
            onChange={(event) => {
              setTopicId(event.target.value);
              setSubtopics([]);
            }}
            className={field}
          >
            <option value="" disabled>
              {groups.length
                ? 'Choose the topic'
                : 'No syllabus for this semester yet: choose “Other”'}
            </option>
            {topicElsewhere && topic && <option value={topic.id}>{topic.title}</option>}
            {groups.map((group) =>
              group.units.map((unit) => (
                <optgroup
                  key={`${group.syllabus.id}|${unit.unit}`}
                  label={[
                    allSemesters ? `Semester ${group.syllabus.semester}` : null,
                    unit.unit || (allSemesters ? null : 'Topics'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  {unit.topics.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.position}. {item.title}
                    </option>
                  ))}
                </optgroup>
              ))
            )}
            <option value={OTHER}>Other (not in the syllabus)…</option>
          </select>
          {topicId === OTHER && (
            <input
              aria-label="The topic you taught"
              required
              maxLength={200}
              value={topicTitle}
              onChange={(event) => setTopicTitle(event.target.value)}
              placeholder="The topic you taught"
              className={cn(field, 'mt-2')}
            />
          )}
        </div>

        {(topic?.subtopics.length || topicId === OTHER || subtopics.length > 0) && (
          <fieldset>
            <legend className={label}>
              Subtopics covered <span className="text-slate-400">(optional)</span>
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([...(topic?.subtopics ?? []), ...subtopics])].map((item) => {
                const checked = subtopics.includes(item);
                return (
                  <label
                    key={item}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
                      checked
                        ? 'border-brand-400 bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-200'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSubtopics(
                          checked
                            ? subtopics.filter((value) => value !== item)
                            : [...subtopics, item]
                        )
                      }
                      className="accent-brand-700 size-3.5"
                    />
                    {item}
                  </label>
                );
              })}
              <span className="inline-flex items-center gap-1">
                <input
                  aria-label="Add a subtopic"
                  value={extraSubtopic}
                  maxLength={160}
                  onChange={(event) => setExtraSubtopic(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && extraSubtopic.trim()) {
                      event.preventDefault();
                      setSubtopics([...new Set([...subtopics, extraSubtopic.trim()])]);
                      setExtraSubtopic('');
                    }
                  }}
                  placeholder="Add another, press Enter"
                  className="bg-surface w-48 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs"
                />
              </span>
            </div>
          </fieldset>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="log-questions" className={label}>
              Questions solved
            </label>
            <input
              id="log-questions"
              type="number"
              inputMode="numeric"
              min={0}
              max={500}
              value={questions}
              onChange={(event) => setQuestions(event.target.value)}
              placeholder={topic?.targetQuestions ? `Target ${topic.targetQuestions}` : '0'}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="log-present" className={label}>
              Students present
            </label>
            <input
              id="log-present"
              type="number"
              inputMode="numeric"
              min={0}
              value={present}
              onChange={(event) => setPresent(event.target.value)}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="log-total" className={label}>
              Class strength
            </label>
            <input
              id="log-total"
              type="number"
              inputMode="numeric"
              min={0}
              value={total}
              onChange={(event) => setTotal(event.target.value)}
              className={field}
            />
          </div>
        </div>

        <div>
          <label htmlFor="log-notes" className={label}>
            Notes <span className="text-slate-400">(optional)</span>
          </label>
          <textarea
            id="log-notes"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Problems practised, what to revise, anything your campus team should know"
            className={field}
          />
        </div>

        {save.error && <ErrorNote>{save.error.message}</ErrorNote>}

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" onClick={onClose} className={quietButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending || !admissionYear || (minutes !== null && minutes <= 0)}
            className={primaryButton}
          >
            {save.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Send className="size-4" aria-hidden />
            )}
            {log ? 'Save and Send for Approval' : 'Send for Approval'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
