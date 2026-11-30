// ELQ Training: PRIME's employability track (Aptitude and Communication) beside PRIME Coding
// Domain, from the LMS (api/_elq.ts): syllabus covered topic by topic, tests and assignments,
// classes and hours taught against the plan, attendance and faculty, campus by campus and batch
// by batch, and each student's scores.

import { useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpenCheck,
  CalendarClock,
  ClipboardCheck,
  Layers,
  MessageSquareText,
  Sigma,
  UserRound,
  Users,
} from 'lucide-react';

import { ExportButtons } from '@/components/common/ExportButtons';
import { cohortLabel } from '@/lib/cohorts';
import { pct } from '@/lib/codingDomain';
import {
  ELQ_LABEL,
  ELQ_TRACKS,
  MODULE_STATE_LABEL,
  elqKey,
  moduleState,
  saveElqPlanned,
  type ElqGroup,
  type ElqModule,
  type ElqResponse,
  type ElqStudent,
  type ElqTest,
  type ElqTrack,
  type ElqTrainer,
} from '@/lib/elq';
import type { ExportColumn } from '@/lib/exportTable';
import { cn } from '@/lib/utils';

import { CampusRows, Chevron, MiniTable, compareBatch, groupBy, useFold } from './grouped';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';
const td = 'px-2 py-2 text-right tabular-nums';
const GREEN = '#16a34a';
const AMBER = '#f59e0b';
const RED = '#ef4444';
const TRACK_TONE: Record<ElqTrack, string> = {
  apt: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-200',
  comm: 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-200',
};

const fmt = (value: number | null | undefined, unit = '') =>
  value == null ? '—' : `${Number(value.toFixed(1)).toLocaleString('en-IN')}${unit}`;
const day = (value: string | null) =>
  value
    ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      })
    : '—';
const groupKey = (row: {
  campus_id: number;
  program: string;
  admission_year: number;
  track: string;
}) => `${row.campus_id}|${row.program}|${row.admission_year}|${row.track}`;
const batchKey = (row: { campus_id: number; program: string; admission_year: number }) =>
  `${row.campus_id}|${row.program}|${row.admission_year}`;

export type ElqPart = 'syllabus' | 'tests' | 'faculty' | 'students';

export interface ElqTabProps {
  data: ElqResponse;
  /** The section: syllabus vs delivery (with the batch table), tests, faculty or students. */
  part: ElqPart;
  /** Both tracks, or Aptitude or Communication only (kept in the address). */
  track?: ElqTrack;
  setTrack: (track: ElqTrack | undefined) => void;
  campus?: number;
  program?: string;
  batch?: number;
  /** Words for file names: "SAGE University · B.Tech 2024". */
  scope: string;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}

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

function Rate({ value }: { value: number | null }) {
  const color = value == null ? '#cbd5e1' : value >= 70 ? GREEN : value >= 40 ? AMBER : RED;
  return (
    <span className="inline-flex min-w-20 items-center justify-end gap-2">
      <span className="font-semibold tabular-nums">{value == null ? '—' : `${value}%`}</span>
      <span className="block h-1.5 w-12 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%`, background: color }}
        />
      </span>
    </span>
  );
}

function TrackChip({ track }: { track: ElqTrack }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', TRACK_TONE[track])}>
      {ELQ_LABEL[track]}
    </span>
  );
}

/** Totals over several groups (a college, a track, everything in view). */
function total(rows: ElqGroup[], base: Partial<ElqGroup> = {}): ElqGroup {
  const sum = (pick: (row: ElqGroup) => number | null) =>
    rows.reduce((value, row) => value + (pick(row) ?? 0), 0);
  // Weighted by who was assigned / enrolled, so a big batch counts for more.
  const weighted = (pick: (row: ElqGroup) => number | null, weight: (row: ElqGroup) => number) => {
    const parts = rows.filter((row) => pick(row) != null && weight(row) > 0);
    const w = parts.reduce((value, row) => value + weight(row), 0);
    return w
      ? Math.round(parts.reduce((value, row) => value + pick(row)! * weight(row), 0) / w)
      : null;
  };
  const planned = rows.filter((row) => row.planned_hours != null);
  return {
    campus_id: 0,
    campus: '',
    program: '',
    admission_year: 0,
    track: 'apt',
    subjects: [],
    students: sum((row) => row.students),
    sections: sum((row) => row.sections),
    modules: sum((row) => row.modules),
    lectures: sum((row) => row.lectures),
    modules_started: sum((row) => row.modules_started),
    created: sum((row) => row.created),
    published: sum((row) => row.published),
    assigned: sum((row) => row.assigned),
    attempted: sum((row) => row.attempted),
    avg_score: weighted(
      (row) => row.avg_score,
      (row) => row.attempted
    ),
    classes: sum((row) => row.classes),
    total_hours: sum((row) => row.total_hours),
    hours_per_section: null,
    taught_sections: sum((row) => row.taught_sections),
    trainers: null,
    last_class: rows.reduce<string | null>(
      (last, row) => (row.last_class && (!last || row.last_class > last) ? row.last_class : last),
      null
    ),
    attendance: weighted(
      (row) => row.attendance,
      (row) => row.students
    ),
    credits: null,
    // Planned hours over all the sections that have a plan.
    planned_hours: planned.length
      ? planned.reduce(
          (value, row) => value + row.planned_hours! * (row.taught_sections || row.sections || 1),
          0
        )
      : null,
    planned_source: null,
    // Against the plan, only the hours of the batches that have one.
    planned_taught: planned.length
      ? planned.reduce((value, row) => value + (row.total_hours ?? 0), 0)
      : null,
    ...base,
  };
}

/** Hours taught (per section) against the plan, as a %. */
const coverage = (row: ElqGroup, all = false) => {
  if (row.planned_hours == null || !row.planned_hours) return null;
  const taught = all ? (row.planned_taught ?? null) : row.hours_per_section;
  return taught == null ? null : pct(taught, row.planned_hours);
};

export default function ElqTab({
  data,
  part,
  track: picked,
  setTrack: pick,
  campus,
  program,
  batch,
  scope,
  studentLink,
}: ElqTabProps) {
  const track: ElqTrack | 'all' = picked ?? 'all';
  const setTrack = (id: ElqTrack | 'all') => pick(id === 'all' ? undefined : id);
  const inScope = <T extends { campus_id: number; program: string; admission_year: number }>(
    row: T
  ) =>
    (!campus || row.campus_id === campus) &&
    (!program || row.program === program) &&
    (!batch || row.admission_year === batch);
  const onTrack = (row: { track: ElqTrack }) => track === 'all' || row.track === track;

  const groups = data.groups.filter((row) => inScope(row) && onTrack(row));
  const modules = data.modules.filter((row) => inScope(row) && onTrack(row));
  const tests = data.tests.filter((row) => inScope(row) && onTrack(row));
  const trainers = data.trainers.filter((row) => inScope(row) && onTrack(row));
  const students = data.students.filter(inScope);
  const allCampuses = !campus;
  const updated = data.syncedAt
    ? new Date(data.syncedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : null;

  const switcher = (
    <div className="bg-surface scrollbar-none inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 p-1 shadow-sm">
      {(['all', ...ELQ_TRACKS] as const).map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={track === id}
          onClick={() => setTrack(id)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors',
            track === id
              ? 'bg-brand-800 text-white shadow-sm'
              : 'hover:text-brand-700 text-slate-600 hover:bg-slate-100'
          )}
        >
          {id === 'all' ? (
            <>
              <span className="sm:hidden">Both</span>
              <span className="hidden sm:inline">Aptitude + Communication</span>
            </>
          ) : (
            ELQ_LABEL[id]
          )}
        </button>
      ))}
    </div>
  );

  if (!data.syncedAt && !data.groups.length) {
    return (
      <div className={cn(panel, 'border-dashed p-8 text-center')}>
        <p className="font-semibold text-slate-700">ELQ Data Is On Its Way</p>
        <p className="mt-1 text-sm text-slate-500">
          PRIME Aptitude and Communication come from the LMS with the nightly sync. They show here
          after the first ELQ sync.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-xs text-slate-500">
          PRIME ELQ (employability): the LMS subjects named PRIME Aptitude and PRIME Communication
          {updated ? `, updated ${updated}` : ''}. Topics, tests and scores from the LMS; classes,
          hours, faculty and attendance from the LMS timetable.
        </p>
        {switcher}
      </div>

      {!groups.length ? (
        <div className={cn(panel, 'border-dashed p-8 text-center')}>
          <p className="font-semibold text-slate-700">No ELQ Subjects Here</p>
          <p className="mt-1 text-sm text-slate-500">
            This campus and batch have no LMS subject named PRIME Aptitude or PRIME Communication.
            Plain &ldquo;Aptitude&rdquo; or &ldquo;Communication&rdquo; subjects are the
            university&rsquo;s own and are not counted.
          </p>
        </div>
      ) : (
        <>
          {part === 'syllabus' && (
            <>
              <TrackCards groups={groups} />
              <GroupsTable
                groups={groups}
                students={students}
                scope={scope}
                editable={data.canEditPlanned}
                plannedSubjects={data.plannedSubjects}
                campus={campus}
                studentLink={studentLink}
              />
              <Syllabus groups={groups} modules={modules} allCampuses={allCampuses} scope={scope} />
            </>
          )}
          {part === 'tests' && <Tests tests={tests} allCampuses={allCampuses} scope={scope} />}
          {part === 'faculty' && <Trainers rows={trainers} groups={groups} scope={scope} />}
          {part === 'students' && (
            <Students
              students={students}
              track={track}
              allCampuses={allCampuses}
              scope={scope}
              studentLink={studentLink}
            />
          )}
        </>
      )}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className={cn(panel, 'border-dashed p-8 text-center')}>
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  );
}

// --- Aptitude and Communication side by side -----------------------------------------------------

function TrackCards({ groups }: { groups: ElqGroup[] }) {
  const tracks = ELQ_TRACKS.filter((id) => groups.some((row) => row.track === id));
  return (
    <div className={cn('grid gap-4', tracks.length > 1 && 'lg:grid-cols-2')}>
      {tracks.map((id) => {
        const rows = groups.filter((row) => row.track === id);
        const t = total(rows);
        const syllabus = pct(t.modules_started, t.modules);
        const cells = [
          {
            icon: Users,
            label: 'Students',
            value: t.students.toLocaleString('en-IN'),
            note: `${rows.length} batch${rows.length === 1 ? '' : 'es'} · ${t.sections} sections`,
          },
          {
            icon: CalendarClock,
            label: 'Classes Held',
            value: t.classes.toLocaleString('en-IN'),
            note: `${fmt(t.total_hours, ' h')} taught${
              t.planned_hours ? ` · ${coverage(t, true)}% of plan` : ''
            }`,
          },
          {
            icon: UserRound,
            label: 'Attendance',
            value: t.attendance == null ? '—' : `${t.attendance}%`,
            note: 'ELQ classes, students present',
          },
          {
            icon: BookOpenCheck,
            label: 'Syllabus Started',
            value: syllabus == null ? '—' : `${syllabus}%`,
            note: `${t.modules_started} of ${t.modules} topics have a test out`,
          },
          {
            icon: ClipboardCheck,
            label: 'Tests Released',
            value: `${t.published} / ${t.created}`,
            note: `${pct(t.attempted, t.assigned) ?? 0}% submitted`,
          },
          {
            icon: Sigma,
            label: 'Average Score',
            value: t.avg_score == null ? '—' : `${t.avg_score}%`,
            note: `${t.attempted.toLocaleString('en-IN')} submissions`,
          },
        ];
        return (
          <section key={id} className={cn(panel, 'p-4')}>
            <h3 className="mb-3 flex items-center gap-2 font-bold">
              <MessageSquareText
                className="text-brand-700 dark:text-brand-300 size-4"
                aria-hidden
              />
              ELQ · {ELQ_LABEL[id]}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {cells.map(({ icon: Icon, label, value, note }) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40">
                  <p className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Icon className="size-3.5" aria-hidden />
                    {label}
                  </p>
                  <p className="text-xl font-bold tabular-nums">{value}</p>
                  <p className="text-[11px] text-slate-500">{note}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// --- College × program × batch × track ------------------------------------------------------------

function PlannedCell({
  row,
  editable,
  subject,
  campus,
}: {
  row: ElqGroup;
  editable: boolean;
  subject: string;
  campus?: number;
}) {
  const client = useQueryClient();
  const [value, setValue] = useState(row.planned_hours == null ? '' : String(row.planned_hours));
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const source =
    row.planned_source === 'hq'
      ? 'Set by HQ'
      : row.planned_source === 'credits'
        ? `${row.credits} credits`
        : 'Not set';
  if (!editable) {
    return (
      <span className="inline-flex flex-col items-end">
        <span className="font-semibold">{fmt(row.planned_hours, ' h')}</span>
        <span className="text-[10px] text-slate-400">{source}</span>
      </span>
    );
  }
  const save = async () => {
    const hours = value.trim() === '' ? null : Number(value);
    if (hours !== null && !(hours >= 0 && hours <= 1000)) return setState('error');
    if (hours === (row.planned_source === 'hq' ? row.planned_hours : null)) return;
    setState('saving');
    try {
      await saveElqPlanned({
        campusId: row.campus_id,
        program: row.program,
        admissionYear: row.admission_year,
        subject,
        hours,
      });
      await client.invalidateQueries({ queryKey: elqKey(campus) });
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <span className="inline-flex flex-col items-end" onClick={(event) => event.stopPropagation()}>
      <input
        aria-label={`Planned hours per section, ${subject}, ${row.campus} ${cohortLabel(row.program, row.admission_year)}`}
        inputMode="decimal"
        value={value}
        placeholder="Hours"
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
        className={cn(
          'bg-surface w-16 rounded-md border px-1.5 py-0.5 text-right text-sm tabular-nums',
          state === 'error' ? 'border-red-400' : 'border-slate-300'
        )}
      />
      <span className="text-[10px] text-slate-400">
        {state === 'saving' ? 'Saving…' : state === 'error' ? 'Not saved' : source}
      </span>
    </span>
  );
}

function GroupsTable({
  groups,
  students,
  scope,
  editable,
  plannedSubjects,
  campus,
  studentLink,
}: {
  groups: ElqGroup[];
  students: ElqStudent[];
  scope: string;
  editable: boolean;
  plannedSubjects: Record<ElqTrack, string>;
  campus?: number;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}) {
  const studentsBy = useMemo(() => {
    const map = new Map<string, ElqStudent[]>();
    for (const row of students) {
      const key = batchKey(row);
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  }, [students]);
  const tree = useMemo(
    () =>
      groupBy(groups, (row) => row.campus)
        .map(([name, rows]) => ({
          campus: name,
          total: total(rows, { campus: name }),
          rows: [...rows].sort(
            (a, b) =>
              compareBatch(
                { program: a.program, year: a.admission_year },
                { program: b.program, year: b.admission_year }
              ) || a.track.localeCompare(b.track)
          ),
        }))
        .sort((a, b) => a.campus.localeCompare(b.campus)),
    [groups]
  );
  const all = total(groups);
  const columns: ExportColumn<ElqGroup>[] = [
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Program', value: (row) => row.program },
    { header: 'Batch', value: (row) => cohortLabel(row.program, row.admission_year) },
    { header: 'ELQ track', value: (row) => ELQ_LABEL[row.track] },
    { header: 'LMS subjects', value: (row) => row.subjects.join(', ') },
    { header: 'Students', value: (row) => row.students },
    { header: 'Sections', value: (row) => row.sections },
    { header: 'Classes held', value: (row) => row.classes },
    { header: 'Hours taught (all sections)', value: (row) => row.total_hours },
    { header: 'Hours taught per section', value: (row) => row.hours_per_section },
    { header: 'Planned hours per section', value: (row) => row.planned_hours },
    { header: 'Hours vs plan %', value: (row) => coverage(row) },
    { header: 'Attendance %', value: (row) => row.attendance },
    { header: 'Syllabus topics', value: (row) => row.modules },
    { header: 'Topics with a test out', value: (row) => row.modules_started },
    { header: 'Lectures (sub-topics)', value: (row) => row.lectures },
    { header: 'Tests made', value: (row) => row.created },
    { header: 'Tests released', value: (row) => row.published },
    { header: 'Submitted %', value: (row) => pct(row.attempted, row.assigned) },
    { header: 'Average score %', value: (row) => row.avg_score },
    { header: 'Faculty', value: (row) => row.trainers },
    { header: 'Last class', value: (row) => row.last_class },
  ];
  const cells = (row: ElqGroup, campusRow: boolean) => (
    <>
      <td className={td}>{row.students.toLocaleString('en-IN')}</td>
      <td className={td}>{row.classes || '—'}</td>
      <td className={cn(td, 'font-semibold')}>
        {campusRow ? fmt(row.total_hours) : fmt(row.hours_per_section)}
      </td>
      <td className={td}>
        {campusRow ? (
          fmt(row.planned_hours)
        ) : (
          <PlannedCell
            key={`${groupKey(row)}|${row.planned_hours}`}
            row={row}
            editable={editable}
            subject={plannedSubjects[row.track]}
            campus={campus}
          />
        )}
      </td>
      <td className={td}>
        <Rate value={coverage(row, campusRow)} />
      </td>
      <td className={td}>
        <Rate value={row.attendance} />
      </td>
      <td className={td}>{row.modules ? `${row.modules_started}/${row.modules}` : '—'}</td>
      <td className={td}>{row.created ? `${row.published}/${row.created}` : '—'}</td>
      <td className={td}>
        <Rate value={pct(row.attempted, row.assigned)} />
      </td>
      <td className={td}>
        <Rate value={row.avg_score} />
      </td>
      <td className="max-w-44 px-2 py-2 text-xs font-normal text-slate-600">
        {campusRow ? '' : (row.trainers ?? '—')}
      </td>
      <td className={cn(td, 'text-xs font-normal text-slate-600')}>{day(row.last_class)}</td>
    </>
  );
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Layers}
        title="College × Program × Batch"
        description="Each batch's Aptitude and Communication: hours taught per section against the plan, attendance, syllabus topics started, tests released and scores. Open a batch for its students."
        aside={
          <ExportButtons
            name={`prime-elq-batches-${scope}`}
            sheet="ELQ batches"
            columns={columns}
            rows={groups}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[72rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">College, Batch and Track</th>
              <th className="px-2 py-2 text-right font-semibold">Students</th>
              <th className="px-2 py-2 text-right font-semibold">Classes</th>
              <th
                className="px-2 py-2 text-right font-semibold"
                title="Per section (college rows: all sections)"
              >
                Hours Taught
              </th>
              <th className="px-2 py-2 text-right font-semibold" title="Per section">
                Planned h
              </th>
              <th className="px-2 py-2 text-right font-semibold">vs Plan</th>
              <th className="px-2 py-2 text-right font-semibold">Attendance</th>
              <th
                className="px-2 py-2 text-right font-semibold"
                title="Topics with a test released / topics"
              >
                Topics
              </th>
              <th className="px-2 py-2 text-right font-semibold" title="Released / made">
                Tests
              </th>
              <th className="px-2 py-2 text-right font-semibold">Submitted</th>
              <th className="px-2 py-2 text-right font-semibold">Avg Score</th>
              <th className="px-2 py-2 font-semibold">Faculty</th>
              <th className="px-2 py-2 text-right font-semibold">Last Class</th>
            </tr>
          </thead>
          <CampusRows
            groups={tree}
            colSpan={13}
            rowKey={groupKey}
            label={(row) => (
              <span className="inline-flex flex-wrap items-center gap-2">
                {cohortLabel(row.program, row.admission_year)}
                <TrackChip track={row.track} />
              </span>
            )}
            cells={cells}
            students={(row) => (
              <BatchStudents
                rows={studentsBy.get(batchKey(row)) ?? []}
                track={row.track}
                studentLink={studentLink}
              />
            )}
          />
          <tfoot>
            <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold dark:bg-slate-800/40">
              <td className="py-2 pr-2">Total ({groups.length} batch × track rows)</td>
              {cells(all, true)}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Hours taught are per section (the college and total rows add up every section). Planned
        hours are HQ&rsquo;s{editable ? ' (type them in the box)' : ''}, else the LMS credits × 15.
        Topics: syllabus modules in the LMS with at least one test released so far.
      </p>
    </section>
  );
}

function BatchStudents({
  rows,
  track,
  studentLink,
}: {
  rows: ElqStudent[];
  track: ElqTrack;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}) {
  const sorted = [...rows]
    .filter((row) => row[track])
    .sort((a, b) => (a[track]?.avg ?? -1) - (b[track]?.avg ?? -1));
  const att = (row: ElqStudent) => {
    const t = row[track];
    return t?.classes ? pct(t.attended ?? 0, t.classes) : null;
  };
  return (
    <MiniTable
      rows={sorted}
      rowKey={(row) => row.slug}
      empty={`No ${ELQ_LABEL[track]} results for this batch yet.`}
      columns={[
        {
          header: 'Student',
          cell: (row) =>
            studentLink(
              row.slug,
              <span className="text-brand-700 font-medium hover:underline">{row.name}</span>
            ),
        },
        { header: 'Released', right: true, cell: (row) => row[track]?.released ?? 0 },
        { header: 'Submitted', right: true, cell: (row) => row[track]?.submitted ?? 0 },
        { header: 'Avg Score', right: true, cell: (row) => fmt(row[track]?.avg, '%') },
        { header: 'Classes', right: true, cell: (row) => row[track]?.classes ?? '—' },
        { header: 'Attendance', right: true, cell: (row) => fmt(att(row), '%') },
      ]}
    />
  );
}

// --- Syllabus topic by topic -------------------------------------------------------------------

const STATE_TONE = {
  covered: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200',
  progress: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200',
  pending: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  none: 'bg-slate-50 text-slate-400 dark:bg-slate-800/50',
} as const;

function Syllabus({
  groups,
  modules,
  allCampuses,
  scope,
}: {
  groups: ElqGroup[];
  modules: ElqModule[];
  allCampuses: boolean;
  scope: string;
}) {
  const fold = useFold(false);
  const [limit, setLimit] = useState(8);
  const byGroup = useMemo(() => {
    const map = new Map<string, ElqModule[]>();
    for (const row of modules) {
      const key = groupKey(row);
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  }, [modules]);
  const withSyllabus = [...groups]
    .filter((row) => byGroup.has(groupKey(row)))
    .sort(
      (a, b) =>
        a.campus.localeCompare(b.campus) ||
        compareBatch(
          { program: a.program, year: a.admission_year },
          { program: b.program, year: b.admission_year }
        ) ||
        a.track.localeCompare(b.track)
    );
  const campusOf = new Map(groups.map((row) => [groupKey(row), row]));
  const columns: ExportColumn<ElqModule>[] = [
    { header: 'Campus', value: (row) => campusOf.get(groupKey(row))?.campus ?? '' },
    { header: 'Batch', value: (row) => cohortLabel(row.program, row.admission_year) },
    { header: 'ELQ track', value: (row) => ELQ_LABEL[row.track] },
    { header: 'Topic (module)', value: (row) => row.module },
    { header: 'Order', value: (row) => row.position },
    { header: 'Lectures', value: (row) => row.lectures },
    { header: 'Tests made', value: (row) => row.tests },
    { header: 'Tests released', value: (row) => row.published },
    { header: 'State', value: (row) => MODULE_STATE_LABEL[moduleState(row)] },
    { header: 'First release', value: (row) => row.first_release },
    { header: 'Last release', value: (row) => row.last_release },
    { header: 'Submitted %', value: (row) => pct(row.attempted, row.assigned) },
    { header: 'Average score %', value: (row) => row.avg_score },
  ];
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={BookOpenCheck}
        title="Topic-Wise Syllabus vs Delivery"
        description="Each batch's ELQ syllabus as set up in the LMS, topic by topic: covered when every test in the topic is out, in progress when some are."
        aside={
          <ExportButtons
            name={`prime-elq-syllabus-${scope}`}
            sheet="ELQ syllabus"
            columns={columns}
            rows={modules}
          />
        }
      />
      {!withSyllabus.length ? (
        <p className="text-sm text-slate-500">
          No syllabus modules are set up in the LMS for these ELQ subjects yet.
        </p>
      ) : (
        <div className="space-y-2">
          {withSyllabus.slice(0, limit).map((group) => {
            const key = groupKey(group);
            const rows = byGroup.get(key) ?? [];
            const covered = rows.filter((row) => moduleState(row) === 'covered').length;
            const progress = rows.filter((row) => moduleState(row) === 'progress').length;
            const open = fold.isOpen(key);
            return (
              <div key={key} className="rounded-xl border border-slate-200">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => fold.toggle(key)}
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <Chevron open={open} />
                  <span className="font-semibold">
                    {allCampuses ? `${group.campus} · ` : ''}
                    {cohortLabel(group.program, group.admission_year)}
                  </span>
                  <TrackChip track={group.track} />
                  <span className="ml-auto flex items-center gap-3 text-xs text-slate-500">
                    <span>
                      <b className="text-emerald-700">{covered}</b> covered ·{' '}
                      <b className="text-amber-600">{progress}</b> in progress · {rows.length}{' '}
                      topics
                    </span>
                    <span className="block h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                      <span
                        className="block h-full rounded-full bg-emerald-500"
                        style={{ width: `${pct(covered, rows.length) ?? 0}%` }}
                      />
                    </span>
                  </span>
                </button>
                {open && (
                  <div className="overflow-x-auto border-t border-slate-100 px-3 pb-3">
                    <table className="w-full min-w-[44rem] text-xs">
                      <thead>
                        <tr className="text-left text-slate-500">
                          <th className="py-2 pr-2 font-semibold">#</th>
                          <th className="py-2 pr-2 font-semibold">Topic</th>
                          <th className="px-2 py-2 text-right font-semibold">Lectures</th>
                          <th className="px-2 py-2 text-right font-semibold">Tests Out</th>
                          <th className="px-2 py-2 font-semibold">State</th>
                          <th className="px-2 py-2 text-right font-semibold">Released</th>
                          <th className="px-2 py-2 text-right font-semibold">Submitted</th>
                          <th className="px-2 py-2 text-right font-semibold">Avg Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, index) => {
                          const state = moduleState(row);
                          return (
                            <tr key={row.module} className="border-t border-slate-100">
                              <td className="py-1.5 pr-2 text-slate-400 tabular-nums">
                                {index + 1}
                              </td>
                              <td className="py-1.5 pr-2 font-medium">{row.module}</td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {row.lectures || '—'}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {row.tests ? `${row.published}/${row.tests}` : row.published || '—'}
                              </td>
                              <td className="px-2 py-1.5">
                                <span
                                  className={cn(
                                    'rounded-full px-2 py-0.5 font-semibold',
                                    STATE_TONE[state]
                                  )}
                                >
                                  {MODULE_STATE_LABEL[state]}
                                </span>
                              </td>
                              <td className="px-2 py-1.5 text-right text-slate-600 tabular-nums">
                                {row.first_release
                                  ? row.first_release === row.last_release
                                    ? day(row.first_release)
                                    : `${day(row.first_release)} – ${day(row.last_release)}`
                                  : '—'}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {fmt(pct(row.attempted, row.assigned), '%')}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {fmt(row.avg_score, '%')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
          {withSyllabus.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((current) => current + 20)}
              className="text-brand-700 text-xs font-semibold hover:underline"
            >
              Show More ({withSyllabus.length - limit} more batches)
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// --- Tests and assignments -------------------------------------------------------------------

interface TestRow {
  key: string;
  name: string;
  track: ElqTrack;
  category: string;
  module: string | null;
  released: string | null;
  assigned: number;
  attempted: number;
  avg_score: number | null;
  batches: number;
}

const CATEGORY: Record<string, string> = {
  assignment: 'Assignment',
  test: 'Test',
  mcq: 'MCQ',
  amcat_mock: 'Mock Test',
};

function Tests({
  tests,
  allCampuses,
  scope,
}: {
  tests: ElqTest[];
  allCampuses: boolean;
  scope: string;
}) {
  const [kind, setKind] = useState('all');
  const [limit, setLimit] = useState(25);
  // The same test at several campuses and batches, as one row.
  const rows = useMemo(() => {
    const map = new Map<string, TestRow>();
    for (const test of tests) {
      const key = `${test.track}|${test.name.toLowerCase()}`;
      const row = map.get(key);
      if (!row) {
        map.set(key, {
          key,
          name: test.name,
          track: test.track,
          category: test.category,
          module: test.module,
          released: test.released,
          assigned: test.assigned,
          attempted: test.attempted,
          avg_score: test.avg_score,
          batches: 1,
        });
        continue;
      }
      const scored = (row.avg_score ?? 0) * row.attempted + (test.avg_score ?? 0) * test.attempted;
      const counted =
        (row.avg_score != null ? row.attempted : 0) + (test.avg_score != null ? test.attempted : 0);
      row.avg_score = counted ? Math.round(scored / counted) : null;
      row.assigned += test.assigned;
      row.attempted += test.attempted;
      row.batches += 1;
      if (test.released && (!row.released || test.released < row.released))
        row.released = test.released;
    }
    return [...map.values()].sort((a, b) => (b.released ?? '').localeCompare(a.released ?? ''));
  }, [tests]);
  const kinds = [...new Set(rows.map((row) => row.category))];
  const shown = rows.filter((row) => kind === 'all' || row.category === kind);
  const columns: ExportColumn<TestRow>[] = [
    { header: 'Test', value: (row) => row.name },
    { header: 'ELQ track', value: (row) => ELQ_LABEL[row.track] },
    { header: 'Type', value: (row) => CATEGORY[row.category] ?? row.category },
    { header: 'Topic (module)', value: (row) => row.module },
    { header: 'First released', value: (row) => row.released },
    { header: 'Batches', value: (row) => row.batches },
    { header: 'Given to', value: (row) => row.assigned },
    { header: 'Submitted', value: (row) => row.attempted },
    { header: 'Submitted %', value: (row) => pct(row.attempted, row.assigned) },
    { header: 'Average score %', value: (row) => row.avg_score },
  ];
  if (!rows.length)
    return <Empty text="No ELQ tests or assignments have been released here yet." />;
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={ClipboardCheck}
        title="ELQ Practice Tests & Assignments"
        description={`Every Aptitude and Communication test released so far${allCampuses ? ', across the campuses in view' : ''}: who it went to, how many submitted and the average score.`}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            {kinds.length > 1 && (
              <select
                aria-label="Test type"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
                className="bg-surface rounded-full border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="all">All Types</option>
                {kinds.map((option) => (
                  <option key={option} value={option}>
                    {CATEGORY[option] ?? option}
                  </option>
                ))}
              </select>
            )}
            <ExportButtons
              name={`prime-elq-tests-${scope}`}
              sheet="ELQ tests"
              columns={columns}
              rows={shown}
            />
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Test</th>
              <th className="px-2 py-2 font-semibold">Track</th>
              <th className="px-2 py-2 font-semibold">Type</th>
              <th className="px-2 py-2 font-semibold">Topic</th>
              <th className="px-2 py-2 text-right font-semibold">Released</th>
              <th className="px-2 py-2 text-right font-semibold">Given To</th>
              <th className="px-2 py-2 text-right font-semibold">Submitted</th>
              <th className="px-2 py-2 text-right font-semibold">Avg Score</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((row) => (
              <tr key={row.key} className="border-b border-slate-100">
                <td className="py-2 pr-2 font-medium">{row.name}</td>
                <td className="px-2 py-2">
                  <TrackChip track={row.track} />
                </td>
                <td className="px-2 py-2 text-xs text-slate-600">
                  {CATEGORY[row.category] ?? row.category}
                </td>
                <td className="max-w-56 px-2 py-2 text-xs text-slate-600">{row.module ?? '—'}</td>
                <td className={cn(td, 'text-xs text-slate-600')}>{day(row.released)}</td>
                <td className={td}>{row.assigned.toLocaleString('en-IN')}</td>
                <td className={td}>
                  <Rate value={pct(row.attempted, row.assigned)} />
                </td>
                <td className={td}>
                  <Rate value={row.avg_score} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + 50)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          Show More ({shown.length - limit} left)
        </button>
      )}
    </section>
  );
}

// --- Faculty -----------------------------------------------------------------------------------

function Trainers({
  rows,
  groups,
  scope,
}: {
  rows: ElqTrainer[];
  groups: ElqGroup[];
  scope: string;
}) {
  const campusOf = useMemo(
    () => new Map(groups.map((row) => [row.campus_id, row.campus])),
    [groups]
  );
  const people = useMemo(
    () =>
      groupBy(rows, (row) => `${row.trainer}|${row.track}`)
        .map(([key, list]) => ({
          key,
          trainer: list[0].trainer,
          track: list[0].track,
          classes: list.reduce((value, row) => value + row.classes, 0),
          hours: list.reduce((value, row) => value + row.hours, 0),
          where: [
            ...new Set(
              list.map((row) =>
                `${campusOf.get(row.campus_id) ?? ''} ${cohortLabel(row.program, row.admission_year)}`.trim()
              )
            ),
          ],
          last: list.reduce<string | null>(
            (last, row) =>
              row.last_class && (!last || row.last_class > last) ? row.last_class : last,
            null
          ),
        }))
        .sort((a, b) => b.classes - a.classes),
    [rows, campusOf]
  );
  if (!people.length)
    return <Empty text="No ELQ classes with a faculty name in the LMS timetable here yet." />;
  const columns: ExportColumn<(typeof people)[number]>[] = [
    { header: 'Faculty', value: (row) => row.trainer },
    { header: 'ELQ track', value: (row) => ELQ_LABEL[row.track] },
    { header: 'Classes', value: (row) => row.classes },
    { header: 'Hours', value: (row) => Number(row.hours.toFixed(1)) },
    { header: 'Campuses and batches', value: (row) => row.where.join('; ') },
    { header: 'Last class', value: (row) => row.last },
  ];
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={UserRound}
        title="ELQ Faculty"
        description="Who taught the ELQ classes in the LMS timetable, and where."
        aside={
          <ExportButtons
            name={`prime-elq-faculty-${scope}`}
            sheet="ELQ faculty"
            columns={columns}
            rows={people}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Faculty</th>
              <th className="px-2 py-2 font-semibold">Track</th>
              <th className="px-2 py-2 text-right font-semibold">Classes</th>
              <th className="px-2 py-2 text-right font-semibold">Hours</th>
              <th className="px-2 py-2 font-semibold">Campuses and Batches</th>
              <th className="px-2 py-2 text-right font-semibold">Last Class</th>
            </tr>
          </thead>
          <tbody>
            {people.map((row) => (
              <tr key={row.key} className="border-b border-slate-100">
                <td className="py-2 pr-2 font-medium">{row.trainer}</td>
                <td className="px-2 py-2">
                  <TrackChip track={row.track} />
                </td>
                <td className={td}>{row.classes}</td>
                <td className={td}>{fmt(row.hours)}</td>
                <td className="max-w-80 px-2 py-2 text-xs text-slate-600">
                  {row.where.join(', ')}
                </td>
                <td className={cn(td, 'text-xs text-slate-600')}>{day(row.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// --- Students ----------------------------------------------------------------------------------

function Students({
  students,
  track,
  allCampuses,
  scope,
  studentLink,
}: {
  students: ElqStudent[];
  track: ElqTrack | 'all';
  allCampuses: boolean;
  scope: string;
  studentLink: (slug: string, children: ReactNode) => ReactNode;
}) {
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);
  const att = (scores: ElqStudent['apt']) =>
    scores?.classes ? pct(scores.attended ?? 0, scores.classes) : null;
  // Lowest first: who needs help. Average of the tracks in view.
  const score = (row: ElqStudent) => {
    const values = (track === 'all' ? ELQ_TRACKS : [track])
      .map((id) => row[id]?.avg)
      .filter((value): value is number => value != null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  const needle = q.trim().toLowerCase();
  const shown = students
    .filter((row) => (track === 'all' ? row.apt || row.comm : row[track]))
    .filter(
      (row) => !needle || row.name.toLowerCase().includes(needle) || row.slug.includes(needle)
    )
    .sort((a, b) => (score(a) ?? 101) - (score(b) ?? 101));
  const columns: ExportColumn<ElqStudent>[] = [
    { header: 'Student', value: (row) => row.name },
    { header: 'Username', value: (row) => row.slug },
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Batch', value: (row) => cohortLabel(row.program, row.admission_year) },
    ...ELQ_TRACKS.flatMap((id): ExportColumn<ElqStudent>[] => [
      { header: `${ELQ_LABEL[id]} tests released`, value: (row) => row[id]?.released },
      { header: `${ELQ_LABEL[id]} submitted`, value: (row) => row[id]?.submitted },
      { header: `${ELQ_LABEL[id]} average %`, value: (row) => row[id]?.avg },
      { header: `${ELQ_LABEL[id]} classes`, value: (row) => row[id]?.classes },
      { header: `${ELQ_LABEL[id]} attendance %`, value: (row) => att(row[id]) },
    ]),
  ];
  if (!shown.length && !needle)
    return <Empty text="No ELQ test or attendance records for these students yet." />;
  const tracks = track === 'all' ? ELQ_TRACKS : [track];
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Users}
        title="Students"
        description="Each student's ELQ tests and attendance, lowest score first."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search students"
              aria-label="Search students"
              className="bg-surface w-48 rounded-full border border-slate-300 px-3 py-1.5 text-sm"
            />
            <ExportButtons
              name={`prime-elq-students-${scope}`}
              sheet="ELQ students"
              columns={columns}
              rows={shown}
            />
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Student</th>
              {allCampuses && <th className="px-2 py-2 font-semibold">Campus</th>}
              <th className="px-2 py-2 font-semibold">Batch</th>
              {tracks.map((id) => (
                <th key={id} className="px-2 py-2 text-right font-semibold">
                  {ELQ_LABEL[id]} Avg
                </th>
              ))}
              {tracks.map((id) => (
                <th key={`${id}-t`} className="px-2 py-2 text-right font-semibold">
                  {ELQ_LABEL[id]} Tests
                </th>
              ))}
              {tracks.map((id) => (
                <th key={`${id}-a`} className="px-2 py-2 text-right font-semibold">
                  {ELQ_LABEL[id]} Attendance
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((row) => (
              <tr key={row.slug} className="border-b border-slate-100">
                <td className="py-2 pr-2">
                  {studentLink(
                    row.slug,
                    <span className="text-brand-700 font-medium hover:underline">{row.name}</span>
                  )}
                </td>
                {allCampuses && <td className="px-2 py-2 text-xs text-slate-600">{row.campus}</td>}
                <td className="px-2 py-2 text-xs text-slate-600">
                  {cohortLabel(row.program, row.admission_year)}
                </td>
                {tracks.map((id) => (
                  <td key={id} className={td}>
                    <Rate value={row[id]?.avg ?? null} />
                  </td>
                ))}
                {tracks.map((id) => (
                  <td key={`${id}-t`} className={cn(td, 'text-xs')}>
                    {row[id] ? `${row[id]!.submitted}/${row[id]!.released}` : '—'}
                  </td>
                ))}
                {tracks.map((id) => (
                  <td key={`${id}-a`} className={cn(td, 'text-xs')}>
                    {fmt(att(row[id]), '%')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + 100)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          Show More ({(shown.length - limit).toLocaleString('en-IN')} left)
        </button>
      )}
    </section>
  );
}
