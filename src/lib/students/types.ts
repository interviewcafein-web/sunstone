import type { Handles, PlatformId } from '../coding-profiles/types';

/** A student's standing in the LMS. Staff only: never sent on public profile responses. */
export interface StudentStatus {
  /** Kept out of placement drives; `until` is null for a permanent debarment. */
  debarred?: { reason: string | null; until: string | null };
  /** Flagged inactive in the LMS: dropped out, not attending, fees... */
  inactive?: { reason: string | null };
}

export interface Student {
  /** Stable across edits; derived server-side so no contact detail reaches the browser. */
  id: string;
  /** Short, readable URL key: /s/{slug}, e.g. "ankit.vishwakarma". */
  slug: string;
  name: string;
  campus: string;
  course: string;
  /** Admission year. */
  batch: string;
  handles: Handles;
  /** Platforms where the sheet has an entry that is not a usable username. */
  invalid: PlatformId[];
  /** Staff only. */
  status?: StudentStatus;
  /** LMS opportunity cohorts, e.g. "Cohort E - Super-100". Staff only. */
  cohorts?: string[];
  /** The student's best offer in the LMS: a full-time job or an internship. Staff only. */
  placement?: 'full-time' | 'internship';
  /** A special track HQ put the student in, e.g. the Centre of Excellence "DE Tech". Staff only. */
  track?: string;
  /**
   * Platforms whose username campus staff or HQ have checked, and when (who checked: staff
   * only). Only while the username is the one that was checked.
   */
  verified?: Partial<Record<PlatformId, { at: string; by?: string }>>;
  /** The viewer may check this student's profiles (staff of the student's campus, or HQ). */
  canCheck?: boolean;
}

/** The platforms with a usable username: what there is to check. */
export const linkedPlatforms = (student: Pick<Student, 'handles' | 'invalid'>) =>
  (Object.keys(student.handles) as PlatformId[]).filter(
    (platform) => student.handles[platform] && !student.invalid.includes(platform)
  );

/** Every linked profile checked: the student gets the blue tick. */
export function isVerified(student: Pick<Student, 'handles' | 'invalid' | 'verified'>) {
  const linked = linkedPlatforms(student);
  return linked.length > 0 && linked.every((platform) => student.verified?.[platform]);
}

export interface StudentsResponse {
  students: Student[];
  fetchedAt: string;
}
