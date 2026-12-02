// Coding across campuses (Students page): problems solved on every platform, GitHub
// contributions, projects, live deployments and commits, as totals and campus by campus (or
// batch by batch once a campus is chosen). Problems and contributions come from the numbers the
// page already loaded; GitHub projects from the nightly sync (api/timeline.ts?part=projects).
// Each total opens into programs, batches and campuses (CodingBreakdown).

import { useMemo, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  Code2,
  FolderGit2,
  GitCommitHorizontal,
  GitBranch,
  Rocket,
  Trophy,
  Users,
} from 'lucide-react';

import { ExportButtons } from '@/components/common/ExportButtons';
import { Collapse } from '@/components/motion';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { PLATFORMS, SOLVING_PLATFORM_IDS } from '@/lib/coding-profiles/platforms';
import type { PlatformId } from '@/lib/coding-profiles/types';
import type { ExportColumn } from '@/lib/exportTable';
import {
  addProjects,
  addStudent,
  codingTree,
  emptyGroup,
  type CodingGroup,
  type CodingNode,
} from '@/lib/students/codingGroups';
import { useProjects } from '@/lib/timeline';
import { cn } from '@/lib/utils';

import { CodingBreakdown, type CodingMetric, type CodingMetricId } from './CodingBreakdown';
import type { StudentRow } from './StudentsTable';

const fmt = (value: number | null) => (value == null ? '—' : value.toLocaleString('en-IN'));
const color = (platform: PlatformId) => PLATFORMS.find((item) => item.id === platform)?.color;

export function CodingSummary({
  rows,
  filters,
  onPick,
  onStudents,
  zones,
}: {
  /** The practice zones strip, shown under the totals. */
  zones?: ReactNode;
  rows: StudentRow[];
  filters: { campus?: string; course?: string; batch?: string };
  /** A campus (or, for one campus, a batch) clicked in the table. */
  onPick: (key: string) => void;
  /** "See Students" on a program, batch or campus in an opened total. */
  onStudents: (filters: CodingNode['filters']) => void;
}) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  // The campus (or batch) table is closed at first, so the student list is near the top.
  const [table, setTable] = useState(false);
  // The total opened up program by program; kept while its panel closes.
  const [metric, setMetric] = useState<CodingMetricId | null>(null);
  const [expanded, setExpanded] = useState(false);
  const projects = useProjects(filters);
  const byCampus = !filters.campus;
  const noun = byCampus ? 'Campus' : 'Batch';

  const { total, groups } = useMemo(() => {
    const map = new Map<string, CodingGroup>();
    const total = emptyGroup('All');
    for (const row of rows) {
      const key = byCampus ? row.student.campus : row.student.batch;
      if (!map.has(key)) map.set(key, emptyGroup(key));
      addStudent(map.get(key)!, row);
      addStudent(total, row);
    }
    // GitHub projects, from the nightly sync.
    if (projects.data?.recording) {
      for (const group of [...map.values(), total]) {
        group.repos = group.live = group.commits = group.builders = 0;
      }
      // Only the campuses, programs and batches on screen, whatever the filters.
      const cohort = (campus: string, course: string, batch: string) =>
        `${campus}|${course}|${batch}`;
      const onScreen = new Set(
        rows.map(({ student }) => cohort(student.campus, student.course, student.batch))
      );
      for (const item of projects.data.groups) {
        if (!onScreen.has(cohort(item.campus, item.course, item.batch))) continue;
        const key = byCampus ? item.campus : item.batch;
        for (const group of [map.get(key), total]) {
          if (group) addProjects(group, item);
        }
      }
    }
    return {
      total,
      groups: [...map.values()].sort((a, b) => b.solved - a.solved || a.key.localeCompare(b.key)),
    };
  }, [rows, projects.data, byCampus]);

  const tree = useMemo(
    () => (metric ? codingTree(rows, projects.data) : []),
    [metric, rows, projects.data]
  );

  const recording = Boolean(projects.data?.recording);
  const platforms = SOLVING_PLATFORM_IDS.filter((platform) => total.byPlatform[platform]);
  const tiles: (CodingMetric & { value: string; note?: string })[] = [
    {
      id: 'solved',
      icon: Code2,
      label: 'Problems Solved',
      value: fmt(total.solved),
      note: `${fmt(total.solvers)} students · ${total.students ? Math.round(total.solved / total.students) : 0} per student`,
    },
    {
      id: 'linked',
      icon: Users,
      label: 'With a Profile',
      value: fmt(total.linked),
      note: `${total.students ? Math.round((100 * total.linked) / total.students) : 0}% of ${fmt(total.students)}`,
    },
    {
      id: 'contributions',
      icon: GitBranch,
      label: 'GitHub Contributions',
      value: fmt(total.contributions),
      note: 'in the last year',
    },
    {
      id: 'repos',
      icon: FolderGit2,
      label: 'Projects on GitHub',
      value: fmt(total.repos),
      note: recording ? `${fmt(total.builders)} students building` : 'after the nightly sync',
    },
    {
      id: 'live',
      icon: Rocket,
      label: 'Projects Live',
      value: fmt(total.live),
      note: recording ? 'deployed or with a live link' : 'after the nightly sync',
    },
    {
      id: 'commits',
      icon: GitCommitHorizontal,
      label: 'Commits',
      value: fmt(total.commits),
      note: recording ? 'in the last 30 days' : 'after the nightly sync',
    },
  ];

  const opened = tiles.find((tile) => tile.id === metric);

  const columns: ExportColumn<CodingGroup>[] = [
    { header: noun, value: (group) => group.key },
    { header: 'Students', value: (group) => group.students },
    { header: 'Linked', value: (group) => group.linked },
    { header: 'Problems solved', value: (group) => group.solved },
    {
      header: 'Per student',
      value: (group) => (group.students ? Math.round(group.solved / group.students) : 0),
    },
    ...SOLVING_PLATFORM_IDS.map((platform) => ({
      header: PLATFORMS.find((item) => item.id === platform)?.name ?? platform,
      value: (group: CodingGroup) => group.byPlatform[platform] ?? 0,
    })),
    { header: 'GitHub contributions', value: (group) => group.contributions },
    { header: 'Projects', value: (group) => group.repos },
    { header: 'Live', value: (group) => group.live },
    { header: 'Commits (30 days)', value: (group) => group.commits },
  ];

  return (
    <section className="shadow-card bg-surface rounded-2xl border border-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-0">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex items-start gap-2 text-left"
        >
          <Trophy className="mt-0.5 size-5 shrink-0 text-amber-500" aria-hidden />
          <span>
            <span className="flex items-center gap-1.5 text-lg font-bold">
              Coding Across {byCampus ? 'Campuses' : 'Batches'}
              <ChevronDown
                className={cn('size-4 text-slate-400 transition', !open && '-rotate-90')}
                aria-hidden
              />
            </span>
            <span className="block text-sm text-slate-500">
              Problems solved, practice zones, GitHub work and live projects
              {byCampus ? ', campus by campus.' : `, batch by batch at ${filters.campus}.`}
            </span>
          </span>
        </button>
        {open && (
          <ExportButtons
            name={`coding-across-${byCampus ? 'campuses' : 'batches'}`}
            sheet="Coding"
            title={`Coding Across ${byCampus ? 'Campuses' : 'Batches'}`}
            columns={columns}
            rows={[...groups, total]}
          />
        )}
      </div>

      {open && (
        <div className="space-y-3 p-5 pt-4">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
            {tiles.map(({ id, icon: Icon, label, value, note }) => {
              const on = expanded && metric === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-expanded={on}
                  title={on ? 'Close the breakdown' : `${label} by program, batch and campus`}
                  onClick={() => {
                    setMetric(id);
                    setExpanded(!on);
                  }}
                  className={cn(
                    'group rounded-xl border px-3 py-2.5 text-left transition-colors',
                    on
                      ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-900/20'
                      : 'hover:border-brand-300 border-slate-200'
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Icon
                      className="text-brand-600 dark:text-brand-300 size-3.5 shrink-0"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <ChevronDown
                      className={cn(
                        'group-hover:text-brand-700 size-3.5 shrink-0 text-slate-400 transition',
                        on && 'text-brand-700 rotate-180'
                      )}
                      aria-hidden
                    />
                  </span>
                  <span className="mt-0.5 block text-xl font-bold tabular-nums">{value}</span>
                  {note && (
                    <span className="block truncate text-[11px] text-slate-500">{note}</span>
                  )}
                </button>
              );
            })}
          </div>

          {opened && (
            <Collapse open={expanded} className={cn(!expanded && '-mt-3')}>
              <CodingBreakdown
                metric={opened}
                tree={tree}
                total={total}
                onStudents={onStudents}
                onClose={() => setExpanded(false)}
              />
            </Collapse>
          )}

          {zones}

          {total.solved > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <p className="text-xs font-semibold text-slate-500">Solved on</p>
              <div className="flex h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-slate-100">
                {platforms.map((platform) => (
                  <span
                    key={platform}
                    title={`${PLATFORMS.find((item) => item.id === platform)?.name}: ${fmt(total.byPlatform[platform] ?? 0)}`}
                    style={{ flex: total.byPlatform[platform], background: color(platform) }}
                  />
                ))}
              </div>
              <p className="flex w-full flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 lg:w-auto">
                {platforms.map((platform) => (
                  <span key={platform} className="inline-flex items-center gap-1.5">
                    <PlatformLogo platform={platform} className="size-3.5" />
                    {PLATFORMS.find((item) => item.id === platform)?.name}{' '}
                    <b className="tabular-nums">{fmt(total.byPlatform[platform] ?? 0)}</b>
                    <span className="text-slate-400">
                      {Math.round((100 * (total.byPlatform[platform] ?? 0)) / total.solved)}%
                    </span>
                  </span>
                ))}
              </p>
            </div>
          )}

          {groups.length > 1 && (
            <button
              type="button"
              onClick={() => setTable((value) => !value)}
              aria-expanded={table}
              className="hover:border-brand-300 hover:text-brand-700 flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700"
            >
              <span>
                {byCampus ? 'Campus-wise' : 'Batch-wise'} Breakdown
                <span className="ml-1.5 font-normal text-slate-500">
                  {groups.length} {byCampus ? 'campuses' : 'batches'} · problems, platforms, GitHub
                  and projects
                </span>
              </span>
              <ChevronDown
                className={cn('size-4 text-slate-400 transition', table && 'rotate-180')}
                aria-hidden
              />
            </button>
          )}

          {table && groups.length > 1 && (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-y border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                    <th className="px-5 py-2 font-semibold">{noun}</th>
                    <th className="px-3 py-2 text-right font-semibold">Students</th>
                    <th className="px-3 py-2 text-right font-semibold">Linked</th>
                    <th className="px-3 py-2 text-right font-semibold">Problems Solved</th>
                    <th className="px-3 py-2 font-semibold">By Platform</th>
                    <th className="px-3 py-2 text-right font-semibold">GitHub Contrib.</th>
                    <th className="px-3 py-2 text-right font-semibold">Projects</th>
                    <th className="px-3 py-2 text-right font-semibold">Live</th>
                    <th className="px-5 py-2 text-right font-semibold">Commits (30d)</th>
                  </tr>
                </thead>
                <tbody className="cascade">
                  {(all ? groups : groups.slice(0, 10)).map((group, index) => (
                    <tr
                      key={group.key}
                      onClick={() => onPick(group.key)}
                      className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-slate-50"
                    >
                      <td className="px-5 py-2.5">
                        <span className="mr-2 text-slate-400 tabular-nums">{index + 1}</span>
                        <span className="font-semibold text-slate-900">
                          {byCampus ? group.key : `Batch ${group.key}`}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(group.students)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {fmt(group.linked)}
                        <span className="ml-1 text-xs text-slate-400">
                          {group.students ? Math.round((100 * group.linked) / group.students) : 0}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <b>{fmt(group.solved)}</b>
                        <span className="ml-1 text-xs text-slate-400">
                          {group.students ? Math.round(group.solved / group.students) : 0}/student
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div
                          className="flex h-2 w-36 overflow-hidden rounded-full bg-slate-100"
                          title={platforms
                            .map(
                              (platform) =>
                                `${PLATFORMS.find((item) => item.id === platform)?.name}: ${fmt(group.byPlatform[platform] ?? 0)}`
                            )
                            .join('\n')}
                        >
                          {platforms.map((platform) =>
                            group.byPlatform[platform] ? (
                              <span
                                key={platform}
                                style={{
                                  flex: group.byPlatform[platform],
                                  background: color(platform),
                                }}
                              />
                            ) : null
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {fmt(group.contributions)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(group.repos)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {group.live ? (
                          <b className="text-violet-700">{fmt(group.live)}</b>
                        ) : (
                          fmt(group.live)
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmt(group.commits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {table && groups.length > 10 && (
            <button
              type="button"
              onClick={() => setAll((value) => !value)}
              className="text-brand-700 text-sm font-semibold hover:underline"
            >
              {all ? 'Show Top 10' : `Show All ${groups.length}`}
            </button>
          )}
          {table && !recording && (
            <p className="text-xs text-slate-500">
              Projects, live deployments and commits are read from GitHub every night and fill in
              after the next nightly sync.
            </p>
          )}
        </div>
      )}
      {!open && zones && <div className="px-5 pt-3 pb-5">{zones}</div>}
    </section>
  );
}
