// The student activity timeline (api/timeline.ts): one feed of what students did, newest first,
// for the Students page and a student's own page.

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { PLATFORMS } from '@/lib/coding-profiles/platforms';
import { redirectToLogin } from '@/lib/session';
import type {
  TimelineCategory,
  TimelineEvent,
  ProjectsResponse,
  TimelineResponse,
  TrendingResponse,
} from '@/lib/students/timeline';

export type * from '@/lib/students/timeline';

export interface TimelineFilters {
  campus?: string;
  course?: string;
  batch?: string;
  q?: string;
  placed?: string;
  group?: string;
  /** One student, by username. */
  student?: string;
  /** One category, or several comma separated ("tests,amcat"). */
  kind?: TimelineCategory | string;
  /** Kinds to leave out, comma separated ("week"). */
  exclude?: string;
}

export const TIMELINE_KINDS: { id: TimelineCategory | undefined; label: string }[] = [
  { id: undefined, label: 'All' },
  { id: 'coding', label: 'Coding' },
  { id: 'github', label: 'GitHub' },
  { id: 'tests', label: 'PRIME Tests' },
  { id: 'amcat', label: 'AMCAT' },
  { id: 'offers', label: 'Offers' },
  { id: 'exams', label: 'Exams' },
];

async function fetchPage(filters: TimelineFilters, before?: string): Promise<TimelineResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (before) params.set('before', before);
  const response = await fetch(`/api/timeline?${params}`);
  if (response.status === 401) {
    redirectToLogin();
    throw new Error('Please log in again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.events) {
    throw new Error(body?.error ?? 'The timeline could not be loaded.');
  }
  return body;
}

/** The feed for these filters, a page at a time. */
export function useTimeline(filters: TimelineFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['timeline', filters],
    queryFn: ({ pageParam }) => fetchPage(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** The Home page's trending column for these filters. */
export function useTrending(filters: Pick<TimelineFilters, 'campus' | 'course' | 'batch'>) {
  return useQuery({
    queryKey: ['trending', filters],
    queryFn: async (): Promise<TrendingResponse> => {
      const params = new URLSearchParams({ part: 'trending' });
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      const response = await fetch(`/api/timeline?${params}`);
      if (response.status === 401) {
        redirectToLogin();
        throw new Error('Please log in again.');
      }
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.problems) {
        throw new Error(body?.error ?? 'Trending could not be loaded.');
      }
      return body;
    },
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });
}

/** GitHub repositories, live projects and commits per campus, course and batch. */
export function useProjects(filters: Pick<TimelineFilters, 'campus' | 'course' | 'batch'>) {
  return useQuery({
    queryKey: ['projects', filters],
    queryFn: async (): Promise<ProjectsResponse> => {
      const params = new URLSearchParams({ part: 'projects' });
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      const response = await fetch(`/api/timeline?${params}`);
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.groups)
        throw new Error(body?.error ?? 'Projects could not be loaded.');
      return body;
    },
    staleTime: 10 * 60_000,
    placeholderData: (previous) => previous,
  });
}

// --- Wording -----------------------------------------------------------------------------

export const platformName = (id?: string) =>
  PLATFORMS.find((platform) => platform.id === id)?.name ?? id ?? '';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** The line under the student's name: what happened. */
export function headline(event: TimelineEvent): string {
  const platform = platformName(event.platform);
  const value = event.value ?? 0;
  switch (event.kind) {
    case 'week':
      return event.platform === 'github'
        ? `Made ${plural(value, 'contribution')} on GitHub in the week of ${shortDate(event.extra.week)}`
        : `Made ${plural(value, 'submission')} on ${platform} in the week of ${shortDate(event.extra.week)}`;
    case 'solved':
      return `Solved “${event.title ?? 'a problem'}” on ${platform}`;
    case 'contest':
      return `Took part in ${event.title ?? 'a contest'} on ${platform}`;
    case 'certificate':
      return `Earned the ${event.title ?? ''} certificate on ${platform}`.replace(/\s+/g, ' ');
    case 'progress': {
      const gained = value - Number(event.extra.before ?? value);
      return event.platform === 'github'
        ? `Added ${plural(gained, 'contribution')} on GitHub`
        : `Solved ${plural(gained, 'more problem', 'more problems')} on ${platform}`;
    }
    case 'rating':
      return `${platform} rating is now ${Math.round(value)}`;
    case 'repo':
      return `Created a new GitHub repository, ${event.title ?? ''}`;
    case 'mock':
      return `Took the PRIME Mock Test “${event.title ?? ''}”`;
    case 'practice':
      return `Submitted ${plural(event.count, 'practice task')} in PRIME`;
    case 'amcat':
      return `Took AMCAT (${event.title ?? 'AMCAT'})`;
    case 'offer':
      return `Got a job offer from ${event.title ?? 'a company'}`;
    case 'internship':
      return `Got an internship at ${event.title ?? 'a company'}`;
    case 'exam':
      return `Got ${event.title ?? 'exam'} marks in ${plural(event.count, 'subject')}`;
    default:
      return event.title ?? 'Activity';
  }
}

export interface Chip {
  label: string;
  tone?: 'good' | 'ok' | 'bad' | 'plain';
}

const scoreTone = (pct: number): Chip['tone'] => (pct >= 65 ? 'good' : pct >= 40 ? 'ok' : 'bad');

/** Small facts shown under the headline. */
export function chips(event: TimelineEvent): Chip[] {
  const out: Chip[] = [];
  const e = event.extra;
  switch (event.kind) {
    case 'week':
      if (e.total != null) {
        out.push({
          label:
            event.platform === 'github'
              ? `${Number(e.total).toLocaleString('en-IN')} in the last year`
              : `${Number(e.total).toLocaleString('en-IN')} solved in all`,
        });
      }
      if (e.rating) out.push({ label: String(e.rating) });
      break;
    case 'solved':
      if (e.difficulty) out.push({ label: e.difficulty });
      if (e.language) out.push({ label: e.language });
      break;
    case 'contest':
      if (event.value != null) out.push({ label: `Rating ${Math.round(event.value)}` });
      if (e.rank) out.push({ label: `Rank ${Number(e.rank).toLocaleString('en-IN')}` });
      break;
    case 'progress':
      if (event.value != null && e.before != null)
        out.push({
          label: `${Number(e.before).toLocaleString('en-IN')} → ${event.value.toLocaleString('en-IN')}`,
        });
      break;
    case 'rating':
      if (e.before != null)
        out.push({
          label: `${Math.round(e.before)} → ${Math.round(event.value ?? 0)}`,
          tone: (event.value ?? 0) >= e.before ? 'good' : 'bad',
        });
      break;
    case 'repo':
      if (e.language) out.push({ label: e.language });
      if (e.description) out.push({ label: e.description });
      break;
    case 'mock':
    case 'amcat':
      if (event.value != null)
        out.push({ label: `Score ${event.value}%`, tone: scoreTone(event.value) });
      if (event.kind === 'mock' && e.marks != null && e.max != null)
        out.push({ label: `${Number(e.marks)} / ${Number(e.max)} marks` });
      if (event.kind === 'mock' && event.value == null) out.push({ label: 'Not graded yet' });
      if (event.kind === 'amcat' && Array.isArray(e.sections)) {
        for (const section of e.sections.slice(0, 4)) {
          if (section?.name && section.total)
            out.push({ label: `${section.name} ${section.score}/${section.total}` });
        }
      }
      break;
    case 'practice':
      if (event.value != null)
        out.push({ label: `Average ${event.value}%`, tone: scoreTone(event.value) });
      if (e.ungraded)
        out.push({
          label: e.ungraded === event.count ? 'Not graded yet' : `${e.ungraded} not graded yet`,
        });
      for (const name of (e.names ?? []) as string[]) out.push({ label: name });
      if (event.count > (e.names?.length ?? 0))
        out.push({ label: `+${event.count - (e.names?.length ?? 0)} more` });
      break;
    case 'offer':
    case 'internship':
      if (e.designation) out.push({ label: e.designation });
      if (event.value) out.push({ label: `₹${event.value} LPA`, tone: 'good' });
      if (event.kind === 'internship' && e.stipend)
        out.push({ label: `₹${Number(e.stipend).toLocaleString('en-IN')}/month` });
      if (e.withdrawn) out.push({ label: 'Withdrawn', tone: 'bad' });
      break;
    case 'exam':
      if (event.value != null)
        out.push({ label: `Average ${event.value}%`, tone: scoreTone(event.value) });
      if (e.semester) out.push({ label: `Semester ${e.semester}` });
      for (const subject of ((e.subjects ?? []) as { subject: string; pct: number | null }[]).slice(
        0,
        4
      )) {
        if (subject.pct != null) out.push({ label: `${subject.subject} ${subject.pct}%` });
      }
      break;
  }
  return out;
}

/** "Just now", "2 h ago", "Yesterday", "3 days ago", "12 Nov". */
export function relativeTime(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  const minutes = Math.round((now - time) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(time).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: new Date(time).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
  });
}

/** Day heading for a group of events: Today, Yesterday, or a date. */
export function dayHeading(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const key = (date: Date) => date.toDateString();
  if (key(day) === key(now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key(day) === key(yesterday)) return 'Yesterday';
  return day.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}
