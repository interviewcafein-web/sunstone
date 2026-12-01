import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowDown, CalendarCheck, ClipboardCheck, Crown, Award } from 'lucide-react';

import { VerifiedTick } from '@/components/verify/VerifiedTick';
import { StudentPhoto } from '@/components/common/StudentPhoto';
import { photoOf } from '@/lib/students/photo';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { Sparkline, TrendDelta } from '@/components/common/Sparkline';
import { Medal } from '@/components/students/Medal';
import { StatusTags } from '@/components/students/StatusTags';
import { PLATFORMS } from '@/lib/coding-profiles/platforms';
import type { PlatformSummary } from '@/lib/coding-profiles/summaries';
import type { Platform, PlatformId } from '@/lib/coding-profiles/types';
import type { StudentMetrics } from '@/lib/assessments';
import { scoreFill, scoreTone } from '@/lib/assessments';
import { type Student, isVerified } from '@/lib/students/types';
import { zoneById, type ZoneResult } from '@/lib/students/zones';
import type { SortKey } from '@/routes/students';
import { cn } from '@/lib/utils';
import { cohortLabel } from '@/lib/cohorts';

export type Cell =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'loading'; handle: string }
  | { kind: 'not_found'; handle: string }
  | { kind: 'error'; handle: string; message: string; retry: () => void }
  | { kind: 'ok'; handle: string; summary: PlatformSummary };

export interface StudentRow {
  student: Student;
  cells: Record<PlatformId, Cell>;
  /** Problems solved across the platforms that have loaded so far. */
  total: number;
  /** The platform with the most solved problems, and its share of the total. */
  strongest?: { platform: PlatformId; share: number };
  /** Practice zone; null while the platform that decides it is still loading. */
  zone: ZoneResult | null;
  /** Most recent active day across the platforms that report one. */
  lastActive?: { day: string; platform: PlatformId };
  /** Attendance, AMCAT and PRIME tests, from the LMS (absent until loaded or if none). */
  metrics?: StudentMetrics;
  loading: boolean;
}

interface StudentsTableProps {
  rows: StudentRow[];
  sort: SortKey;
  onSort: (sort: SortKey) => void;
}

// The table shows the platforms most students use; a student's page shows all six, and the
// total and zones still count every platform.
const TABLE_PLATFORMS = PLATFORMS.filter((platform) =>
  ['leetcode', 'geeksforgeeks', 'github'].includes(platform.id)
);

// Thousands of rows (every campus) are too many to draw at once: draw a page, then more as
// the reader scrolls near the end. Sorting, zones and reports still use every row.
const PAGE = 60;

export function StudentsTable({ rows, sort, onSort }: StudentsTableProps) {
  const [limit, setLimit] = useState(PAGE);
  // A new sort or filter starts again from the top.
  const signature = `${sort}|${rows.length}|${rows[0]?.student.id ?? ''}`;
  useEffect(() => setLimit(PAGE), [signature]);
  const visible = rows.slice(0, limit);
  const more = rows.length - visible.length;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = sentinel.current;
    if (!target || more <= 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLimit((current) => current + PAGE);
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, limit]);

  const maxTotal = Math.max(...rows.map((row) => row.total), 1);
  // Best value per platform column in this view: drives the mini bars and the crown.
  const columnMax = Object.fromEntries(
    PLATFORMS.map((platform) => [
      platform.id,
      Math.max(
        0,
        ...rows.map((row) => {
          const cell = row.cells[platform.id];
          return cell.kind === 'ok' ? cell.summary.value : 0;
        })
      ),
    ])
  ) as Record<PlatformId, number>;

  return (
    <div className="shadow-card bg-surface overflow-x-auto rounded-2xl border border-slate-200">
      <table className="w-full min-w-[1040px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-600">
            <th scope="col" className="w-10 px-3 py-2.5 font-semibold">
              #
            </th>
            <th
              scope="col"
              aria-sort={
                sort === 'name' ? 'ascending' : sort === 'active' ? 'descending' : undefined
              }
              className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 font-semibold"
            >
              <span className="flex items-center gap-2">
                {(
                  [
                    ['name', 'Student'],
                    ['active', 'Last Active'],
                  ] as const
                ).map(([key, label], index) => (
                  <Fragment key={key}>
                    {index > 0 && <span className="text-slate-300">·</span>}
                    <button
                      type="button"
                      onClick={() => onSort(key)}
                      className={cn(
                        'hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 whitespace-nowrap',
                        index > 0 && 'font-normal',
                        sort === key && 'text-brand-700 dark:text-brand-300 font-semibold'
                      )}
                    >
                      {label}
                      {sort === key && (
                        <ArrowDown
                          className={cn('size-3', key === 'name' && 'rotate-180')}
                          aria-hidden
                        />
                      )}
                    </button>
                  </Fragment>
                ))}
              </span>
            </th>
            <SortHeader
              label="Total Solved"
              hint="all platforms"
              sortKey="total"
              sort={sort}
              onSort={onSort}
              numeric
            />
            {TABLE_PLATFORMS.map((platform) => (
              <SortHeader
                key={platform.id}
                label={platform.name}
                icon={<PlatformLogo platform={platform.id} />}
                hint={platform.id === 'github' ? 'last year' : 'solved'}
                sortKey={platform.id}
                sort={sort}
                onSort={onSort}
                numeric
                divided
              />
            ))}
            <SortHeader
              label="AMCAT"
              icon={<Award className="size-3.5 text-amber-600" aria-hidden />}
              hint="latest, trend"
              sortKey="amcat"
              sort={sort}
              onSort={onSort}
              numeric
              divided
            />
            <SortHeader
              label="PRIME Mock Tests"
              icon={<ClipboardCheck className="text-brand-600 size-3.5" aria-hidden />}
              hint="average, taken"
              sortKey="tests"
              sort={sort}
              onSort={onSort}
              numeric
              divided
            />
            <SortHeader
              label="Attendance"
              icon={<CalendarCheck className="size-3.5 text-emerald-600" aria-hidden />}
              hint="classes, PRIME"
              sortKey="attendance"
              sort={sort}
              onSort={onSort}
              numeric
              divided
            />
          </tr>
        </thead>
        <tbody className="cascade">
          {visible.map(
            ({ student, cells, total, strongest, lastActive, zone, loading, metrics }, index) => {
              const podium = sort === 'total' && index < 3 && total > 0;
              return (
                <tr
                  key={student.id}
                  className={cn(
                    'animate-rise group/row border-b border-slate-200 transition-colors last:border-0 hover:bg-brand-50/70 dark:hover:bg-brand-900/30 [&>*:first-child]:border-l-[3px] [&>*:first-child]:border-l-transparent hover:[&>*:first-child]:border-l-brand-500',
                    podium && 'font-medium'
                  )}
                  style={{ animationDelay: `${Math.min(index, 15) * 30}ms` }}
                >
                  <td className="px-3 py-2.5 align-middle text-slate-400 tabular-nums">
                    {podium ? <Medal place={index} /> : index + 1}
                  </td>
                  <th
                    scope="row"
                    className="bg-surface group-hover/row:bg-brand-50 dark:group-hover/row:bg-brand-900/40 sticky left-0 z-10 w-[17rem] max-w-[17rem] min-w-[17rem] px-3 py-2.5 text-left align-middle font-normal shadow-[6px_0_8px_-8px_rgb(15_23_42/0.25)]"
                  >
                    <div className="flex items-center gap-3">
                      <StudentPhoto
                        name={student.name}
                        slug={student.slug}
                        photo={photoOf(student, cells)}
                        className="size-10"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1">
                          <Link
                            to="/s/$slug"
                            params={{ slug: student.slug }}
                            className="truncate font-semibold text-slate-900 hover:underline"
                            title={student.name}
                          >
                            {student.name}
                          </Link>
                          {isVerified(student) && <VerifiedTick />}
                        </span>
                        <div
                          className="truncate text-xs text-slate-500"
                          title={`${student.campus} · ${cohortLabel(student.course, student.batch)}`}
                        >
                          {cohortLabel(student.course, student.batch)}
                          <span className="text-slate-300"> · </span>
                          {student.campus}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <LastActive value={lastActive} compact />
                          {zone && <ZonePill zone={zone} />}
                          <PlacementCohort student={student} />
                          <StatusTags status={student.status} />
                        </div>
                      </div>
                    </div>
                  </th>
                  <td className="px-3 py-2.5 text-right align-middle">
                    <span className="text-base font-bold tabular-nums">
                      {total.toLocaleString()}
                    </span>
                    <div className="mt-1 ml-auto h-1 w-20 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="from-brand-400 to-brand-700 h-full rounded-full bg-linear-to-r transition-[width] duration-500"
                        style={{ width: `${(total / maxTotal) * 100}%` }}
                      />
                    </div>
                    {loading ? (
                      <div className="mt-0.5 text-xs text-slate-400">loading…</div>
                    ) : (
                      strongest && (
                        <div
                          className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500"
                          title="Share of this student's total solved on their strongest platform"
                        >
                          <PlatformLogo platform={strongest.platform} className="size-3" />
                          {strongest.share}% here
                        </div>
                      )
                    )}
                  </td>
                  {TABLE_PLATFORMS.map((platform) => (
                    <td
                      key={platform.id}
                      className="border-l border-dotted border-slate-200 px-3 py-2.5 text-right align-middle"
                    >
                      <PlatformCell
                        platform={platform}
                        cell={cells[platform.id]}
                        columnMax={columnMax[platform.id]}
                      />
                    </td>
                  ))}
                  <td className="border-l border-dotted border-slate-200 px-3 py-2.5 text-right align-middle">
                    <AmcatCell metrics={metrics} />
                  </td>
                  <td className="border-l border-dotted border-slate-200 px-3 py-2.5 text-right align-middle">
                    <TestsCell metrics={metrics} />
                  </td>
                  <td className="border-l border-dotted border-slate-200 px-3 py-2.5 text-right align-middle">
                    <AttendanceCell metrics={metrics} />
                  </td>
                </tr>
              );
            }
          )}
        </tbody>
      </table>
      {more > 0 && (
        <div
          ref={sentinel}
          className="flex items-center justify-center gap-3 border-t border-slate-200 px-4 py-4"
        >
          <span className="text-sm text-slate-500">
            Showing {visible.length.toLocaleString('en-IN')} of{' '}
            {rows.length.toLocaleString('en-IN')}
          </span>
          <button
            type="button"
            onClick={() => setLimit((current) => current + PAGE * 4)}
            className="text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-900/40 rounded-full border border-slate-200 px-3 py-1 text-sm font-semibold"
          >
            Show more
          </button>
        </div>
      )}
    </div>
  );
}

interface SortHeaderProps {
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  sortKey: SortKey;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  numeric?: boolean;
  /** Dotted line on the left, separating this column from the previous one. */
  divided?: boolean;
  /** Pinned on the left while the table scrolls sideways (the student column). */
  sticky?: boolean;
}

function SortHeader({
  label,
  icon,
  hint,
  sortKey,
  sort,
  onSort,
  numeric,
  divided,
  sticky,
}: SortHeaderProps) {
  const active = sort === sortKey;

  return (
    <th
      scope="col"
      aria-sort={active ? (sortKey === 'name' ? 'ascending' : 'descending') : undefined}
      className={cn(
        'px-3 py-2.5 font-semibold',
        numeric && 'text-right',
        divided && 'border-l border-dotted border-slate-200',
        sticky && 'sticky left-0 z-10 bg-slate-50'
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          'hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1.5 whitespace-nowrap',
          active && 'text-brand-700 dark:text-brand-300'
        )}
      >
        {icon}
        {label}
        {active && (
          <ArrowDown className={cn('size-3', sortKey === 'name' && 'rotate-180')} aria-hidden />
        )}
      </button>
      {hint && <div className="font-normal text-slate-400">{hint}</div>}
    </th>
  );
}

const pill = 'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap';

function PlatformCell({
  platform,
  cell,
  columnMax,
}: {
  platform: Platform;
  cell: Cell;
  columnMax: number;
}) {
  switch (cell.kind) {
    case 'none':
      return <span className="text-slate-300">—</span>;
    case 'invalid':
      // Not a usable username in the form: shown like a missing profile, reason on hover.
      return (
        <span
          className="text-slate-300"
          title={`The ${platform.name} entry in the form is not a username`}
        >
          —
        </span>
      );
    case 'loading':
      return (
        <span
          role="status"
          aria-label="Loading"
          className="inline-block h-4 w-10 animate-pulse rounded bg-slate-200"
        />
      );
    case 'not_found':
      return (
        <span
          className="text-slate-300"
          title={`No ${platform.name} account named "${cell.handle}"`}
        >
          —
        </span>
      );
    case 'error':
      return (
        <button
          type="button"
          onClick={cell.retry}
          title={cell.message}
          className={cn(pill, 'border border-slate-300 text-slate-600 hover:bg-slate-50')}
        >
          Retry
        </button>
      );
    case 'ok': {
      const { value, detail, weeks } = cell.summary;
      const best = value > 0 && value === columnMax;
      return (
        <a
          href={platform.profileUrl(cell.handle)}
          target="_blank"
          rel="noopener noreferrer"
          title={`${cell.handle} on ${platform.name}${best ? ' · highest in this view' : ''}`}
          className="group inline-flex flex-col items-end"
        >
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums group-hover:underline">
            {best && (
              <Crown className="size-3.5 text-amber-500" aria-label="Highest in this view" />
            )}
            {value.toLocaleString()}
          </span>
          {detail && platform.id !== 'github' && (
            <span className="text-xs whitespace-nowrap text-slate-500">{detail}</span>
          )}
          {weeks && weeks.some(Boolean) ? (
            <ActivityTrend
              weeks={weeks}
              unit={platform.id === 'github' ? 'contributions' : 'submissions'}
            />
          ) : (
            /* Compared with the best on this platform in the current view. */
            <span className="mt-1 h-1 w-14 overflow-hidden rounded-full bg-slate-100">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${columnMax ? Math.max(4, (value / columnMax) * 100) : 0}%`,
                  background: platform.color,
                }}
              />
            </span>
          )}
        </a>
      );
    }
  }
}

const DAY_MS = 86_400_000;

/** "Today", "Yesterday", "5d ago", "3w ago", "4mo ago", with a dot coloured by freshness. */
/** The student's offer (when they have one), LMS cohorts and Centre of Excellence track. */
function PlacementCohort({ student }: { student: Student }) {
  const chip = 'inline-block rounded-full px-1.5 py-px text-[10px] font-semibold whitespace-nowrap';
  return (
    <>
      {student.placement === 'full-time' ? (
        <span
          className={cn(
            chip,
            'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
          )}
        >
          Placed
        </span>
      ) : student.placement === 'internship' ? (
        <span className={cn(chip, 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300')}>
          Internship
        </span>
      ) : null}
      {(student.cohorts ?? []).map((cohort) => (
        <span
          key={cohort}
          title={cohort}
          className={cn(
            chip,
            /pinnacle|super/i.test(cohort)
              ? 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200'
              : 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-200'
          )}
        >
          {cohort.replace(/^Cohort\s+/i, '')}
        </span>
      ))}
      {student.track && (
        <span
          title="Centre of Excellence"
          className={cn(
            chip,
            'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300'
          )}
        >
          COE · {student.track}
        </span>
      )}
    </>
  );
}

function LastActive({
  value,
  compact = false,
}: {
  value?: StudentRow['lastActive'];
  /** A small pill in the student cell. */
  compact?: boolean;
}) {
  if (!value) {
    if (compact) return null;
    return (
      <span
        className="text-xs text-slate-400"
        title="None of this student's linked platforms reports activity dates"
      >
        —
      </span>
    );
  }

  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.max(0, Math.round((today - Date.parse(value.day)) / DAY_MS));
  const label =
    days === 0
      ? 'Today'
      : days === 1
        ? 'Yesterday'
        : days < 14
          ? `${days}d${compact ? '' : ' ago'}`
          : days < 60
            ? `${Math.round(days / 7)}w${compact ? '' : ' ago'}`
            : `${Math.round(days / 30)}mo${compact ? '' : ' ago'}`;
  const tone =
    days <= 1
      ? 'bg-emerald-500'
      : days <= 7
        ? 'bg-sky-500'
        : days <= 30
          ? 'bg-amber-500'
          : 'bg-slate-400';
  const platform = PLATFORMS.find((item) => item.id === value.platform)!;

  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap text-slate-700',
        compact
          ? 'gap-1 rounded-full bg-slate-100 px-1.5 py-px text-[10px] font-semibold'
          : 'gap-2 text-xs font-medium'
      )}
      title={`Last active ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${label.replace(/ ago$/, '')} ago`}: ${value.day} (${platform.name})`}
    >
      <span className="relative flex size-2">
        {days <= 1 && (
          <span
            className={cn(
              'absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:hidden',
              tone
            )}
          />
        )}
        <span className={cn('relative inline-flex size-2 rounded-full', tone)} />
      </span>
      {label}
      <PlatformLogo platform={value.platform} className={compact ? 'size-2.5' : 'size-3'} />
    </span>
  );
}

/** Small coloured tag under the student's name: which zone, and what decided it. */
function ZonePill({ zone }: { zone: ZoneResult }) {
  const info = zoneById(zone.zone);
  const basis = zone.basis && PLATFORMS.find((platform) => platform.id === zone.basis)!;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold"
      style={{ color: info.color, backgroundColor: `${info.color}1a` }}
      title={
        basis
          ? `${info.label}: ${zone.count} solved on ${basis.name}`
          : `${info.label}: no usable username on any problem-solving platform`
      }
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: info.color }} />
      {/* The colour says the zone; the count and platform say why (the label is on hover). */}
      {basis ? (
        <>
          {zone.count}
          <PlatformLogo platform={basis.id} className="size-2.5" />
        </>
      ) : (
        info.label
      )}
    </span>
  );
}

const empty = <span className="text-slate-300">—</span>;

const attendanceTone = (pct: number | null | undefined) =>
  pct == null
    ? 'text-slate-400'
    : pct >= 75
      ? 'text-emerald-600 dark:text-emerald-400'
      : pct >= 60
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';
const attendanceFill = (pct: number) => (pct >= 75 ? '#10b981' : pct >= 60 ? '#f59e0b' : '#ef4444');

function MiniBar({ pct, fill }: { pct: number; fill: string }) {
  return (
    <span className="mt-1 ml-auto block h-1 w-16 overflow-hidden rounded-full bg-slate-100">
      <span
        className="block h-full rounded-full transition-[width] duration-700"
        style={{ width: `${Math.max(3, pct)}%`, background: fill }}
      />
    </span>
  );
}

function AttendanceCell({ metrics }: { metrics?: StudentMetrics }) {
  const pct = metrics?.attendance;
  if (pct == null) return empty;
  const weeks = metrics?.attendance_weeks ?? [];
  return (
    <span
      className="inline-flex flex-col items-end"
      title="Classes attended since 1 July; the line is week by week"
    >
      <span className="inline-flex items-center gap-1">
        <span className={cn('text-base font-bold tabular-nums', attendanceTone(pct))}>{pct}%</span>
        <TrendDelta values={weeks} unit="%" title="This week vs last week" />
      </span>
      {metrics?.prime_attendance != null && (
        <span className="text-xs whitespace-nowrap text-slate-500">
          PRIME {metrics.prime_attendance}%
        </span>
      )}
      {weeks.length > 1 ? (
        <Sparkline values={weeks} width={68} height={18} className="mt-0.5" />
      ) : (
        <MiniBar pct={pct} fill={attendanceFill(pct)} />
      )}
    </span>
  );
}

/** Latest AMCAT average, a sparkline of every sitting, and the change since the previous one. */
function AmcatCell({ metrics }: { metrics?: StudentMetrics }) {
  const sittings = metrics?.amcat ?? [];
  if (!sittings.length) return empty;
  const scores = sittings.map(([, score]) => score);
  const latest = scores[scores.length - 1];
  return (
    <span
      className="inline-flex flex-col items-end"
      title={sittings.map(([date, score]) => `${date}: ${score}`).join('\n')}
    >
      <span className="inline-flex items-center gap-1">
        <span className={cn('text-base font-bold tabular-nums', scoreTone(latest))}>{latest}</span>
        <TrendDelta values={scores} title="Latest sitting vs the one before" />
      </span>
      {scores.length > 1 ? (
        <Sparkline values={scores} width={68} height={18} className="mt-0.5" />
      ) : (
        <span
          className="mt-1 inline-block size-2 rounded-full"
          style={{ background: scoreFill(latest) }}
        />
      )}
      <span className="text-[11px] whitespace-nowrap text-slate-500">
        {sittings.length} sitting{sittings.length === 1 ? '' : 's'}
      </span>
    </span>
  );
}

function TestsCell({ metrics }: { metrics?: StudentMetrics }) {
  if (!metrics?.released) return empty;
  const taken = Math.round(((metrics.submitted ?? 0) / metrics.released) * 100);
  const trend = metrics.test_trend ?? [];
  return (
    <span
      className="inline-flex flex-col items-end"
      title="PRIME mock tests (AMCAT mock tests in Prime Domain Coding): average score, mock tests taken out of those released; the line is the score on each"
    >
      <span className="inline-flex items-center gap-1">
        <span className={cn('text-base font-bold tabular-nums', scoreTone(metrics.test_avg))}>
          {metrics.test_avg == null ? '—' : `${metrics.test_avg}%`}
        </span>
        <TrendDelta values={trend} unit="%" title="Latest test vs the one before" />
      </span>
      <span className="text-xs whitespace-nowrap text-slate-500">
        {metrics.submitted ?? 0}/{metrics.released} taken
      </span>
      {trend.length > 1 ? (
        <Sparkline values={trend} width={68} height={18} className="mt-0.5" />
      ) : (
        <MiniBar pct={taken} fill={scoreFill(taken)} />
      )}
    </span>
  );
}

/**
 * Weekly activity on one platform over the last weeks: a small line, last week's count and
 * the change from the week before.
 */
function ActivityTrend({ weeks, unit }: { weeks: number[]; unit: string }) {
  const last = weeks.at(-1) ?? 0;
  return (
    <span
      className="mt-1 flex flex-col items-end"
      title={`${unit[0].toUpperCase()}${unit.slice(1)} per week, last ${weeks.length} weeks: ${weeks.join(', ')}`}
    >
      <Sparkline values={weeks} percent={false} fromZero width={64} height={18} />
      <span className="flex items-center gap-1 text-[10px] whitespace-nowrap text-slate-500 tabular-nums">
        {last} last wk
        <TrendDelta values={weeks} className="text-[10px]" />
      </span>
    </span>
  );
}
