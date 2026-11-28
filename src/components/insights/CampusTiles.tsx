// Every campus as a card on the Campus List (and where a section needs one campus): its
// five-front health (the same score as the banner and the batch cards), how many students are in
// PRIME and at risk, and its LMS figures (participation, average score, attendance, tests and
// weekly trends). One click opens the campus.

import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  BookOpenCheck,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Search,
  Target,
  Users,
} from 'lucide-react';

import { AnimatedRing } from '@/components/common/AnimatedRing';
import { CampusLogo } from '@/components/common/CampusLogo';
import { Sparkline, TrendDelta } from '@/components/common/Sparkline';
import { lmsDate, percent, scoreFill, type CampusOverview } from '@/lib/assessments';
import type { GroupStats } from '@/lib/insights';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';

/** A small ring showing a percentage; it draws itself and counts up when it comes into view. */
function Ring({ value, size = 56 }: { value: number | null; size?: number }) {
  return (
    <AnimatedRing
      value={value}
      size={size}
      color={(shown) => scoreFill(value === null ? null : shown)}
    />
  );
}

/** The five-front health (as in the banner and the batch cards): 70+ good, under 50 at risk. */
const HEALTH = [
  {
    min: 70,
    label: 'Good',
    chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    fill: '#10b981',
  },
  { min: 50, label: 'Average', chip: 'bg-amber-50 text-amber-700 ring-amber-200', fill: '#f59e0b' },
  {
    min: 0,
    label: 'Needs Attention',
    chip: 'bg-red-50 text-red-700 ring-red-200',
    fill: '#ef4444',
  },
];

function CampusCard({
  campus,
  group,
  onPick,
}: {
  campus: CampusOverview;
  group?: GroupStats;
  onPick: (id: number) => void;
}) {
  const participation = campus.expected ? percent(campus.submissions, campus.expected) : null;
  // One health score everywhere: the five fronts, not the LMS rings below.
  const overall = group?.overall ?? null;
  const health = overall === null ? undefined : HEALTH.find((level) => overall >= level.min);
  const accent = health?.fill ?? '#94a3b8';
  const inPrime = campus.students ? (campus.in_prime / campus.students) * 100 : 0;

  return (
    <button
      type="button"
      onClick={() => onPick(campus.id)}
      className={cn(
        panel,
        'group hover:border-brand-300 relative isolate block w-full overflow-hidden text-left transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_-24px_rgb(16_38_70/0.45)]',
        !campus.tests && 'opacity-75'
      )}
    >
      {/* Health colour: a strip along the top and a soft glow in the corner. */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: `linear-gradient(90deg, ${accent}, ${accent}55)` }}
      />
      <span
        aria-hidden
        className="absolute -top-20 -right-16 -z-10 size-48 rounded-full opacity-[0.13] blur-2xl transition-opacity duration-300 group-hover:opacity-25"
        style={{ background: accent }}
      />

      <div className="p-5">
        <div className="flex items-start gap-3">
          <CampusLogo name={campus.name} logo={campus.logo} className="size-12" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="line-clamp-1 font-semibold text-slate-900" title={campus.name}>
                {campus.name}
              </p>
              <ChevronRight
                className="group-hover:text-brand-600 mt-0.5 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5"
                aria-hidden
              />
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-slate-200">
                <span
                  className="bar-fill bg-brand-500 block h-full rounded-full"
                  style={{ width: `${inPrime}%` }}
                />
              </span>
              <span className="truncate text-xs text-slate-500 tabular-nums">
                {campus.in_prime.toLocaleString('en-IN')} of{' '}
                {campus.students.toLocaleString('en-IN')} in PRIME
              </span>
              {health && (
                <span
                  className={cn(
                    'ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1',
                    health.chip
                  )}
                >
                  Health {overall} · {health.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {group && group.critical > 0 && (
          <p
            className="mt-3 flex items-center gap-1.5 text-xs text-red-600"
            title="Students weak on 3 or more of coding, attendance, PRIME Mock Tests, AMCAT and exams"
          >
            <AlertOctagon className="size-3.5 shrink-0" aria-hidden />
            <b className="tabular-nums">{group.critical.toLocaleString('en-IN')}</b> students at
            risk on 3+ fronts
          </p>
        )}

        {campus.tests ? (
          <>
            <div className="mt-5 grid grid-cols-3 gap-2">
              {[
                { label: 'Participation', value: participation, icon: Users },
                { label: 'Avg Score', value: campus.avg_pct, icon: Target },
                { label: 'Attendance', value: campus.attendance_pct, icon: CalendarCheck },
              ].map(({ label, value, icon: Icon }) => (
                <div
                  key={label}
                  className="flex flex-col items-center rounded-xl bg-slate-50 px-1 pt-3 pb-2 ring-1 ring-slate-100 transition group-hover:bg-slate-100/70"
                >
                  <Ring value={value} size={60} />
                  <span className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-slate-600">
                    <Icon className="size-3 text-slate-400" aria-hidden />
                    {label}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="bg-brand-500/10 text-brand-700 dark:text-brand-200 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold">
                <BookOpenCheck className="size-3.5" aria-hidden />
                {campus.tests} tests
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
                <CalendarDays className="size-3.5" aria-hidden />
                Last test {lmsDate(campus.last_test_at)}
              </span>
            </div>
          </>
        ) : (
          <p className="mt-5 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-4 text-sm text-slate-500">
            <CircleDashed className="size-4" aria-hidden />
            No PRIME domain tests released yet
          </p>
        )}

        {(campus.attendance_weeks.length > 1 || campus.test_weeks.length > 1) && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              { label: 'Attendance, Weekly', values: campus.attendance_weeks },
              { label: 'Tests, Weekly', values: campus.test_weeks },
            ].map(({ label, values }) => (
              <div key={label} className="rounded-xl border border-slate-200/80 px-3 pt-2 pb-1">
                <p className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                  <span className="truncate">{label}</span>
                  <TrendDelta values={values} unit="%" />
                </p>
                {values.length > 1 ? (
                  <Sparkline values={values} width={150} height={32} className="mt-1 w-full" />
                ) : (
                  <p className="py-2 text-xs text-slate-400">Not enough weeks yet</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}

export function CampusTiles({
  campuses,
  groups,
  onPick,
  first = 6,
  title = 'Open a Campus',
}: {
  /** Cards shown before "Show All". */
  first?: number;
  title?: string;
  campuses: CampusOverview[];
  /** The 360° numbers per campus (keyed by campus name), for students at risk. */
  groups: GroupStats[];
  onPick: (id: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const stats = useMemo(() => new Map(groups.map((group) => [group.key, group])), [groups]);
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return campuses
      .filter((campus) => !needle || campus.name.toLowerCase().includes(needle))
      .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
  }, [campuses, query]);
  const shown = all || query ? list : list.slice(0, first);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="text-sm text-slate-500">
            {campuses.length} campuses, largest first. Click one to see everything about it.
          </p>
        </div>
        <label className="bg-surface focus-within:border-brand-500 flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 sm:w-64">
          <Search className="size-4 text-slate-400" aria-hidden />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a campus"
            aria-label="Find a campus"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((campus) => (
          <CampusCard
            key={campus.id}
            campus={campus}
            group={stats.get(campus.name)}
            onPick={onPick}
          />
        ))}
      </div>
      {!list.length && <p className="text-sm text-slate-500">No campus matches “{query}”.</p>}
      {!query && list.length > first && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="text-brand-700 dark:text-brand-300 bg-surface mx-auto flex items-center gap-1 rounded-full border border-slate-200 px-4 py-1.5 text-sm font-semibold hover:shadow-sm"
        >
          {all ? 'Show Fewer' : `Show All ${list.length} Campuses`}
          <ChevronDown className={cn('size-4 transition', all && 'rotate-180')} aria-hidden />
        </button>
      )}
    </section>
  );
}
