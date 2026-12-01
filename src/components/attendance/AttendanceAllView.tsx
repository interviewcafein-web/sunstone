// Campuses → Academics → Attendance, for every campus (or one): this term's class attendance by
// program → batch → campus, split into the university's own subjects, PRIME Coding and ELQ
// (Aptitude, Communication), with the last twelve weeks' trend. Opening a campus shows each
// university subject with its faculty and each PRIME track with its trainers, and the average of
// the two (api/_attendance.ts). Below: subjects under 65%, lowest first.

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Layers } from 'lucide-react';

import { Chevron, groupBy, useFold } from '@/components/coding-domain/grouped';
import { ExportButtons } from '@/components/common/ExportButtons';
import {
  KINDS,
  attColor,
  attTone,
  isPrime,
  rate,
  weekly,
  type AttendanceAll,
  type SubjectRow,
  type WeekRow,
} from '@/lib/attendanceAll';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import type { ExportColumn } from '@/lib/exportTable';
import { stageOf } from '@/lib/programs';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';
const td = 'px-2 py-2 text-right tabular-nums';
const LOW = 65;
// Fewer classes than this are too few to judge a subject by.
const MIN_CLASSES = 5;
const pctText = (value: number | null) => (value == null ? '—' : `${value}%`);

function Title({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: typeof Layers;
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Icon className="text-brand-700 dark:text-brand-300 size-4.5" aria-hidden />
          {title}
        </h2>
        {description && <p className="text-sm text-slate-500">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

function Spark({ points }: { points: (number | null)[] }) {
  const known = points.filter((value): value is number => value != null);
  if (known.length < 2) return <span className="text-xs text-slate-400">—</span>;
  const w = 84;
  const h = 22;
  const step = w / (points.length - 1);
  const y = (value: number) => h - 2 - ((value - 30) / 70) * (h - 4);
  const path = points
    .map((value, index) => (value == null ? null : `${index * step},${y(Math.max(30, value))}`))
    .filter(Boolean)
    .join(' ');
  const last = known[known.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label={`Latest week ${last}%`}>
      <polyline
        className="spark-draw"
        pathLength={1}
        points={path}
        fill="none"
        stroke={attColor(last)}
        strokeWidth={1.8}
      />
    </svg>
  );
}

/** One campus × program × batch this term. */
interface BatchRow {
  key: string;
  campus_id: number;
  campus: string;
  program: string;
  year: number;
  subjects: SubjectRow[];
  weeks: WeekRow[];
}

const ofKind = (rows: BatchRow[], kind: string) =>
  rows.flatMap((row) => row.subjects.filter((subject) => subject.kind === kind));
const allSubjects = (rows: BatchRow[]) => rows.flatMap((row) => row.subjects);
const lowest = (rows: BatchRow[]) =>
  allSubjects(rows)
    .filter((subject) => subject.marked >= 30 && subject.classes >= MIN_CLASSES)
    .map((subject) => ({ subject, pct: rate([subject])! }))
    .sort((a, b) => a.pct - b.pct)[0];

function Cells({ rows }: { rows: BatchRow[] }) {
  const classes = allSubjects(rows).reduce((sum, subject) => sum + subject.classes, 0);
  const low = lowest(rows);
  const all = rate(allSubjects(rows));
  return (
    <>
      <td className={td}>{classes.toLocaleString('en-IN')}</td>
      {KINDS.map((kind) => {
        const value = rate(ofKind(rows, kind.id));
        return (
          <td key={kind.id} className={cn(td, attTone(value))}>
            {pctText(value)}
          </td>
        );
      })}
      <td className={cn(td, 'font-bold', attTone(all))}>{pctText(all)}</td>
      <td className="px-2 py-1">
        <Spark points={weekly(rows.flatMap((row) => row.weeks)).map((week) => week.pct)} />
      </td>
      <td
        className="max-w-48 truncate px-2 py-2 text-xs text-slate-600"
        title={low?.subject.subject}
      >
        {low && low.pct < LOW ? (
          <>
            <span className="font-semibold text-red-600">{low.pct}%</span> {low.subject.subject}
          </>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
    </>
  );
}

export interface AttendanceAllViewProps {
  data: AttendanceAll;
  campus?: number;
  program?: string;
  batch?: number;
  scope: string;
  onPick: (patch: { campus?: number }) => void;
}

export default function AttendanceAllView({
  data,
  campus,
  program,
  batch,
  scope,
  onPick,
}: AttendanceAllViewProps) {
  const rows = useMemo(() => {
    const keyOf = (row: { campus_id: number; program: string; admission_year: number }) =>
      `${row.campus_id}|${row.program}|${row.admission_year}`;
    const weeksBy = groupBy(data.weeks, keyOf);
    const weeks = new Map(weeksBy);
    return groupBy(
      data.subjects.filter(
        (row) =>
          row.term === 'current' &&
          (!program || row.program === program) &&
          (!batch || row.admission_year === batch) &&
          stageOf(row.program, row.admission_year) !== 'passed'
      ),
      keyOf
    ).map(
      ([key, subjects]): BatchRow => ({
        key,
        campus_id: subjects[0].campus_id,
        campus: subjects[0].campus,
        program: subjects[0].program,
        year: subjects[0].admission_year,
        subjects,
        weeks: weeks.get(key) ?? [],
      })
    );
  }, [data, program, batch]);

  if (!rows.length) {
    return (
      <div className={cn(panel, 'border-dashed p-8 text-center')}>
        <p className="font-semibold text-slate-700">No Classes Here This Term</p>
        <p className="mt-1 text-sm text-slate-500">Change the campus, program or batch.</p>
      </div>
    );
  }
  const subjects = allSubjects(rows);
  const elq = subjects.filter((row) => row.kind === 'apt' || row.kind === 'comm');
  const lows = subjects.filter(
    (row) => row.marked >= 30 && row.classes >= MIN_CLASSES && (rate([row]) ?? 100) < LOW
  );
  const unmarked = subjects.reduce((sum, row) => sum + (row.unmarked ?? 0), 0);
  const term = new Date(data.terms.current).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
  return (
    <>
      <p className="max-w-4xl text-xs text-slate-500">
        Class attendance from the LMS timetable since {term} (this term): present out of marked, for
        the university&rsquo;s own subjects, PRIME Coding and ELQ. A class counts for the batch it
        was held for. B.Tech includes BE.
        {unmarked > 0 &&
          ` ${unmarked.toLocaleString('en-IN')} classes with nobody marked present are left out (attendance most likely not entered).`}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            [
              'All Classes',
              rate(subjects),
              `${subjects.reduce((s, r) => s + r.classes, 0).toLocaleString('en-IN')} classes`,
            ],
            ['University', rate(subjects.filter((r) => r.kind === 'university')), 'own subjects'],
            ['PRIME Coding', rate(subjects.filter((r) => r.kind === 'coding')), 'domain classes'],
            ['ELQ', rate(elq), 'aptitude and communication'],
          ] as const
        ).map(([label, value, note]) => (
          <div key={label} className={cn(panel, 'p-4')}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className={cn('text-2xl font-bold tabular-nums', attTone(value))}>
              {pctText(value)}
            </p>
            <p className="text-xs text-slate-500">{note}</p>
          </div>
        ))}
        <div className={cn(panel, 'p-4')}>
          <p className="text-xs text-slate-500">Below {LOW}%</p>
          <p
            className={cn(
              'text-2xl font-bold tabular-nums',
              lows.length ? 'text-red-600' : 'text-emerald-600'
            )}
          >
            {lows.length.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-slate-500">subjects, campus by campus</p>
        </div>
      </div>
      <ProgramTable rows={rows} allCampuses={!campus} scope={scope} onPick={onPick} />
      <LowSubjects rows={rows} scope={scope} />
    </>
  );
}

// --- Program → batch → campus ------------------------------------------------------------------

function ProgramTable({
  rows,
  allCampuses,
  scope,
  onPick,
}: {
  rows: BatchRow[];
  allCampuses: boolean;
  scope: string;
  onPick: AttendanceAllViewProps['onPick'];
}) {
  const programFold = useFold(true);
  // One campus: its batches show their subjects straight away.
  const batchFold = useFold(!allCampuses);
  const detailFold = useFold(false);
  const programs = groupBy(rows, (row) => row.program)
    .map(([name, list]) => ({
      program: name,
      rows: list,
      batches: groupBy(list, (row) => String(row.year))
        .map(([year, items]) => ({
          year: Number(year),
          rows: items.sort((a, b) => a.campus.localeCompare(b.campus)),
        }))
        .sort((a, b) => b.year - a.year),
    }))
    .sort((a, b) => compareProgram(a.program, b.program));
  const columns: ExportColumn<BatchRow>[] = [
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Program', value: (row) => row.program },
    { header: 'Batch', value: (row) => row.year },
    { header: 'Classes', value: (row) => allSubjects([row]).reduce((s, r) => s + r.classes, 0) },
    ...KINDS.map(
      (kind): ExportColumn<BatchRow> => ({
        header: `${kind.label} %`,
        value: (row) => rate(ofKind([row], kind.id)),
      })
    ),
    { header: 'All classes %', value: (row) => rate(allSubjects([row])) },
  ];
  const head = 'px-2 py-1.5 text-right font-semibold whitespace-nowrap';
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Layers}
        title={allCampuses ? 'Program → Batch → Campus' : 'Program → Batch'}
        description={
          allCampuses
            ? 'Open a batch for its campuses, and a campus for each subject with its faculty and each PRIME track with its trainers.'
            : 'Open a batch for each subject with its faculty and each PRIME track with its trainers.'
        }
        aside={
          <ExportButtons
            name={`attendance-${scope}`}
            sheet="Attendance"
            columns={columns}
            rows={rows}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[60rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Program, Batch and Campus</th>
              <th className={head}>Classes</th>
              {KINDS.map((kind) => (
                <th key={kind.id} className={head} title={kind.label}>
                  {kind.short}
                </th>
              ))}
              <th className={head}>All</th>
              <th className="px-2 py-1.5 font-semibold">12 Weeks</th>
              <th className="px-2 py-1.5 font-semibold">Lowest Subject</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {programs.map(({ program, rows: list, batches }) => {
              const open = programFold.isOpen(program);
              return (
                <Fragment key={program}>
                  <tr
                    onClick={() => programFold.toggle(program)}
                    className="cursor-pointer border-b border-slate-200 bg-slate-50 font-semibold hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                  >
                    <td className="py-2 pr-2 pl-1">
                      <span className="flex items-center gap-1.5 font-bold">
                        <Chevron open={open} />
                        {program}
                        <span className="text-xs font-normal text-slate-500">
                          · {batches.length} batches
                        </span>
                      </span>
                    </td>
                    <Cells rows={list} />
                  </tr>
                  {open &&
                    batches.map(({ year, rows: items }) => {
                      const key = `${program}|${year}`;
                      const bopen = batchFold.isOpen(key);
                      const single = items.length === 1 && !allCampuses;
                      return (
                        <Fragment key={key}>
                          <tr
                            onClick={() => batchFold.toggle(key)}
                            className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                          >
                            <td className="py-2 pr-2 pl-6">
                              <span className="flex items-center gap-1.5 font-semibold">
                                <Chevron open={bopen} />
                                {cohortLabel(program, year)}
                                {stageOf(program, year) === 'placement' && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                                    Placement Year
                                  </span>
                                )}
                                {allCampuses && (
                                  <span className="text-xs font-normal text-slate-500">
                                    · {items.length} campus{items.length === 1 ? '' : 'es'}
                                  </span>
                                )}
                              </span>
                            </td>
                            <Cells rows={items} />
                          </tr>
                          {bopen && single && (
                            <tr className="border-b border-slate-100">
                              <td colSpan={10} className="px-2 py-3 pl-10">
                                <Detail row={items[0]} />
                              </td>
                            </tr>
                          )}
                          {bopen &&
                            !single &&
                            items.map((row) => {
                              const dopen = detailFold.isOpen(row.key);
                              return (
                                <Fragment key={row.key}>
                                  <tr
                                    onClick={() => detailFold.toggle(row.key)}
                                    className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                                  >
                                    <td className="py-1.5 pr-2 pl-12">
                                      <span className="flex items-center gap-1.5">
                                        <Chevron open={dopen} />
                                        {row.campus}
                                        <button
                                          type="button"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            onPick({ campus: row.campus_id });
                                          }}
                                          className="text-brand-700 text-xs hover:underline"
                                        >
                                          Open
                                        </button>
                                      </span>
                                    </td>
                                    <Cells rows={[row]} />
                                  </tr>
                                  {dopen && (
                                    <tr className="border-b border-slate-100">
                                      <td colSpan={10} className="px-2 py-3 pl-16">
                                        <Detail row={row} />
                                      </td>
                                    </tr>
                                  )}
                                </Fragment>
                              );
                            })}
                        </Fragment>
                      );
                    })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// --- One campus batch: subjects with faculty, PRIME tracks with trainers ------------------------

function AttBar({ value }: { value: number | null }) {
  return (
    <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
      <span
        className="bar-fill block h-full rounded-full"
        style={{ width: `${value ?? 0}%`, background: attColor(value) }}
      />
    </span>
  );
}

function SubjectList({
  title,
  rows,
  empty,
}: {
  title: ReactNode;
  rows: SubjectRow[];
  empty: string;
}) {
  const avg = rate(rows);
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <h4 className="mb-2 flex items-center justify-between gap-2 text-sm font-bold">
        {title}
        <span
          className={cn(
            'rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800',
            attTone(avg)
          )}
        >
          Avg {pctText(avg)}
        </span>
      </h4>
      {rows.length ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] text-slate-500">
              <th className="pb-1 font-semibold">Subject</th>
              <th className="w-28 pb-1 text-right font-semibold">Attendance</th>
              <th className="pb-1 pl-3 font-semibold">Faculty</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {rows.map((row) => {
              const value = rate([row]);
              return (
                <tr
                  key={`${row.kind}|${row.subject}`}
                  className="border-t border-slate-100 align-top"
                >
                  <td className="py-1.5 pr-2">
                    {row.subject}
                    <span className="block text-[11px] text-slate-400">
                      {row.classes} classes
                      {row.unmarked ? ` · ${row.unmarked} not marked` : ''}
                    </span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    <b className={attTone(value)}>{pctText(value)}</b>
                    <AttBar value={value} />
                  </td>
                  <td className="py-1.5 pl-3 text-xs text-slate-500">
                    {row.faculty.join(', ') || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
}

function Detail({ row }: { row: BatchRow }) {
  const byMarks = (a: SubjectRow, b: SubjectRow) => b.marked - a.marked;
  const uni = row.subjects.filter((s) => !isPrime(s.kind)).sort(byMarks);
  const prime = row.subjects
    .filter((s) => isPrime(s.kind))
    .sort(
      (a, b) =>
        ['coding', 'apt', 'comm', 'prime'].indexOf(a.kind) -
          ['coding', 'apt', 'comm', 'prime'].indexOf(b.kind) || byMarks(a, b)
    );
  const uniAvg = rate(uni);
  const primeAvg = rate(prime);
  const known = [uniAvg, primeAvg].filter((value): value is number => value != null);
  const both = known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <SubjectList
          title="University Attendance"
          rows={uni}
          empty="No university classes this term."
        />
        <SubjectList
          title="PRIME Attendance (Coding and ELQ)"
          rows={prime}
          empty="No PRIME classes this term."
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/40">
        <div>
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            All Average · University + PRIME
          </p>
          <p className={cn('text-2xl font-bold tabular-nums', attTone(both))}>{pctText(both)}</p>
        </div>
        <p className="text-sm text-slate-500">
          University {pctText(uniAvg)} · PRIME {pctText(primeAvg)}
        </p>
      </div>
    </div>
  );
}

// --- Subjects under 65% --------------------------------------------------------------------------

interface LowRow {
  row: BatchRow;
  subject: SubjectRow;
  pct: number;
}

function LowSubjects({ rows, scope }: { rows: BatchRow[]; scope: string }) {
  const [kind, setKind] = useState<'all' | 'university' | 'prime'>('all');
  const [limit, setLimit] = useState(15);
  const all: LowRow[] = rows
    .flatMap((row) =>
      row.subjects
        .filter((subject) => subject.marked >= 30 && subject.classes >= MIN_CLASSES)
        .map((subject) => ({ row, subject, pct: rate([subject])! }))
    )
    .filter((item) => item.pct < LOW)
    .sort((a, b) => a.pct - b.pct);
  const list = all.filter(
    (item) => kind === 'all' || (kind === 'prime') === isPrime(item.subject.kind)
  );
  if (!all.length) return null;
  const columns: ExportColumn<LowRow>[] = [
    { header: 'Campus', value: ({ row }) => row.campus },
    { header: 'Batch', value: ({ row }) => cohortLabel(row.program, row.year) },
    { header: 'Subject', value: ({ subject }) => subject.subject },
    {
      header: 'Type',
      value: ({ subject }) => KINDS.find((k) => k.id === subject.kind)?.label ?? 'PRIME (other)',
    },
    { header: 'Attendance %', value: ({ pct }) => pct },
    { header: 'Classes', value: ({ subject }) => subject.classes },
    { header: 'Faculty', value: ({ subject }) => subject.faculty.join(', ') },
    { header: 'Last class', value: ({ subject }) => subject.last_class },
  ];
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={AlertTriangle}
        title={`Subjects Below ${LOW}%`}
        description="This term, lowest first: the classes to raise with the campus and the faculty."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All'],
                ['university', 'University'],
                ['prime', 'PRIME'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={kind === id}
                onClick={() => setKind(id)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-semibold',
                  kind === id ? 'bg-brand-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                {label}
              </button>
            ))}
            <ExportButtons
              name={`low-attendance-${scope}`}
              sheet="Below 65%"
              columns={columns}
              rows={list}
            />
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Subject</th>
              <th className="px-2 py-1.5 font-semibold">Campus and Batch</th>
              <th className="px-2 py-1.5 text-right font-semibold">Attendance</th>
              <th className="px-2 py-1.5 text-right font-semibold">Classes</th>
              <th className="px-2 py-1.5 font-semibold">Faculty</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {list.slice(0, limit).map(({ row, subject, pct }) => (
              <tr key={`${row.key}|${subject.subject}`} className="border-b border-slate-100">
                <td className="py-1.5 pr-2">
                  {subject.subject}
                  {isPrime(subject.kind) && (
                    <span className="ml-1.5 rounded-full bg-blue-50 px-1.5 py-px text-[10px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">
                      PRIME
                    </span>
                  )}
                </td>
                <td className="px-2 py-1.5 text-xs text-slate-600">
                  {row.campus} · {cohortLabel(row.program, row.year)}
                </td>
                <td className={cn(td, 'font-semibold', attTone(pct))}>{pct}%</td>
                <td className={td}>{subject.classes}</td>
                <td className="px-2 py-1.5 text-xs text-slate-500">
                  {subject.faculty.join(', ') || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + 30)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          Show More ({(list.length - limit).toLocaleString('en-IN')} left)
        </button>
      )}
    </section>
  );
}
