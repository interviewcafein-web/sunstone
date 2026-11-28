// Types of the student activity timeline, shared by api/timeline.ts and the app
// (src/lib/timeline.ts). No path aliases here: the API imports this file directly.

import type { PlatformId } from '../coding-profiles/types';

export type TimelineCategory = 'coding' | 'github' | 'tests' | 'amcat' | 'offers' | 'exams';

export type TimelineKind =
  /** Activity on a platform in one completed week (summary.weeks). */
  | 'week'
  /** A problem accepted (saved profile, or recorded by the nightly sync). */
  | 'solved'
  | 'contest'
  | 'certificate'
  /** Recorded by the nightly sync: more problems solved (GitHub: contributions). */
  | 'progress'
  /** Recorded by the nightly sync: a new contest rating. */
  | 'rating'
  /** Recorded by the nightly sync: a GitHub repository (when it was created). */
  | 'repo'
  /** Recorded by the nightly sync: a commit on one of the student's repositories. */
  | 'commit'
  /** Recorded by the nightly sync: a repository's latest deployment (Vercel, Netlify, Pages…). */
  | 'deploy'
  | 'mock'
  | 'practice'
  | 'amcat'
  | 'offer'
  | 'internship'
  | 'exam';

export interface TimelineStudent {
  slug: string;
  name: string;
  campus: string;
  course: string;
  batch: string;
  /** Their own photo on a coding platform or GitHub; absent for an illustrated face. */
  photo?: string;
}

export interface TimelineEvent {
  id: string;
  /** ISO time. */
  at: string;
  category: TimelineCategory;
  kind: TimelineKind;
  platform?: PlatformId;
  /** Problem, contest, test, company, exam or repo name. */
  title?: string;
  url?: string;
  /** Submissions in the week, a score %, a rating, an offer's LPA… depending on the kind. */
  value?: number;
  /** How many things the line stands for (practice tests in a day, subjects in an exam). */
  count: number;
  extra: Record<string, any>;
  student: TimelineStudent;
}

export interface TimelineHighlights {
  /** Monday (YYYY-MM-DD) of the last completed week. */
  week: string;
  /** Students in scope. */
  students: number;
  platforms: { platform: PlatformId; total: number; students: number }[];
  top: { slug: string; name: string; campus: string; total: number; photo?: string }[];
  /** The last 7 days, per category. */
  recent: { category: TimelineCategory; total: number; students: number }[];
}

export interface TimelineResponse {
  events: TimelineEvent[];
  /** Cursor for the next page, or null at the end. */
  next: string | null;
  /** Whether the nightly sync is recording coding changes (coding_activity exists). */
  recording: boolean;
  highlights?: TimelineHighlights;
}

/** The Home page's right-hand column: what is trending among the students in view. */
export interface TrendingStudent {
  slug: string;
  name: string;
  campus: string;
  photo?: string;
}

export interface TrendingResponse {
  /** Problems most students solved in the last 14 days. */
  problems: { title: string; platform: string; url?: string; students: number }[];
  /** Repositories with the most commits in the last 7 days. */
  projects: {
    repo: string;
    commits: number;
    url?: string;
    live?: string;
    language?: string;
    student: TrendingStudent;
  }[];
  /** Latest deployments (last 30 days). */
  launches: {
    repo: string;
    url?: string;
    at: string;
    environment?: string;
    student: TrendingStudent;
  }[];
  /** Languages in students' GitHub work in the last 30 days. */
  languages: { name: string; students: number }[];
  /** Latest offers (last 45 days). */
  offers: {
    company: string;
    at: string;
    lpa?: number;
    role?: string;
    internship: boolean;
    student: TrendingStudent;
  }[];
  /** Companies with the most offers in the last 90 days. */
  recruiters: { company: string; offers: number }[];
  /** Campuses by coding activity per student in the last completed week. */
  campuses: { campus: string; submissions: number; active: number; students: number }[];
  /** Contests most students took part in, last 14 days. */
  contests: { title: string; platform: string; students: number }[];
  /** Most active students in the last completed week. */
  rising: (TrendingStudent & { total: number })[];
  /** Whether GitHub and LeetCode activity is being recorded (coding_activity exists). */
  recording: boolean;
}

/** GitHub work per campus, course and batch (api/timeline.ts?part=projects). */
export interface ProjectsGroup {
  campus: string;
  course: string;
  batch: string;
  /** Students with at least one repository. */
  builders: number;
  repos: number;
  /** Repositories with a deployment or a live link. */
  live: number;
  /** Commits in the last 30 days, and the students who made them. */
  commits: number;
  committers: number;
}

export interface ProjectsResponse {
  recording: boolean;
  groups: ProjectsGroup[];
}
