// Campuses → Academics → University Exams, for every campus (or one): internal exams (midterms and
// end-terms) by program → batch → campus. How many students sat each exam (coverage), the average
// and pass rate (40%+), the score bands (0–39 … 80–100, the 80–100 band being the COE / TCS NQT
// pool) semester by semester, and which marks should be in by now but are not (api/_uniexams.ts).

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Award, BarChart3, GraduationCap, Layers } from 'lucide-react';

import { Chevron, groupBy, useFold } from '@/components/coding-domain/grouped';
import { ExportButtons } from '@/components/common/ExportButtons';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import type { ExportColumn } from '@/lib/exportTable';
import { stageOf, yearLabel } from '@/lib/programs';
import {
  BAND_COLORS,
  BAND_LABELS,
  addGroups,
  currentSemester,
  expected,
  semestersOf,
  type ExamGroup,
  type UniExams,
} from '@/lib/uniExams';
import { cn } from '@/lib/utils';

const panel = 'shadow-card bg-surface rounded-2xl border border-slate-200';
const td = 'px-2 py-2 text-right tabular-nums';
const pctText = (value: number | null | undefined) =>
  value == null ? '—' : `${Math.round(value)}%`;
const tone = (value: number | null) =>
  value == null
    ? 'text-slate-400'
    : value >= 60
      ? 'text-emerald-600'
      : value >= 40
        ? 'text-amber-600'
        : 'text-red-600';
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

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

function PlacementBadge() {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
      Placement Year
    </span>
  );
}

function BandBar({ bands, total }: { bands: number[]; total: number }) {
  if (!total) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span className="bar-fill flex h-2.5 w-36 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
      {bands.map((count, index) => (
        <span
          key={index}
          style={{ width: `${(count / total) * 100}%`, background: BAND_COLORS[index] }}
          title={`${BAND_LABELS[index]}: ${count}`}
        />
      ))}
    </span>
  );
}

/** One campus × program × batch: its students, and its latest exam with numeric marks. */
interface BatchRow {
  key: string;
  campus_id: number;
  campus: string;
  program: string;
  year: number;
  students: number;
  groups: ExamGroup[];
}

const latestMarked = (groups: ExamGroup[]) =>
  [...groups]
    .filter((group) => group.marked > 0)
    .sort(
      (a, b) => b.semester - a.semester || (a.kind === 'End' ? 1 : 0) - (b.kind === 'End' ? 1 : 0)
    )[0];

/** The latest marked exam of each campus, added up (they may differ by campus). */
function summary(rows: BatchRow[]) {
  const latest = rows.map((row) => latestMarked(row.groups)).filter(Boolean) as ExamGroup[];
  const students = rows.reduce((sum, row) => sum + row.students, 0);
  const totals = addGroups(latest);
  const withExam = rows.filter((row) => latestMarked(row.groups));
  const enrolled = withExam.reduce((sum, row) => sum + row.students, 0);
  // The latest exam most of these students sat (campuses may be at different points).
  const weight = new Map<string, number>();
  for (const group of latest) {
    const label = `Sem ${group.semester} · ${group.kind}`;
    weight.set(label, (weight.get(label) ?? 0) + group.appeared);
  }
  const labels = [...weight].sort((a, b) => b[1] - a[1]).map(([label]) => label);
  return { students, ...totals, coverage: share(totals.appeared, enrolled), labels };
}

function Cells({ rows, missing }: { rows: BatchRow[]; missing: number }) {
  const s = summary(rows);
  return (
    <>
      <td className={td}>{s.students.toLocaleString('en-IN')}</td>
      <td
        className="px-2 py-2 text-xs whitespace-nowrap text-slate-600"
        title={s.labels.join(', ')}
      >
        {s.labels[0] ?? '—'}
        {s.labels.length > 1 && (
          <span className="text-slate-400"> +{s.labels.length - 1} more</span>
        )}
      </td>
      <td className={cn(td, tone(s.coverage))}>{pctText(s.coverage)}</td>
      <td className={cn(td, 'font-semibold', tone(s.avg))}>{pctText(s.avg)}</td>
      <td className={cn(td, tone(share(s.passed, s.marked)))}>
        {pctText(share(s.passed, s.marked))}
      </td>
      <td className="px-2 py-2">
        <BandBar bands={s.bands} total={s.marked} />
      </td>
      <td className={cn(td, 'font-semibold text-emerald-700')}>{s.marked ? s.bands[3] : '—'}</td>
      <td className={cn(td, missing ? 'font-semibold text-red-600' : 'text-slate-400')}>
        {missing || '—'}
      </td>
    </>
  );
}

export interface UniExamsViewProps {
  data: UniExams;
  campus?: number;
  program?: string;
  batch?: number;
  scope: string;
  onPick: (patch: { campus?: number }) => void;
}

export default function UniExamsView({
  data,
  campus,
  program,
  batch,
  scope,
  onPick,
}: UniExamsViewProps) {
  const rows = useMemo(() => {
    const groupsBy = new Map<string, ExamGroup[]>();
    for (const group of data.groups) {
      const key = `${group.campus_id}|${group.program}|${group.admission_year}`;
      groupsBy.set(key, [...(groupsBy.get(key) ?? []), group]);
    }
    return data.sizes
      .filter(
        (size) =>
          (!program || size.program === program) &&
          (!batch || size.admission_year === batch) &&
          stageOf(size.program, size.admission_year) !== 'passed'
      )
      .map(
        (size): BatchRow => ({
          key: `${size.campus_id}|${size.program}|${size.admission_year}`,
          campus_id: size.campus_id,
          campus: size.campus,
          program: size.program,
          year: size.admission_year,
          students: size.students,
          groups: groupsBy.get(`${size.campus_id}|${size.program}|${size.admission_year}`) ?? [],
        })
      );
  }, [data, program, batch]);

  // Marks that should be in by now but are not, campus by campus.
  const missing = useMemo(() => {
    const out: { row: BatchRow; semester: number; kind: 'Mid' | 'End' }[] = [];
    for (const row of rows) {
      if (row.students < 5) continue;
      const current = Math.min(currentSemester(row.year), semestersOf(row.program));
      for (let semester = 1; semester <= current; semester++) {
        for (const kind of ['Mid', 'End'] as const) {
          if (expected(row.program, row.year, semester, kind, data.from) !== 'required') continue;
          if (!row.groups.some((group) => group.semester === semester && group.kind === kind))
            out.push({ row, semester, kind });
        }
      }
    }
    return out;
  }, [rows, data.from]);
  const missingOf = (list: BatchRow[]) => {
    const keys = new Set(list.map((row) => row.key));
    return missing.filter((item) => keys.has(item.row.key)).length;
  };

  const programs = useMemo(
    () =>
      groupBy(rows, (row) => row.program)
        .map(([name, list]) => ({
          program: name,
          rows: list,
          batches: groupBy(list, (row) => String(row.year))
            .map(([year, items]) => ({ year: Number(year), rows: items }))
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
  const all = summary(rows);
  const from = new Date(data.from).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  return (
    <>
      <p className="max-w-4xl text-xs text-slate-500">
        Internal exams from the LMS (midterms and end-terms), marks synced from {from}. A
        student&rsquo;s score in an exam is their average across its subjects; pass is 40%+. Many
        end-terms are graded in letters (A, B, S…) with no marks: those count as sat, but not toward
        averages or bands. B.Tech includes BE.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            ['Students', all.students.toLocaleString('en-IN'), `${rows.length} campus batches`],
            ['Coverage', pctText(all.coverage), 'sat the latest exam, of those enrolled'],
            ['Average Marks', pctText(all.avg), 'latest exam with marks'],
            ['Pass Rate', pctText(share(all.passed, all.marked)), 'scored 40%+'],
            [
              'COE / TCS NQT Pool',
              all.bands[3].toLocaleString('en-IN'),
              'scored 80–100 in the latest exam',
            ],
          ] as const
        ).map(([label, value, note]) => (
          <div key={label} className={cn(panel, 'p-4')}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{value}</p>
            <p className="text-xs text-slate-500">{note}</p>
          </div>
        ))}
      </div>

      <ProgramTable
        programs={programs}
        allCampuses={!campus}
        missingOf={missingOf}
        scope={scope}
        rows={rows}
        onPick={onPick}
      />
      <BandsBySemester programs={programs} from={data.from} />
      <MissingMarks missing={missing} allCampuses={!campus} />
    </>
  );
}

type ProgramGroup = {
  program: string;
  rows: BatchRow[];
  batches: { year: number; rows: BatchRow[] }[];
};

// --- Program → batch → campus ------------------------------------------------------------------

function ProgramTable({
  programs,
  allCampuses,
  missingOf,
  scope,
  rows,
  onPick,
}: {
  programs: ProgramGroup[];
  allCampuses: boolean;
  missingOf: (rows: BatchRow[]) => number;
  scope: string;
  rows: BatchRow[];
  onPick: UniExamsViewProps['onPick'];
}) {
  const programFold = useFold(true);
  const batchFold = useFold(false);
  const columns: ExportColumn<BatchRow>[] = [
    { header: 'Campus', value: (row) => row.campus },
    { header: 'Program', value: (row) => row.program },
    { header: 'Batch', value: (row) => row.year },
    { header: 'Year of study', value: (row) => yearLabel(row.program, row.year) },
    { header: 'Current semester', value: (row) => currentSemester(row.year) },
    { header: 'Students', value: (row) => row.students },
    {
      header: 'Latest exam with marks',
      value: (row) => {
        const g = latestMarked(row.groups);
        return g ? `Sem ${g.semester} ${g.kind}` : '';
      },
    },
    {
      header: 'Coverage %',
      value: (row) => {
        const s = summary([row]);
        return s.coverage == null ? null : Math.round(s.coverage);
      },
    },
    {
      header: 'Average %',
      value: (row) => {
        const s = summary([row]);
        return s.avg == null ? null : Math.round(s.avg);
      },
    },
    {
      header: 'Pass %',
      value: (row) => {
        const s = summary([row]);
        const p = share(s.passed, s.marked);
        return p == null ? null : Math.round(p);
      },
    },
    ...BAND_LABELS.map(
      (label, index): ExportColumn<BatchRow> => ({
        header: `Band ${label}`,
        value: (row) => summary([row]).bands[index],
      })
    ),
    { header: 'Missing marks', value: (row) => missingOf([row]) },
  ];
  const head = 'px-2 py-1.5 text-right font-semibold whitespace-nowrap';
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={Layers}
        title={allCampuses ? 'Program → Batch → Campus' : 'Program → Batch'}
        description="Each batch's latest exam with marks: coverage, average, pass rate and score bands. Open a batch for its campuses."
        aside={
          <ExportButtons
            name={`university-exams-${scope}`}
            sheet="University exams"
            columns={columns}
            rows={rows}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[60rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Program, Batch and Campus</th>
              <th className={head}>Students</th>
              <th className="px-2 py-1.5 font-semibold">Latest Exam</th>
              <th className={head} title="Sat the exam, of those enrolled">
                Coverage
              </th>
              <th className={head}>Average</th>
              <th className={head} title="40%+">
                Pass
              </th>
              <th className="px-2 py-1.5 font-semibold">
                Score Bands{' '}
                <span className="font-normal">
                  {BAND_LABELS.map((label, index) => (
                    <span key={label} className="ml-1 inline-flex items-center gap-0.5">
                      <span
                        className="inline-block size-2 rounded-full"
                        style={{ background: BAND_COLORS[index] }}
                      />
                      {label}
                    </span>
                  ))}
                </span>
              </th>
              <th className={head} title="80–100: the COE / TCS NQT pool">
                80–100
              </th>
              <th className={head} title="Marks that should be in by now">
                Missing
              </th>
            </tr>
          </thead>
          <tbody className="cascade">
            {programs.map(({ program, rows: list, batches }) => {
              const open = programFold.isOpen(program);
              return (
                <Fragment key={program}>
                  <tr
                    onClick={() => programFold.toggle(program)}
                    className="cursor-pointer border-b border-slate-200 bg-slate-50 font-semibold hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                  >
                    <td className="py-2 pr-2 pl-1">
                      <span className="flex items-center gap-1.5 font-bold">
                        <Chevron open={open} />
                        {program}
                        <span className="text-xs font-normal text-slate-500">
                          · {batches.length} batches
                        </span>
                      </span>
                    </td>
                    <Cells rows={list} missing={missingOf(list)} />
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
                                <span className="font-semibold">{entry.year} Batch</span>
                                <span className="text-xs text-slate-500">
                                  {yearLabel(program, entry.year)} · Sem{' '}
                                  {currentSemester(entry.year)}
                                </span>
                                {placement && <PlacementBadge />}
                              </span>
                            </td>
                            <Cells rows={entry.rows} missing={missingOf(entry.rows)} />
                          </tr>
                          {expanded &&
                            [...entry.rows]
                              .sort((a, b) => b.students - a.students)
                              .map((row) => (
                                <tr key={row.key} className="border-b border-slate-100 text-[13px]">
                                  <td className="py-1.5 pr-2 pl-14">
                                    <button
                                      type="button"
                                      onClick={() => onPick({ campus: row.campus_id })}
                                      className="hover:text-brand-700 text-left text-slate-700 hover:underline dark:text-slate-200"
                                    >
                                      {row.campus}
                                    </button>
                                  </td>
                                  <Cells rows={[row]} missing={missingOf([row])} />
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
    </section>
  );
}

// --- Score bands, semester by semester, for one batch ------------------------------------------------

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

function BandsBySemester({ programs, from }: { programs: ProgramGroup[]; from: string }) {
  const batches = programs.flatMap((entry) =>
    entry.batches.map((batch) => ({ program: entry.program, ...batch }))
  );
  // Placement-year batches first.
  const ordered = [...batches].sort(
    (a, b) =>
      Number(stageOf(b.program, b.year) === 'placement') -
        Number(stageOf(a.program, a.year) === 'placement') ||
      compareProgram(a.program, b.program) ||
      b.year - a.year
  );
  const [picked, setPicked] = useState<string>();
  const current =
    ordered.find((entry) => `${entry.program}|${entry.year}` === picked) ?? ordered[0];
  if (!current) return null;
  const sems = semestersOf(current.program);
  const cells = Array.from({ length: sems }, (_, i) => i + 1).flatMap((semester) =>
    (['Mid', 'End'] as const).map((kind) => {
      const groups = current.rows.flatMap((row) =>
        row.groups.filter((group) => group.semester === semester && group.kind === kind)
      );
      const state = expected(current.program, current.year, semester, kind, from);
      return { semester, kind, state, groups, total: groups.length ? addGroups(groups) : null };
    })
  );
  const stateCell = (state: string) =>
    state === 'required' ? (
      <span className="font-semibold text-red-600">Not available</span>
    ) : state === 'running' ? (
      <span className="text-amber-600">In progress</span>
    ) : state === 'before' ? (
      <span className="text-slate-400" title={`Before ${from}: not synced`}>
        Before Jan 2026
      </span>
    ) : (
      <span className="text-slate-300">Upcoming</span>
    );
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={BarChart3}
        title="Score Bands by Semester"
        description="How many students fall in each score band, Mid and End of every semester. The 80–100 band is the COE / TCS NQT shortlist."
        aside={
          <select
            aria-label="Batch"
            value={`${current.program}|${current.year}`}
            onChange={(event) => setPicked(event.target.value)}
            className="bg-surface rounded-full border border-slate-300 px-3 py-1.5 text-sm"
          >
            {ordered.map((entry) => (
              <option
                key={`${entry.program}|${entry.year}`}
                value={`${entry.program}|${entry.year}`}
              >
                {cohortLabel(entry.program, entry.year)}
                {stageOf(entry.program, entry.year) === 'placement' ? ' · Placement Year' : ''}
              </option>
            ))}
          </select>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-xs">
          <thead>
            <tr className="text-slate-500">
              <th rowSpan={2} className="py-1.5 pr-2 text-left font-semibold">
                Score Band
              </th>
              {Array.from({ length: sems }, (_, i) => (
                <th
                  key={i}
                  colSpan={2}
                  className="border-l-2 border-slate-100 px-1 py-1 text-center font-semibold"
                >
                  Sem {ROMAN[i]}
                </th>
              ))}
            </tr>
            <tr className="border-b border-slate-200 text-slate-500">
              {cells.map((cell, index) => (
                <th
                  key={index}
                  className={cn(
                    'px-1 py-1 text-center font-medium',
                    index % 2 === 0 && 'border-l-2 border-slate-100'
                  )}
                >
                  {cell.kind}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="cascade">
            {[3, 2, 1, 0].map((band) => (
              <tr key={band} className="border-b border-slate-100">
                <td className="py-1.5 pr-2 whitespace-nowrap">
                  <span
                    className="rounded-md px-2 py-0.5 font-bold text-white"
                    style={{ background: BAND_COLORS[band] }}
                  >
                    {BAND_LABELS[band]}
                  </span>
                  {band === 3 && (
                    <span className="ml-1 font-semibold text-emerald-700">→ COE / TCS NQT</span>
                  )}
                </td>
                {cells.map((cell, index) => (
                  <td
                    key={index}
                    className={cn(
                      'px-1 py-1.5 text-center tabular-nums',
                      index % 2 === 0 && 'border-l-2 border-slate-100'
                    )}
                  >
                    {cell.total && cell.total.marked ? (
                      <>
                        <b style={{ color: BAND_COLORS[band] }}>{cell.total.bands[band]}</b>
                        <span className="block text-[10px] text-slate-400">
                          {Math.round((cell.total.bands[band] / cell.total.marked) * 100)}%
                        </span>
                      </>
                    ) : band === 3 ? (
                      cell.total ? (
                        <span className="text-slate-500" title="Graded in letters, no marks">
                          Letter grades
                        </span>
                      ) : (
                        stateCell(cell.state)
                      )
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold dark:bg-slate-800/40">
              <td className="py-1.5 pr-2">Average</td>
              {cells.map((cell, index) => (
                <td
                  key={index}
                  className={cn(
                    'px-1 py-1.5 text-center tabular-nums',
                    index % 2 === 0 && 'border-l-2 border-slate-100',
                    tone(cell.total?.avg ?? null)
                  )}
                >
                  {cell.total?.avg != null ? pctText(cell.total.avg) : ''}
                </td>
              ))}
            </tr>
            <tr className="text-slate-500">
              <td className="py-1.5 pr-2">Sat</td>
              {cells.map((cell, index) => (
                <td
                  key={index}
                  className={cn(
                    'px-1 py-1.5 text-center tabular-nums',
                    index % 2 === 0 && 'border-l-2 border-slate-100'
                  )}
                >
                  {cell.total ? cell.total.appeared.toLocaleString('en-IN') : ''}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        <Award className="mr-1 inline size-3.5 text-emerald-600" aria-hidden />
        {cohortLabel(current.program, current.year)}: {yearLabel(current.program, current.year)},
        semester {currentSemester(current.year)} now. &ldquo;Not available&rdquo; = should be in by
        now but the LMS has no marks; &ldquo;Before Jan 2026&rdquo; = held before Vertex&rsquo;s
        exam sync starts.
      </p>
    </section>
  );
}

// --- Marks that should be in ---------------------------------------------------------------------

function MissingMarks({
  missing,
  allCampuses,
}: {
  missing: { row: BatchRow; semester: number; kind: 'Mid' | 'End' }[];
  allCampuses: boolean;
}) {
  const [all, setAll] = useState(false);
  if (!missing.length) {
    return (
      <section className={cn(panel, 'p-5')}>
        <Title icon={GraduationCap} title="Missing Marks" />
        <p className="text-sm text-emerald-700">
          Every exam that should be in by now has marks in the LMS.
        </p>
      </section>
    );
  }
  const shown = all ? missing : missing.slice(0, 24);
  return (
    <section className={cn(panel, 'p-5')}>
      <Title
        icon={AlertTriangle}
        title={`Missing Marks (${missing.length})`}
        description="Exams that should be in by now but have no marks in the LMS. Ask the campus exam cell to upload them."
      />
      <div className="flex flex-wrap gap-2">
        {shown.map(({ row, semester, kind }) => (
          <span
            key={`${row.key}|${semester}|${kind}`}
            className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 dark:bg-red-900/30 dark:text-red-200"
          >
            {allCampuses ? `${row.campus} · ` : ''}
            {cohortLabel(row.program, row.year)} · Sem {semester} {kind}
          </span>
        ))}
      </div>
      {missing.length > 24 && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="text-brand-700 mt-2 text-xs font-semibold hover:underline"
        >
          {all ? 'Show Fewer' : `Show All ${missing.length}`}
        </button>
      )}
    </section>
  );
}
