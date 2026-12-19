// Shared by the class log API (api/delivery.ts) and the Team page (api/team.ts): terms and
// semesters, and which LMS time table classes are PRIME coding classes.
//
// Terms follow the academic year: July-December holds the odd semesters, January-June the
// even ones. A batch admitted in year Y (students.admission_year) is in semester
// (academic year - Y) * 2 + 1 from July and + 2 from January; the academic year starts in July.

/** PRIME coding classes in att_sessions, by subject name (kept in step with api/assessments.ts). */
export const PRIME_CODING_SQL = `((subject ~* '(^|[^a-z])pri[mne]{2}([^a-z]|$)' and subject ~* 'domain|coding|tech'
  and subject !~* 'apti|comm') or subject ~* 'competitive coding')`;

/** Semesters each program runs for. */
export const SEMESTERS: Record<string, number> = { 'B.Tech': 8, BCA: 6, MCA: 4 };
export const PROGRAMS = Object.keys(SEMESTERS);

export const TRACKS = ['coding', 'aptitude', 'communication'] as const;
export type Track = (typeof TRACKS)[number];

/** Today in India, as YYYY-MM-DD. */
export const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export interface Term {
  /** e.g. "2027-even" */
  id: string;
  /** e.g. "Jan–Jun 2027 (even semesters)" */
  label: string;
  from: string;
  to: string;
  /** The July the academic year started. */
  academicYear: number;
  /** 1 for July-December (odd semesters), 2 for January-June (even). */
  half: 1 | 2;
}

/** The term a date (YYYY-MM-DD) falls in. */
export function termOf(day: string): Term {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return month >= 7 ? oddTerm(year) : evenTerm(year);
}

const oddTerm = (year: number): Term => ({
  id: `${year}-odd`,
  label: `Jul–Dec ${year} (odd semesters)`,
  from: `${year}-07-01`,
  to: `${year}-12-31`,
  academicYear: year,
  half: 1,
});
const evenTerm = (year: number): Term => ({
  id: `${year}-even`,
  label: `Jan–Jun ${year} (even semesters)`,
  from: `${year}-01-01`,
  to: `${year}-06-30`,
  academicYear: year - 1,
  half: 2,
});

/** A term from its id ("2027-even"), or null. */
export function termById(id: string | null): Term | null {
  const match = id?.match(/^(20\d\d)-(odd|even)$/);
  if (!match) return null;
  return match[2] === 'odd' ? oddTerm(Number(match[1])) : evenTerm(Number(match[1]));
}

/** The term before this one. */
export const previousTerm = (term: Term): Term =>
  term.half === 2 ? oddTerm(term.academicYear) : evenTerm(term.academicYear);

/** The semester a batch is in during a term (may be past the program's last semester). */
export const semesterOf = (admissionYear: number, term: Term) =>
  (term.academicYear - admissionYear) * 2 + term.half;

/** The batch (admission year) in a semester during a term. */
export const batchInSemester = (semester: number, term: Term) =>
  term.academicYear - Math.floor((semester - 1) / 2);

/** Whether a program has this semester in this term (odd semesters from July, even from January). */
export const semesterRunsIn = (semester: number, term: Term) => semester % 2 === term.half % 2;
