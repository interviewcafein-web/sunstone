import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Lightbulb, Target, TrendingUp } from 'lucide-react';

import { dimensionById } from '@/lib/insights';
import { SUPPORT_LEVELS, type Highlight, type StudentAssessment } from '@/lib/recommendations';
import { cn } from '@/lib/utils';

const PRIORITY = {
  high: { label: 'High', className: 'bg-red-50 text-red-700 ring-red-200' },
  medium: { label: 'Medium', className: 'bg-amber-50 text-amber-800 ring-amber-200' },
  low: { label: 'Low', className: 'bg-slate-100 text-slate-600 ring-slate-200' },
} as const;

/**
 * The student's support level, strengths, focus areas and next steps (src/lib/recommendations.ts),
 * on their page for campus staff and HQ. The PDF report carries the same content.
 */
export function StudentGuidance({
  assessment,
  batchLabel,
}: {
  assessment: StudentAssessment;
  batchLabel?: string;
}) {
  const [all, setAll] = useState(false);
  const level = SUPPORT_LEVELS[assessment.level];
  const recs = all ? assessment.recommendations : assessment.recommendations.slice(0, 4);

  return (
    <section
      className="shadow-card bg-surface rounded-2xl border border-slate-200 p-4 sm:p-5"
      aria-labelledby="guidance-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="guidance-title" className="flex items-center gap-2 text-lg font-bold">
            <Lightbulb className="text-brand-600 size-5" aria-hidden />
            Performance Summary
          </h2>
          <p className="text-sm text-slate-500">
            Strengths, focus areas and next steps from coding, attendance, mock tests, AMCAT and
            exams{batchLabel ? `, compared with ${batchLabel}` : ''}.
          </p>
        </div>
        <div className="text-right">
          <span
            className="inline-flex items-center rounded-full px-3 py-1 text-sm font-bold"
            style={{ background: level.tint, color: level.color }}
            title={level.meaning}
          >
            {level.label}
          </span>
          {assessment.reasons.length > 0 && (
            <p className="mt-1 max-w-72 text-xs text-slate-500">{assessment.reasons.join(' · ')}</p>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <HighlightList
          title="Key Strengths"
          icon={TrendingUp}
          tone="good"
          items={assessment.strengths}
          empty="No front in the “doing well” band yet."
        />
        <HighlightList
          title="Focus Areas"
          icon={Target}
          tone="focus"
          items={assessment.focus}
          empty="Nothing below the “doing well” mark."
        />
      </div>

      {recs.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-700">Recommended Next Steps</h3>
          <ol className="mt-2 space-y-2">
            {recs.map((rec) => {
              const dimension = rec.dimension ? dimensionById(rec.dimension) : undefined;
              return (
                <li
                  key={rec.title}
                  className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                >
                  <span
                    aria-hidden
                    className="mt-1 size-2.5 shrink-0 rounded-full"
                    style={{ background: dimension?.color ?? '#64748b' }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                      {rec.title}
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1',
                          PRIORITY[rec.priority].className
                        )}
                      >
                        {PRIORITY[rec.priority].label}
                      </span>
                      {dimension && (
                        <span className="text-xs font-normal text-slate-500">
                          {dimension.label}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-600">{rec.action}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {assessment.recommendations.length > 4 && (
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="text-brand-700 dark:text-brand-300 mt-2 text-xs font-semibold hover:underline"
            >
              {all ? 'Show fewer' : `Show all ${assessment.recommendations.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function HighlightList({
  title,
  icon: Icon,
  tone,
  items,
  empty,
}: {
  title: string;
  icon: typeof Target;
  tone: 'good' | 'focus';
  items: Highlight[];
  empty: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border p-3',
        tone === 'good'
          ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/5'
          : 'border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/5'
      )}
    >
      <h3
        className={cn(
          'flex items-center gap-1.5 text-sm font-semibold',
          tone === 'good'
            ? 'text-emerald-800 dark:text-emerald-300'
            : 'text-amber-800 dark:text-amber-300'
        )}
      >
        <Icon className="size-4" aria-hidden />
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-1.5 text-xs text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {items.map((item) => {
            const up = item.versusPeers?.startsWith('+');
            const down = item.versusPeers?.startsWith('-');
            return (
              <li key={item.dimension} className="flex items-center gap-2 text-sm">
                <span className="flex-1 text-slate-700">{item.label}</span>
                <span className="font-semibold text-slate-800 tabular-nums">{item.value}</span>
                {item.versusPeers && (
                  <span
                    className={cn(
                      'inline-flex w-28 items-center justify-end gap-0.5 text-xs tabular-nums',
                      up ? 'text-emerald-700' : down ? 'text-red-600' : 'text-slate-500'
                    )}
                  >
                    {up && <ArrowUpRight className="size-3" aria-hidden />}
                    {down && <ArrowDownRight className="size-3" aria-hidden />}
                    {item.versusPeers}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
