// AMCAT Mock Tests compared (Campuses → PRIME → Coding → Mock Tests, and a summary on the
// Overview): Mock Test 1, 2, 3… side by side for every campus, opening into programs, batches and
// each student's scores, with highlights and leaderboards.
//
// Progress is each student's change from their first mock taken to their latest, averaged over
// the students who took two or more. A campus is then not judged on who happened to sit a later
// test (Mock 3 goes to fewer campuses than Mock 1).

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Rocket,
  Search,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserX,
  type LucideIcon,
} from 'lucide-react';

import { CountUp } from '@/components/motion';
import { ExportButtons } from '@/components/common/ExportButtons';
import { InlineLoader } from '@/components/common/PageLoader';
import {
  bandOf,
  filterStudents,
  mockAverage,
  mockNumbers,
  pct,
  useCodingDomain,
  type CodingStudent,
} from '@/lib/codingDomain';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import type { ExportColumn } from '@/lib/exportTable';
import { cn } from '@/lib/utils';

import { Card, Delta, Title, known } from './amcat-ui';
import { Chevron, groupBy } from './grouped';
import type { TabProps } from './types';

/** A campus or batch is ranked in the highlights once this many students count. */
const MIN_GROUP = 10;

// --- Adding up ----------------------------------------------------------------------------------

interface MockStat {
  n: string;
  /** Released to, took it, and the average score of those who took it. */
  released: number;
  taken: number;
  average: number | null;
  participation: number | null;
  /** Average change from the mock before, over the students who took both. */
  change: number | null;
}

interface Summary {
  students: number;
  stats: MockStat[];
  /** Average change from each student's first mock to their latest (two or more taken). */
  progress: number | null;
  compared: number;
  improved: number;
  dropped: number;
  /** Average of the students' mock averages. */
  average: number | null;
  /** Share of students who took every mock released to them. */
  tookAll: number | null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) =>
  values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;

/** A student's taken mocks in order. */
const takenScores = (row: CodingStudent, numbers: string[]) =>
  numbers
    .map((n) => ({ n, score: row.mocks[n] }))
    .filter((item): item is { n: string; score: number } => typeof item.score === 'number');

/** First and latest mock taken, when a student took two or more. */
function studentProgress(row: CodingStudent, numbers: string[]) {
  const taken = takenScores(row, numbers);
  if (taken.length < 2) return null;
  const first = taken[0];
  const last = taken[taken.length - 1];
  return { first, last, change: last.score - first.score };
}

function summarise(rows: CodingStudent[], numbers: string[]): Summary {
  const stats = numbers.map((n, index): MockStat => {
    const released = rows.filter((row) => n in row.mocks);
    const taken = known(released.map((row) => row.mocks[n]));
    const before = numbers[index - 1];
    const pairs = before
      ? rows.flatMap((row) => {
          const now = row.mocks[n];
          const then = row.mocks[before];
          return typeof now === 'number' && typeof then === 'number' ? [now - then] : [];
        })
      : [];
    return {
      n,
      released: released.length,
      taken: taken.length,
      average: mean(taken),
      participation: pct(taken.length, released.length),
      change: mean(pairs),
    };
  });
  const changes = known(rows.map((row) => studentProgress(row, numbers)?.change));
  const withMocks = rows.filter((row) => numbers.some((n) => n in row.mocks));
  const tookAll = withMocks.filter((row) =>
    numbers.every((n) => !(n in row.mocks) || typeof row.mocks[n] === 'number')
  ).length;
  return {
    students: withMocks.length,
    stats,
    progress: mean(changes),
    compared: changes.length,
    improved: changes.filter((change) => change > 0).length,
    dropped: changes.filter((change) => change < 0).length,
    average: mean(known(withMocks.map(mockAverage))),
    tookAll: pct(tookAll, withMocks.length),
  };
}

/** The latest mock a group sat, with its average. */
const latestOf = (summary: Summary) =>
  [...summary.stats].reverse().find((stat) => stat.taken > 0) ?? null;

interface Group {
  key: string;
  label: string;
  level: number;
  campusId: number | null;
  rows: CodingStudent[];
  summary: Summary;
  children: Group[];
}

/** Campus (when every campus is in view) → program → batch. */
function buildTree(students: CodingStudent[], numbers: string[], allCampuses: boolean): Group[] {
  const withMocks = students.filter((row) => numbers.some((n) => n in row.mocks));
  const batches = (prefix: string, rows: CodingStudent[], level: number): Group[] =>
    groupBy(rows, (row) => String(row.year ?? ''))
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([year, list]) => ({
        key: `${prefix}|${year}`,
        label: cohortLabel(list[0].program, list[0].year) || 'No batch',
        level,
        campusId: list[0].campusId,
        rows: list,
        summary: summarise(list, numbers),
        children: [],
      }));
  const programs = (prefix: string, rows: CodingStudent[], level: number): Group[] =>
    groupBy(rows, (row) => row.program || 'Other')
      .sort(([a], [b]) => compareProgram(a, b))
      .map(([program, list]) => ({
        key: `${prefix}|${program}`,
        label: program,
        level,
        campusId: list[0].campusId,
        rows: list,
        summary: summarise(list, numbers),
        children: batches(`${prefix}|${program}`, list, level + 1),
      }));
  if (!allCampuses) return programs('', withMocks, 0);
  return groupBy(withMocks, (row) => row.campus).map(([campus, list]) => ({
    key: campus,
    label: campus,
    level: 0,
    campusId: list[0].campusId,
    rows: list,
    summary: summarise(list, numbers),
    children: programs(campus, list, 1),
  }));
}

/** The groups compared in highlights: campuses, or batches inside one campus. */
function units(students: CodingStudent[], numbers: string[], allCampuses: boolean) {
  const withMocks = students.filter((row) => numbers.some((n) => n in row.mocks));
  const key = (row: CodingStudent) =>
    allCampuses ? row.campus : cohortLabel(row.program, row.year) || row.program;
  return groupBy(withMocks, key).map(([label, rows]) => ({
    label,
    campusId: allCampuses ? rows[0].campusId : null,
    summary: summarise(rows, numbers),
  }));
}
type Unit = ReturnType<typeof units>[number];

// --- Small pieces ---------------------------------------------------------------------------------

const heat = (value: number | null) => {
  const band = bandOf(value);
  return band ? `color-mix(in srgb, ${band.color} 26%, transparent)` : undefined;
};

/** A score % in a cell tinted by its readiness band. */
function HeatCell({ value, sub }: { value: number | null; sub?: ReactNode }) {
  return (
    <td className="px-1.5 py-1.5 text-center">
      {value == null ? (
        <span className="text-slate-300">—</span>
      ) : (
        <span
          className="inline-block min-w-12 rounded-md px-1.5 py-0.5 font-semibold tabular-nums"
          style={{ background: heat(value) }}
        >
          {Math.round(value)}%
        </span>
      )}
      {sub && <span className="block text-[10px] text-slate-500 tabular-nums">{sub}</span>}
    </td>
  );
}

/** Scores along the mocks as a small line (0–100). */
export function Spark({ values }: { values: (number | null)[] }) {
  const points = values
    .map((value, index) => (value == null ? null : { index, value }))
    .filter((point): point is { index: number; value: number } => point !== null);
  if (points.length < 2) return <span className="text-slate-300">—</span>;
  const width = 64;
  const height = 20;
  const x = (index: number) => (values.length < 2 ? 0 : (index / (values.length - 1)) * width);
  const y = (value: number) => height - (Math.max(0, Math.min(100, value)) / 100) * height;
  const up = points[points.length - 1].value >= points[0].value;
  return (
    <svg width={width} height={height} className="overflow-visible" aria-hidden>
      <polyline
        className="spark-draw"
        pathLength={1}
        fill="none"
        stroke={up ? '#16a34a' : '#dc2626'}
        strokeWidth={1.75}
        strokeLinejoin="round"
        points={points.map((point) => `${x(point.index)},${y(point.value)}`).join(' ')}
      />
      {points.map((point) => (
        <circle
          key={point.index}
          cx={x(point.index)}
          cy={y(point.value)}
          r={2}
          fill={up ? '#16a34a' : '#dc2626'}
        />
      ))}
    </svg>
  );
}

export function Change({ value, title }: { value: number | null; title?: string }) {
  if (value == null) return <span className="text-slate-300">—</span>;
  const shown = round1(value);
  return (
    <span
      title={title}
      className={cn(
        'font-semibold tabular-nums',
        shown > 0 ? 'text-emerald-600' : shown < 0 ? 'text-red-600' : 'text-slate-500'
      )}
    >
      {shown > 0 ? '▲' : shown < 0 ? '▼' : '±'} {Math.abs(shown)}
    </span>
  );
}

const sel = 'bg-surface rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium';

// --- The section ------------------------------------------------------------------------------------

type Sort = 'progress' | 'average' | 'turnout' | 'name';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'progress', label: 'Progress' },
  { id: 'average', label: 'Mock Average' },
  { id: 'turnout', label: 'Took Every Mock' },
  { id: 'name', label: 'Name' },
];

const sortGroups = (groups: Group[], sort: Sort) =>
  [...groups].sort((a, b) => {
    if (sort === 'name') return a.label.localeCompare(b.label);
    const value = (group: Group) =>
      sort === 'progress'
        ? group.summary.progress
        : sort === 'average'
          ? group.summary.average
          : group.summary.tookAll;
    return (value(b) ?? -Infinity) - (value(a) ?? -Infinity) || a.label.localeCompare(b.label);
  });

/** Campus × mock comparison with highlights, leaderboards and the drill-down table. */
export function MockProgress({ students, scope, search, setSearch, studentLink }: TabProps) {
  const allCampuses = !search.campus;
  const numbers = useMemo(() => mockNumbers(students), [students]);
  const [sort, setSort] = useState<Sort>('progress');
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return words ? students.filter((row) => row.name.toLowerCase().includes(words)) : students;
  }, [students, query]);
  const tree = useMemo(() => buildTree(shown, numbers, allCampuses), [shown, numbers, allCampuses]);
  const overall = useMemo(() => summarise(students, numbers), [students, numbers]);
  const compared = useMemo(
    () => units(students, numbers, allCampuses),
    [students, numbers, allCampuses]
  );

  if (!numbers.length) return null;
  const noun = allCampuses ? 'campus' : 'batch';

  const exportRows = students.filter((row) => numbers.some((n) => n in row.mocks));
  const columns: ExportColumn<CodingStudent>[] = [
    { header: 'Student', value: (row) => row.name },
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Program', value: (row) => row.program },
    { header: 'Batch', value: (row) => row.year },
    ...numbers.map(
      (n): ExportColumn<CodingStudent> => ({
        header: `Mock ${n} %`,
        value: (row) => (!(n in row.mocks) ? '' : (row.mocks[n] ?? 'Not taken')),
      })
    ),
    { header: 'Mock average %', value: (row) => mockAverage(row) },
    { header: 'Change first → latest', value: (row) => studentProgress(row, numbers)?.change },
  ];
  type UnitRow = Unit;
  const unitColumns: ExportColumn<UnitRow>[] = [
    { header: allCampuses ? 'Campus' : 'Batch', value: (row) => row.label },
    { header: 'Students', value: (row) => row.summary.students },
    ...numbers.flatMap((n, index): ExportColumn<UnitRow>[] => [
      { header: `Mock ${n} average %`, value: (row) => row.summary.stats[index].average },
      {
        header: `Mock ${n} took / released`,
        value: (row) =>
          row.summary.stats[index].released
            ? `${row.summary.stats[index].taken} / ${row.summary.stats[index].released}`
            : '',
      },
    ]),
    { header: 'Progress (points)', value: (row) => row.summary.progress },
    { header: 'Took every mock %', value: (row) => row.summary.tookAll },
  ];

  return (
    <>
      <MockHighlights
        units={compared}
        noun={noun}
        onCampus={allCampuses ? (id) => setSearch({ campus: id }) : undefined}
      />
      <Card>
        <Title
          icon={ClipboardList}
          title={allCampuses ? 'Mock Test Progress by Campus' : 'Mock Test Progress by Program'}
          description={
            <>
              Average score on each AMCAT Mock Test (of those who took it), with how many took it
              out of those it was released to. Progress is each student&rsquo;s change from their
              first mock to their latest, over the students who took two or more. Open a{' '}
              {allCampuses ? 'campus for its programs and batches' : 'program for its batches'}, and
              a batch for its students.
            </>
          }
          aside={
            <ExportButtons
              name={`amcat-mock-progress-${scope}`}
              sheet="Students"
              columns={columns}
              rows={exportRows}
              more={[
                {
                  sheet: allCampuses ? 'Campuses' : 'Batches',
                  columns: unitColumns,
                  rows: compared,
                },
              ]}
            />
          }
        />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a student"
              aria-label="Find a student"
              className={cn(sel, 'w-52 pl-8')}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-slate-500">
            Sort by
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              className={sel}
            >
              {SORTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            {[
              { label: '≥ 75%', color: '#16a34a' },
              { label: '60–74%', color: '#86efac' },
              { label: '40–59%', color: '#facc15' },
              { label: '< 40%', color: '#f87171' },
            ].map((item) => (
              <span key={item.label} className="flex items-center gap-1">
                <span
                  aria-hidden
                  className="size-2.5 rounded-sm"
                  style={{ background: `color-mix(in srgb, ${item.color} 45%, transparent)` }}
                />
                {item.label}
              </span>
            ))}
          </span>
        </div>
        <ProgressTable
          tree={tree}
          overall={overall}
          numbers={numbers}
          sort={sort}
          allCampuses={allCampuses}
          forceOpen={Boolean(query.trim())}
          studentLink={studentLink}
          onCampus={allCampuses ? (id) => setSearch({ campus: id }) : undefined}
        />
        {!tree.length && <p className="mt-2 text-sm text-slate-500">No student matches.</p>}
      </Card>
      <MockLeaders
        students={students}
        numbers={numbers}
        allCampuses={allCampuses}
        studentLink={studentLink}
      />
    </>
  );
}

// --- Highlights -----------------------------------------------------------------------------------

function MockHighlights({
  units: list,
  noun,
  onCampus,
}: {
  units: Unit[];
  noun: string;
  onCampus?: (id: number) => void;
}) {
  const ranked = list.filter((unit) => unit.summary.compared >= MIN_GROUP);
  const sized = list.filter((unit) => unit.summary.students >= MIN_GROUP);
  const best = (items: Unit[], value: (unit: Unit) => number | null, low = false) =>
    items
      .filter((unit) => value(unit) != null)
      .sort((a, b) => (low ? value(a)! - value(b)! : value(b)! - value(a)!))[0] ?? null;
  const latestAverage = (unit: Unit) => latestOf(unit.summary)?.average ?? null;
  const latestTurnout = (unit: Unit) => latestOf(unit.summary)?.participation ?? null;
  const cards: {
    icon: LucideIcon;
    title: string;
    tone: string;
    unit: Unit | null;
    value: (unit: Unit) => ReactNode;
  }[] = [
    {
      icon: Rocket,
      title: 'Most Progress',
      tone: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300',
      unit: best(ranked, (unit) => unit.summary.progress),
      value: (unit) => (
        <>
          <Change value={unit.summary.progress} /> points from first mock to latest ·{' '}
          {unit.summary.improved} of {unit.summary.compared} improved
        </>
      ),
    },
    {
      icon: Trophy,
      title: 'Highest at Latest Mock',
      tone: 'text-amber-700 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-300',
      unit: best(sized, latestAverage),
      value: (unit) => {
        const latest = latestOf(unit.summary)!;
        return (
          <>
            {Math.round(latest.average ?? 0)}% on Mock {latest.n} · {latest.taken} took it
          </>
        );
      },
    },
    {
      icon: TrendingDown,
      title: 'Slipping Most',
      tone: 'text-red-700 bg-red-50 dark:bg-red-900/20 dark:text-red-300',
      unit: best(
        ranked.filter((unit) => (unit.summary.progress ?? 0) < 0),
        (unit) => unit.summary.progress,
        true
      ),
      value: (unit) => (
        <>
          <Change value={unit.summary.progress} /> points · {unit.summary.dropped} of{' '}
          {unit.summary.compared} dropped
        </>
      ),
    },
    {
      icon: UserX,
      title: 'Lowest Turn-Out',
      tone: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-200',
      unit: best(
        list.filter((unit) => (latestOf(unit.summary)?.released ?? 0) >= MIN_GROUP),
        latestTurnout,
        true
      ),
      value: (unit) => {
        const latest = latestOf(unit.summary)!;
        return (
          <>
            {latest.participation}% took Mock {latest.n} ({latest.taken} of {latest.released})
          </>
        );
      },
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        const open = card.unit?.campusId != null && onCampus;
        return (
          <section
            key={card.title}
            className="shadow-card bg-surface flex flex-col rounded-2xl border border-slate-200 p-4"
          >
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <span className={cn('rounded-lg p-1.5', card.tone)}>
                <Icon className="size-3.5" aria-hidden />
              </span>
              {card.title}
            </p>
            {card.unit ? (
              <>
                <p className="mt-2 font-bold text-slate-900 dark:text-slate-50">
                  {card.unit.label}
                </p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                  {card.value(card.unit)}
                </p>
                {open && (
                  <button
                    type="button"
                    onClick={() => onCampus!(card.unit!.campusId!)}
                    className="text-brand-700 mt-auto flex items-center gap-1 pt-2 text-xs font-semibold hover:underline"
                  >
                    Open campus <ArrowRight className="size-3" aria-hidden />
                  </button>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Not enough students yet (a {noun} needs {MIN_GROUP}).
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

// --- The drill-down table ---------------------------------------------------------------------------

function ProgressTable({
  tree,
  overall,
  numbers,
  sort,
  allCampuses,
  forceOpen,
  studentLink,
  onCampus,
}: {
  tree: Group[];
  overall: Summary;
  numbers: string[];
  sort: Sort;
  allCampuses: boolean;
  forceOpen: boolean;
  studentLink: TabProps['studentLink'];
  onCampus?: (id: number) => void;
}) {
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [limits, setLimits] = useState<Record<string, number>>({});
  // One campus: its programs start open. Every campus: everything starts closed.
  const defaultOpen = (group: Group) => !allCampuses && group.level === 0;
  const isOpen = (group: Group) => forceOpen || defaultOpen(group) !== flipped.has(group.key);
  const toggle = (key: string) =>
    setFlipped((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const colSpan = numbers.length + 5;

  const groupRow = (group: Group): ReactNode => {
    const open = isOpen(group);
    const leaf = !group.children.length;
    const { summary } = group;
    const top = group.level === 0;
    return (
      <Fragment key={group.key}>
        <tr
          onClick={() => toggle(group.key)}
          className={cn(
            'cursor-pointer border-b',
            top
              ? 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800'
              : 'border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/30',
            open && leaf && 'bg-brand-50/40 dark:bg-brand-900/10'
          )}
        >
          <td className="py-1.5 pr-2" style={{ paddingLeft: `${0.25 + group.level * 1.25}rem` }}>
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={open}
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(group.key);
                }}
                className={cn(
                  'flex items-center gap-1.5 text-left',
                  top ? 'font-bold text-slate-900 dark:text-slate-50' : 'font-semibold'
                )}
              >
                <Chevron open={open} />
                {group.label}
              </button>
              {top && allCampuses && group.campusId != null && onCampus && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCampus(group.campusId!);
                  }}
                  className="text-brand-700 rounded-full border border-slate-200 px-2 py-0.5 text-[10px] font-semibold hover:bg-white"
                >
                  Open
                </button>
              )}
            </span>
          </td>
          <td className="px-2 py-1.5 text-right tabular-nums">
            {summary.students.toLocaleString('en-IN')}
          </td>
          {summary.stats.map((stat) => (
            <HeatCell
              key={stat.n}
              value={stat.average}
              sub={
                stat.released ? (
                  <>
                    {stat.taken}/{stat.released}
                    {stat.change != null && (
                      <>
                        {' '}
                        <Delta now={stat.change} before={0} />
                      </>
                    )}
                  </>
                ) : undefined
              }
            />
          ))}
          <td className="px-2 py-1.5 text-right">
            <Change
              value={summary.progress}
              title={`${summary.improved} improved, ${summary.dropped} dropped, of ${summary.compared} who took two or more`}
            />
            {summary.compared > 0 && (
              <span className="block text-[10px] text-slate-500 tabular-nums">
                {summary.improved}↑ {summary.dropped}↓
              </span>
            )}
          </td>
          <td className="px-2 py-1.5 text-right tabular-nums">
            {summary.tookAll == null ? '—' : `${summary.tookAll}%`}
          </td>
          <td className="px-2 py-1.5">
            <Spark values={summary.stats.map((stat) => stat.average)} />
          </td>
        </tr>
        {open &&
          (leaf
            ? studentRows(group)
            : sortGroups(group.children, sort).map((child) => groupRow(child)))}
      </Fragment>
    );
  };

  const studentRows = (group: Group) => {
    const rows = [...group.rows].sort(
      (a, b) => (mockAverage(b) ?? -1) - (mockAverage(a) ?? -1) || a.name.localeCompare(b.name)
    );
    const limit = limits[group.key] ?? 40;
    return (
      <>
        {rows.slice(0, limit).map((row) => {
          const progress = studentProgress(row, numbers);
          const released = numbers.filter((n) => n in row.mocks).length;
          const taken = takenScores(row, numbers).length;
          return (
            <tr
              key={`${group.key}|${row.slug}`}
              className="border-b border-slate-100 bg-white/60 text-xs dark:bg-slate-900/20"
            >
              <td className="py-1.5 pr-2" style={{ paddingLeft: `${1.6 + group.level * 1.25}rem` }}>
                <span className="text-brand-700 dark:text-brand-300 font-medium hover:underline">
                  {studentLink(row.slug, row.name)}
                </span>
              </td>
              <td className="px-2 py-1.5 text-right text-slate-500 tabular-nums">
                {taken}/{released}
              </td>
              {numbers.map((n) =>
                !(n in row.mocks) ? (
                  <td key={n} className="px-1.5 py-1.5 text-center text-slate-300">
                    ·
                  </td>
                ) : row.mocks[n] == null ? (
                  <td key={n} className="px-1.5 py-1.5 text-center">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800">
                      Not taken
                    </span>
                  </td>
                ) : (
                  <HeatCell key={n} value={row.mocks[n]} />
                )
              )}
              <td className="px-2 py-1.5 text-right">
                <Change value={progress?.change ?? null} />
              </td>
              <td className="px-2 py-1.5 text-right text-slate-500 tabular-nums">
                {mockAverage(row) == null ? '—' : `avg ${mockAverage(row)}%`}
              </td>
              <td className="px-2 py-1.5">
                <Spark values={numbers.map((n) => row.mocks[n] ?? null)} />
              </td>
            </tr>
          );
        })}
        {rows.length > limit && (
          <tr>
            <td colSpan={colSpan} className="py-2 text-center">
              <button
                type="button"
                onClick={() => setLimits((current) => ({ ...current, [group.key]: limit + 200 }))}
                className="text-brand-700 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold"
              >
                Show More ({(rows.length - limit).toLocaleString('en-IN')} left)
              </button>
            </td>
          </tr>
        )}
      </>
    );
  };

  return (
    <div className="-mx-2 overflow-x-auto px-2">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500">
            <th className="px-2 py-2 text-left font-semibold">
              {allCampuses ? 'Campus → Program → Batch' : 'Program → Batch'}
            </th>
            <th className="px-2 py-2 text-right font-semibold">Students</th>
            {numbers.map((n) => (
              <th key={n} className="px-1.5 py-2 text-center font-semibold whitespace-nowrap">
                Mock {n}
              </th>
            ))}
            <th className="px-2 py-2 text-right font-semibold" title="First mock → latest">
              Progress
            </th>
            <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Took Every</th>
            <th className="px-2 py-2 text-left font-semibold">Trend</th>
          </tr>
        </thead>
        <tbody className="cascade">
          <tr className="border-b-2 border-slate-200 font-semibold">
            <td className="px-2 py-2">All</td>
            <td className="px-2 py-2 text-right tabular-nums">
              {overall.students.toLocaleString('en-IN')}
            </td>
            {overall.stats.map((stat) => (
              <HeatCell
                key={stat.n}
                value={stat.average}
                sub={stat.released ? `${stat.taken}/${stat.released}` : undefined}
              />
            ))}
            <td className="px-2 py-2 text-right">
              <Change value={overall.progress} />
            </td>
            <td className="px-2 py-2 text-right tabular-nums">
              {overall.tookAll == null ? '—' : `${overall.tookAll}%`}
            </td>
            <td className="px-2 py-2">
              <Spark values={overall.stats.map((stat) => stat.average)} />
            </td>
          </tr>
          {sortGroups(tree, sort).map((group) => groupRow(group))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-500">
        Under each mock: took it / released to, and ▲▼ the average change from the mock before for
        students who took both. In a batch, · means not released and &ldquo;Not taken&rdquo; means
        released but not taken.
      </p>
    </div>
  );
}

// --- Leaderboards -------------------------------------------------------------------------------------

function MockLeaders({
  students,
  numbers,
  allCampuses,
  studentLink,
}: {
  students: CodingStudent[];
  numbers: string[];
  allCampuses: boolean;
  studentLink: TabProps['studentLink'];
}) {
  const lists = useMemo(() => {
    const rows = students
      .map((row) => ({
        row,
        taken: takenScores(row, numbers).length,
        average: mockAverage(row),
        progress: studentProgress(row, numbers),
      }))
      .filter((item) => item.average != null);
    // Rank on two or more mocks when there are enough such students; one lucky test is not form.
    const steady = rows.filter((item) => item.taken >= 2);
    const pool = steady.length >= 10 ? steady : rows;
    return {
      top: [...pool].sort((a, b) => b.average! - a.average! || b.taken - a.taken).slice(0, 10),
      improved: rows
        .filter((item) => item.progress && item.progress.change > 0)
        .sort((a, b) => b.progress!.change - a.progress!.change)
        .slice(0, 10),
      help: [...pool].filter((item) => item.average! < 40).sort((a, b) => a.average! - b.average!),
      steadyOnly: pool === steady,
    };
  }, [students, numbers]);
  type Item = (typeof lists.top)[number];
  const where = (row: CodingStudent) =>
    [allCampuses ? row.campus : null, cohortLabel(row.program, row.year)]
      .filter(Boolean)
      .join(' · ');
  const list = (items: Item[], value: (item: Item) => ReactNode, empty: string) =>
    items.length ? (
      <ol className="cascade space-y-1.5">
        {items.map((item, index) => (
          <li key={item.row.slug} className="flex items-center gap-2 text-sm">
            <span className="w-5 shrink-0 text-right text-xs text-slate-400 tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="text-brand-700 dark:text-brand-300 block truncate font-medium hover:underline">
                {studentLink(item.row.slug, item.row.name)}
              </span>
              <span className="block truncate text-[11px] text-slate-500">{where(item.row)}</span>
            </span>
            <span className="shrink-0 text-right">{value(item)}</span>
          </li>
        ))}
      </ol>
    ) : (
      <p className="text-sm text-slate-500">{empty}</p>
    );
  const [helpLimit, setHelpLimit] = useState(10);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <Title
          icon={Trophy}
          title="Top Scorers"
          description={
            lists.steadyOnly
              ? 'Highest mock average, two or more mocks taken.'
              : 'Highest mock average.'
          }
        />
        {list(
          lists.top,
          (item) => (
            <span className="font-semibold tabular-nums">
              {item.average}%
              <span className="block text-[10px] font-normal text-slate-500">
                {item.taken} mock{item.taken === 1 ? '' : 's'}
              </span>
            </span>
          ),
          'No scores yet.'
        )}
      </Card>
      <Card>
        <Title
          icon={TrendingUp}
          title="Most Improved"
          description="Biggest rise from first mock to latest."
        />
        {list(
          lists.improved,
          (item) => (
            <span className="tabular-nums">
              <Change value={item.progress!.change} />
              <span className="block text-[10px] text-slate-500">
                {Math.round(item.progress!.first.score)}% → {Math.round(item.progress!.last.score)}%
              </span>
            </span>
          ),
          'Nobody has taken two mocks yet.'
        )}
      </Card>
      <Card>
        <Title
          icon={UserX}
          title={`Need Help (${lists.help.length.toLocaleString('en-IN')})`}
          description="Mock average under 40%, lowest first."
        />
        {list(
          lists.help.slice(0, helpLimit),
          (item) => (
            <span className="font-semibold text-red-600 tabular-nums">
              {item.average}%
              <span className="block text-[10px] font-normal text-slate-500">
                {item.taken} mock{item.taken === 1 ? '' : 's'}
              </span>
            </span>
          ),
          'No one under 40%.'
        )}
        {lists.help.length > helpLimit && (
          <button
            type="button"
            onClick={() => setHelpLimit((current) => current + 20)}
            className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
          >
            Show More ({(lists.help.length - helpLimit).toLocaleString('en-IN')} left)
          </button>
        )}
      </Card>
    </div>
  );
}

// --- On the Overview ------------------------------------------------------------------------------------

/**
 * The AMCAT Mock Tests at a glance on the Overview: each mock's average and turn-out, and each
 * campus (or batch, inside one campus) from Mock 1 to its latest.
 */
export function MockOverview({
  campus,
  program,
  batch,
  onCampus,
  onOpen,
}: {
  campus?: number;
  program?: string;
  batch?: number;
  onCampus: (id: number) => void;
  onOpen: () => void;
}) {
  const query = useCodingDomain(campus);
  const students = useMemo(
    () => (query.data ? filterStudents(query.data.students, { program, batch }) : []),
    [query.data, program, batch]
  );
  const numbers = useMemo(() => mockNumbers(students), [students]);
  const overall = useMemo(() => summarise(students, numbers), [students, numbers]);
  const list = useMemo(
    () =>
      units(students, numbers, !campus).sort(
        (a, b) =>
          (b.summary.progress ?? -Infinity) - (a.summary.progress ?? -Infinity) ||
          a.label.localeCompare(b.label)
      ),
    [students, numbers, campus]
  );
  const [all, setAll] = useState(false);
  if (query.isLoading) return <InlineLoader label="Loading the AMCAT Mock Tests" />;
  if (!numbers.length) return null;
  const shown = all ? list : list.slice(0, 8);
  return (
    <Card>
      <Title
        icon={ClipboardList}
        title="AMCAT Mock Tests"
        description={
          <>
            Mock Test 1, 2, 3… in the LMS: average of those who took each, turn-out, and each{' '}
            {campus ? 'batch' : 'campus'}&rsquo;s progress from first mock to latest.
          </>
        }
        aside={
          <button
            type="button"
            onClick={onOpen}
            className="text-brand-700 flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"
          >
            Open Mock Tests <ArrowRight className="size-3.5" aria-hidden />
          </button>
        }
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {overall.stats.map((stat) => (
          <div key={stat.n} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/40">
            <p className="text-xs font-semibold text-slate-500">Mock Test {stat.n}</p>
            <p className="mt-0.5 flex items-baseline gap-1.5">
              <span
                className="rounded-md px-1.5 text-xl font-bold tabular-nums"
                style={{ background: heat(stat.average) }}
              >
                {stat.average == null ? (
                  '—'
                ) : (
                  <CountUp value={Math.round(stat.average)} format={(n) => `${n}%`} />
                )}
              </span>
              {stat.change != null && (
                <span title="Average change from the mock before, students who took both">
                  <Change value={stat.change} />
                </span>
              )}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {stat.taken.toLocaleString('en-IN')} of {stat.released.toLocaleString('en-IN')} took
              it ({stat.participation ?? 0}%)
            </p>
          </div>
        ))}
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/40">
          <p className="text-xs font-semibold text-slate-500">Progress</p>
          <p className="mt-0.5 text-xl font-bold">
            <Change value={overall.progress} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {overall.improved.toLocaleString('en-IN')} improved,{' '}
            {overall.dropped.toLocaleString('en-IN')} dropped
          </p>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="px-2 py-1.5 text-left font-semibold">{campus ? 'Batch' : 'Campus'}</th>
              {numbers.map((n) => (
                <th key={n} className="px-1.5 py-1.5 text-center font-semibold">
                  Mock {n}
                </th>
              ))}
              <th className="px-2 py-1.5 text-right font-semibold">Progress</th>
              <th className="px-2 py-1.5 text-left font-semibold">Trend</th>
            </tr>
          </thead>
          <tbody className="cascade">
            {shown.map((unit) => (
              <tr key={unit.label} className="border-b border-slate-100 last:border-0">
                <td className="px-2 py-1.5 font-medium">
                  {unit.campusId != null ? (
                    <button
                      type="button"
                      onClick={() => onCampus(unit.campusId!)}
                      className="text-left hover:underline"
                    >
                      {unit.label}
                    </button>
                  ) : (
                    unit.label
                  )}
                </td>
                {unit.summary.stats.map((stat) => (
                  <HeatCell key={stat.n} value={stat.average} />
                ))}
                <td className="px-2 py-1.5 text-right">
                  <Change value={unit.summary.progress} />
                </td>
                <td className="px-2 py-1.5">
                  <Spark values={unit.summary.stats.map((stat) => stat.average)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > 8 && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          {all ? 'Show Fewer' : `Show All ${list.length} ${campus ? 'Batches' : 'Campuses'}`}
        </button>
      )}
    </Card>
  );
}
