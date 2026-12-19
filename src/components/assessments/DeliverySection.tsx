import { useState } from 'react';
import {
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  GraduationCap,
  Hourglass,
  NotebookPen,
  Users,
} from 'lucide-react';

import { AnimatedRing } from '@/components/common/AnimatedRing';
import { lmsDate, type CampusDelivery } from '@/lib/assessments';
import { sectionSyllabus, type TopicStatus } from '@/lib/deliverySyllabus';
import { cohortLabel } from '@/lib/cohorts';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';

const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** Delivered against allocated: green from 75%, amber from 40%. */
const paceColor = (pct: number) => (pct >= 75 ? '#10b981' : pct >= 40 ? '#f59e0b' : '#ef4444');
/** Hours awaiting verification. */
const PENDING = '#f59e0b';

type SectionRowData = CampusDelivery['sections'][number];

/** One batch and section: its hours, and when opened, its syllabus topic by topic. */
function SectionRow({ row, data }: { row: SectionRowData; data: CampusDelivery }) {
  const [open, setOpen] = useState(false);
  const pct = share(row.delivered, row.allocated);
  const syllabus = sectionSyllabus(row, data);
  const started = syllabus.topics.filter((topic) => topic.status !== 'not').length;
  return (
    <li className={cn('rounded-xl transition', open && 'bg-slate-50/80 dark:bg-slate-800/30')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full rounded-xl px-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
      >
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            <ChevronRight
              className={cn('size-3.5 shrink-0 text-slate-400 transition', open && 'rotate-90')}
              aria-hidden
            />
            <span className="truncate">
              {cohortLabel(row.program, row.batch_year)}
              {row.section && <span className="text-slate-500"> · Section {row.section}</span>}
            </span>
          </span>
          <span className="shrink-0 text-xs text-slate-500 tabular-nums">
            {syllabus.topics.length > 0 && (
              <span className="mr-2 hidden sm:inline">
                {started}/{syllabus.topics.length} topics
              </span>
            )}
            <b className="text-slate-800">{row.delivered}</b> / {row.allocated} h
            {row.allocated > 0 && (
              <b className="ml-1.5" style={{ color: paceColor(pct) }}>
                {pct}%
              </b>
            )}
          </span>
        </div>
        <div className="mt-1 pl-5">
          <Bar value={pct} pending={share(row.pending, row.allocated)} color={paceColor(pct)} />
        </div>
      </button>
      {open && <SectionSyllabus syllabus={syllabus} />}
    </li>
  );
}

const STATUS: Record<TopicStatus, { label: string; chip: string; dot: string }> = {
  done: {
    label: 'Completed',
    chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
    dot: 'bg-[#10b981] text-white',
  },
  progress: {
    label: 'In Progress',
    chip: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    dot: 'bg-amber-400 text-white',
  },
  pending: {
    label: 'Awaiting Verification',
    chip: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
    dot: 'bg-sky-400 text-white',
  },
  not: {
    label: 'Not Started',
    chip: 'bg-slate-100 text-slate-500',
    dot: 'bg-slate-100 text-slate-500',
  },
};

function SectionSyllabus({ syllabus }: { syllabus: ReturnType<typeof sectionSyllabus> }) {
  const { topics, other, latest } = syllabus;
  if (!topics.length && !other.length) {
    return (
      <p className="px-3 pb-3 text-xs text-slate-500">
        No syllabus or class logs for this batch this term yet.
      </p>
    );
  }
  const count = (status: TopicStatus) => topics.filter((topic) => topic.status === status).length;
  const subtopics = topics.reduce((sum, topic) => sum + topic.subtopics, 0);
  const subtopicsDone = topics.reduce((sum, topic) => sum + topic.subtopicsDone, 0);
  const curricula = [...new Set(topics.map((topic) => topic.curriculum))];
  return (
    <div className="px-3 pt-1 pb-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span>
          <b className="text-emerald-700 dark:text-emerald-300">{count('done')}</b> completed
        </span>
        <span>
          <b className="text-amber-700 dark:text-amber-300">{count('progress')}</b> in progress
        </span>
        {count('pending') > 0 && (
          <span>
            <b className="text-sky-700 dark:text-sky-300">{count('pending')}</b> awaiting
            verification
          </span>
        )}
        <span>
          <b>{count('not')}</b> not started
        </span>
        {subtopics > 0 && (
          <span>
            Subtopics{' '}
            <b>
              {subtopicsDone}/{subtopics}
            </b>{' '}
            ({share(subtopicsDone, subtopics)}%)
          </span>
        )}
      </div>
      {latest && (
        <p className="mt-1 text-xs text-slate-500">
          Latest class: <b className="text-slate-700 dark:text-slate-200">{latest.topic}</b>,{' '}
          {lmsDate(latest.last_class!)}
        </p>
      )}
      {curricula.map((curriculum) => (
        <div key={curriculum} className="mt-2">
          {curricula.length > 1 && (
            <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              {curriculum}
            </p>
          )}
          <ol className="space-y-1">
            {topics
              .filter((topic) => topic.curriculum === curriculum)
              .map((topic) => (
                <li
                  key={topic.topic}
                  className="bg-surface rounded-lg border border-slate-100 px-2.5 py-1.5"
                  title={
                    topic.taught.length ? `Subtopics taught: ${topic.taught.join(', ')}` : undefined
                  }
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                        STATUS[topic.status].dot
                      )}
                    >
                      {topic.status === 'done' ? '✓' : topic.order}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {topic.topic}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                        STATUS[topic.status].chip
                      )}
                    >
                      {STATUS[topic.status].label}
                    </span>
                  </div>
                  {topic.status !== 'not' && (
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-7 text-[11px] text-slate-500 tabular-nums">
                      {topic.subtopics > 0 && (
                        <span className="flex items-center gap-1.5">
                          <span className="block h-1 w-16 overflow-hidden rounded-full bg-slate-100">
                            <span
                              className="block h-full bg-[#10b981]"
                              style={{ width: `${share(topic.subtopicsDone, topic.subtopics)}%` }}
                            />
                          </span>
                          {topic.subtopicsDone}/{topic.subtopics} subtopics
                        </span>
                      )}
                      <span>
                        {topic.classes} class{topic.classes === 1 ? '' : 'es'} · {topic.hours} h
                      </span>
                      {topic.pending > 0 && (
                        <span className="text-amber-600">
                          {topic.pending} awaiting verification
                        </span>
                      )}
                      {topic.lastClass && <span>last {lmsDate(topic.lastClass)}</span>}
                    </div>
                  )}
                  {topic.taught.length > 0 && topic.status !== 'done' && (
                    <p className="mt-0.5 truncate pl-7 text-[11px] text-slate-400">
                      Taught: {topic.taught.join(' · ')}
                    </p>
                  )}
                </li>
              ))}
          </ol>
        </div>
      ))}
      {other.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-500">
          Also logged, outside this batch&rsquo;s syllabus:{' '}
          {other.map((item) => `${item.topic} (${item.classes})`).join(', ')}
        </p>
      )}
    </div>
  );
}

function Bar({ value, pending = 0, color }: { value: number; pending?: number; color: string }) {
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
      <div
        className="bar-fill h-full"
        style={{ width: `${Math.min(100, value)}%`, background: color }}
      />
      {pending > 0 && (
        <div
          className="h-full opacity-60"
          style={{
            width: `${Math.min(100 - Math.min(100, value), pending)}%`,
            background: PENDING,
          }}
        />
      )}
    </div>
  );
}

type Trainer = CampusDelivery['trainers'][number];

/** One trainer: verified and awaiting hours, classes, problems solved, attendance. */
function TrainerRow({ trainer, peak }: { trainer: Trainer; peak: number }) {
  return (
    <li className="py-2.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate font-medium">{trainer.name}</span>
          <span className="text-xs text-slate-500">
            {trainer.classes} classes · {trainer.problems.toLocaleString('en-IN')} problems
            {trainer.attendance !== null && ` · ${trainer.attendance}% attendance`}
            {` · last logged ${lmsDate(trainer.last_logged)}`}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <b className="text-base">{trainer.hours} h</b>
          {trainer.pending_hours > 0 && (
            <span className="block text-[11px] font-semibold text-amber-600">
              +{trainer.pending_hours} h awaiting
            </span>
          )}
        </span>
      </div>
      <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
        <span
          className="bar-fill bg-brand-500 h-full"
          style={{ width: `${(trainer.hours / peak) * 100}%` }}
        />
        <span
          className="h-full opacity-60"
          style={{ width: `${(trainer.pending_hours / peak) * 100}%`, background: PENDING }}
        />
      </div>
      {trainer.rejected > 0 && (
        <p className="mt-1 text-[11px] text-red-600">
          Rejected at Verification: {trainer.rejected}
        </p>
      )}
    </li>
  );
}

/** LMS PRIME coding classes on days the trainer logged nothing in Vertex. */
function NotLogged({ data }: { data: NonNullable<CampusDelivery['unlogged']> }) {
  const range = `${lmsDate(data.from)} – ${lmsDate(data.to)}`;
  if (!data.classes) {
    return (
      <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Every PRIME coding class in the LMS time table ({range}) has a class log that day.
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
        <NotebookPen className="size-4" aria-hidden />
        Classes Not Logged Yet: {data.classes}
      </p>
      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
        Of {data.checked} PRIME coding classes in the LMS time table ({range}), these were on days
        the trainer logged no class in Vertex.
      </p>
      <ul className="mt-2 space-y-1 text-xs">
        {data.trainers.map((trainer) => (
          <li key={trainer.name} className="flex justify-between gap-2">
            <span className="font-medium">{trainer.name}</span>
            <span className="text-slate-500 tabular-nums">
              <b className="text-slate-800">{trainer.classes}</b> · latest {lmsDate(trainer.last)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * PRIME coding domain delivery for a campus: verified hours taught against the hours
 * allocated, by batch and section, by trainer, week by week, and topic by topic through the
 * syllabus. Data from the delivery tracker, copied nightly.
 */
export function DeliverySection({ data }: { data: CampusDelivery | null }) {
  const [allTopics, setAllTopics] = useState(false);
  if (!data) {
    return (
      <section className={cn(panel, 'border-dashed p-5 lg:col-span-3')}>
        <h2 className="text-lg font-bold">Syllabus vs Delivery</h2>
        <p className="mt-1 text-sm text-slate-500">
          No PRIME coding domain classes have been recorded for this selection yet.
        </p>
      </section>
    );
  }

  const done = share(data.delivered, data.allocated);
  const pending = share(data.pending, data.allocated);
  const remaining = Math.max(0, data.allocated - data.delivered - data.pending);
  const curricula = [...new Set(data.topics.map((topic) => topic.curriculum))];
  const covered = data.topics.filter((topic) => topic.hours > 0).length;

  return (
    <section className={cn(panel, 'overflow-hidden lg:col-span-3')}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-0">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <BookOpenCheck className="text-brand-600 dark:text-brand-300 size-5" aria-hidden />
            Syllabus vs Delivery
          </h2>
          <p className="text-sm text-slate-500">
            PRIME coding domain hours this term from trainers' class logs in Vertex: hours planned
            in the syllabus, and how many are approved, awaiting approval and still to go.
            {data.syncedAt && ` Updated ${lmsDate(data.syncedAt, true)}.`}
          </p>
        </div>
      </div>

      {/* Headline: the ring and four facts. */}
      <div className="grid gap-4 p-5 md:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4 rounded-2xl bg-slate-50 p-4">
          <AnimatedRing value={done} size={96} stroke={9} color={(shown) => paceColor(shown)} />
          <div>
            <p className="text-2xl font-extrabold tabular-nums">
              {data.delivered.toLocaleString('en-IN')}
              <span className="text-base font-semibold text-slate-400">
                {' '}
                / {data.allocated.toLocaleString('en-IN')} h
              </span>
            </p>
            <p className="text-xs text-slate-500">verified of allocated</p>
            {data.pending > 0 && (
              <p className="mt-1 text-xs font-semibold text-amber-600">
                +{data.pending} h awaiting verification
              </p>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: CheckCircle2, label: 'Classes', value: data.classes.toLocaleString('en-IN') },
            { icon: Code2, label: 'Problems Solved', value: data.problems.toLocaleString('en-IN') },
            {
              icon: GraduationCap,
              label: 'Class Attendance',
              value: data.attendance === null ? '—' : `${data.attendance}%`,
            },
            { icon: CalendarDays, label: 'Last Class', value: lmsDate(data.last_class) },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="rounded-xl border border-slate-200 p-3">
              <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                <Icon className="size-3.5" aria-hidden />
                {label}
              </dt>
              <dd className="mt-1 text-lg font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="px-5">
        <Bar value={done} pending={pending} color={paceColor(done)} />
        <dl className="mt-3 grid gap-2 sm:grid-cols-3">
          {[
            { label: 'Verified', hours: data.delivered, color: paceColor(done) },
            { label: 'Awaiting Verification', hours: data.pending, color: PENDING },
            { label: 'Still to Go', hours: remaining, color: '#cbd5e1' },
          ].map((part) => (
            <div
              key={part.label}
              className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2"
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: part.color }} />
              <dt className="flex-1 text-xs text-slate-500">{part.label}</dt>
              <dd className="text-sm tabular-nums">
                <b>{part.hours.toLocaleString('en-IN')} h</b>
                <span className="ml-1 text-xs text-slate-500">
                  {share(part.hours, data.allocated)}%
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-slate-500">
          {data.rejected > 0 && <span>Rejected Entries: {data.rejected}</span>}
          {data.invalid > 0 && <span>Left Out (Impossible Duration): {data.invalid}</span>}
          {data.duplicates > 0 && <span>Repeat Submissions Counted Once: {data.duplicates}</span>}
        </div>
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-2">
        {/* By batch and section */}
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold">
            <Hourglass className="size-4 text-slate-400" aria-hidden />
            By Batch and Section
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Open a batch to see its syllabus topic by topic.
          </p>
          <ul className="mt-2 space-y-1">
            {data.sections.map((row) => (
              <SectionRow
                key={`${row.program}-${row.batch_year}-${row.section}`}
                row={row}
                data={data}
              />
            ))}
          </ul>
        </div>

        {/* Trainers and weeks */}
        <div className="space-y-5">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold">
              <Users className="size-4 text-slate-400" aria-hidden />
              By Trainer
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Approved hours, and hours awaiting approval, from their class logs in Vertex.
            </p>
            <ul className="mt-2 divide-y divide-slate-100">
              {data.trainers.map((trainer) => (
                <TrainerRow
                  key={trainer.name}
                  trainer={trainer}
                  peak={Math.max(1, ...data.trainers.map((row) => row.hours + row.pending_hours))}
                />
              ))}
            </ul>
            {data.unlogged && <NotLogged data={data.unlogged} />}
          </div>
          {data.weeks.length > 1 && (
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Clock className="size-4 text-slate-400" aria-hidden />
                Hours Taught Each Week
              </h3>
              <div className="mt-2 flex items-end gap-1" style={{ height: 72 }}>
                {data.weeks.slice(-12).map((week, index, all) => {
                  const peak = Math.max(1, ...all.map((item) => item.hours));
                  return (
                    <div
                      key={week.week}
                      className="group/bar flex h-full flex-1 flex-col justify-end"
                      title={`Week of ${lmsDate(week.week)}: ${week.hours} h`}
                    >
                      <div
                        className="bar-grow bg-brand-500 rounded-t-md"
                        style={{
                          height: `${Math.max(4, (week.hours / peak) * 100)}%`,
                          animationDelay: `${index * 60}ms`,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>{lmsDate(data.weeks.slice(-12)[0].week)}</span>

                <span>{lmsDate(data.weeks.at(-1)!.week)}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* The syllabus, topic by topic */}
      <div className="border-t border-slate-200 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold">Syllabus Coverage</h3>
          <span className="text-xs text-slate-500">
            {covered} of {data.topics.length} topics taught
          </span>
        </div>
        {curricula.map((curriculum) => {
          const topics = data.topics.filter((topic) => topic.curriculum === curriculum);
          const shown = allTopics ? topics : topics.slice(0, 8);
          const peak = Math.max(1, ...topics.map((topic) => topic.hours));
          return (
            <div key={curriculum} className="mt-3">
              {curricula.length > 1 && (
                <p className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  {curriculum}
                </p>
              )}
              <ol className="grid gap-1.5 sm:grid-cols-2">
                {shown.map((topic) => (
                  <li
                    key={topic.topic}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-100 px-3 py-2"
                  >
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                        topic.hours > 0 ? 'bg-[#10b981] text-white' : 'bg-slate-100 text-slate-500'
                      )}
                    >
                      {topic.hours > 0 ? '✓' : topic.topic_order}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" title={topic.topic}>
                        {topic.topic}
                      </span>
                      <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-slate-100">
                        <span
                          className="bar-fill bg-brand-500 block h-full"
                          style={{ width: `${(topic.hours / peak) * 100}%` }}
                        />
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                      {topic.hours > 0 ? `${topic.hours} h` : 'Not yet'}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
        {data.topics.length > 8 && (
          <button
            type="button"
            onClick={() => setAllTopics(!allTopics)}
            className="text-brand-700 dark:text-brand-300 mt-3 text-sm font-semibold hover:underline"
          >
            {allTopics ? 'Show Fewer' : 'Show Every Topic'}
          </button>
        )}
      </div>
    </section>
  );
}
