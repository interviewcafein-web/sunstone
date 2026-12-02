// One of the coding totals opened up (Students page): the number program by program, each program
// opening into its batches and each batch into its campuses, with a link to those students.

import { useState } from 'react';
import { ChevronRight, ListFilter, X, type LucideIcon } from 'lucide-react';

import { ExportButtons } from '@/components/common/ExportButtons';
import { cohortYears } from '@/lib/cohorts';
import type { ExportColumn } from '@/lib/exportTable';
import type { CodingGroup, CodingNode } from '@/lib/students/codingGroups';
import { cn } from '@/lib/utils';

export type CodingMetricId = 'solved' | 'linked' | 'contributions' | 'repos' | 'live' | 'commits';

export interface CodingMetric {
  id: CodingMetricId;
  icon: LucideIcon;
  label: string;
}

const fmt = (value: number | null) => (value == null ? '—' : value.toLocaleString('en-IN'));
const pct = (part: number | null, whole: number | null) =>
  part == null || !whole ? 0 : Math.round((100 * part) / whole);
const each = (value: number | null, students: number) => {
  if (value == null || !students) return '—';
  const average = value / students;
  return average >= 10 ? String(Math.round(average)) : String(Math.round(average * 10) / 10);
};

/** The students behind a number, where that is known. */
const PEOPLE: Partial<
  Record<CodingMetricId, { label: string; of: (group: CodingGroup) => number | null }>
> = {
  solved: { label: 'Students Solving', of: (group) => group.solvers },
  repos: { label: 'Students Building', of: (group) => group.builders },
};

const flatten = (nodes: CodingNode[]): CodingNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)]);

export function CodingBreakdown({
  metric,
  tree,
  total,
  onStudents,
  onClose,
}: {
  metric: CodingMetric;
  tree: CodingNode[];
  total: CodingGroup;
  /** Shows these students in the list below. */
  onStudents: (filters: CodingNode['filters']) => void;
  onClose: () => void;
}) {
  // Rows the viewer opened or closed; a layer with a single row starts open.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (node: CodingNode, siblings: number) => toggled[node.id] ?? siblings === 1;
  const people = PEOPLE[metric.id];
  const coverage = metric.id === 'linked';
  const Icon = metric.icon;

  const parents = flatten(tree).filter((node) => node.children.length);
  const allOpen = parents.every((node) => toggled[node.id]);
  const deepest = tree[0]?.children[0]?.children.length ? 'campus' : 'batch';

  const visible: { node: CodingNode; parent: CodingGroup; siblings: number }[] = [];
  const walk = (nodes: CodingNode[], parent: CodingGroup) => {
    for (const node of nodes) {
      visible.push({ node, parent, siblings: nodes.length });
      if (isOpen(node, nodes.length)) walk(node.children, node.group);
    }
  };
  walk(tree, total);

  const columns: ExportColumn<CodingNode>[] = [
    { header: 'Program', value: (node) => node.filters.course },
    {
      header: 'Batch',
      value: (node) =>
        node.filters.batch ? cohortYears(node.filters.course, node.filters.batch) : 'All',
    },
    ...(deepest === 'campus'
      ? [{ header: 'Campus', value: (node: CodingNode) => node.filters.campus ?? 'All' }]
      : []),
    { header: 'Students', value: (node) => node.group.students },
    { header: 'With a profile', value: (node) => node.group.linked },
    { header: 'Students solving', value: (node) => node.group.solvers },
    { header: 'Problems solved', value: (node) => node.group.solved },
    { header: 'GitHub contributions', value: (node) => node.group.contributions },
    { header: 'Students building', value: (node) => node.group.builders },
    { header: 'Projects', value: (node) => node.group.repos },
    { header: 'Live', value: (node) => node.group.live },
    { header: 'Commits (30 days)', value: (node) => node.group.commits },
  ];

  const numbers = (group: CodingGroup, parent: CodingGroup, strong = false) => {
    const value = group[metric.id];
    const share = coverage ? pct(value, group.students) : pct(value, parent[metric.id]);
    return (
      <>
        <td className="px-3 py-2.5 text-right font-bold tabular-nums">{fmt(value)}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">{fmt(group.students)}</td>
        {people && (
          <td className="px-3 py-2.5 text-right tabular-nums">
            {fmt(people.of(group))}
            <span className="ml-1 text-xs text-slate-500">
              {pct(people.of(group), group.students)}%
            </span>
          </td>
        )}
        {!coverage && (
          <td className="px-3 py-2.5 text-right tabular-nums">{each(value, group.students)}</td>
        )}
        <td className="px-3 py-2.5">
          <span className="flex items-center gap-2">
            <span className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <span
                className={cn(
                  'block h-full rounded-full transition-[width] duration-500',
                  strong ? 'bg-brand-700' : 'bg-brand-500'
                )}
                style={{ width: `${share}%` }}
              />
            </span>
            <span className="w-9 text-right text-xs text-slate-500 tabular-nums">{share}%</span>
          </span>
        </td>
      </>
    );
  };

  return (
    <div className="border-brand-200 dark:border-brand-800 overflow-hidden rounded-xl border">
      <div className="bg-brand-50/60 dark:bg-brand-900/20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Icon className="text-brand-700 dark:text-brand-300 size-4" aria-hidden />
            {metric.label} by Program
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Open a program for its batches
            {deepest === 'campus' ? ', and a batch for its campuses.' : '.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setToggled(Object.fromEntries(parents.map((node) => [node.id, !allOpen])))
            }
            className="text-brand-700 dark:text-brand-300 px-1 text-xs font-semibold hover:underline"
          >
            {allOpen ? 'Collapse All' : 'Expand All'}
          </button>
          <ExportButtons
            name="coding-by-program"
            sheet="By Program"
            title="Coding by Program, Batch and Campus"
            columns={columns}
            rows={flatten(tree)}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close breakdown"
            className="rounded-full p-1 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      {/* relative: keeps the hidden column heading inside, so a phone's page never scrolls sideways. */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-y border-slate-200 text-left text-xs text-slate-500">
              <th className="px-4 py-2 font-semibold">
                Program / Batch{deepest === 'campus' && ' / Campus'}
              </th>
              <th className="px-3 py-2 text-right font-semibold">{metric.label}</th>
              <th className="px-3 py-2 text-right font-semibold">Students</th>
              {people && <th className="px-3 py-2 text-right font-semibold">{people.label}</th>}
              {!coverage && <th className="px-3 py-2 text-right font-semibold">Per Student</th>}
              <th
                className="px-3 py-2 font-semibold"
                title={
                  coverage
                    ? 'Students with a profile, out of the students in the row'
                    : 'Out of the level above: a batch out of its program, a campus out of its batch'
                }
              >
                {coverage ? '% of Students' : 'Share of Level Above'}
              </th>
              <th className="px-4 py-2">
                <span className="sr-only">Students</span>
              </th>
            </tr>
          </thead>
          <tbody className="cascade">
            {visible.map(({ node, parent, siblings }) => {
              const open = isOpen(node, siblings);
              const expands = node.children.length > 0;
              const toggle = () => setToggled((state) => ({ ...state, [node.id]: !open }));
              const name = (
                <>
                  <span
                    className={cn(
                      node.level === 'program' && 'text-[15px] font-bold',
                      node.level === 'batch' && 'font-semibold whitespace-nowrap',
                      node.level === 'campus' && 'w-32 sm:w-auto'
                    )}
                  >
                    {node.label}
                  </span>
                  {node.note && (
                    <span className="rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium whitespace-nowrap text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {node.note.replace(/\b[a-z]/g, (letter, at: number) =>
                        at && node.note![at - 1] === ' ' ? letter.toUpperCase() : letter
                      )}
                    </span>
                  )}
                </>
              );
              return (
                <tr
                  key={node.id}
                  onClick={expands ? toggle : undefined}
                  className={cn(
                    'border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40',
                    expands && 'cursor-pointer',
                    node.level === 'campus' && 'bg-slate-50/60 dark:bg-slate-900/30'
                  )}
                >
                  <td
                    className={cn(
                      'py-2.5 pr-3',
                      { program: 'pl-4', batch: 'pl-8 sm:pl-10', campus: 'pl-14 sm:pl-[4.75rem]' }[
                        node.level
                      ]
                    )}
                  >
                    {expands ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggle();
                        }}
                        className="flex items-center gap-2 text-left"
                      >
                        <ChevronRight
                          className={cn(
                            'size-4 shrink-0 text-slate-400 transition-transform',
                            open && 'rotate-90'
                          )}
                          aria-hidden
                        />
                        {name}
                      </button>
                    ) : (
                      <span className="flex items-center gap-2">{name}</span>
                    )}
                  </td>
                  {numbers(node.group, parent, node.level === 'program')}
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onStudents(node.filters);
                      }}
                      title="Show these students in the list below"
                      className="text-brand-700 dark:text-brand-300 inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap hover:underline"
                    >
                      <ListFilter className="size-3.5" aria-hidden />
                      See Students
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {tree.length > 1 && (
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold dark:bg-slate-900/40">
                <td className="px-4 py-2.5">All Programs</td>
                {numbers(total, total, true)}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {total[metric.id] == null && (
        <p className="px-4 py-2 text-xs text-slate-500">
          This number is read from GitHub every night and fills in after the next nightly sync.
        </p>
      )}
    </div>
  );
}
