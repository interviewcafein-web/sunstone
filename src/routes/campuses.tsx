import { createFileRoute } from '@tanstack/react-router';

import { CAMPUS_VIEWS, type CampusSearch, type CampusViewId } from '@/lib/campusHub';

export type { CampusSearch as AssessmentsSearch } from '@/lib/campusHub';

const positive = (value: unknown) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
};
const text = (value: unknown, max = 60) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, max)
    : typeof value === 'number'
      ? String(value)
      : undefined;

/** The old campus page's tabs and the old PRIME Coding page's tabs, as sections here. */
const OLD_TABS: Record<string, CampusViewId> = {
  overview: 'overview',
  subject: 'mock',
  modules: 'practice',
  exams: 'exam',
  attendance: 'attendance',
  students: 'students',
  amcat: 'amcat',
  readiness: 'readiness',
  delivery: 'syllabus',
  movement: 'cohort',
};

// Campuses: the one page for a campus (or every campus), program and batch, section by section.
// It took over the old Campuses page, the 360° View (/insights) and PRIME Coding (/prime), so
// their addresses still open the same view here.
export const Route = createFileRoute('/campuses')({
  validateSearch: (search: Record<string, unknown>): CampusSearch => {
    const view = text(search.view);
    const tab = text(search.tab);
    // The old campus page kept program and year together: "BCA:2025", "BCA:" or "2025".
    let program = text(search.program, 40);
    let batch = positive(search.batch);
    const raw = text(search.batch, 30);
    if (raw && raw.includes(':')) {
      const [name, year] = raw.split(':');
      program = program ?? (name || undefined);
      batch = positive(year);
    }
    const pass = Number(search.pass);
    return {
      view: CAMPUS_VIEWS.some((item) => item.id === view)
        ? (view as CampusViewId)
        : tab
          ? OLD_TABS[tab]
          : undefined,
      campus: positive(search.campus),
      campusName: text(search.campusName, 120),
      program,
      batch,
      test:
        typeof search.test === 'string' && /^\d+(,\d+)*$/.test(search.test)
          ? search.test
          : typeof search.test === 'number'
            ? String(search.test)
            : undefined,
      type: text(search.type),
      year: positive(search.year),
      term:
        search.term === 1 || search.term === '1'
          ? 1
          : search.term === 2 || search.term === '2'
            ? 2
            : undefined,
      q: typeof search.q === 'string' && search.q ? search.q : undefined,
      section: text(search.section, 40),
      cycle: text(search.cycle, 40),
      pass: Number.isInteger(pass) && pass > 0 && pass <= 100 ? pass : undefined,
      track: text(search.track, 40),
      elq: search.elq === 'apt' || search.elq === 'comm' ? search.elq : undefined,
    };
  },
});
