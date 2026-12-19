import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// Class logs (api/delivery.ts): trainers log the PRIME classes they teach, the campus team
// approves them, HQ keeps the syllabus. Terms: January-June (even semesters) and July-December
// (odd); see api/_classlogs.ts.

export type LogStatus = 'pending' | 'approved' | 'rejected';
export type Track = 'coding' | 'aptitude' | 'communication';

export const TRACK_LABELS: Record<Track, string> = {
  coding: 'PRIME Coding Domain',
  aptitude: 'PRIME Aptitude',
  communication: 'PRIME Communication',
};

export const STATUS_LABELS: Record<LogStatus, string> = {
  pending: 'Waiting for Approval',
  approved: 'Approved',
  rejected: 'Sent Back',
};

export const PROGRAMS = ['B.Tech', 'BCA', 'MCA'] as const;
export const SEMESTERS: Record<string, number> = { 'B.Tech': 8, BCA: 6, MCA: 4 };

export interface Term {
  id: string;
  label: string;
  from: string;
  to: string;
  academicYear: number;
  half: 1 | 2;
}

export interface SyllabusTopic {
  id: string;
  position: number;
  unit: string | null;
  title: string;
  subtopics: string[];
  plannedHours: number | null;
  targetQuestions: number | null;
  /** Classes logged against it (any status). */
  logs: number;
}

export interface Syllabus {
  id: string;
  track: Track;
  program: string;
  semester: number;
  name: string;
  /** Its own planned hours, or the topics' hours added up. */
  plannedHours: number | null;
  ownPlannedHours: number | null;
  updatedBy: string | null;
  updatedAt: number | null;
  topics: SyllabusTopic[];
}

export interface ClassLog {
  id: string;
  trainerEmail: string;
  trainer: string;
  campusId: number;
  campus: string;
  program: string;
  admissionYear: number;
  section: string | null;
  track: Track;
  date: string;
  start: string | null;
  end: string | null;
  minutes: number;
  lmsSessionId: number | null;
  syllabusId: string | null;
  syllabus: string | null;
  semester: number | null;
  topicId: string | null;
  topic: string;
  subtopics: string[];
  questions: number | null;
  present: number | null;
  total: number | null;
  notes: string | null;
  status: LogStatus;
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewedAt: number | null;
  reviewNote: string | null;
  createdAt: number;
  updatedAt: number;
  /** The LMS class it is logged against: its length, attendance and start time. */
  lmsMinutes: number | null;
  lmsPresent: number | null;
  lmsMarked: number | null;
  lmsStart: string | null;
}

/** A PRIME coding class of the trainer's on the LMS time table. */
export interface LmsClass {
  lmsSessionId: number;
  date: string;
  start: string | null;
  minutes: number | null;
  subject: string;
  campusId: number | null;
  campus: string;
  program: string | null;
  admissionYear: number | null;
  marked: number;
  present: number;
  logId: string | null;
  status: LogStatus | null;
}

export interface TrainerBatch {
  campusId: number;
  campus: string;
  program: string;
  admissionYear: number;
  semester: number;
  students: number;
}

export interface MineResponse {
  term: Term;
  today: string;
  /** Linked to an LMS faculty account (else no LMS classes are listed). */
  linked: boolean;
  campuses: { id: number; name: string }[];
  classes: LmsClass[];
  logs: ClassLog[];
  batches: TrainerBatch[];
  sections: string[];
  syllabi: Syllabus[];
}

export interface BatchRow {
  campusId: number;
  campus: string;
  program: string;
  admissionYear: number;
  semester: number;
  students: number;
  syllabus: { id: string; name: string; topics: number; plannedHours: number | null } | null;
  approved: number;
  pending: number;
  rejected: number;
  approvedHours: number;
  pendingHours: number;
  questions: number;
  topicsDone: number;
  topicsLogged: number;
  attendance: number | null;
  lastClass: string | null;
  trainers: string | null;
  lmsClasses: number;
  lmsLogged: number;
  lmsHours: number;
}

export interface TrainerRow {
  email: string;
  name: string;
  campuses: string[];
  linked: boolean;
  approved: number;
  pending: number;
  rejected: number;
  extra: number;
  approvedHours: number;
  pendingHours: number;
  questions: number;
  lastLog: string | null;
  lmsClasses: number;
  lmsLogged: number;
  /** LMS classes more than two days old with no log. */
  overdue: number;
}

export interface OverviewResponse {
  term: Term;
  today: string;
  canEditSyllabus: boolean;
  batches: BatchRow[];
  trainers: TrainerRow[];
  unlinkedFaculty: { id: number; name: string; campuses: string[]; classes: number }[];
  syllabi: {
    id: string;
    track: Track;
    program: string;
    semester: number;
    name: string;
    batch: number;
  }[];
}

export interface BatchDetail {
  term: Term;
  semester: number;
  syllabus: Syllabus | null;
  logs: ClassLog[];
}

async function call<T>(query: string, body?: object): Promise<T> {
  const response = await fetch(`/api/delivery${query}`, {
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? 'Something went wrong. Try again.');
  return result as T;
}

const KEY = ['delivery'];

export const useMine = (term: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'mine', term ?? 'now'],
    queryFn: () => call<MineResponse>(`?view=mine${term ? `&term=${term}` : ''}`),
  });

export const useSyllabi = () =>
  useQuery({
    queryKey: [...KEY, 'syllabi'],
    queryFn: async () => (await call<{ syllabi: Syllabus[] }>('?view=syllabi')).syllabi,
  });

export const useReview = (status: 'pending' | 'decided', campus: number | undefined) =>
  useQuery({
    queryKey: [...KEY, 'review', status, campus ?? 'all'],
    queryFn: async () =>
      (
        await call<{ logs: ClassLog[] }>(
          `?view=review&status=${status}${campus ? `&campus=${campus}` : ''}`
        )
      ).logs,
  });

export const useOverview = (term: string | undefined, campus: number | undefined) =>
  useQuery({
    queryKey: [...KEY, 'overview', term ?? 'now', campus ?? 'all'],
    queryFn: () =>
      call<OverviewResponse>(
        `?view=overview${term ? `&term=${term}` : ''}${campus ? `&campus=${campus}` : ''}`
      ),
  });

export const useBatchDetail = (
  term: string | undefined,
  batch: { campusId: number; program: string; admissionYear: number } | null
) =>
  useQuery({
    queryKey: [...KEY, 'batch', term ?? 'now', batch],
    queryFn: () =>
      call<BatchDetail>(
        `?view=batch&campus=${batch!.campusId}&program=${encodeURIComponent(batch!.program)}&year=${batch!.admissionYear}${term ? `&term=${term}` : ''}`
      ),
    enabled: Boolean(batch),
  });

/** Logs waiting for the viewer's approval (campus team, HQ), or a trainer's sent-back logs. */
export const useDeliveryCount = (enabled: boolean) =>
  useQuery({
    queryKey: [...KEY, 'count'],
    queryFn: () => call<{ pending: number; rejected: number }>('?view=count'),
    enabled,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

export interface LogInput {
  id?: string;
  lmsSessionId?: number | null;
  campusId?: number;
  program: string;
  admissionYear: number;
  section: string;
  date: string;
  start: string;
  end: string;
  minutes: number;
  topicId: string | null;
  topicTitle: string;
  subtopics: string[];
  questions: number | null;
  present: number | null;
  total: number | null;
  notes: string;
}

export interface SyllabusInput {
  id?: string;
  track: Track;
  program: string;
  semester: number;
  name: string;
  plannedHours: number | null;
  topics: {
    id?: string;
    unit: string;
    title: string;
    subtopics: string[];
    plannedHours: number | null;
    targetQuestions: number | null;
  }[];
}

/** Every change refreshes the class log pages. */
function useDeliveryMutation<Input, Output>(run: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export const useSaveLog = () =>
  useDeliveryMutation((input: LogInput) =>
    call<{ ok: true; id: string }>('', { action: 'log', ...input })
  );
export const useDeleteLog = () =>
  useDeliveryMutation((id: string) => call('', { action: 'delete', id }));
export const useDecide = () =>
  useDeliveryMutation(
    (input: { ids: string[]; decision: 'approve' | 'reject' | 'reopen'; note?: string }) =>
      call<{ ok: true; changed: number }>('', { action: 'review', ...input })
  );
export const useSaveSyllabus = () =>
  useDeliveryMutation((input: SyllabusInput) =>
    call<{ ok: true; id: string }>('', { action: 'syllabus', ...input })
  );
export const useArchiveSyllabus = () =>
  useDeliveryMutation((id: string) => call('', { action: 'archive', id }));

// --- Display helpers ------------------------------------------------------------------------

/** "B.Tech 2026" style batch label (admission year). */
export const batchLabel = (program: string, admissionYear: number) => `${program} ${admissionYear}`;

export const hoursText = (hours: number) =>
  hours >= 10 || Number.isInteger(hours) ? `${Math.round(hours)}h` : `${hours.toFixed(1)}h`;

export const minutesText = (minutes: number | null) => {
  if (minutes === null) return '–';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
};

/** "Tue, 16 Dec" */
export const dayText = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

/** The term a date (YYYY-MM-DD) is in, its id (as api/_classlogs.ts termOf). */
export const termIdOf = (day: string) =>
  Number(day.slice(5, 7)) >= 7 ? `${day.slice(0, 4)}-odd` : `${day.slice(0, 4)}-even`;

/** This term and the previous few, newest first, for a term picker. */
export function recentTerms(today: string, count = 4): { id: string; label: string }[] {
  const terms: { id: string; label: string }[] = [];
  let year = Number(today.slice(0, 4));
  let odd = Number(today.slice(5, 7)) >= 7;
  for (let index = 0; index < count; index++) {
    terms.push({
      id: `${year}-${odd ? 'odd' : 'even'}`,
      label: odd ? `Jul–Dec ${year}` : `Jan–Jun ${year}`,
    });
    if (odd) odd = false;
    else {
      odd = true;
      year -= 1;
    }
  }
  return terms;
}

/** The syllabus for a batch's semester (coding track), if HQ has uploaded one. */
export const syllabusFor = (syllabi: Syllabus[], program: string, semester: number) =>
  syllabi.find(
    (item) => item.track === 'coding' && item.program === program && item.semester === semester
  ) ?? null;

/**
 * How far into the current term today is, 0 to 1 (January-June or July-December, India time).
 * Coding hours and syllabus coverage are judged against it: a quarter of the way into the term,
 * a quarter of the plan is on track.
 */
export function termElapsed(now = new Date()): number {
  const india = new Date(now.getTime() + 5.5 * 3_600_000);
  const year = india.getUTCFullYear();
  const july = india.getUTCMonth() >= 6;
  const from = Date.UTC(year, july ? 6 : 0, 1);
  const to = Date.UTC(july ? year + 1 : year, july ? 0 : 6, 1);
  return Math.min(1, Math.max(0, (india.getTime() - from) / (to - from)));
}
