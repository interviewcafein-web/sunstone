// A trainer's own page: their PRIME classes on the LMS time table still to log, their logs and
// where each stands, classes sent back to correct, and the syllabus of their batches.

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardPen,
  Clock3,
  Pencil,
  Trash2,
  Users,
} from 'lucide-react';

import { BlurText } from '@/components/motion';
import { PageLoader } from '@/components/common/PageLoader';
import {
  batchLabel,
  dayText,
  hoursText,
  minutesText,
  termIdOf,
  useDeleteLog,
  useMine,
  type ClassLog,
  type LmsClass,
} from '@/lib/delivery';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { LogForm, type LogSource } from './LogForm';
import { SyllabusList } from './SyllabusTab';
import {
  ErrorNote,
  Stat,
  StatusChip,
  Tabs,
  TermPicker,
  card,
  primaryButton,
  quietButton,
} from './ui';

type TrainerTab = 'todo' | 'logs' | 'syllabus';

export function TrainerView({
  tab,
  term,
  setSearch,
}: {
  tab: string | undefined;
  term: string | undefined;
  setSearch: (patch: { tab?: string; term?: string }) => void;
}) {
  const session = useSession().data;
  const mine = useMine(term);
  const remove = useDeleteLog();
  const [form, setForm] = useState<LogSource | null>(null);
  const [notice, setNotice] = useState<string>();
  const active: TrainerTab = tab === 'logs' || tab === 'syllabus' ? tab : 'todo';

  const data = mine.data;
  const stats = useMemo(() => {
    if (!data) return null;
    const minutes = (status: string) =>
      data.logs.filter((log) => log.status === status).reduce((sum, log) => sum + log.minutes, 0);
    return {
      toLog: data.classes.filter((item) => !item.logId).length,
      logged: data.logs.length,
      approvedHours: minutes('approved') / 60,
      pending: data.logs.filter((log) => log.status === 'pending').length,
      rejected: data.logs.filter((log) => log.status === 'rejected'),
      questions: data.logs
        .filter((log) => log.status !== 'rejected')
        .reduce((sum, log) => sum + (log.questions ?? 0), 0),
    };
  }, [data]);

  if (mine.isPending) return <PageLoader variant="cards" label="Loading your classes" />;
  if (mine.isError) return <ErrorNote>{mine.error.message}</ErrorNote>;
  if (!data || !stats) return null;

  const first = (session?.name ?? '').split(/\s+/)[0];
  const toLog = data.classes.filter((item) => !item.logId);
  const byDay = groupBy(toLog, (item) => item.date);

  return (
    <div className="rise-stagger space-y-5">
      <section className="hero-glow from-brand-700 via-brand-700 to-brand-900 relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-[0_20px_50px_-20px_rgb(16_38_70/0.6)] sm:p-7">
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-brand-200 text-xs font-semibold tracking-[0.2em] uppercase">
              My Classes · {data.campuses.map((campus) => campus.name).join(', ')}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              <BlurText
                text={first ? `Hi ${first}, Log Your Classes Here` : 'Log Your Classes Here'}
              />
            </h1>
            <p className="text-brand-100 blur-sub mt-2 max-w-2xl text-sm">
              After each class, log the topic you taught and the questions solved. Your campus team
              approves each log.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TermPicker
              today={data.today}
              value={data.term.id}
              onChange={(value) =>
                setSearch({ term: value === termIdOf(data.today) ? undefined : value })
              }
              className="text-slate-800"
            />
            <button
              type="button"
              onClick={() => {
                setNotice(undefined);
                setForm({ kind: 'extra' });
              }}
              className="text-brand-800 hover:bg-brand-50 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold shadow-sm"
            >
              <CalendarPlus className="size-4" aria-hidden />
              Add a Class Not on the LMS
            </button>
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat
            value={stats.toLog}
            label="LMS Classes to Log"
            tone={stats.toLog ? 'warn' : 'good'}
          />
          <Stat value={stats.logged} label="Classes Logged" />
          <Stat value={hoursText(stats.approvedHours)} label="Hours Approved" tone="good" />
          <Stat value={stats.pending} label="Waiting for Approval" />
          <Stat value={stats.questions} label="Questions Solved" />
        </dl>
      </section>

      {notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          <CheckCircle2 className="size-4" aria-hidden />
          {notice}
        </p>
      )}
      {remove.error && <ErrorNote>{remove.error.message}</ErrorNote>}

      {!data.linked && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          Your LMS account is not linked yet, so your LMS classes are not listed here. Ask HQ to
          link it on the Team page. Meanwhile, use “Add a Class Not on the LMS” for each class.
        </p>
      )}

      {stats.rejected.length > 0 && (
        <section className={cn(card, 'border-red-200 p-4 dark:border-red-500/30')}>
          <h2 className="flex items-center gap-2 font-bold text-red-800 dark:text-red-300">
            <AlertTriangle className="size-4" aria-hidden />
            Sent Back to Correct ({stats.rejected.length})
          </h2>
          <ul className="mt-2 divide-y divide-dotted divide-slate-300">
            {stats.rejected.map((log) => (
              <LogRow
                key={log.id}
                log={log}
                onEdit={() => {
                  setNotice(undefined);
                  setForm({ kind: 'edit', log });
                }}
              />
            ))}
          </ul>
        </section>
      )}

      <Tabs<TrainerTab>
        label="My classes"
        value={active}
        onChange={(value) => setSearch({ tab: value === 'todo' ? undefined : value })}
        tabs={[
          { id: 'todo', label: 'To Log', badge: stats.toLog },
          { id: 'logs', label: 'My Logs' },
          { id: 'syllabus', label: 'Syllabus' },
        ]}
      />

      {active === 'todo' && (
        <section className={cn(card, 'overflow-hidden')}>
          {toLog.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600">
              <CheckCircle2 className="mx-auto mb-2 size-8 text-emerald-500" aria-hidden />
              {data.linked
                ? 'Every PRIME class of yours on the LMS time table this term is logged.'
                : 'No LMS classes to show until your LMS account is linked.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {byDay.map(([day, classes]) => (
                <li key={day} className="px-4 py-3 sm:px-5">
                  <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    {dayText(day)}
                  </p>
                  <ul className="space-y-2">
                    {classes.map((item) => (
                      <LmsRow
                        key={item.lmsSessionId}
                        item={item}
                        onLog={() => {
                          setNotice(undefined);
                          setForm({ kind: 'lms', lms: item });
                        }}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {active === 'logs' && (
        <section className={cn(card, 'overflow-hidden')}>
          {data.logs.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-600">Nothing logged this term yet.</p>
          ) : (
            <ul className="divide-y divide-dotted divide-slate-300 px-4 sm:px-5">
              {data.logs.map((log) => (
                <LogRow
                  key={log.id}
                  log={log}
                  onEdit={
                    log.status === 'approved'
                      ? undefined
                      : () => {
                          setNotice(undefined);
                          setForm({ kind: 'edit', log });
                        }
                  }
                  onDelete={
                    log.status === 'approved'
                      ? undefined
                      : () => {
                          if (window.confirm('Remove this class log?')) {
                            setNotice(undefined);
                            remove.mutate(log.id, { onSuccess: () => setNotice('Log removed.') });
                          }
                        }
                  }
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {active === 'syllabus' && (
        <SyllabusList
          syllabi={data.syllabi}
          highlight={data.batches.map((batch) => ({
            program: batch.program,
            semester: batch.semester,
            label: `${batch.campus} · ${batchLabel(batch.program, batch.admissionYear)}`,
          }))}
          logs={data.logs}
        />
      )}

      {form && (
        <LogForm data={data} source={form} onClose={() => setForm(null)} onSaved={setNotice} />
      )}
    </div>
  );
}

function groupBy<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return [...map.entries()];
}

function LmsRow({ item, onLog }: { item: LmsClass; onLog: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 px-3 py-2.5">
      <span className="inline-flex w-24 items-center gap-1.5 text-sm font-semibold tabular-nums">
        <Clock3 className="size-4 text-slate-400" aria-hidden />
        {item.start ?? '–'}
      </span>
      <span className="min-w-0 flex-1 basis-48">
        <span className="block text-sm font-semibold">
          {item.program && item.admissionYear
            ? batchLabel(item.program, item.admissionYear)
            : 'Batch not known'}
        </span>
        <span className="block text-xs text-slate-500">
          {item.campus} · {minutesText(item.minutes)} · {item.subject}
        </span>
      </span>
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <Users className="size-3.5" aria-hidden />
        {item.present}/{item.marked} present
      </span>
      <button type="button" onClick={onLog} className={primaryButton}>
        <ClipboardPen className="size-4" aria-hidden />
        Log Class
      </button>
    </li>
  );
}

export function LogRow({
  log,
  onEdit,
  onDelete,
  showTrainer = false,
}: {
  log: ClassLog;
  onEdit?: () => void;
  onDelete?: () => void;
  showTrainer?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
      <span className="w-28 shrink-0 text-sm">
        <span className="block font-semibold">{dayText(log.date)}</span>
        <span className="block text-xs text-slate-500 tabular-nums">
          {log.start ? `${log.start}–${log.end ?? ''}` : ''} · {minutesText(log.minutes)}
        </span>
      </span>
      <span className="min-w-0 flex-1 basis-56">
        <span className="block text-sm font-semibold">{log.topic}</span>
        <span className="block text-xs text-slate-500">
          {[
            showTrainer ? log.trainer : null,
            `${log.campus} · ${batchLabel(log.program, log.admissionYear)}${log.section ? ` ${log.section}` : ''}`,
            log.subtopics.length ? log.subtopics.join(', ') : null,
            log.questions !== null ? `${log.questions} questions` : null,
            log.present !== null && log.total !== null
              ? `${log.present}/${log.total} present`
              : null,
            log.lmsSessionId === null ? 'Not on the LMS' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {log.notes && <span className="mt-0.5 block text-xs text-slate-600">“{log.notes}”</span>}
        {log.reviewNote && log.status !== 'pending' && (
          <span
            className={cn(
              'mt-1 block text-xs',
              log.status === 'rejected' ? 'text-red-700 dark:text-red-300' : 'text-slate-500'
            )}
          >
            {log.reviewerName ?? 'Campus team'}: {log.reviewNote}
          </span>
        )}
      </span>
      <StatusChip status={log.status} />
      {(onEdit || onDelete) && (
        <span className="flex gap-1">
          {onEdit && (
            <button type="button" onClick={onEdit} className={quietButton}>
              <Pencil className="size-3.5" aria-hidden />
              {log.status === 'rejected' ? 'Correct' : 'Edit'}
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Remove this log"
              title="Remove this log"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
        </span>
      )}
    </li>
  );
}
