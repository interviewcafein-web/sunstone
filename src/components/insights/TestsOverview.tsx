// PRIME tests at a glance on the Campuses Overview: the LMS tests released so far, by category
// (assignments, practice tests, MCQs, mock tests), with turn-out and the average score, and each
// campus side by side (api/assessments.ts, view=campuses).

import { useMemo, useState } from 'react';
import { ArrowRight, ClipboardCheck } from 'lucide-react';

import { CountUp } from '@/components/motion';
import { CampusLogo } from '@/components/common/CampusLogo';
import { scoreTone, type CampusOverview } from '@/lib/assessments';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';

const KINDS = [
  { id: 'assignment', label: 'Assignments', color: '#0ea5e9' },
  { id: 'test', label: 'Practice Tests', color: '#8b5cf6' },
  { id: 'mcq', label: 'MCQs', color: '#14b8a6' },
  { id: 'amcat_mock', label: 'Mock Tests', color: '#f59e0b' },
] as const;
type Kind = (typeof KINDS)[number]['id'];

interface Totals {
  tests: number;
  submissions: number;
  expected: number;
  /** Sum of score × submissions, for a weighted average. */
  scored: number;
}

const empty = (): Totals => ({ tests: 0, submissions: 0, expected: 0, scored: 0 });
const turnout = (row: Totals) =>
  row.expected ? Math.round((100 * row.submissions) / row.expected) : null;
const average = (row: Totals) =>
  row.submissions ? Math.round(row.scored / row.submissions) : null;

function totalsOf(campus: CampusOverview) {
  const by = new Map<Kind, Totals>();
  for (const row of campus.categories ?? []) {
    const kind = (KINDS.some((item) => item.id === row.category) ? row.category : 'test') as Kind;
    const sum = by.get(kind) ?? empty();
    sum.tests += row.tests;
    sum.submissions += row.submissions;
    sum.expected += row.expected;
    sum.scored += (row.avg_pct ?? 0) * row.submissions;
    by.set(kind, sum);
  }
  return by;
}

const FIRST = 8;

export function TestsOverview({
  campuses,
  onCampus,
  onOpen,
}: {
  campuses: CampusOverview[];
  onCampus?: (id: number) => void;
  /** Opens Practice Tests & MCQs. */
  onOpen: () => void;
}) {
  const rows = useMemo(
    () =>
      campuses
        .filter((campus) => (campus.categories ?? []).length > 0)
        .map((campus) => ({ campus, by: totalsOf(campus) })),
    [campuses]
  );
  const overall = useMemo(() => {
    const by = new Map<Kind, Totals>(KINDS.map((kind) => [kind.id, empty()]));
    for (const row of rows)
      for (const [kind, sum] of row.by) {
        const total = by.get(kind)!;
        total.tests += sum.tests;
        total.submissions += sum.submissions;
        total.expected += sum.expected;
        total.scored += sum.scored;
      }
    return by;
  }, [rows]);
  const [sortBy, setSortBy] = useState<Kind | 'all'>('all');
  const [all, setAll] = useState(false);
  if (!rows.length) return null;

  const allOf = (by: Map<Kind, Totals>) => {
    const sum = empty();
    for (const value of by.values()) {
      sum.tests += value.tests;
      sum.submissions += value.submissions;
      sum.expected += value.expected;
      sum.scored += value.scored;
    }
    return sum;
  };
  const sorted = [...rows].sort((a, b) => {
    const pick = (by: Map<Kind, Totals>) =>
      turnout(sortBy === 'all' ? allOf(by) : (by.get(sortBy) ?? empty())) ?? -1;
    return pick(b.by) - pick(a.by) || a.campus.name.localeCompare(b.campus.name);
  });
  const shown = all ? sorted : sorted.slice(0, FIRST);
  const many = rows.length > 1;

  return (
    <section className={cn(panel, 'p-5')}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ClipboardCheck className="text-brand-700 dark:text-brand-300 size-4.5" aria-hidden />
            PRIME Tests at a Glance
          </h2>
          <p className="text-sm text-slate-500">
            Every LMS test released so far, by kind: how many, the share of students who submitted
            and the average score of those who did{many ? ', campus by campus' : ''}.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="text-brand-700 flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"
        >
          Open Practice Tests <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {KINDS.map((kind) => {
          const sum = overall.get(kind.id)!;
          const share = turnout(sum);
          return (
            <div
              key={kind.id}
              className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/40"
              style={{ borderTop: `3px solid ${kind.color}` }}
            >
              <p className="flex items-baseline justify-between gap-2 text-xs font-semibold text-slate-500">
                {kind.label}
                <span className="tabular-nums">{sum.tests.toLocaleString('en-IN')} released</span>
              </p>
              <p className="mt-1 flex items-baseline gap-3">
                <span className="text-xl font-bold tabular-nums">
                  {share == null ? '—' : <CountUp value={share} format={(n) => `${n}%`} />}
                </span>
                <span className="text-[11px] text-slate-500">submitted</span>
              </p>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-700">
                <span
                  className="bar-fill block h-full rounded-full"
                  style={{ width: `${share ?? 0}%`, background: kind.color }}
                />
              </span>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Average score{' '}
                <b className={cn('tabular-nums', scoreTone(average(sum)))}>
                  {average(sum) == null ? '—' : `${average(sum)}%`}
                </b>{' '}
                · {sum.submissions.toLocaleString('en-IN')} of{' '}
                {sum.expected.toLocaleString('en-IN')}
              </p>
            </div>
          );
        })}
      </div>

      {many && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="px-2 py-1.5 text-left font-semibold">Campus</th>
                {[{ id: 'all' as const, label: 'All Tests', color: '' }, ...KINDS].map((kind) => (
                  <th key={kind.id} className="px-2 py-1.5 text-center font-semibold">
                    <button
                      type="button"
                      onClick={() => setSortBy(kind.id)}
                      className={cn(
                        'rounded-md px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800',
                        sortBy === kind.id && 'text-brand-700 dark:text-brand-300'
                      )}
                    >
                      {kind.label}
                      {sortBy === kind.id && <span aria-hidden> ↓</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="cascade">
              {shown.map(({ campus, by }) => (
                <tr key={campus.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      disabled={!onCampus}
                      onClick={() => onCampus?.(campus.id)}
                      className="flex items-center gap-2 text-left font-medium enabled:hover:underline"
                    >
                      <CampusLogo
                        name={campus.name}
                        logo={campus.logo}
                        className="size-6 rounded-md"
                      />
                      <span className="max-w-56 truncate" title={campus.name}>
                        {campus.name}
                      </span>
                    </button>
                  </td>
                  {[allOf(by), ...KINDS.map((kind) => by.get(kind.id) ?? empty())].map(
                    (sum, index) => (
                      <td key={index} className="px-2 py-1.5 text-center">
                        {sum.tests ? (
                          <>
                            <span className="font-semibold tabular-nums">{turnout(sum) ?? 0}%</span>
                            <span
                              className={cn('ml-1.5 text-xs tabular-nums', scoreTone(average(sum)))}
                            >
                              avg {average(sum) ?? '—'}
                              {average(sum) != null && '%'}
                            </span>
                            <span className="block text-[10px] text-slate-400 tabular-nums">
                              {sum.tests} released
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll((value) => !value)}
              className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
            >
              {all ? 'Show Fewer' : `Show All ${rows.length} Campuses`}
            </button>
          )}
          <p className="mt-2 text-[11px] text-slate-500">
            In each cell: the share of students who submitted, then the average score of those who
            did. Click a heading to rank by it.
          </p>
        </div>
      )}
    </section>
  );
}
