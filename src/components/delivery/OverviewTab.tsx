// Class delivery this term: every batch against its semester's syllabus (topics covered, hours
// approved against the plan, LMS classes logged), every trainer against their LMS classes, and
// LMS faculty teaching PRIME who have no trainer account yet.

import { useMemo, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, BookX, ChevronRight, UserX } from 'lucide-react';

import { PageLoader } from '@/components/common/PageLoader';
import { ExportButtons } from '@/components/common/ExportButtons';
import {
  batchLabel,
  dayText,
  hoursText,
  useBatchDetail,
  type BatchRow,
  type OverviewResponse,
  type TrainerRow,
} from '@/lib/delivery';
import { cn } from '@/lib/utils';
import { LogRow } from './TrainerView';
import { SyllabusTopics } from './SyllabusTab';
import { Bar, Dialog, ErrorNote, card } from './ui';

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : null);
const head = 'px-3 py-2 text-left text-xs font-semibold text-slate-500';
const cell = 'px-3 py-2.5 align-top';

export function OverviewTab({
  data,
  isPending,
  error,
  term,
  canManageTeam,
}: {
  data: OverviewResponse | undefined;
  isPending: boolean;
  error: Error | null;
  term: string | undefined;
  canManageTeam: boolean;
}) {
  const [open, setOpen] = useState<BatchRow | null>(null);

  const totals = useMemo(() => {
    const rows = data?.batches ?? [];
    const withSyllabus = rows.filter((row) => row.syllabus);
    return {
      batches: rows.length,
      withSyllabus: withSyllabus.length,
      topicsDone: withSyllabus.reduce(
        (sum, row) => sum + Math.min(row.topicsDone, row.syllabus!.topics),
        0
      ),
      topics: withSyllabus.reduce((sum, row) => sum + row.syllabus!.topics, 0),
      approvedHours: rows.reduce((sum, row) => sum + row.approvedHours, 0),
      pending: rows.reduce((sum, row) => sum + row.pending, 0),
      lmsClasses: rows.reduce((sum, row) => sum + row.lmsClasses, 0),
      lmsLogged: rows.reduce((sum, row) => sum + row.lmsLogged, 0),
      missing: rows.filter((row) => !row.syllabus && row.semester >= 1),
    };
  }, [data]);

  if (isPending) return <PageLoader variant="table" label="Loading class delivery" />;
  if (error) return <ErrorNote>{error.message}</ErrorNote>;
  if (!data) return null;

  const missingSemesters = [
    ...new Set(totals.missing.map((row) => `${row.program} semester ${row.semester}`)),
  ];

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile
          value={`${pct(totals.topicsDone, totals.topics) ?? 0}%`}
          label="Syllabus Topics Covered"
          note={`${totals.topicsDone} of ${totals.topics} topics, approved classes`}
        />
        <Tile
          value={hoursText(totals.approvedHours)}
          label="Hours Approved"
          note={data.term.label}
        />
        <Tile
          value={totals.pending}
          label="Logs Waiting for Approval"
          note="By the campus team"
          tone={totals.pending ? 'warn' : 'plain'}
        />
        <Tile
          value={`${pct(totals.lmsLogged, totals.lmsClasses) ?? 0}%`}
          label="LMS Classes Logged"
          note={`${totals.lmsLogged} of ${totals.lmsClasses} PRIME coding classes`}
        />
      </dl>

      {missingSemesters.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <BookX className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            No syllabus yet for {missingSemesters.join(', ')} ({totals.missing.length} batch
            {totals.missing.length === 1 ? '' : 'es'} this term). Trainers there can only type their
            topics.{' '}
            {data.canEditSyllabus
              ? 'Add it on the Syllabus tab.'
              : 'HQ adds it on the Syllabus tab.'}
          </span>
        </p>
      )}

      <section className={cn(card, 'overflow-hidden')}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="font-bold">Batches Against Their Syllabus</h3>
            <p className="text-xs text-slate-500">
              Each batch's semester this term and its syllabus. Topics and hours count approved
              classes. Open a batch for topic by topic progress and its logs.
            </p>
          </div>
          <ExportButtons
            name={`class-delivery-batches-${data.term.id}`}
            sheet="Batches"
            title={`Class Delivery by Batch · ${data.term.label}`}
            rows={data.batches}
            columns={[
              { header: 'Campus', value: (row) => row.campus },
              { header: 'Batch', value: (row) => batchLabel(row.program, row.admissionYear) },
              { header: 'Semester', value: (row) => row.semester },
              { header: 'Students', value: (row) => row.students },
              { header: 'Syllabus', value: (row) => row.syllabus?.name ?? '' },
              { header: 'Topics covered', value: (row) => row.topicsDone },
              { header: 'Topics in syllabus', value: (row) => row.syllabus?.topics ?? '' },
              { header: 'Hours approved', value: (row) => row.approvedHours },
              { header: 'Hours planned', value: (row) => row.syllabus?.plannedHours ?? '' },
              { header: 'Hours waiting', value: (row) => row.pendingHours },
              { header: 'Questions solved', value: (row) => row.questions },
              { header: 'LMS classes', value: (row) => row.lmsClasses },
              { header: 'LMS classes logged', value: (row) => row.lmsLogged },
              { header: 'Last class', value: (row) => row.lastClass ?? '' },
              { header: 'Trainers', value: (row) => row.trainers ?? '' },
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/40">
              <tr>
                <th className={head}>Batch</th>
                <th className={head}>Syllabus</th>
                <th className={cn(head, 'w-44')}>Topics Covered</th>
                <th className={cn(head, 'w-44')}>Hours Approved / Planned</th>
                <th className={head}>Waiting</th>
                <th className={head}>LMS Classes Logged</th>
                <th className={head}>Last Class</th>
                <th className={head} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.batches.map((row) => {
                const topics = row.syllabus?.topics ?? 0;
                const planned = row.syllabus?.plannedHours ?? 0;
                const topicShare = pct(Math.min(row.topicsDone, topics), topics);
                const hourShare = pct(row.approvedHours, planned);
                const logShare = pct(row.lmsLogged, row.lmsClasses);
                return (
                  <tr
                    key={`${row.campusId}|${row.program}|${row.admissionYear}`}
                    onClick={() => setOpen(row)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className={cell}>
                      <span className="block font-semibold">
                        {batchLabel(row.program, row.admissionYear)}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {row.campus} · Sem {row.semester} · {row.students} students
                      </span>
                    </td>
                    <td className={cn(cell, 'text-xs')}>
                      {row.syllabus ? (
                        row.syllabus.name
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300">None yet</span>
                      )}
                    </td>
                    <td className={cell}>
                      {topics ? (
                        <>
                          <span className="text-xs tabular-nums">
                            {Math.min(row.topicsDone, topics)}/{topics} ({topicShare}%)
                          </span>
                          <Bar value={topicShare ?? 0} tone="good" />
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">–</span>
                      )}
                    </td>
                    <td className={cell}>
                      <span className="text-xs tabular-nums">
                        {hoursText(row.approvedHours)}
                        {planned ? ` / ${planned}h (${hourShare}%)` : ''}
                      </span>
                      {planned > 0 && <Bar value={hourShare ?? 0} />}
                    </td>
                    <td className={cn(cell, 'text-xs tabular-nums')}>
                      {row.pending ? (
                        <span className="text-amber-700 dark:text-amber-300">
                          {row.pending} ({hoursText(row.pendingHours)})
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className={cn(cell, 'text-xs tabular-nums')}>
                      {row.lmsClasses ? (
                        <span
                          className={cn(
                            logShare !== null &&
                              logShare < 80 &&
                              'font-semibold text-red-700 dark:text-red-300'
                          )}
                        >
                          {row.lmsLogged}/{row.lmsClasses} ({logShare}%)
                        </span>
                      ) : (
                        <span className="text-slate-400">None on the LMS</span>
                      )}
                    </td>
                    <td className={cn(cell, 'text-xs')}>
                      {row.lastClass ? (
                        dayText(row.lastClass)
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                    <td className={cell}>
                      <ChevronRight className="size-4 text-slate-400" aria-hidden />
                    </td>
                  </tr>
                );
              })}
              {!data.batches.length && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-sm text-slate-500">
                    No PRIME batches here this term.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TrainersTable trainers={data.trainers} termId={data.term.id} termLabel={data.term.label} />

      {data.unlinkedFaculty.length > 0 && (
        <section className={cn(card, 'border-amber-200 p-4 dark:border-amber-500/30')}>
          <h3 className="flex items-center gap-2 font-bold">
            <UserX className="size-4 text-amber-600" aria-hidden />
            Teaching PRIME on the LMS, but No Trainer Account Yet ({data.unlinkedFaculty.length})
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Their classes are on the LMS time table this term but nobody can log them.{' '}
            {canManageTeam ? (
              <>
                Add each as a Trainer on the{' '}
                <Link to="/team" className="text-brand-700 font-semibold underline">
                  Team page
                </Link>{' '}
                and link their LMS account.
              </>
            ) : (
              'HQ adds them as trainers on the Team page.'
            )}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.unlinkedFaculty.map((person) => (
              <li
                key={person.id}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                title={`LMS faculty id ${person.id}`}
              >
                <span className="font-semibold">{person.name}</span>
                <span className="text-slate-500">
                  {' '}
                  · {person.campuses.join(', ')} · {person.classes} classes
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open && <BatchDialog row={open} term={term} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Tile({
  value,
  label,
  note,
  tone = 'plain',
}: {
  value: ReactNode;
  label: string;
  note?: string;
  tone?: 'plain' | 'warn';
}) {
  return (
    <div className={cn(card, 'p-4')}>
      <dd
        className={cn(
          'text-2xl font-bold tabular-nums',
          tone === 'warn' && 'text-amber-600 dark:text-amber-300'
        )}
      >
        {value}
      </dd>
      <dt className="mt-0.5 text-sm font-semibold">{label}</dt>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

function TrainersTable({
  trainers,
  termId,
  termLabel,
}: {
  trainers: TrainerRow[];
  termId: string;
  termLabel: string;
}) {
  return (
    <section className={cn(card, 'overflow-hidden')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h3 className="font-bold">Trainers</h3>
          <p className="text-xs text-slate-500">
            Their PRIME classes on the LMS time table against what they logged. Overdue: LMS classes
            more than two days old with no log.
          </p>
        </div>
        <ExportButtons
          name={`class-delivery-trainers-${termId}`}
          sheet="Trainers"
          title={`Class Delivery by Trainer · ${termLabel}`}
          rows={trainers}
          columns={[
            { header: 'Trainer', value: (row) => row.name },
            { header: 'Email', value: (row) => row.email },
            { header: 'Campuses', value: (row) => row.campuses.join(', ') },
            { header: 'LMS linked', value: (row) => (row.linked ? 'Yes' : 'No') },
            { header: 'LMS classes', value: (row) => row.lmsClasses },
            { header: 'LMS classes logged', value: (row) => row.lmsLogged },
            { header: 'Overdue', value: (row) => row.overdue },
            { header: 'Extra classes', value: (row) => row.extra },
            { header: 'Approved', value: (row) => row.approved },
            { header: 'Hours approved', value: (row) => row.approvedHours },
            { header: 'Waiting', value: (row) => row.pending },
            { header: 'Sent back', value: (row) => row.rejected },
            { header: 'Questions solved', value: (row) => row.questions },
            { header: 'Last log', value: (row) => row.lastLog ?? '' },
          ]}
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/40">
            <tr>
              <th className={head}>Trainer</th>
              <th className={head}>LMS Classes Logged</th>
              <th className={head}>Overdue</th>
              <th className={head}>Extra Classes</th>
              <th className={head}>Hours Approved</th>
              <th className={head}>Waiting</th>
              <th className={head}>Sent Back</th>
              <th className={head}>Questions</th>
              <th className={head}>Last Log</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trainers.map((row) => (
              <tr key={row.email}>
                <td className={cell}>
                  <span className="block font-semibold">{row.name}</span>
                  <span className="block text-xs text-slate-500">
                    {row.campuses.join(', ')}
                    {!row.linked && (
                      <span className="ml-1 inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="size-3" aria-hidden />
                        LMS not linked
                      </span>
                    )}
                  </span>
                </td>
                <td className={cn(cell, 'text-xs tabular-nums')}>
                  {row.lmsClasses
                    ? `${row.lmsLogged}/${row.lmsClasses} (${pct(row.lmsLogged, row.lmsClasses)}%)`
                    : '–'}
                </td>
                <td
                  className={cn(
                    cell,
                    'text-xs tabular-nums',
                    row.overdue > 0 && 'font-semibold text-red-700 dark:text-red-300'
                  )}
                >
                  {row.overdue}
                </td>
                <td className={cn(cell, 'text-xs tabular-nums')}>{row.extra}</td>
                <td className={cn(cell, 'text-xs tabular-nums')}>{hoursText(row.approvedHours)}</td>
                <td className={cn(cell, 'text-xs tabular-nums')}>
                  {row.pending ? `${row.pending} (${hoursText(row.pendingHours)})` : 0}
                </td>
                <td className={cn(cell, 'text-xs tabular-nums')}>{row.rejected}</td>
                <td className={cn(cell, 'text-xs tabular-nums')}>{row.questions}</td>
                <td className={cn(cell, 'text-xs')}>
                  {row.lastLog ? (
                    dayText(row.lastLog)
                  ) : (
                    <span className="text-slate-400">Never</span>
                  )}
                </td>
              </tr>
            ))}
            {!trainers.length && (
              <tr>
                <td colSpan={9} className="p-6 text-center text-sm text-slate-500">
                  No trainers here yet. HQ adds them on the Team page, with the Trainer role.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function BatchDialog({
  row,
  term,
  onClose,
}: {
  row: BatchRow;
  term: string | undefined;
  onClose: () => void;
}) {
  const detail = useBatchDetail(term, row);
  return (
    <Dialog
      title={`${row.campus} · ${batchLabel(row.program, row.admissionYear)} · Semester ${row.semester}`}
      onClose={onClose}
      wide
    >
      {detail.isPending ? (
        <PageLoader variant="plain" label="Loading the batch" />
      ) : detail.isError ? (
        <ErrorNote>{detail.error.message}</ErrorNote>
      ) : (
        <div className="space-y-5">
          <section>
            <h3 className="mb-2 font-bold">
              {detail.data.syllabus
                ? detail.data.syllabus.name
                : 'No syllabus for this semester yet'}
            </h3>
            {detail.data.syllabus && (
              <SyllabusTopics syllabus={detail.data.syllabus} logs={detail.data.logs} />
            )}
          </section>
          <section>
            <h3 className="mb-1 font-bold">Class Logs This Term ({detail.data.logs.length})</h3>
            {detail.data.logs.length ? (
              <ul className="divide-y divide-dotted divide-slate-300">
                {detail.data.logs.map((log) => (
                  <LogRow key={log.id} log={log} showTrainer />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Nothing logged for this batch this term.</p>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
