// Programs view (Campuses → Programs): programs compared across campuses. The API's shapes
// (api/_programs.ts via GET /api/prime?part=programs), the hook, and the rules: years of study,
// the placement year, and adding campuses and batches up.

import { useQuery } from '@tanstack/react-query';

export interface ClassSums {
  students: number;
  sessions: number;
  present: number;
  hours: number;
}
export interface Mean {
  sum: number;
  n: number;
}
export interface ProgramRow {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  students: number;
  coding: {
    classes: ClassSums;
    target_hours: number;
    verified_hours: number;
    topics_done: number;
    topics: number;
    tests: Mean;
  };
  elq: {
    classes: ClassSums;
    taught_hours: number;
    topics_started: number;
    topics: number;
    tests: Mean;
  };
  university: { classes: ClassSums; subjects: number; exams: Mean };
  placed: { full_time: number; internship: number };
}
export interface ProgramsResponse {
  rows: ProgramRow[];
  syncedAt: string;
}

export const programsKey = (campus?: number) => ['prime-programs', campus ?? null];

export const usePrograms = (campus?: number) =>
  useQuery({
    queryKey: programsKey(campus),
    queryFn: async () => {
      const response = await fetch(`/api/prime?part=programs${campus ? `&campus=${campus}` : ''}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error ?? 'The program comparison could not be loaded.');
      return data as ProgramsResponse;
    },
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });

// --- Years of study -------------------------------------------------------------------------

/** Years each program runs; its last year is the placement year. */
export const DURATION: Record<string, number> = { 'B.Tech': 4, BE: 4, BCA: 3, MCA: 2 };

/** The academic year starts in July: Dec 2026 is in 2026–27. */
export function academicStart(now = new Date()) {
  return now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
}

/** 1 for the batch admitted this academic year, 2 for last year's… */
export const yearOfStudy = (admission: number, now = new Date()) =>
  academicStart(now) - admission + 1;

export type Stage = 'placement' | 'passed' | 'studying';
export function stageOf(program: string, admission: number, now = new Date()): Stage {
  const years = DURATION[program];
  const year = yearOfStudy(admission, now);
  if (!years) return 'studying';
  if (year === years) return 'placement';
  if (year > years) return 'passed';
  return 'studying';
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
export const yearLabel = (program: string, admission: number) => {
  const year = yearOfStudy(admission);
  const stage = stageOf(program, admission);
  if (stage === 'passed') return 'Passed out';
  return `${ORDINAL[year] ?? `${year}th`} year`;
};

// --- Adding up ---------------------------------------------------------------------------------

const addClasses = (a: ClassSums, b: ClassSums): ClassSums => ({
  students: a.students + b.students,
  sessions: a.sessions + b.sessions,
  present: a.present + b.present,
  hours: a.hours + b.hours,
});
const addMean = (a: Mean, b: Mean): Mean => ({ sum: a.sum + b.sum, n: a.n + b.n });

/** Several rows (campuses, batches) as one. */
export function addRows(rows: ProgramRow[], base: Partial<ProgramRow> = {}): ProgramRow {
  const zero: ClassSums = { students: 0, sessions: 0, present: 0, hours: 0 };
  return rows.reduce<ProgramRow>(
    (total, row) => ({
      ...total,
      students: total.students + row.students,
      coding: {
        classes: addClasses(total.coding.classes, row.coding.classes),
        target_hours: total.coding.target_hours + row.coding.target_hours,
        verified_hours: total.coding.verified_hours + row.coding.verified_hours,
        topics_done: total.coding.topics_done + row.coding.topics_done,
        topics: total.coding.topics + row.coding.topics,
        tests: addMean(total.coding.tests, row.coding.tests),
      },
      elq: {
        classes: addClasses(total.elq.classes, row.elq.classes),
        taught_hours: total.elq.taught_hours + row.elq.taught_hours,
        topics_started: total.elq.topics_started + row.elq.topics_started,
        topics: total.elq.topics + row.elq.topics,
        tests: addMean(total.elq.tests, row.elq.tests),
      },
      university: {
        classes: addClasses(total.university.classes, row.university.classes),
        subjects: Math.max(total.university.subjects, row.university.subjects),
        exams: addMean(total.university.exams, row.university.exams),
      },
      placed: {
        full_time: total.placed.full_time + row.placed.full_time,
        internship: total.placed.internship + row.placed.internship,
      },
    }),
    {
      campus_id: 0,
      campus: '',
      program: '',
      admission_year: 0,
      students: 0,
      coding: {
        classes: zero,
        target_hours: 0,
        verified_hours: 0,
        topics_done: 0,
        topics: 0,
        tests: { sum: 0, n: 0 },
      },
      elq: {
        classes: zero,
        taught_hours: 0,
        topics_started: 0,
        topics: 0,
        tests: { sum: 0, n: 0 },
      },
      university: { classes: zero, subjects: 0, exams: { sum: 0, n: 0 } },
      placed: { full_time: 0, internship: 0 },
      ...base,
    }
  );
}

const ratio = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : null;
const mean = (value: Mean) => (value.n > 0 ? Math.round(value.sum / value.n) : null);
const perStudent = (sums: ClassSums) =>
  sums.students > 0 ? Math.round((sums.hours / sums.students) * 10) / 10 : null;

/** The numbers shown for a row (or rows added up). */
export function measures(row: ProgramRow) {
  const prime = addClasses(row.coding.classes, row.elq.classes);
  const allHours = prime.hours + row.university.classes.hours;
  return {
    codingSyllabus: ratio(row.coding.topics_done, row.coding.topics),
    codingHours: ratio(row.coding.verified_hours, row.coding.target_hours),
    codingAttendance: ratio(row.coding.classes.present, row.coding.classes.sessions),
    codingTests: mean(row.coding.tests),
    codingHoursPerStudent: perStudent(row.coding.classes),
    elqSyllabus: ratio(row.elq.topics_started, row.elq.topics),
    elqAttendance: ratio(row.elq.classes.present, row.elq.classes.sessions),
    elqTests: mean(row.elq.tests),
    elqHoursPerStudent: perStudent(row.elq.classes),
    primeAttendance: ratio(prime.present, prime.sessions),
    universityAttendance: ratio(row.university.classes.present, row.university.classes.sessions),
    universityExams: mean(row.university.exams),
    universityHoursPerStudent: perStudent(row.university.classes),
    /** PRIME's share of all class hours. */
    primeShare: ratio(prime.hours, allHours),
    placedFullTime: ratio(row.placed.full_time, row.students),
  };
}
export type Measures = ReturnType<typeof measures>;

/** Colours for the three kinds of teaching, used everywhere on the Programs view. */
export const KIND_COLOR = {
  coding: '#2563eb',
  elq: '#8b5cf6',
  university: '#0d9488',
} as const;
