// The Campuses page (src/pages/CampusHubPage.tsx): one page for a campus, or every campus, with
// one campus, program and batch choice shared by every section. It brings together what were
// three pages: Campuses (the LMS: tests, practice, exams, attendance), the 360° View (the five
// fronts) and PRIME Coding (AMCAT, delivery, readiness, cohort movement).

import type { CodingSearch } from '@/lib/codingDomain';

export type CampusViewId =
  | 'overview'
  | 'programs'
  | 'attendance'
  | 'exam'
  | 'syllabus'
  | 'elq'
  | 'elq-tests'
  | 'elq-faculty'
  | 'elq-students'
  | 'elq-amcat'
  | 'practice'
  | 'mock'
  | 'amcat'
  | 'cohort'
  | 'readiness'
  | 'students';

export type CampusGroupId = 'overview' | 'programs' | 'academics' | 'prime' | 'placements';

export interface CampusView {
  id: CampusViewId;
  label: string;
  /** Short label for narrow screens. */
  short: string;
  group: CampusGroupId;
  /** Shown campus by campus only (the LMS sends it for one campus at a time). */
  oneCampus?: boolean;
  /** PRIME only: which program the section belongs to. */
  stream?: PrimeStream;
}

/** PRIME's two programs: Coding Domain, and ELQ (employability: Aptitude and Communication). */
export type PrimeStream = 'coding' | 'elq';
export const PRIME_STREAMS: { id: PrimeStream; label: string; short: string; hint: string }[] = [
  {
    id: 'coding',
    label: 'Coding Domain',
    short: 'Coding',
    hint: 'Coding syllabus and delivery, practice, mock tests, AMCAT domain',
  },
  {
    id: 'elq',
    label: 'ELQ · Aptitude + Communication',
    short: 'ELQ',
    hint: 'Employability: aptitude and communication training, tests, faculty, AMCAT comms and aptitude',
  },
];

/** The page's main tabs; each opens its first section. */
export const CAMPUS_GROUPS: { id: CampusGroupId; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'The 360° view and pain points' },
  {
    id: 'programs',
    label: 'Programs',
    hint: 'B.Tech, BCA, MCA batch by batch: PRIME against university subjects, placement year',
  },
  {
    id: 'prime',
    label: 'PRIME',
    hint: 'Coding Domain and ELQ (Aptitude + Communication)',
  },
  { id: 'academics', label: 'Academics', hint: 'Attendance, university exams, student tests' },
  { id: 'placements', label: 'Readiness', hint: 'Placement readiness and cohort movement' },
];

export const CAMPUS_VIEWS: CampusView[] = [
  { id: 'overview', label: 'Overview', short: 'Overview', group: 'overview' },
  { id: 'programs', label: 'Programs', short: 'Programs', group: 'programs' },
  // PRIME first: it is what Sunstone delivers. Two programs, each with its own sections.
  {
    id: 'syllabus',
    label: 'Syllabus vs Delivery',
    short: 'Syllabus',
    group: 'prime',
    stream: 'coding',
  },
  {
    id: 'practice',
    label: 'Practice Tests & MCQs',
    short: 'Practice',
    group: 'prime',
    stream: 'coding',
    oneCampus: true,
  },
  { id: 'mock', label: 'Mock Tests', short: 'Mock Tests', group: 'prime', stream: 'coding' },
  { id: 'amcat', label: 'AMCAT', short: 'AMCAT', group: 'prime', stream: 'coding' },
  { id: 'elq', label: 'Syllabus vs Delivery', short: 'Syllabus', group: 'prime', stream: 'elq' },
  {
    id: 'elq-tests',
    label: 'Practice Tests & Assignments',
    short: 'Tests',
    group: 'prime',
    stream: 'elq',
  },
  { id: 'elq-faculty', label: 'Faculty', short: 'Faculty', group: 'prime', stream: 'elq' },
  { id: 'elq-students', label: 'Students', short: 'Students', group: 'prime', stream: 'elq' },
  { id: 'elq-amcat', label: 'AMCAT', short: 'AMCAT', group: 'prime', stream: 'elq' },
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
  /** PRIME ELQ: one track ('apt' Aptitude, 'comm' Communication); both when absent. */
  elq?: 'apt' | 'comm';
}

/** The LMS campus detail's batch filter: "BCA:2025", "BCA:" or "2025". */
export function lmsBatch(program?: string, batch?: number): string | undefined {
  if (program) return `${program}:${batch ?? ''}`;
  return batch ? String(batch) : undefined;
}
