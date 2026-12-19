// The campus team's approvals: trainers' class logs at their campuses, with what the LMS time
// table says beside each (length, attendance), to approve one by one or together, or send back
// with a reason. HQ sees every campus.

import { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCheck, Loader2, RotateCcw, Undo2 } from 'lucide-react';

import { PageLoader } from '@/components/common/PageLoader';
import {
  batchLabel,
  dayText,
  minutesText,
  useDecide,
  useReview,
  type ClassLog,
} from '@/lib/delivery';
import { cn } from '@/lib/utils';
import { ErrorNote, StatusChip, card, field, primaryButton, quietButton } from './ui';

export function ApprovalsTab({ campus }: { campus: number | undefined }) {
  const [status, setStatus] = useState<'pending' | 'decided'>('pending');
  const review = useReview(status, campus);
  const decide = useDecide();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string>();

  const logs = useMemo(() => review.data ?? [], [review.data]);
  const groups = useMemo(() => {
    const map = new Map<string, ClassLog[]>();
    for (const log of logs) {
      const key = `${log.campus} · ${log.trainer}`;
      map.set(key, [...(map.get(key) ?? []), log]);
    }
    return [...map.entries()];
  }, [logs]);

  const run = (ids: string[], decision: 'approve' | 'reject' | 'reopen', why?: string) => {
    setNotice(undefined);
    decide.mutate(
      { ids, decision, note: why },
      {
        onSuccess: (result) => {
          setSelected(new Set());
          setRejecting(null);
          setNote('');
          setNotice(
            decision === 'approve'
              ? `Approved ${result.changed} class${result.changed === 1 ? '' : 'es'}.`
              : decision === 'reject'
                ? 'Sent back to the trainer with your note.'
                : 'Reopened: it is waiting for approval again.'
          );
        },
      }
    );
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-surface inline-flex rounded-lg border border-slate-200 p-0.5 text-sm">
          {(
            [
              ['pending', 'Waiting'],
              ['decided', 'Decided (last 45 days)'],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setStatus(id);
                setSelected(new Set());
              }}
              className={cn(
                'rounded-md px-3 py-1 font-semibold',
                status === id
                  ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                  : 'text-slate-600'
              )}
            >
              {text}
            </button>
          ))}
        </div>
        {status === 'pending' && logs.length > 0 && (
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelected(
                  selected.size === logs.length ? new Set() : new Set(logs.map((l) => l.id))
                )
              }
              className={quietButton}
            >
              {selected.size === logs.length ? 'Clear' : `Select All ${logs.length}`}
            </button>
            <button
              type="button"
              disabled={!selected.size || decide.isPending}
              onClick={() => run([...selected], 'approve')}
              className={primaryButton}
            >
              {decide.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <CheckCheck className="size-4" aria-hidden />
              )}
              Approve {selected.size || ''} Selected
            </button>
          </span>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          <Check className="size-4" aria-hidden />
          {notice}
        </p>
      )}
      {decide.error && <ErrorNote>{decide.error.message}</ErrorNote>}

      {review.isPending ? (
        <PageLoader variant="table" label="Loading class logs" />
      ) : review.isError ? (
        <ErrorNote>{review.error.message}</ErrorNote>
      ) : !logs.length ? (
        <p className={cn(card, 'p-6 text-center text-sm text-slate-600')}>
          {status === 'pending'
            ? 'Nothing is waiting for approval.'
            : 'No logs approved or sent back in the last 45 days.'}
        </p>
      ) : (
        groups.map(([group, items]) => (
          <section key={group} className={cn(card, 'overflow-hidden')}>
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold dark:bg-slate-800/40">
              {group} <span className="font-normal text-slate-500">· {items.length}</span>
            </h3>
            <ul className="divide-y divide-dotted divide-slate-300">
              {items.map((log) => (
                <li key={log.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
                  {status === 'pending' && (
                    <input
                      type="checkbox"
                      aria-label="Select this log"
                      checked={selected.has(log.id)}
                      onChange={() => toggle(log.id)}
                      className="accent-brand-700 mt-1 size-4"
                    />
                  )}
                  <span className="w-28 shrink-0 text-sm">
                    <span className="block font-semibold">{dayText(log.date)}</span>
                    <span className="block text-xs text-slate-500 tabular-nums">
                      {log.start ? `${log.start}–${log.end ?? ''}` : ''} ·{' '}
                      {minutesText(log.minutes)}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="block text-sm font-semibold">{log.topic}</span>
                    <span className="block text-xs text-slate-500">
                      {[
                        `${batchLabel(log.program, log.admissionYear)}${log.section ? ` ${log.section}` : ''}`,
                        log.syllabus ? `${log.syllabus}` : 'Not in the syllabus',
                        log.subtopics.length ? log.subtopics.join(', ') : null,
                        log.questions !== null ? `${log.questions} questions` : null,
                        log.present !== null && log.total !== null
                          ? `${log.present}/${log.total} present`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {log.notes && (
                      <span className="mt-0.5 block text-xs text-slate-600">“{log.notes}”</span>
                    )}
                    <LmsCheck log={log} />
                    {status === 'decided' && log.reviewNote && (
                      <span className="mt-1 block text-xs text-slate-500">
                        {log.reviewerName}: {log.reviewNote}
                      </span>
                    )}
                  </span>
                  {status === 'pending' ? (
                    <span className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={decide.isPending}
                        onClick={() => run([log.id], 'approve')}
                        className={cn(quietButton, 'text-emerald-700')}
                      >
                        <Check className="size-3.5" aria-hidden />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejecting(rejecting === log.id ? null : log.id);
                          setNote('');
                        }}
                        className={cn(quietButton, 'text-red-700')}
                      >
                        <Undo2 className="size-3.5" aria-hidden />
                        Send Back
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <StatusChip status={log.status} />
                      <button
                        type="button"
                        disabled={decide.isPending}
                        onClick={() => run([log.id], 'reopen')}
                        title="Put it back in the waiting list"
                        className={quietButton}
                      >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Reopen
                      </button>
                    </span>
                  )}
                  {rejecting === log.id && (
                    <form
                      className="flex w-full flex-wrap gap-2 sm:pl-32"
                      onSubmit={(event) => {
                        event.preventDefault();
                        run([log.id], 'reject', note);
                      }}
                    >
                      <input
                        autoFocus
                        required
                        maxLength={500}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="What should the trainer correct?"
                        aria-label="Why it is sent back"
                        className={cn(field, 'min-w-0 flex-1')}
                      />
                      <button
                        type="submit"
                        disabled={decide.isPending}
                        className={cn(primaryButton, 'bg-red-700 hover:bg-red-800')}
                      >
                        Send Back
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** What the LMS time table says about the class, and where the log differs from it. */
function LmsCheck({ log }: { log: ClassLog }) {
  if (log.lmsSessionId === null) {
    return (
      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
        <AlertTriangle className="size-3" aria-hidden />
        Not on the LMS time table: an extra class
      </span>
    );
  }
  const longer = log.lmsMinutes !== null && log.minutes > log.lmsMinutes;
  return (
    <span
      className={cn(
        'mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
        longer
          ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
          : 'bg-slate-100 text-slate-600'
      )}
    >
      {longer && <AlertTriangle className="size-3" aria-hidden />}
      On the LMS: {log.lmsStart ?? ''} · {minutesText(log.lmsMinutes)}
      {log.lmsMarked ? ` · ${log.lmsPresent}/${log.lmsMarked} present` : ''}
      {longer ? ' · logged longer than the LMS' : ''}
    </span>
  );
}
