// The 360° model on the Campuses page (src/pages/CampusHubPage.tsx): every student scored on
// five fronts (src/lib/insights.ts), with the scope's banner figures and its Overview.

import { useMemo, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { AlertOctagon, ArrowDownRight, ArrowUpRight, ChevronRight, Info, Star } from 'lucide-react';

import { CountUp } from '@/components/motion';
import { StudentPhoto } from '@/components/common/StudentPhoto';
import { photoOf } from '@/lib/students/photo';
import { AnimatedRing } from '@/components/common/AnimatedRing';
import { CampusLogo } from '@/components/common/CampusLogo';
import { Sparkline } from '@/components/common/Sparkline';
import { ICONS, PainPoints } from '@/components/insights/PainPoints';
import { useInsightRows } from '@/hooks/useInsightRows';
import {
  BAND_COLORS,
  DIMENSIONS,
  bandOf,
  findPainPoints,
  groupBy,
  groupStats,
  type Dimension,
  type DimensionId,
  type GroupStats,
  type StudentInsight,
} from '@/lib/insights';
import { ZONES } from '@/lib/students/zones';
import { chartColors, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { cohortLabel } from '@/lib/cohorts';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';

const fmt = (dimension: Dimension, value: number | null) =>
  value === null ? '—' : `${value}${dimension.suffix}`;

export interface InsightScope {
  /** Campus name, as on the students page; every campus when absent. */
  campus?: string;
  program?: string;
  /** Admission year. */
  batch?: string;
}

/**
 * The 360° model for a campus, program and batch: every student scored on the five fronts, the
 * scope's averages, its campuses (or, for one campus, its batches) compared, and pain points.
 */
export function useInsightScope({ campus, program, batch }: InsightScope) {
  const { rows: all, isPending, error } = useInsightRows();
  const scoped = useMemo(
    () =>
      all.filter(
        (row) =>
          (!campus || row.student.campus === campus) &&
          (!program || row.student.course === program) &&
          (!batch || row.student.batch === batch)
      ),
    [all, campus, program, batch]
  );
  const overallStats = useMemo(() => groupStats('All Campuses', all), [all]);
  const scopeName =
    [
      campus ?? 'All Campuses',
      program && batch ? cohortLabel(program, batch) : (program ?? (batch && `Batch ${batch}`)),
    ]
      .filter(Boolean)
      .join(' · ') || 'All Campuses';
  const scope = useMemo(() => groupStats(scopeName, scoped), [scopeName, scoped]);
  // Compare campuses when looking at all of them, otherwise the batches of the campus.
  const byCampus = !campus;
  const groups = useMemo(
    () =>
      groupBy(scoped, (row) => (byCampus ? row.student.campus : row.student.batch)).filter(
        (group) => group.students >= 5
      ),
    [scoped, byCampus]
  );
  const groupNoun = byCampus ? 'campuses' : 'batches';
  const pains = useMemo(() => findPainPoints(scope, groups, groupNoun), [scope, groups, groupNoun]);
  return {
    all,
    scoped,
    scope,
    scopeName,
    overallStats,
    groups,
    byCampus,
    pains,
    benchmark: campus ? overallStats : undefined,
    isPending,
    error,
  };
}

export type InsightScopeResult = ReturnType<typeof useInsightScope>;

/** The banner's figures: overall health and the five fronts. */
export function InsightsHeroTiles({ insight }: { insight: InsightScopeResult }) {
  const { scope } = insight;
  return <OverallBadge value={scope.overall} critical={scope.critical} students={scope.students} />;
}

/**
 * The 360° Overview: each front in detail, pain points and the shape of strengths, campuses (or
 * batches) compared, the engagement map, and who needs attention and who stands out.
 */
export function InsightsBody({
  insight,
  pains: painsInstead,
  afterPains,
  afterComparison,
  showMap,
  logos,
  onPick,
}: {
  insight: InsightScopeResult;
  /** In place of the pain point list (every campus: pain points by category). */
  pains?: ReactNode;
  logos?: Map<string, string | null>;
  /** A campus (or, in a campus, a batch) picked in the comparison. */
  onPick: (key: string) => void;
  /** Right after the pain points (one campus: its LMS figures and journey). */
  afterPains?: ReactNode;
  /** Right after the comparison (every campus: the campus cards). */
  afterComparison?: ReactNode;
  /** The engagement map; thousands of dots across every campus say little. */
  showMap: boolean;
}) {
  const { scope, scoped, pains, scopeName, benchmark, groups, byCampus } = insight;
  // The comparison is always open, after the pain points, programs and tests.
  const comparison = groups.length > 1 && (
    <ComparisonHeatmap
      groups={groups}
      logos={byCampus ? logos : undefined}
      noun={byCampus ? 'Campus' : 'Batch'}
      onPick={onPick}
    />
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {DIMENSIONS.map((dimension) => (
          <DimensionCard
            key={dimension.id}
            dimension={dimension}
            stats={scope}
            benchmark={benchmark}
          />
        ))}
      </div>

      {painsInstead ?? <PainPoints points={pains} scope={scopeName} columns={2} />}

      {afterPains}

      {comparison}

      {afterComparison}

      {showMap && <EngagementScatter rows={scoped} />}

      <div className="grid gap-4 lg:grid-cols-5">
        <AttentionList rows={scoped} className="lg:col-span-3" />
        <StarsList rows={scoped} className="lg:col-span-2" />
      </div>
    </>
  );
}

/** The big ring in the banner: mean of every student's overall score. */
function OverallBadge({
  value,
  critical,
  students,
}: {
  value: number | null;
  critical: number;
  students: number;
}) {
  const level =
    value === null
      ? { label: 'No Data', color: '#94a3b8' }
      : value >= 70
        ? { label: 'Good', color: '#34d399' }
        : value >= 50
          ? { label: 'Average', color: '#fbbf24' }
          : { label: 'Needs Attention', color: '#f87171' };
  return (
    <div className="w-full rounded-2xl border border-white/15 bg-white/[0.07] p-4 backdrop-blur-sm lg:w-[22rem]">
      <div className="flex items-center gap-4">
        <AnimatedRing
          value={value}
          size={84}
          stroke={8}
          color={level.color}
          trackColor="rgb(255 255 255 / 0.12)"
          textColor="#ffffff"
          suffix=""
        />
        <div className="min-w-0">
          <p className="text-brand-200 text-[11px] font-semibold tracking-[0.16em] uppercase">
            Overall Health
          </p>
          <p className="text-xl font-bold" style={{ color: level.color }}>
            {level.label}
          </p>
          <p className="text-brand-100 text-xs">
            {value ?? '—'} out of 100 · average of the five fronts
          </p>
        </div>
      </div>
      {/* Where the score sits: under 50 needs attention, 50–69 average, 70+ good. */}
      <div className="relative mt-4">
        <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
          <span className="bg-[#f87171]" style={{ flex: 50 }} />
          <span className="bg-[#fbbf24]" style={{ flex: 20 }} />
          <span className="bg-[#34d399]" style={{ flex: 30 }} />
        </div>
        {value !== null && (
          <span
            aria-hidden
            className="absolute -top-1 size-3.5 -translate-x-1/2 rounded-full border-2 border-white shadow"
            style={{ left: `${Math.min(100, Math.max(0, value))}%`, background: level.color }}
          />
        )}
        <div className="text-brand-200 relative mt-1 h-3 text-[10px] tabular-nums">
          {[0, 50, 70, 100].map((mark) => (
            <span
              key={mark}
              className="absolute"
              style={{
                left: `${mark}%`,
                transform:
                  mark === 0 ? 'none' : mark === 100 ? 'translateX(-100%)' : 'translateX(-50%)',
              }}
            >
              {mark}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#ef4444]/20 px-2.5 py-1.5 text-xs font-semibold text-[#fee2e2] ring-1 ring-[#fca5a5]/30">
        <AlertOctagon className="size-3.5 shrink-0" aria-hidden />
        {critical.toLocaleString('en-IN')} of {students.toLocaleString('en-IN')} students at risk on
        3 or more fronts
      </p>
    </div>
  );
}

/** One front: average, how students spread over it, and the good / ok / at-risk split. */
function DimensionCard({
  dimension,
  stats,
  benchmark,
}: {
  dimension: Dimension;
  stats: GroupStats;
  benchmark?: GroupStats;
}) {
  const Icon = ICONS[dimension.id];
  const own = stats.dims[dimension.id];
  const versus =
    benchmark && own.avg !== null && benchmark.dims[dimension.id].avg !== null
      ? own.avg - benchmark.dims[dimension.id].avg!
      : null;
  const peak = Math.max(1, ...own.histogram);
  const band = bandOf(dimension, own.avg);
  const buckets =
    dimension.id === 'coding'
      ? ['0–19', '20–39', '40–59', '60–79', '80+']
      : ['0–19', '20–39', '40–59', '60–79', '80–100'];

  return (
    <section className={cn(panel, 'hover-lift relative overflow-hidden p-3.5')}>
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: `linear-gradient(90deg, ${dimension.color}, ${dimension.color}33)` }}
      />
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <span
              className="flex size-7 items-center justify-center rounded-lg"
              style={{ background: `${dimension.color}1f`, color: dimension.color }}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            {dimension.label}
          </p>
        </div>
        <span title={dimension.measure}>
          <Info className="size-3.5 text-slate-300" aria-label={dimension.measure} />
        </span>
      </div>

      <div className="mt-2 flex items-end gap-2">
        <span className="text-2xl font-bold tabular-nums" style={{ color: BAND_COLORS[band] }}>
          {own.avg === null ? (
            fmt(dimension, own.avg)
          ) : (
            <CountUp
              value={own.avg}
              decimals={Number.isInteger(own.avg) ? 0 : 1}
              format={(shown) => fmt(dimension, shown)}
            />
          )}
        </span>

        {versus !== null && versus !== 0 && (
          <span
            className={cn(
              'mb-1 inline-flex items-center text-xs font-semibold',
              versus > 0 ? 'text-emerald-600' : 'text-red-600'
            )}
            title="Compared with all campuses"
          >
            {versus > 0 ? (
              <ArrowUpRight className="size-3.5" />
            ) : (
              <ArrowDownRight className="size-3.5" />
            )}
            {versus > 0 ? '+' : ''}
            {versus} vs all
          </span>
        )}
      </div>

      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{dimension.unit}</p>
      {own.coverage < 50 && (
        <p className="mt-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-800">
          Only {own.coverage}% have data: read with care
        </p>
      )}

      {/* How the students spread over the scale. */}
      <div
        className="mt-2 flex h-10 items-end gap-1"
        aria-label={`Distribution of ${dimension.label}`}
      >
        {own.histogram.map((count, index) => (
          <div key={index} className="group/bar flex h-full flex-1 flex-col justify-end">
            <div
              className="bar-grow rounded-t-md transition-opacity group-hover/bar:opacity-80"
              title={`${buckets[index]}: ${count} students`}
              style={{
                animationDelay: `${index * 80}ms`,
                height: `${Math.max(4, (count / peak) * 100)}%`,
                background: `linear-gradient(180deg, ${dimension.color}, ${dimension.color}66)`,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-0.5 flex gap-1 text-center text-[8.5px] text-slate-400 tabular-nums">
        {buckets.map((bucket) => (
          <span key={bucket} className="flex-1 truncate">
            {bucket}
          </span>
        ))}
      </div>

      <BandBar good={own.good} ok={own.ok} risk={own.risk} />
      <p className="mt-1 text-[10.5px] text-slate-500">
        Doing well {dimension.good}
        {dimension.suffix}+ · At risk under {dimension.risk}
        {dimension.suffix}
      </p>
      <p className="text-[10.5px] text-slate-400">
        {own.n.toLocaleString('en-IN')} students with data ({own.coverage}%)
      </p>
    </section>
  );
}

function BandBar({ good, ok, risk }: { good: number; ok: number; risk: number }) {
  const total = good + ok + risk || 1;
  const parts = [
    { label: 'Doing Well', value: good, color: BAND_COLORS.good },
    { label: 'Average', value: ok, color: BAND_COLORS.ok },
    { label: 'At Risk', value: risk, color: BAND_COLORS.risk },
  ];
  return (
    <div className="mt-3">
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        {parts.map((part) => (
          <span
            key={part.label}
            title={`${part.label}: ${part.value}`}
            className="bar-fill h-full transition-[width] duration-700"
            style={{ width: `${(part.value / total) * 100}%`, background: part.color }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] font-medium tabular-nums">
        {parts.map((part) => (
          <span key={part.label} style={{ color: part.color }}>
            {Math.round((part.value / total) * 100)}% {part.label.toLowerCase()}
          </span>
        ))}
      </div>
    </div>
  );
}

type SortKey = 'overall' | 'students' | 'critical' | DimensionId;

/** Campuses (or batches) down the side, the five fronts across, each cell coloured by health. */
/** Rows shown before "Show All". */
const FIRST_ROWS = 10;

function ComparisonHeatmap({
  groups,
  logos,
  noun,
  onPick,
}: {
  groups: GroupStats[];
  /** Campus name → logo, when the rows are campuses. */
  logos?: Map<string, string | null>;
  noun: string;
  onPick: (key: string) => void;
}) {
  const [sort, setSort] = useState<SortKey>('overall');
  const [all, setAll] = useState(false);
  const valueOf = (group: GroupStats, key: SortKey) =>
    key === 'overall'
      ? group.overall
      : key === 'students'
        ? group.students
        : key === 'critical'
          ? (group.critical / group.students) * 100
          : group.dims[key].avg;
  const sorted = [...groups].sort((a, b) => {
    const x = valueOf(a, sort);
    const y = valueOf(b, sort);
    if (x === null) return 1;
    if (y === null) return -1;
    return sort === 'critical' ? x - y : y - x;
  });

  const header = (key: SortKey, label: string, title?: string) => (
    <th key={key} scope="col" className="px-2 py-2 font-medium">
      <button
        type="button"
        title={title}
        onClick={() => setSort(key)}
        className={cn(
          'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-slate-100',
          sort === key && 'text-brand-700 dark:text-brand-300 font-semibold'
        )}
      >
        {label}
        {sort === key && <span aria-hidden>↓</span>}
      </button>
    </th>
  );

  return (
    <section className={cn(panel, 'overflow-hidden')}>
      <div className="flex flex-wrap items-end justify-between gap-2 p-5 pb-3">
        <div>
          <h2 className="text-lg font-bold">{noun} Comparison</h2>
          <p className="text-sm text-slate-500">
            Green is doing well, amber average, red at risk. Click a column to rank, a row to open
            it.
          </p>
        </div>
        <Legend />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-y border-slate-200 bg-slate-50/80 text-center text-xs text-slate-600">
              <th scope="col" className="px-4 py-2 text-left font-medium">
                {noun}
              </th>
              {header('students', 'Students')}
              {header('overall', 'Overall')}
              {DIMENSIONS.map((dimension) =>
                header(dimension.id, dimension.short, dimension.measure)
              )}
              {header(
                'critical',
                'At risk 3+',
                'Share at risk on three fronts or more (fewest first)'
              )}
              <th scope="col" className="px-3 py-2 font-medium">
                Attendance, weekly
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? sorted : sorted.slice(0, FIRST_ROWS)).map((group, index) => (
              <tr
                key={group.key}
                onClick={() => onPick(group.key)}
                className={cn(
                  'animate-rise hover:bg-brand-50/60 cursor-pointer border-b border-slate-100 transition-colors last:border-0',
                  index % 2 === 1 && 'bg-slate-50/50'
                )}
                style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
              >
                <th scope="row" className="px-4 py-2.5 text-left font-semibold text-slate-800">
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-xs font-medium text-slate-400 tabular-nums">
                      {index + 1}
                    </span>
                    {logos && (
                      <CampusLogo
                        name={group.key}
                        logo={logos.get(group.key)}
                        className="size-8 rounded-lg"
                      />
                    )}
                    <span className="max-w-64 truncate" title={group.key}>
                      {group.key}
                    </span>
                    <ChevronRight className="size-3.5 text-slate-300" aria-hidden />
                  </span>
                </th>
                <td className="px-2 text-center text-slate-600 tabular-nums">
                  {group.students.toLocaleString('en-IN')}
                </td>
                <td className="px-2">
                  <HeatCell value={group.overall} color={overallColor(group.overall)} strong />
                </td>
                {DIMENSIONS.map((dimension) => {
                  const stats = group.dims[dimension.id];
                  return (
                    <td key={dimension.id} className="px-1.5">
                      <HeatCell
                        value={stats.avg}
                        suffix={dimension.suffix}
                        color={BAND_COLORS[bandOf(dimension, stats.avg)]}
                        note={stats.coverage < 60 ? `${stats.coverage}% data` : undefined}
                      />
                    </td>
                  );
                })}
                <td className="px-2 text-center">
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                      group.critical / group.students >= 0.1
                        ? 'bg-red-50 text-red-700'
                        : 'bg-slate-100 text-slate-600'
                    )}
                  >
                    {Math.round((group.critical / group.students) * 100)}%
                  </span>
                </td>
                <td className="px-3">
                  {group.attendanceWeeks.length > 1 ? (
                    <Sparkline values={group.attendanceWeeks} width={96} height={24} />
                  ) : (
                    <span className="text-xs text-slate-300">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > FIRST_ROWS && (
        <div className="border-t border-slate-100 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setAll((value) => !value)}
            className="text-brand-700 dark:text-brand-300 text-sm font-semibold hover:underline"
          >
            {all
              ? 'Show Fewer'
              : `Show All ${sorted.length} ${noun === 'Campus' ? 'Campuses' : `${noun}es`}`}
          </button>
        </div>
      )}
    </section>
  );
}

const overallColor = (value: number | null) =>
  value === null
    ? BAND_COLORS.none
    : value >= 70
      ? BAND_COLORS.good
      : value >= 50
        ? BAND_COLORS.ok
        : BAND_COLORS.risk;

function HeatCell({
  value,
  color,
  suffix = '',
  note,
  strong = false,
}: {
  value: number | null;
  color: string;
  suffix?: string;
  note?: string;
  strong?: boolean;
}) {
  if (value === null) {
    return <div className="rounded-lg py-2 text-center text-slate-300">—</div>;
  }
  return (
    <div
      className="rounded-lg px-2 py-1.5 text-center ring-1 transition group-hover:scale-105"
      style={{ background: `${color}1c`, color, ['--tw-ring-color' as string]: `${color}33` }}
    >
      <span
        className={cn('tabular-nums', strong ? 'text-base font-bold' : 'text-sm font-semibold')}
      >
        {value}
        {suffix}
      </span>
      {note && <span className="block text-[9px] font-medium opacity-70">{note}</span>}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex items-center gap-3 text-[11px] text-slate-500">
      {(
        [
          ['good', 'Doing well'],
          ['ok', 'Average'],
          ['risk', 'At risk'],
        ] as const
      ).map(([band, label]) => (
        <span key={band} className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm" style={{ background: BAND_COLORS[band] }} />
          {label}
        </span>
      ))}
    </div>
  );
}

const SCATTER_LIMIT = 2500;

/** Attendance across, PRIME test score up, each dot coloured by the student's coding zone. */
function EngagementScatter({ rows }: { rows: StudentInsight[] }) {
  const colors = chartColors(useTheme());
  const placed = rows.filter((row) => row.scores.attendance !== null && row.scores.tests !== null);
  const sample =
    placed.length > SCATTER_LIMIT
      ? placed.filter((_, index) => index % Math.ceil(placed.length / SCATTER_LIMIT) === 0)
      : placed;
  const quadrant = (attendance: number, tests: number) =>
    attendance >= 75
      ? tests >= 50
        ? 'thriving'
        : 'struggling'
      : tests >= 50
        ? 'coasting'
        : 'disengaged';
  const counts = { thriving: 0, struggling: 0, coasting: 0, disengaged: 0 };
  for (const row of placed) counts[quadrant(row.scores.attendance!, row.scores.tests!)] += 1;
  const quadrants = [
    { id: 'thriving', label: 'Thriving', note: 'attend and score', color: '#10b981' },
    { id: 'struggling', label: 'Struggling', note: 'attend, but score low', color: '#f59e0b' },
    { id: 'coasting', label: 'Coasting', note: 'score, but skip class', color: '#3b82f6' },
    { id: 'disengaged', label: 'Disengaged', note: 'skip class and score low', color: '#ef4444' },
  ] as const;

  return (
    <section className={cn(panel, 'p-5')}>
      <h2 className="text-lg font-bold">Engagement Map</h2>
      <p className="text-sm text-slate-500">
        Each dot is a student: attendance across, PRIME Mock Test average up, colour by coding zone.
        Lines at 75% attendance and 50% score.
      </p>
      <div className="mt-4 grid gap-5 lg:grid-cols-4">
        <div className="h-80 lg:col-span-3">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
              <XAxis
                type="number"
                dataKey="x"
                name="Attendance"
                domain={[0, 100]}
                unit="%"
                tick={{ fontSize: 11, fill: colors.tick }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="Mock Tests"
                domain={[0, 100]}
                unit="%"
                tick={{ fontSize: 11, fill: colors.tick }}
              />
              <ZAxis range={[22, 22]} />
              <ReferenceLine x={75} stroke={colors.tick} strokeDasharray="4 4" />
              <ReferenceLine y={50} stroke={colors.tick} strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ payload }) => {
                  const point = payload?.[0]?.payload as
                    | { name: string; x: number; y: number; zone: string; campus: string }
                    | undefined;
                  if (!point) return null;
                  return (
                    <div
                      className="rounded-xl px-3 py-2 text-xs shadow-lg"
                      style={{
                        background: colors.tooltip,
                        color: colors.text,
                        border: `1px solid ${colors.grid}`,
                      }}
                    >
                      <p className="font-semibold">{point.name}</p>
                      <p className="opacity-70">{point.campus}</p>
                      <p className="mt-1">
                        Attendance {point.x}% · Tests {point.y}% · {point.zone}
                      </p>
                    </div>
                  );
                }}
              />
              {ZONES.map((zone) => (
                <Scatter
                  key={zone.id}
                  name={zone.label}
                  fill={zone.color}
                  fillOpacity={0.7}
                  isAnimationActive={false}
                  data={sample
                    .filter((row) => row.zone === zone.id)
                    .map((row) => ({
                      x: row.scores.attendance,
                      y: row.scores.tests,
                      name: row.student.name,
                      campus: row.student.campus,
                      zone: zone.label,
                    }))}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2">
          {quadrants.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span
                  className="flex items-center gap-2 text-sm font-semibold"
                  style={{ color: item.color }}
                >
                  <span className="size-2.5 rounded-full" style={{ background: item.color }} />
                  {item.label}
                </span>
                <span className="text-lg font-bold text-slate-800 tabular-nums">
                  {placed.length ? Math.round((counts[item.id] / placed.length) * 100) : 0}%
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {counts[item.id].toLocaleString('en-IN')} students · {item.note}
              </p>
            </div>
          ))}
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[10px] text-slate-500">
            {ZONES.map((zone) => (
              <span key={zone.id} className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ background: zone.color }} />
                {zone.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function ScoreChips({ row }: { row: StudentInsight }) {
  return (
    <div className="flex flex-wrap gap-1">
      {DIMENSIONS.map((dimension) => {
        const value = row.scores[dimension.id];
        const band = bandOf(dimension, value);
        const display = dimension.id === 'coding' && row.solved !== null ? row.solved : value;
        return (
          <span
            key={dimension.id}
            title={`${dimension.label}: ${display ?? 'no data'}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
            style={{ background: `${BAND_COLORS[band]}1a`, color: BAND_COLORS[band] }}
          >
            {dimension.short} {display === null ? '—' : `${display}${dimension.suffix}`}
          </span>
        );
      })}
    </div>
  );
}

function StudentLine({ row, rank }: { row: StudentInsight; rank: number }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className="mt-2 w-5 text-right text-xs text-slate-400 tabular-nums">{rank}</span>
      <StudentPhoto
        name={row.student.name}
        slug={row.student.slug}
        photo={photoOf(row.student)}
        className="size-9"
      />
      <div className="min-w-0 flex-1">
        <Link
          to="/s/$slug"
          params={{ slug: row.student.slug }}
          className="text-brand-700 dark:text-brand-300 font-semibold hover:underline"
        >
          {row.student.name}
        </Link>
        <p className="truncate text-xs text-slate-500">
          {[row.student.campus, cohortLabel(row.student.course, row.student.batch)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="mt-1">
          <ScoreChips row={row} />
        </div>
      </div>
      <span
        className="mt-1 rounded-lg px-2 py-1 text-sm font-bold tabular-nums"
        style={{ background: `${overallColor(row.overall)}1c`, color: overallColor(row.overall) }}
        title="Overall score"
      >
        {row.overall ?? '—'}
      </span>
    </li>
  );
}

function AttentionList({ rows, className }: { rows: StudentInsight[]; className?: string }) {
  const [count, setCount] = useState(10);
  const flagged = rows
    .filter((row) => row.risks.length >= 2)
    .sort((a, b) => b.risks.length - a.risks.length || (a.overall ?? 100) - (b.overall ?? 100));
  return (
    <section className={cn(panel, 'p-5', className)}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <AlertOctagon className="size-5 text-red-500" aria-hidden />
        Students Who Need Attention
      </h2>
      <p className="text-sm text-slate-500">
        At risk on two fronts or more, most fronts first. {flagged.length.toLocaleString('en-IN')}{' '}
        students.
      </p>
      <ol className="cascade mt-2 divide-y divide-slate-100">
        {flagged.slice(0, count).map((row, index) => (
          <StudentLine key={row.student.id} row={row} rank={index + 1} />
        ))}
      </ol>
      {flagged.length > count && (
        <button
          type="button"
          onClick={() => setCount(count + 20)}
          className="text-brand-700 dark:text-brand-300 mt-2 text-xs font-semibold hover:underline"
        >
          Show more ({(flagged.length - count).toLocaleString('en-IN')} left)
        </button>
      )}
    </section>
  );
}

function StarsList({ rows, className }: { rows: StudentInsight[]; className?: string }) {
  const stars = rows
    .filter((row) => DIMENSIONS.filter((d) => row.scores[d.id] !== null).length >= 3)
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))
    .slice(0, 10);
  return (
    <section className={cn(panel, 'p-5', className)}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Star className="size-5 text-amber-400" aria-hidden />
        All-Rounders
      </h2>
      <p className="text-sm text-slate-500">Highest overall, with data on three fronts or more.</p>
      <ol className="cascade mt-2 divide-y divide-slate-100">
        {stars.map((row, index) => (
          <StudentLine key={row.student.id} row={row} rank={index + 1} />
        ))}
      </ol>
      {stars.length === 0 && <p className="mt-4 text-sm text-slate-500">Not enough data yet.</p>}
    </section>
  );
}
