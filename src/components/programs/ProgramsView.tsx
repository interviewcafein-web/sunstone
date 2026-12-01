// Campuses → Programs: programs compared across campuses (or within one campus). Each program
// (B.Tech, BE, BCA, MCA) opens into its batches by admission year (the 2026 batch joined in
// 2026), and each batch into its campuses; the placement-year batch (a program's last year) is
// marked. PRIME Coding Domain and PRIME ELQ sit beside the university's own subjects: syllabus
// and hours, attendance, tests and exams, class time, placements (api/_programs.ts).

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Briefcase, Building2, GraduationCap, Layers, Scale } from 'lucide-react';

import { Chevron, groupBy, useFold } from '@/components/coding-domain/grouped';
import { ExportButtons } from '@/components/common/ExportButtons';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import type { ExportColumn } from '@/lib/exportTable';
import {
  DURATION,
  KIND_COLOR,
  addRows,
  measures,
  stageOf,
  yearLabel,
  type ProgramRow,
} from '@/lib/programs';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';
const td = 'px-2 py-2 text-right tabular-nums';
const GREEN = '#16a34a';
const AMBER = '#f59e0b';
const RED = '#ef4444';
const toneOf = (value: number | null) =>
  value == null ? '#cbd5e1' : value >= 70 ? GREEN : value >= 40 ? AMBER : RED;
const pctText = (value: number | null) => (value == null ? '—' : `${value}%`);

export interface ProgramsViewProps {
  rows: ProgramRow[];
  /** One campus in view: no campus rows. */
  campus?: number;
  program?: string;
  batch?: number;
  scope: string;
  syncedAt?: string;
  onPick: (patch: { campus?: number; program?: string; batch?: number }) => void;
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
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      <span className="font-semibold tabular-nums">{pctText(value)}</span>
      <span className="block h-1.5 w-8 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%`, background: toneOf(value) }}
        />
      </span>
    </span>
  );
}

function PlacementBadge() {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
      Placement Year
    </span>
  );
}

const batchName = (row: { program: string; admission_year: number }) =>
  `${row.admission_year} Batch`;

export default function ProgramsView({
  rows: all,
  campus,
  program,
  batch,
  scope,
  syncedAt,
  onPick,
}: ProgramsViewProps) {
  const rows = all.filter(
    (row) => (!program || row.program === program) && (!batch || row.admission_year === batch)
  );
  // Batches that passed out, with no one left on the platform, are already gone; keep the rest.
  const programs = useMemo(
    () =>
      groupBy(rows, (row) => row.program)
        .map(([name, list]) => ({
          program: name,
          total: addRows(list, { program: name }),
          batches: groupBy(list, (row) => String(row.admission_year))
            .map(([year, items]) => ({
              year: Number(year),
              total: addRows(items, { program: name, admission_year: Number(year) }),
              campuses: [...items].sort((a, b) => b.students - a.students),
            }))
            .sort((a, b) => b.year - a.year),
        }))
        .sort((a, b) => compareProgram(a.program, b.program)),
    [rows]
  );
  if (!rows.length) {
    return (
      <div className={cn(panel, 'border-dashed p-8 text-center')}>
        <p className="font-semibold text-slate-700">No Students Here</p>
        <p className="mt-1 text-sm text-slate-500">Change the campus, program or batch.</p>
      </div>
    );
  }
  const updated = syncedAt
    ? new Date(syncedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : null;
  return (
    <>
      <p className="max-w-4xl text-xs text-slate-500">
        Each program across {campus ? 'this campus' : 'the campuses'}, batch by batch (a batch is
        named by its admission year). <Dot color={KIND_COLOR.coding} /> PRIME Coding Domain and{' '}
        <Dot color={KIND_COLOR.elq} /> PRIME ELQ beside <Dot color={KIND_COLOR.university} /> the
        university&rsquo;s own subjects. The last year of each program (B.Tech, including BE, 4
        years, BCA 3, MCA 2) is the placement year.{updated ? ` Updated ${updated}.` : ''}
      </p>
      <ProgramCards programs={programs} onPick={onPick} picked={program} />
      <ProgramTable
        programs={programs}
        allCampuses={!campus}
        scope={scope}
        rows={rows}
        onPick={onPick}
      />
      <PrimeVsUniversity programs={programs} />
      {!campus && <CampusMatrix rows={rows} onPick={onPick} />}
    </>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      className="inline-block size-2 rounded-full align-middle"
      style={{ background: color }}
      aria-hidden
    />
  );
}

/** The program cards on their own, for the overall view (Campuses → Overview, every campus). */
export function ProgramsAtAGlance({
  rows,
  onOpen,
}: {
  rows: ProgramRow[];
  onOpen: (program: string) => void;
}) {
  const programs = groupBy(rows, (row) => row.program)
    .map(([name, list]) => ({
      program: name,
      total: addRows(list, { program: name }),
      batches: groupBy(list, (row) => String(row.admission_year))
        .map(([year, items]) => ({
          year: Number(year),
          total: addRows(items, { program: name, admission_year: Number(year) }),
          campuses: items,
        }))
        .sort((a, b) => b.year - a.year),
    }))
    .sort((a, b) => compareProgram(a.program, b.program));
  if (!programs.length) return null;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <GraduationCap className="text-brand-700 dark:text-brand-300 size-4.5" aria-hidden />
            Programs at a Glance
          </h2>
          <p className="text-sm text-slate-500">
            Every campus together. <Dot color={KIND_COLOR.coding} /> PRIME Coding,{' '}
            <Dot color={KIND_COLOR.elq} /> ELQ and <Dot color={KIND_COLOR.university} /> university
            subjects; the placement-year batch below. Click a program for its batches and campuses.
          </p>
        </div>
      </div>
      <ProgramCards programs={programs} onPick={({ program }) => program && onOpen(program)} />
    </section>
  );
}

type ProgramGroup = {
  program: string;
  total: ProgramRow;
  batches: { year: number; total: ProgramRow; campuses: ProgramRow[] }[];
};

// --- One card per program ----------------------------------------------------------------------

function ProgramCards({
  programs,
  picked,
  onPick,
}: {
  programs: ProgramGroup[];
  picked?: string;
  onPick: ProgramsViewProps['onPick'];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {programs.map(({ program, total, batches }) => {
        const m = measures(total);
        const placement = batches.find((b) => stageOf(program, b.year) === 'placement');
        const campuses = new Set(batches.flatMap((b) => b.campuses.map((row) => row.campus_id)));
        const bars: [string, number | null, string][] = [
          ['Coding', m.codingAttendance, KIND_COLOR.coding],
          ['ELQ', m.elqAttendance, KIND_COLOR.elq],
          ['University', m.universityAttendance, KIND_COLOR.university],
        ];
        return (
          <button
            key={program}
            type="button"
            onClick={() =>
              onPick({ program: picked === program ? undefined : program, batch: undefined })
            }
            className={cn(
              panel,
              'hover:border-brand-300 flex flex-col justify-start p-4 text-left transition-colors',
              picked === program && 'ring-brand-500 ring-2'
            )}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-bold">
                <GraduationCap
                  className="text-brand-700 dark:text-brand-300 size-4.5"
                  aria-hidden
                />
                {program}
              </h3>
              <span className="text-xs text-slate-500">{DURATION[program] ?? '?'} years</span>
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {total.students.toLocaleString('en-IN')}
              <span className="ml-1 text-sm font-medium text-slate-500">students</span>
            </p>
            <p className="text-xs text-slate-500">
              {batches.length} batch{batches.length === 1 ? '' : 'es'} · {campuses.size} campus
              {campuses.size === 1 ? '' : 'es'}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-blue-50 p-2 dark:bg-blue-900/20">
                <p className="font-semibold" style={{ color: KIND_COLOR.coding }}>
                  Coding Syllabus
                </p>
                <p className="text-base font-bold tabular-nums">{pctText(m.codingSyllabus)}</p>
                <p className="text-slate-500">{pctText(m.codingHours)} of target hours</p>
              </div>
              <div className="rounded-lg bg-violet-50 p-2 dark:bg-violet-900/20">
                <p className="font-semibold" style={{ color: KIND_COLOR.elq }}>
                  ELQ Syllabus
                </p>
                <p className="text-base font-bold tabular-nums">{pctText(m.elqSyllabus)}</p>
                <p className="text-slate-500">topics started</p>
              </div>
            </div>

            <p className="mt-3 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Attendance
            </p>
            <ul className="mt-1 space-y-1">
              {bars.map(([label, value, color]) => (
                <li key={label} className="flex items-center gap-2 text-xs">
                  <span className="w-16 text-slate-600">{label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${value ?? 0}%`, background: color }}
                    />
                  </span>
                  <b className="w-9 text-right tabular-nums">{pctText(value)}</b>
                </li>
              ))}
            </ul>

            {placement && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs dark:border-amber-800 dark:bg-amber-900/20">
                <p className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                  <Briefcase className="size-3.5" aria-hidden />
                  Placement Year · {cohortLabel(program, placement.year)}
                </p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                  {placement.total.students.toLocaleString('en-IN')} students ·{' '}
                  <b>{placement.total.placed.full_time}</b> full-time placed (
                  {pctText(measures(placement.total).placedFullTime)}) ·{' '}
                  {placement.total.placed.internship} internships
                </p>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// --- Program → batch → campus --------------------------------------------------------------------

function Cells({ row }: { row: ProgramRow }) {
  const m = measures(row);
  return (
    <>
      <td className={td}>{row.students.toLocaleString('en-IN')}</td>
      <td className={cn(td, 'border-l border-slate-100')}>
        <Rate value={m.codingSyllabus} />
      </td>
      <td className={td}>
        <Rate value={m.codingHours} />
      </td>
      <td className={td}>
        <Rate value={m.codingAttendance} />
      </td>
      <td className={td}>{pctText(m.codingTests)}</td>
      <td className={cn(td, 'border-l border-slate-100')}>
        <Rate value={m.elqSyllabus} />
      </td>
      <td className={td}>
        <Rate value={m.elqAttendance} />
      </td>
      <td className={td}>{pctText(m.elqTests)}</td>
      <td className={cn(td, 'border-l border-slate-100')}>
        <Rate value={m.universityAttendance} />
      </td>
      <td className={td}>{pctText(m.universityExams)}</td>
      <td className={cn(td, 'border-l border-slate-100')}>{pctText(m.primeShare)}</td>
      <td className={cn(td, 'border-l border-slate-100')}>
        {row.placed.full_time || row.placed.internship ? (
          <span>
            <b>{row.placed.full_time}</b>
            <span className="text-slate-400"> / {row.placed.internship}</span>
          </span>
        ) : (
          '—'
        )}
      </td>
    </>
  );
}

function ProgramTable({
  programs,
  allCampuses,
  scope,
  rows,
  onPick,
}: {
  programs: ProgramGroup[];
  allCampuses: boolean;
  scope: string;
  rows: ProgramRow[];
  onPick: ProgramsViewProps['onPick'];
}) {
  const programFold = useFold(true);
  const batchFold = useFold(false);
  const columns: ExportColumn<ProgramRow>[] = [
    { header: 'Program', value: (row) => row.program },
    { header: 'Batch (admission year)', value: (row) => row.admission_year },
    { header: 'Year of study', value: (row) => yearLabel(row.program, row.admission_year) },
    {
      header: 'Placement year',
      value: (row) => (stageOf(row.program, row.admission_year) === 'placement' ? 'Yes' : ''),
    },
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Students', value: (row) => row.students },
    { header: 'Coding syllabus % (topics taught)', value: (row) => measures(row).codingSyllabus },
    { header: 'Coding hours % of target', value: (row) => measures(row).codingHours },
    { header: 'Coding target hours', value: (row) => row.coding.target_hours },
    { header: 'Coding verified hours', value: (row) => row.coding.verified_hours },
    { header: 'Coding attendance %', value: (row) => measures(row).codingAttendance },
    { header: 'Coding test average %', value: (row) => measures(row).codingTests },
    { header: 'ELQ syllabus % (topics started)', value: (row) => measures(row).elqSyllabus },
    { header: 'ELQ attendance %', value: (row) => measures(row).elqAttendance },
    { header: 'ELQ test average %', value: (row) => measures(row).elqTests },
    { header: 'University attendance %', value: (row) => measures(row).universityAttendance },
    { header: 'University internal exam average %', value: (row) => measures(row).universityExams },
    { header: 'University subjects', value: (row) => row.university.subjects },
    { header: 'Coding hours per student', value: (row) => measures(row).codingHoursPerStudent },
    { header: 'ELQ hours per student', value: (row) => measures(row).elqHoursPerStudent },
    {
      header: 'University hours per student',
      value: (row) => measures(row).universityHoursPerStudent,
    },
    { header: 'PRIME share of class time %', value: (row) => measures(row).primeShare },
    { header: 'Full-time placed', value: (row) => row.placed.full_time },
    { header: 'Internships', value: (row) => row.placed.internship },
  ];
  const head = 'px-2 py-1.5 text-right font-semibold whitespace-nowrap';
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Layers}
        title={allCampuses ? 'Program → Batch → Campus' : 'Program → Batch'}
        description={`Open a program for its batches${allCampuses ? ', and a batch for each campus' : ''}. The placement-year batch is marked.`}
        aside={
          <ExportButtons
            name={`programs-${scope}`}
            sheet="Programs"
            columns={columns}
            rows={rows}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[76rem] text-sm">
          <thead>
            <tr className="text-xs">
              <th />
              <th />
              <th
                colSpan={4}
                className="border-l border-slate-100 px-2 py-1 text-center font-bold"
                style={{ color: KIND_COLOR.coding }}
              >
                PRIME Coding Domain
              </th>
              <th
                colSpan={3}
                className="border-l border-slate-100 px-2 py-1 text-center font-bold"
                style={{ color: KIND_COLOR.elq }}
              >
                PRIME ELQ
              </th>
              <th
                colSpan={2}
                className="border-l border-slate-100 px-2 py-1 text-center font-bold"
                style={{ color: KIND_COLOR.university }}
              >
                University Subjects
              </th>
              <th className="border-l border-slate-100" />
              <th className="border-l border-slate-100" />
            </tr>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Program, Batch and Campus</th>
              <th className={head}>Students</th>
              <th
                className={cn(head, 'border-l border-slate-100')}
                title="Topics with verified classes / topics in the syllabus"
              >
                Syllabus
              </th>
              <th className={head} title="Verified hours / target hours (delivery tracker)">
                Hours
              </th>
              <th className={head}>Attendance</th>
              <th className={head}>Tests</th>
              <th
                className={cn(head, 'border-l border-slate-100')}
                title="LMS topics with a test released / topics"
              >
                Syllabus
              </th>
              <th className={head}>Attendance</th>
              <th className={head}>Tests</th>
              <th className={cn(head, 'border-l border-slate-100')}>Attendance</th>
              <th className={head} title="Internal exams: midterms and end-terms">
                Exams
              </th>
              <th
                className={cn(head, 'border-l border-slate-100')}
                title="PRIME's share of all class hours"
              >
                PRIME Time
              </th>
              <th className={cn(head, 'border-l border-slate-100')} title="Full-time / internships">
                Placed
              </th>
            </tr>
          </thead>
          <tbody>
            {programs.map(({ program, total, batches }) => {
              const open = programFold.isOpen(program);
              return (
                <Fragment key={program}>
                  <tr
                    onClick={() => programFold.toggle(program)}
                    className="cursor-pointer border-b border-slate-200 bg-slate-50 font-semibold hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                  >
                    <td className="py-2 pr-2 pl-1">
                      <span className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-50">
                        <Chevron open={open} />
                        {program}
                        <span className="text-xs font-normal text-slate-500">
                          · {batches.length} batches
                        </span>
                      </span>
                    </td>
                    <Cells row={total} />
                  </tr>
                  {open &&
                    batches.map((entry) => {
                      const key = `${program}|${entry.year}`;
                      const placement = stageOf(program, entry.year) === 'placement';
                      const expanded = allCampuses && batchFold.isOpen(key);
                      return (
                        <Fragment key={key}>
                          <tr
                            onClick={allCampuses ? () => batchFold.toggle(key) : undefined}
                            className={cn(
                              'border-b border-slate-100',
                              allCampuses &&
                                'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/30',
                              placement && 'bg-amber-50/70 dark:bg-amber-900/10'
                            )}
                          >
                            <td className="py-2 pr-2 pl-6">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                {allCampuses && <Chevron open={expanded} />}
                                <span className="font-semibold">
                                  {batchName({ program, admission_year: entry.year })}
                                </span>
                                <span className="text-xs text-slate-500">
                                  {yearLabel(program, entry.year)}
                                </span>
                                {placement && <PlacementBadge />}
                              </span>
                            </td>
                            <Cells row={entry.total} />
                          </tr>
                          {expanded &&
                            entry.campuses.map((row) => (
                              <tr
                                key={`${key}|${row.campus_id}`}
                                className={cn(
                                  'border-b border-slate-100 text-[13px]',
                                  placement && 'bg-amber-50/40 dark:bg-amber-900/5'
                                )}
                              >
                                <td className="py-1.5 pr-2 pl-14">
                                  <button
                                    type="button"
                                    onClick={() => onPick({ campus: row.campus_id })}
                                    className="hover:text-brand-700 flex items-center gap-1.5 text-left text-slate-700 hover:underline dark:text-slate-200"
                                    title={`Open ${row.campus}`}
                                  >
                                    <Building2 className="size-3.5 text-slate-400" aria-hidden />
                                    {row.campus}
                                  </button>
                                </td>
                                <Cells row={row} />
                              </tr>
                            ))}
                        </Fragment>
                      );
                    })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Coding syllabus: topics with verified classes in the delivery tracker, out of the
        curriculum&rsquo;s topics; hours: verified against target. ELQ syllabus: LMS topics with a
        test released. Attendance from the LMS timetable since July. Tests: average score of
        submissions. University exams: internal midterms and end-terms. PRIME Time: PRIME&rsquo;s
        share of all class hours. Placed: full-time / internships.
      </p>
    </section>
  );
}

// --- PRIME against the university, batch by batch -----------------------------------------------

function PrimeVsUniversity({ programs }: { programs: ProgramGroup[] }) {
  const [picked, setPicked] = useState(programs[0]?.program);
  const current = programs.find((entry) => entry.program === picked) ?? programs[0];
  if (!current) return null;
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Scale}
        title="PRIME vs University"
        description="For each batch: attendance in PRIME Coding, ELQ and university classes, and how a student's class hours split between them."
        aside={
          programs.length > 1 && (
            <div className="bg-surface inline-flex gap-1 rounded-xl border border-slate-200 p-1">
              {programs.map(({ program }) => (
                <button
                  key={program}
                  type="button"
                  aria-pressed={program === current.program}
                  onClick={() => setPicked(program)}
                  className={cn(
                    'rounded-lg px-3 py-1 text-sm font-semibold',
                    program === current.program
                      ? 'bg-brand-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  {program}
                </button>
              ))}
            </div>
          )
        }
      />
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-600">
        {(
          [
            ['PRIME Coding', KIND_COLOR.coding],
            ['PRIME ELQ', KIND_COLOR.elq],
            ['University', KIND_COLOR.university],
          ] as const
        ).map(([label, color]) => (
          <span key={label} className="flex items-center gap-1.5">
            <Dot color={color} />
            {label}
          </span>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {current.batches.map(({ year, total }) => {
          const m = measures(total);
          const hours = [
            [m.codingHoursPerStudent ?? 0, KIND_COLOR.coding],
            [m.elqHoursPerStudent ?? 0, KIND_COLOR.elq],
            [m.universityHoursPerStudent ?? 0, KIND_COLOR.university],
          ] as const;
          const all = hours.reduce((sum, [value]) => sum + value, 0);
          const placement = stageOf(current.program, year) === 'placement';
          return (
            <div
              key={year}
              className={cn(
                'rounded-xl border p-3',
                placement
                  ? 'border-amber-300 bg-amber-50/50 dark:bg-amber-900/10'
                  : 'border-slate-200'
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">
                  {current.program} {year} Batch
                </span>
                <span className="text-xs text-slate-500">
                  {yearLabel(current.program, year)} · {total.students.toLocaleString('en-IN')}{' '}
                  students
                </span>
                {placement && <PlacementBadge />}
              </div>
              <ul className="mt-2 space-y-1">
                {(
                  [
                    ['Coding', m.codingAttendance, KIND_COLOR.coding],
                    ['ELQ', m.elqAttendance, KIND_COLOR.elq],
                    ['University', m.universityAttendance, KIND_COLOR.university],
                  ] as const
                ).map(([label, value, color]) => (
                  <li key={label} className="flex items-center gap-2 text-xs">
                    <span className="w-32 shrink-0 text-slate-600">{label} attendance</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${value ?? 0}%`, background: color }}
                      />
                    </span>
                    <b className="w-9 text-right tabular-nums">{pctText(value)}</b>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">
                Class hours per student since July: {Math.round(all)} h
              </p>
              <div className="mt-1 flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                {hours.map(([value, color], index) => (
                  <span
                    key={index}
                    style={{ width: `${all ? (value / all) * 100 : 0}%`, background: color }}
                    title={`${Math.round(value)} h`}
                  />
                ))}
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                <span>Coding {Math.round(m.codingHoursPerStudent ?? 0)} h</span>
                <span>ELQ {Math.round(m.elqHoursPerStudent ?? 0)} h</span>
                <span>University {Math.round(m.universityHoursPerStudent ?? 0)} h</span>
                <span>
                  Tests: coding {pctText(m.codingTests)} · ELQ {pctText(m.elqTests)} · university
                  exams {pctText(m.universityExams)}
                </span>
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// --- Campus × program ----------------------------------------------------------------------------

function CampusMatrix({
  rows,
  onPick,
}: {
  rows: ProgramRow[];
  onPick: ProgramsViewProps['onPick'];
}) {
  const programs = [...new Set(rows.map((row) => row.program))].sort(compareProgram);
  const campuses = groupBy(rows, (row) => row.campus)
    .map(([campus, list]) => ({ campus, id: list[0].campus_id, list }))
    .sort((a, b) => a.campus.localeCompare(b.campus));
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Building2}
        title="Campus × Program"
        description="Each campus's programs: students, PRIME attendance (coding and ELQ) against university attendance, and coding syllabus. Click a cell to open that campus and program."
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2 font-semibold">Campus</th>
              {programs.map((program) => (
                <th key={program} className="px-2 py-2 font-semibold">
                  {program}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {campuses.map(({ campus, id, list }) => (
              <tr key={campus} className="border-b border-slate-100 align-top">
                <td className="py-2 pr-2 font-semibold">{campus}</td>
                {programs.map((program) => {
                  const items = list.filter((row) => row.program === program);
                  if (!items.length)
                    return (
                      <td key={program} className="px-2 py-2 text-slate-300">
                        —
                      </td>
                    );
                  const m = measures(addRows(items));
                  const students = items.reduce((sum, row) => sum + row.students, 0);
                  return (
                    <td key={program} className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => onPick({ campus: id, program })}
                        className="hover:border-brand-300 w-full rounded-lg border border-slate-200 p-2 text-left text-xs"
                      >
                        <p className="text-sm font-bold tabular-nums">
                          {students.toLocaleString('en-IN')}
                          <span className="ml-1 text-xs font-normal text-slate-500">students</span>
                        </p>
                        <p className="mt-1 flex justify-between gap-2">
                          <span style={{ color: KIND_COLOR.coding }}>PRIME att.</span>
                          <b>{pctText(m.primeAttendance)}</b>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span style={{ color: KIND_COLOR.university }}>University att.</span>
                          <b>{pctText(m.universityAttendance)}</b>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-500">Coding syllabus</span>
                          <b>{pctText(m.codingSyllabus)}</b>
                        </p>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
