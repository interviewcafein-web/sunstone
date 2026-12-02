// Coding numbers added up for a group of students (Students page, "Coding Across Campuses"), and
// the same numbers layer by layer: program, then batch, then campus.

import { SOLVING_PLATFORM_IDS } from '@/lib/coding-profiles/platforms';
import type { PlatformId } from '@/lib/coding-profiles/types';
import { cohortYears, compareProgram } from '@/lib/cohorts';
import { yearLabel } from '@/lib/programs';

import type { StudentRow } from '@/components/students/StudentsTable';
import type { ProjectsResponse } from './timeline';

export interface CodingGroup {
  key: string;
  students: number;
  /** Students with a usable username on at least one platform. */
  linked: number;
  solved: number;
  /** Students who have solved at least one problem. */
  solvers: number;
  byPlatform: Partial<Record<PlatformId, number>>;
  contributions: number;
  /** From the nightly sync; null until it has recorded anything. */
  repos: number | null;
  live: number | null;
  commits: number | null;
  builders: number | null;
}

export const emptyGroup = (key: string, recording = false): CodingGroup => ({
  key,
  students: 0,
  linked: 0,
  solved: 0,
  solvers: 0,
  byPlatform: {},
  contributions: 0,
  repos: recording ? 0 : null,
  live: recording ? 0 : null,
  commits: recording ? 0 : null,
  builders: recording ? 0 : null,
});

export function addStudent(group: CodingGroup, row: StudentRow) {
  group.students += 1;
  let linked = false;
  for (const platform of SOLVING_PLATFORM_IDS) {
    const cell = row.cells[platform];
    if (cell.kind === 'ok' || cell.kind === 'loading' || cell.kind === 'not_found') linked = true;
    if (cell.kind === 'ok') {
      group.byPlatform[platform] = (group.byPlatform[platform] ?? 0) + cell.summary.value;
    }
  }
  const github = row.cells.github;
  if (github.kind === 'ok') {
    linked = true;
    group.contributions += github.summary.value;
  }
  if (linked) group.linked += 1;
  group.solved += row.total;
  if (row.total > 0) group.solvers += 1;
}

export function addProjects(group: CodingGroup, item: ProjectsResponse['groups'][number]) {
  group.repos = (group.repos ?? 0) + item.repos;
  group.live = (group.live ?? 0) + item.live;
  group.commits = (group.commits ?? 0) + item.commits;
  group.builders = (group.builders ?? 0) + item.builders;
}

export interface CodingNode {
  /** Unique in the tree, e.g. "B.Tech|2025|North Campus". */
  id: string;
  level: 'program' | 'batch' | 'campus';
  label: string;
  /** The year of study, for a batch. */
  note?: string;
  filters: { course: string; batch?: string; campus?: string };
  group: CodingGroup;
  children: CodingNode[];
}

/**
 * Programs (B.Tech, BE, BCA, MCA), each with its batches (newest first), each with its campuses
 * (most students first). The campus layer is left out when there is only one campus.
 */
export function codingTree(rows: StudentRow[], projects?: ProjectsResponse): CodingNode[] {
  const recording = Boolean(projects?.recording);
  const withCampus = new Set(rows.map((row) => row.student.campus)).size > 1;
  const nodes = new Map<string, CodingNode>();
  const roots: CodingNode[] = [];

  const path = (course: string, batch: string, campus: string, create: boolean) => {
    const steps: Omit<CodingNode, 'group' | 'children'>[] = [
      { id: course, level: 'program', label: course, filters: { course } },
      {
        id: `${course}|${batch}`,
        level: 'batch',
        label: Number(batch) ? cohortYears(course, batch) : 'Batch Not Specified',
        note: Number(batch) ? yearLabel(course, Number(batch)) : undefined,
        filters: { course, batch },
      },
    ];
    if (withCampus) {
      steps.push({
        id: `${course}|${batch}|${campus}`,
        level: 'campus',
        label: campus,
        filters: { course, batch, campus },
      });
    }
    const found: CodingNode[] = [];
    for (const step of steps) {
      let node = nodes.get(step.id);
      if (!node) {
        if (!create) return [];
        node = { ...step, group: emptyGroup(step.label, recording), children: [] };
        nodes.set(step.id, node);
        (found.at(-1)?.children ?? roots).push(node);
      }
      found.push(node);
    }
    return found;
  };

  for (const row of rows) {
    const { course, batch, campus } = row.student;
    for (const node of path(course, batch, campus, true)) addStudent(node.group, row);
  }
  if (recording) {
    for (const item of projects!.groups) {
      for (const node of path(item.course, item.batch, item.campus, false)) {
        addProjects(node.group, item);
      }
    }
  }

  roots.sort((a, b) => compareProgram(a.label, b.label));
  for (const program of roots) {
    program.children.sort((a, b) => b.filters.batch!.localeCompare(a.filters.batch!));
    for (const batch of program.children) {
      batch.children.sort(
        (a, b) => b.group.students - a.group.students || a.label.localeCompare(b.label)
      );
    }
  }
  return roots;
}
