// One standard way to compare campuses and batches, shared by the 360° page, the PDF reports and
// the weekly email, so a number means the same thing wherever it appears.
//
// - The same five fronts and thresholds everywhere (src/lib/insights.ts DIMENSIONS).
// - Four measures of a front: the average, the share doing well, the share at risk, and the
//   gap to a reference (all campuses, or the campus when comparing its batches).
// - Students with no data on a front are left out of that front, and coverage says how many
//   had data. A cell with under 60% coverage, or under 5 students with data, is flagged as a
//   weak comparison.
// - Like-for-like: batches are compared by program and admission year ("B.Tech 2024–28"), so
//   the same cohort can be lined up across campuses.

import { cohortLabel } from './cohorts';
import {
  DIMENSIONS,
  groupBy,
  type Dimension,
  type DimensionId,
  type GroupStats,
  type StudentInsight,
} from './insights';

export type Measure = 'avg' | 'good' | 'risk' | 'gap';

export const MEASURES: { id: Measure; label: string; hint: string }[] = [
  { id: 'avg', label: 'Average', hint: 'Mean score of students with data' },
  {
    id: 'good',
    label: '% Doing Well',
    hint: 'Share of students with data at or above the "doing well" mark',
  },
  { id: 'risk', label: '% At Risk', hint: 'Share of students with data under the "at risk" line' },
  { id: 'gap', label: 'vs Reference', hint: 'Points above or below the reference average' },
];

/** Minimum coverage (share with data) for a cell to count as a fair comparison. */
export const MIN_COVERAGE = 60;
/** Minimum students with data on a front for a fair comparison. */
export const MIN_SAMPLE = 5;

export type CompareBy = 'campus' | 'batch' | 'cohort' | 'campus_cohort';

export const COMPARE_BY: Record<CompareBy, { label: string; noun: string; plural: string }> = {
  campus: { label: 'Campuses', noun: 'Campus', plural: 'Campuses' },
  batch: { label: 'Batches', noun: 'Batch', plural: 'Batches' },
  cohort: { label: 'Same Batch, All Campuses', noun: 'Batch', plural: 'Batches' },
  campus_cohort: { label: 'Campus × Batch', noun: 'Campus · Batch', plural: 'Campus Batches' },
};

export const cohortOf = (row: StudentInsight) =>
  cohortLabel(row.student.course, row.student.batch) || 'Unknown';

export function keyOf(by: CompareBy, row: StudentInsight) {
  if (by === 'campus') return row.student.campus;
  if (by === 'batch' || by === 'cohort') return cohortOf(row);
  return `${row.student.campus} · ${cohortOf(row)}`;
}

/** Groups of at least `min` students, compared on the standard measures. */
export function compareGroups(rows: StudentInsight[], by: CompareBy, min = 5) {
  return groupBy(rows, (row) => keyOf(by, row)).filter((group) => group.students >= min);
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

/** A front's value for a group under `measure`; null when there is no data. */
export function measureValue(
  group: GroupStats,
  dimension: DimensionId,
  measure: Measure,
  reference?: GroupStats
): number | null {
  const stats = group.dims[dimension];
  if (stats.n === 0 || stats.avg === null) return null;
  if (measure === 'avg') return stats.avg;
  if (measure === 'good') return pct(stats.good, stats.n);
  if (measure === 'risk') return pct(stats.risk, stats.n);
  const ref = reference?.dims[dimension].avg;
  return ref == null ? null : stats.avg - ref;
}

/** Overall under `measure`: the overall score, or the share of students in a support band. */
export function overallValue(group: GroupStats, measure: Measure, reference?: GroupStats) {
  if (group.overall === null) return null;
  if (measure === 'gap')
    return reference?.overall == null ? null : group.overall - reference.overall;
  return group.overall;
}

/** Whether a cell is a weak basis for comparison, and why. */
export function weakCell(group: GroupStats, dimension: DimensionId) {
  const stats = group.dims[dimension];
  if (stats.n === 0) return undefined;
  if (stats.n < MIN_SAMPLE) return `only ${stats.n} with data`;
  if (stats.coverage < MIN_COVERAGE) return `${stats.coverage}% data`;
  return undefined;
}

export const formatMeasure = (
  dimension: Dimension | null,
  measure: Measure,
  value: number | null
) => {
  if (value === null) return '—';
  if (measure === 'good' || measure === 'risk') return `${value}%`;
  if (measure === 'gap') return `${value > 0 ? '+' : ''}${value}`;
  return `${value}${dimension?.suffix ?? ''}`;
};

/** Rank (1 = best) of each group on a front under a measure; lower is better only for "% At Risk". */
export function ranks(
  groups: GroupStats[],
  dimension: DimensionId,
  measure: Measure,
  reference?: GroupStats
) {
  const valued = groups
    .map((group) => ({ key: group.key, value: measureValue(group, dimension, measure, reference) }))
    .filter((item): item is { key: string; value: number } => item.value !== null)
    .sort((a, b) => (measure === 'risk' ? a.value - b.value : b.value - a.value));
  return new Map(valued.map((item, index) => [item.key, index + 1]));
}

/**
 * Cohorts (program + admission year) found at two campuses or more, each with its campuses: the
 * like-for-like comparison.
 */
export function sharedCohorts(rows: StudentInsight[], min = 5) {
  const byCohort = new Map<string, StudentInsight[]>();
  for (const row of rows) {
    const key = cohortOf(row);
    byCohort.set(key, [...(byCohort.get(key) ?? []), row]);
  }
  return [...byCohort.entries()]
    .map(([cohort, members]) => ({
      cohort,
      campuses: groupBy(members, (row) => row.student.campus)
        .filter((group) => group.students >= min)
        .sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1)),
    }))
    .filter((item) => item.campuses.length >= 2)
    .sort((a, b) => b.campuses.length - a.campuses.length || a.cohort.localeCompare(b.cohort));
}

/** The standard definitions, worded once for screens, PDFs and emails. */
export const DEFINITIONS: { term: string; text: string }[] = [
  ...DIMENSIONS.map((dimension) => ({
    term: dimension.label,
    text: `${dimension.measure}. Doing well from ${dimension.good}${dimension.suffix}, at risk under ${dimension.risk}${dimension.suffix}.`,
  })),
  {
    term: 'Overall',
    text: "Mean of a student's fronts that have data (0–100); a group's overall is the mean of its students'.",
  },
  {
    term: 'Coverage',
    text: `Share of students with data on a front. Students without data are left out, not counted as zero. Under ${MIN_COVERAGE}% coverage or ${MIN_SAMPLE} students, a comparison is flagged as weak.`,
  },
  {
    term: 'Batch',
    text: 'Program and admission year (for example B.Tech 2024–28), so the same batch can be compared across campuses.',
  },
];
