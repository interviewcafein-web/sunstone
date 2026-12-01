// University Exams for every campus (Campuses → Academics → University Exams): the API's shapes
// (api/_uniexams.ts via GET /api/prime?part=exams), the hook, and the rules for which semester a
// batch is in and which marks should be in by now.

import { useQuery } from '@tanstack/react-query';

import { DURATION, academicStart } from '@/lib/programs';

export interface ExamGroup {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  semester: number;
  kind: 'Mid' | 'End';
  appeared: number;
  marked: number;
  passed: number;
  avg: number | null;
  bands: [number, number, number, number];
  subjects: number;
  first_date: string | null;
  last_date: string | null;
}
export interface BatchSize {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  students: number;
}
export interface UniExams {
  groups: ExamGroup[];
  sizes: BatchSize[];
  from: string;
  syncedAt: string | null;
}

export const useUniExams = (campus?: number) =>
  useQuery({
    queryKey: ['uni-exams', campus ?? null],
    queryFn: async () => {
      const response = await fetch(`/api/prime?part=exams${campus ? `&campus=${campus}` : ''}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'The university exams could not be loaded.');
      return data as UniExams;
    },
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });

export const BAND_LABELS = ['0–39', '40–59', '60–79', '80–100'] as const;
export const BAND_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#16a34a'] as const;

/** Semesters in a program: two a year. */
export const semestersOf = (program: string) => (DURATION[program] ?? 4) * 2;

/** The semester a batch is in now: odd from July, even from January. */
export function currentSemester(admission: number, now = new Date()) {
  const year = academicStart(now) - admission + 1;
  return now.getMonth() >= 6 ? 2 * year - 1 : 2 * year;
}

/** The term (start date) a semester of a batch ran in: semester 1 starts in July of admission. */
export function semesterStart(admission: number, semester: number) {
  const year = admission + Math.floor((semester - 1) / 2);
  return semester % 2 ? `${year}-07-01` : `${year + 1}-01-01`;
}

export type CellState = 'done' | 'letters' | 'missing' | 'running' | 'upcoming' | 'before';

/**
 * What a semester's Mid or End should show for a batch. Marks are synced from `from`: a Mid held
 * in a term that began before then, or an End of a term that ended before then, is 'before'. Past
 * semesters need both; the current one needs its Mid from mid-term (Oct in odd terms, Mar in even
 * ones) and its End is still to come.
 */
export function expected(
  program: string,
  admission: number,
  semester: number,
  kind: 'Mid' | 'End',
  from: string,
  now = new Date()
): 'required' | 'running' | 'upcoming' | 'before' {
  const current = currentSemester(admission, now);
  if (semester > current || semester > semestersOf(program)) return 'upcoming';
  const start = semesterStart(admission, semester);
  const [y, m] = start.split('-').map(Number);
  const end = m === 7 ? `${y + 1}-01-01` : `${y}-07-01`;
  if (semester < current) {
    if (kind === 'Mid' ? start < from : end < from) return 'before';
    return 'required';
  }
  if (kind === 'End') return 'upcoming';
  if (start < from) return 'before';
  const month = now.getMonth();
  const midDue = semester % 2 ? month >= 9 : month >= 2 && month < 6;
  return midDue ? 'required' : 'running';
}

/** Several groups (campuses) of one semester and kind as one. */
export function addGroups(groups: ExamGroup[]) {
  const appeared = groups.reduce((sum, row) => sum + row.appeared, 0);
  const marked = groups.reduce((sum, row) => sum + row.marked, 0);
  const passed = groups.reduce((sum, row) => sum + row.passed, 0);
  const weighted = groups.filter((row) => row.avg != null && row.marked);
  const avg = weighted.length
    ? weighted.reduce((sum, row) => sum + row.avg! * row.marked, 0) /
      weighted.reduce((sum, row) => sum + row.marked, 0)
    : null;
  const bands = [0, 1, 2, 3].map((i) =>
    groups.reduce((sum, row) => sum + row.bands[i], 0)
  ) as ExamGroup['bands'];
  return { appeared, marked, passed, avg, bands };
}
