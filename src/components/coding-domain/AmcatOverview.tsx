// The actual AMCAT (the organisation-level exam, not the LMS mock tests) on the Campuses Overview,
// for every campus or inside one: each cycle's sitters, comms / aptitude / domain averages and
// employability, and campus by campus (or program by program) from cycle to cycle.
//
// Progress is each student's change in AMCAT score (the average of comms, aptitude and domain)
// from their first cycle to their latest, over students who sat two or more cycles; "moved up"
// counts students who became employable on the way.

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Award } from 'lucide-react';

import { CountUp } from '@/components/motion';
import { InlineLoader } from '@/components/common/PageLoader';
import {
  DEFAULT_PASS,
  cyclesWithData,
  employable,
  filterStudents,
  pct,
  useCodingDomain,
  type CodingStudent,
  type Cycle,
  type CycleScores,
} from '@/lib/codingDomain';
import { cohortLabel, compareProgram } from '@/lib/cohorts';
import { cn } from '@/lib/utils';

import { Card, Title, known } from './amcat-ui';
import { Chevron, groupBy } from './grouped';
import { Change, Spark } from './MockProgress';

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) =>
  values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;

/** A sitting's AMCAT score: the average of the skills it has. */
const scoreOf = (scores: CycleScores | undefined) => mean(known([scores?.c, scores?.a, scores?.d]));

interface CycleStat {
  cycle: Cycle;
  sat: number;
  /** Employable (comms and aptitude at the pass mark), % of those judged. */
  employable: number | null;
  c: number | null;
  a: number | null;
  d: number | null;
  score: number | null;
  /** Average score change from the cycle before, students who sat both. */
  change: number | null;
}

interface Summary {
  students: number;
  stats: CycleStat[];
  progress: number | null;
  compared: number;
  improved: number;
  dropped: number;
  /** Became employable / stopped being employable, first cycle to latest. */
  movedUp: number;
  movedDown: number;
}

function summarise(rows: CodingStudent[], cycles: Cycle[], pass: number): Summary {
  const stats = cycles.map((cycle, index): CycleStat => {
    const sitters = rows.filter((row) => row.amcat[cycle.key]);
    const judged = sitters
      .map((row) => employable(row.amcat[cycle.key], pass))
      .filter((value): value is boolean => value !== null);
    const before = cycles[index - 1];
    const pairs = before
      ? rows.flatMap((row) => {
          const now = scoreOf(row.amcat[cycle.key]);
          const then = scoreOf(row.amcat[before.key]);
          return now != null && then != null ? [now - then] : [];
        })
      : [];
    return {
      cycle,
      sat: sitters.length,
      employable: pct(judged.filter(Boolean).length, judged.length),
      c: mean(known(sitters.map((row) => row.amcat[cycle.key].c))),
      a: mean(known(sitters.map((row) => row.amcat[cycle.key].a))),
      d: mean(known(sitters.map((row) => row.amcat[cycle.key].d))),
      score: mean(known(sitters.map((row) => scoreOf(row.amcat[cycle.key])))),
      change: mean(pairs),
    };
  });
  let movedUp = 0;
  let movedDown = 0;
  const changes: number[] = [];
  for (const row of rows) {
    const sat = cycles.filter((cycle) => row.amcat[cycle.key]);
    if (sat.length < 2) continue;
    const first = row.amcat[sat[0].key];
    const last = row.amcat[sat[sat.length - 1].key];
    const a = scoreOf(first);
    const b = scoreOf(last);
    if (a != null && b != null) changes.push(b - a);
    const was = employable(first, pass);
    const now = employable(last, pass);
    if (was === false && now === true) movedUp++;
    if (was === true && now === false) movedDown++;
  }
  return {
    students: rows.filter((row) => cycles.some((cycle) => row.amcat[cycle.key])).length,
    stats,
    progress: mean(changes),
    compared: changes.length,
    improved: changes.filter((change) => change > 0).length,
    dropped: changes.filter((change) => change < 0).length,
    movedUp,
    movedDown,
  };
}

type Level = 'campus' | 'program' | 'batch';
const LEVEL_KEY: Record<Level, (row: CodingStudent) => string> = {
  campus: (row) => row.campus,
  program: (row) => row.program || 'Other',
  batch: (row) => cohortLabel(row.program, row.year) || 'No batch',
};

interface Group {
  key: string;
  label: string;
  level: number;
  campusId: number | null;
  summary: Summary;
  children: Group[];
}

function buildTree(
  rows: CodingStudent[],
  levels: Level[],
  cycles: Cycle[],
  pass: number,
  prefix = '',
  depth = 0
): Group[] {
  const [level, ...rest] = levels;
  if (!level) return [];
  return groupBy(rows, LEVEL_KEY[level])
    .map(([label, list]) => ({
      key: `${prefix}|${label}`,
      label,
      level: depth,
      campusId: level === 'campus' ? list[0].campusId : null,
      summary: summarise(list, cycles, pass),
      children: buildTree(list, rest, cycles, pass, `${prefix}|${label}`, depth + 1),
      first: list[0],
    }))
    .sort((a, b) =>
      level === 'campus'
        ? (b.summary.stats.at(-1)?.employable ?? -1) - (a.summary.stats.at(-1)?.employable ?? -1) ||
          a.label.localeCompare(b.label)
        : level === 'program'
          ? compareProgram(a.label, b.label)
          : (a.first.year ?? 0) - (b.first.year ?? 0)
    )
    .map(({ first: _first, ...group }) => group);
}

/** Employable % tinted: 60%+ good, 40–59% watch, under 40% low. */
const tint = (value: number | null) =>
  value == null
    ? undefined
    : `color-mix(in srgb, ${value >= 60 ? '#16a34a' : value >= 40 ? '#facc15' : '#f87171'} 26%, transparent)`;

function EmployCell({ stat }: { stat: CycleStat }) {
  return (
    <td className="px-1.5 py-1.5 text-center">
      {stat.sat ? (
        <>
          <span
            className="inline-block min-w-12 rounded-md px-1.5 py-0.5 font-semibold tabular-nums"
            style={{ background: tint(stat.employable) }}
            title="Employable: comms and aptitude at the pass mark"
          >
            {stat.employable == null ? '—' : `${stat.employable}%`}
          </span>
          <span className="block text-[10px] text-slate-500 tabular-nums">
            {stat.sat} sat · avg {stat.score ?? '—'}
          </span>
        </>
      ) : (
        <span className="text-slate-300">—</span>
      )}
    </td>
  );
}

const FIRST = 8;

export function AmcatOverview({
  campus,
  program,
  batch,
  onCampus,
  onOpen,
}: {
  campus?: number;
  program?: string;
  batch?: number;
  onCampus: (id: number) => void;
  /** Opens PRIME → AMCAT. */
  onOpen: () => void;
}) {
  const query = useCodingDomain(campus);
  const pass = DEFAULT_PASS;
  const students = useMemo(
    () => (query.data ? filterStudents(query.data.students, { program, batch }) : []),
    [query.data, program, batch]
  );
  const cycles = useMemo(
    () => (query.data ? cyclesWithData(students, query.data.cycles) : []),
    [query.data, students]
  );
  const [by, setBy] = useState<'campus' | 'program'>('campus');
  const levels = useMemo<Level[]>(
    () =>
      campus
        ? ['program', 'batch']
        : by === 'campus'
          ? ['campus', 'program', 'batch']
          : ['program', 'batch', 'campus'],
    [campus, by]
  );
  const overall = useMemo(() => summarise(students, cycles, pass), [students, cycles, pass]);
  const tree = useMemo(
    () =>
      buildTree(
        students.filter((row) => cycles.some((cycle) => row.amcat[cycle.key])),
        levels,
        cycles,
        pass
      ),
    [students, cycles, pass, levels]
  );
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [all, setAll] = useState(false);

  if (query.isLoading) return <InlineLoader label="Loading AMCAT" />;
  if (!cycles.length) return null;

  // One campus: its programs start open.
  const isOpen = (group: Group) =>
    (Boolean(campus) && group.level === 0) !== flipped.has(group.key);
  const toggle = (key: string) =>
    setFlipped((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const latest = overall.stats[overall.stats.length - 1];

  const row = (group: Group): ReactNode => {
    const open = isOpen(group);
    const top = group.level === 0;
    const leaf = !group.children.length;
    return (
      <Fragment key={group.key}>
        <tr
          onClick={leaf ? undefined : () => toggle(group.key)}
          className={cn(
            'border-b',
            !leaf && 'cursor-pointer',
            top
              ? 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800'
              : 'border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/30'
          )}
        >
          <td className="py-1.5 pr-2" style={{ paddingLeft: `${0.25 + group.level * 1.25}rem` }}>
            <span className="flex items-center gap-1.5">
              {leaf ? <span className="w-4" /> : <Chevron open={open} />}
              <span
                className={cn(top ? 'font-bold text-slate-900 dark:text-slate-50' : 'font-medium')}
              >
                {group.label}
              </span>
              {group.campusId != null && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCampus(group.campusId!);
                  }}
                  className="text-brand-700 rounded-full border border-slate-200 px-2 py-0.5 text-[10px] font-semibold hover:bg-white"
                >
                  Open
                </button>
              )}
            </span>
          </td>
          <td className="px-2 py-1.5 text-right tabular-nums">
            {group.summary.students.toLocaleString('en-IN')}
          </td>
          {group.summary.stats.map((stat) => (
            <EmployCell key={stat.cycle.key} stat={stat} />
          ))}
          <td className="px-2 py-1.5 text-right">
            <Change
              value={group.summary.progress}
              title={`${group.summary.improved} improved, ${group.summary.dropped} dropped, of ${group.summary.compared} who sat two cycles or more`}
            />
            {group.summary.compared > 0 && (
              <span className="block text-[10px] text-slate-500 tabular-nums">
                {group.summary.movedUp} became employable
              </span>
            )}
          </td>
          <td className="px-2 py-1.5">
            <Spark values={group.summary.stats.map((stat) => stat.employable)} />
          </td>
        </tr>
        {open && group.children.map(row)}
      </Fragment>
    );
  };

  const shown = all ? tree : tree.slice(0, FIRST);
  return (
    <Card>
      <Title
        icon={Award}
        title="AMCAT Progress"
        description={
          <>
            The actual AMCAT, cycle by cycle: who sat it, comms, aptitude and domain averages, and
            the share employable (comms and aptitude at {pass}+). Progress is each student&rsquo;s
            change in AMCAT score from their first cycle to their latest.
          </>
        }
        aside={
          <>
            {!campus && (
              <span className="flex rounded-full border border-slate-200 p-0.5 text-sm">
                {(['campus', 'program'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBy(id)}
                    className={cn(
                      'rounded-full px-3 py-1 font-semibold',
                      by === id ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    By {id === 'campus' ? 'Campus' : 'Program'}
                  </button>
                ))}
              </span>
            )}
            <button
              type="button"
              onClick={onOpen}
              className="text-brand-700 flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"
            >
              Open AMCAT <ArrowRight className="size-3.5" aria-hidden />
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {overall.stats.map((stat, index) => (
          <div
            key={stat.cycle.key}
            className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/40"
          >
            <p className="flex items-baseline justify-between gap-2 text-xs font-semibold text-slate-500">
              AMCAT {stat.cycle.label}
              <span className="font-normal tabular-nums">
                {stat.sat.toLocaleString('en-IN')} sat
              </span>
            </p>
            <p className="mt-0.5 flex items-baseline gap-1.5">
              <span
                className="rounded-md px-1.5 text-xl font-bold tabular-nums"
                style={{ background: tint(stat.employable) }}
              >
                {stat.employable == null ? (
                  '—'
                ) : (
                  <CountUp value={stat.employable} format={(n) => `${n}%`} />
                )}
              </span>
              <span className="text-[11px] text-slate-500">employable</span>
              {index > 0 &&
                stat.employable != null &&
                overall.stats[index - 1].employable != null && (
                  <Change value={stat.employable - overall.stats[index - 1].employable!} />
                )}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              Comms {stat.c ?? '—'} · Aptitude {stat.a ?? '—'} · Domain {stat.d ?? '—'}
            </p>
            {stat.change != null && (
              <p className="text-[11px] text-slate-500">
                Same students vs before: <Change value={stat.change} />
              </p>
            )}
          </div>
        ))}
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/40">
          <p className="text-xs font-semibold text-slate-500">Progress, First to Latest</p>
          <p className="mt-0.5 text-xl font-bold">
            <Change value={overall.progress} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {overall.compared.toLocaleString('en-IN')} sat two cycles or more ·{' '}
            {overall.improved.toLocaleString('en-IN')} up, {overall.dropped.toLocaleString('en-IN')}{' '}
            down
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            <b className="text-emerald-600">{overall.movedUp.toLocaleString('en-IN')}</b> became
            employable, <b className="text-red-600">{overall.movedDown.toLocaleString('en-IN')}</b>{' '}
            slipped
          </p>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="px-2 py-1.5 text-left font-semibold">
                {levels.map((level) => level[0].toUpperCase() + level.slice(1)).join(' → ')}
              </th>
              <th className="px-2 py-1.5 text-right font-semibold">Sat AMCAT</th>
              {cycles.map((cycle) => (
                <th key={cycle.key} className="px-1.5 py-1.5 text-center font-semibold">
                  {cycle.label}
                </th>
              ))}
              <th className="px-2 py-1.5 text-right font-semibold">Progress</th>
              <th className="px-2 py-1.5 text-left font-semibold">Employable Trend</th>
            </tr>
          </thead>
          <tbody className="cascade">{shown.map(row)}</tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          In each cycle: employable %, how many sat, and their average AMCAT score. Open a row for
          its{' '}
          {campus ? 'batches' : by === 'campus' ? 'programs and batches' : 'batches and campuses'}.
          {latest && ` Latest cycle: ${latest.cycle.label}.`}
        </span>
        {tree.length > FIRST && (
          <button
            type="button"
            onClick={() => setAll((value) => !value)}
            className="text-brand-700 text-xs font-semibold hover:underline"
          >
            {all ? 'Show Fewer' : `Show All ${tree.length}`}
          </button>
        )}
      </div>
    </Card>
  );
}
