// The Campuses page (src/pages/CampusHubPage.tsx): one page for a campus, or every campus, with
// one campus, program and batch choice shared by every section. It brings together what were
// three pages: Campuses (the LMS: tests, practice, exams, attendance), the 360° View (the five
// fronts) and PRIME Coding (AMCAT, delivery, readiness, cohort movement).

import type { CodingSearch } from '@/lib/codingDomain';

export type CampusViewId =
  | 'overview'
  | 'attendance'
  | 'exam'
  | 'syllabus'
  | 'elq'
  | 'practice'
  | 'mock'
  | 'amcat'
  | 'cohort'
  | 'readiness'
  | 'students';

export type CampusGroupId = 'overview' | 'academics' | 'prime' | 'placements';

export interface CampusView {
  id: CampusViewId;
  label: string;
  /** Short label for narrow screens. */
  short: string;
  group: CampusGroupId;
  /** Shown campus by campus only (the LMS sends it for one campus at a time). */
  oneCampus?: boolean;
}

/** The page's main tabs; each opens its first section. */
export const CAMPUS_GROUPS: { id: CampusGroupId; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'The 360° view and pain points' },
  {
    id: 'prime',
    label: 'PRIME',
    hint: 'Coding delivery, ELQ training, practice, mock tests, AMCAT',
  },
  { id: 'academics', label: 'Academics', hint: 'Attendance, university exams, student tests' },
  { id: 'placements', label: 'Readiness', hint: 'Placement readiness and cohort movement' },
];

export const CAMPUS_VIEWS: CampusView[] = [
  { id: 'overview', label: 'Overview', short: 'Overview', group: 'overview' },
  // PRIME first: it is what Sunstone delivers.
  { id: 'syllabus', label: 'Coding Syllabus vs Delivery', short: 'Coding', group: 'prime' },
  // PRIME's other track beside Coding Domain: employability (Aptitude, Communication).
  { id: 'elq', label: 'ELQ Training', short: 'ELQ', group: 'prime' },
  {
    id: 'practice',
    label: 'Practice Tests & MCQs',
    short: 'Practice',
    group: 'prime',
    oneCampus: true,
  },
  { id: 'mock', label: 'Mock Tests', short: 'Mock Tests', group: 'prime' },
  { id: 'amcat', label: 'AMCAT', short: 'AMCAT', group: 'prime' },
  {
    id: 'attendance',
    label: 'Attendance',
    short: 'Attendance',
    group: 'academics',
    oneCampus: true,
  },
  { id: 'exam', label: 'University Exams', short: 'Exams', group: 'academics', oneCampus: true },
  {
    id: 'students',
    label: 'Test Results',
    short: 'Test Results',
    group: 'academics',
    oneCampus: true,
  },
  { id: 'readiness', label: 'Placement Readiness', short: 'Readiness', group: 'placements' },
  { id: 'cohort', label: 'Cohort Movement', short: 'Cohort', group: 'placements' },
];

export interface CampusSearch extends Omit<CodingSearch, 'tab'> {
  view?: CampusViewId;
  /** From the old 360° links (/insights?campus=Name): turned into `campus` once known. */
  campusName?: string;
  /** The open test: its id, or its section copies' ids ("123,456"). */
  test?: string;
  /** Test type filter. */
  type?: string;
  /** Test lists: the year and term (1 = Jan–Jun, 2 = Jul–Dec) they were released in, and a
   *  name search. */
  year?: number;
  term?: 1 | 2;
  q?: string;
}

/** The LMS campus detail's batch filter: "BCA:2025", "BCA:" or "2025". */
export function lmsBatch(program?: string, batch?: number): string | undefined {
  if (program) return `${program}:${batch ?? ''}`;
  return batch ? String(batch) : undefined;
}
