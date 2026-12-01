// Attendance for every campus (Campuses → Academics → Attendance): the API's shapes
// (api/_attendance.ts via GET /api/prime?part=attendance), the hook, and adding rows up.

import { useQuery } from '@tanstack/react-query';

export type AttendanceKind = 'coding' | 'apt' | 'comm' | 'prime' | 'university';

export interface SubjectRow {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  term: 'current' | 'previous';
  subject: string;
  kind: AttendanceKind;
  classes: number;
  /** Classes with nobody present (most likely not entered), left out of the rates. */
  unmarked: number;
  marked: number;
  present: number;
  faculty: string[];
  last_class: string | null;
}

export interface WeekRow {
  campus_id: number;
  program: string;
  admission_year: number;
  week: string;
  marked: number;
  present: number;
}

export interface AttendanceAll {
  subjects: SubjectRow[];
  weeks: WeekRow[];
  terms: { current: string; previous: string };
  syncedAt: string | null;
}

export const useAttendanceAll = (campus?: number) =>
  useQuery({
    queryKey: ['attendance-all', campus ?? null],
    queryFn: async () => {
      const response = await fetch(
        `/api/prime?part=attendance${campus ? `&campus=${campus}` : ''}`
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Attendance could not be loaded.');
      return data as AttendanceAll;
    },
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });

/** The columns of the attendance tables, in order. ELQ shows as its two tracks. */
export const KINDS = [
  { id: 'university', label: 'University', short: 'University' },
  { id: 'coding', label: 'PRIME Coding', short: 'Coding' },
  { id: 'apt', label: 'ELQ Aptitude', short: 'ELQ Apt.' },
  { id: 'comm', label: 'ELQ Communication', short: 'ELQ Comm.' },
] as const;

export const isPrime = (kind: AttendanceKind) => kind !== 'university';

/** Present out of marked, as a whole percent. */
export function rate(rows: { marked: number; present: number }[]) {
  const marked = rows.reduce((sum, row) => sum + row.marked, 0);
  const present = rows.reduce((sum, row) => sum + row.present, 0);
  return marked ? Math.round((100 * present) / marked) : null;
}

/** Weeks added up across campuses: one percent per week, oldest first. */
export function weekly(rows: WeekRow[]) {
  const by = new Map<string, { marked: number; present: number }>();
  for (const row of rows) {
    const sum = by.get(row.week) ?? { marked: 0, present: 0 };
    sum.marked += row.marked;
    sum.present += row.present;
    by.set(row.week, sum);
  }
  return [...by]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, sum]) => ({ week, pct: rate([sum]) }));
}

/** Attendance colours: 75%+ fine, 60–74% watch, under 60% low. */
export const attTone = (value: number | null) =>
  value == null
    ? 'text-slate-400'
    : value >= 75
      ? 'text-emerald-600'
      : value >= 60
        ? 'text-amber-600'
        : 'text-red-600';
export const attColor = (value: number | null) =>
  value == null ? '#cbd5e1' : value >= 75 ? '#16a34a' : value >= 60 ? '#f59e0b' : '#ef4444';
