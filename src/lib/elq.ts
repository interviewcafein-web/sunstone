// PRIME ELQ (employability) training on Vertex: Aptitude and Communication, beside PRIME Coding
// Domain. The API's shapes (api/_elq.ts via GET /api/prime?part=elq) and the hook.

import { useQuery } from '@tanstack/react-query';

export type ElqTrack = 'apt' | 'comm';
export const ELQ_TRACKS: ElqTrack[] = ['apt', 'comm'];
export const ELQ_LABEL: Record<ElqTrack, string> = { apt: 'Aptitude', comm: 'Communication' };

export interface ElqGroup {
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  track: ElqTrack;
  subjects: string[];
  students: number;
  sections: number;
  modules: number;
  lectures: number;
  modules_started: number;
  created: number;
  published: number;
  assigned: number;
  attempted: number;
  avg_score: number | null;
  classes: number;
  total_hours: number | null;
  hours_per_section: number | null;
  taught_sections: number;
  trainers: string | null;
  last_class: string | null;
  attendance: number | null;
  credits: number | null;
  planned_hours: number | null;
  planned_source: 'hq' | 'credits' | null;
  /** Totals only (the page adds them): hours taught in the sections that have a plan. */
  planned_taught?: number | null;
}

export interface ElqModule {
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  module: string;
  position: number | null;
  lectures: number;
  tests: number;
  published: number;
  first_release: string | null;
  last_release: string | null;
  assigned: number;
  attempted: number;
  avg_score: number | null;
}

export interface ElqTest {
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  name: string;
  category: string;
  module: string | null;
  released: string | null;
  assigned: number;
  attempted: number;
  avg_score: number | null;
}

export interface ElqTrainer {
  trainer: string;
  campus_id: number;
  program: string;
  admission_year: number;
  track: ElqTrack;
  classes: number;
  hours: number;
  sections: number;
  last_class: string | null;
}

export interface ElqTrackScores {
  released: number;
  submitted: number;
  avg: number | null;
  classes: number | null;
  attended: number | null;
}

export interface ElqStudent {
  slug: string;
  name: string;
  campus_id: number;
  campus: string;
  program: string;
  admission_year: number;
  apt: ElqTrackScores | null;
  comm: ElqTrackScores | null;
}

export interface ElqResponse {
  groups: ElqGroup[];
  modules: ElqModule[];
  tests: ElqTest[];
  trainers: ElqTrainer[];
  students: ElqStudent[];
  syncedAt: string | null;
  plannedSubjects: Record<ElqTrack, string>;
  hoursPerCredit: number;
  canEditPlanned: boolean;
}

export const elqKey = (campus?: number) => ['prime-elq', campus ?? null];

async function load(campus?: number) {
  const response = await fetch(`/api/prime?part=elq${campus ? `&campus=${campus}` : ''}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'The PRIME ELQ numbers could not be loaded.');
  return data as ElqResponse;
}

export const useElq = (campus?: number) =>
  useQuery({
    queryKey: elqKey(campus),
    queryFn: () => load(campus),
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });

/** HQ sets (or clears, with null) the planned ELQ hours per section of a campus and batch. */
export async function saveElqPlanned(input: {
  campusId: number;
  program: string;
  admissionYear: number;
  subject: string;
  hours: number | null;
}) {
  const response = await fetch('/api/prime', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Planned hours could not be saved.');
}

/** A syllabus module's state, from how many of its tests have been released. */
export type ModuleState = 'covered' | 'progress' | 'pending' | 'none';
export const moduleState = (row: ElqModule): ModuleState =>
  row.tests === 0
    ? row.published > 0
      ? 'covered'
      : 'none'
    : row.published >= row.tests
      ? 'covered'
      : row.published > 0
        ? 'progress'
        : 'pending';
export const MODULE_STATE_LABEL: Record<ModuleState, string> = {
  covered: 'Covered',
  progress: 'In Progress',
  pending: 'Not Started',
  none: 'No Tests',
};

/** One campus's ELQ for the PDF reports (src/reports/Elq.tsx). */
export interface ReportElq {
  campus: string;
  groups: ElqGroup[];
  modules: ElqModule[];
}

/** The ELQ of the report's campuses, narrowed to its program and batch (admission year). */
export function reportElq(
  data: ElqResponse | null,
  campuses: string[],
  program?: string,
  batch?: string
): ReportElq[] {
  if (!data) return [];
  const year = batch ? Number(batch) : null;
  const fits = (row: { program: string; admission_year: number }) =>
    (!program || row.program === program) && (!year || row.admission_year === year);
  return campuses
    .map((campus) => {
      const groups = data.groups.filter((row) => row.campus === campus && fits(row));
      const ids = new Set(groups.map((row) => row.campus_id));
      return {
        campus,
        groups,
        modules: data.modules.filter((row) => ids.has(row.campus_id) && fits(row)),
      };
    })
    .filter((entry) => entry.groups.length > 0);
}
