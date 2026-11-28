import { createFileRoute, redirect } from '@tanstack/react-router';

import { RequireLogin } from '@/components/common/RequireLogin';
import HomePage from '@/pages/HomePage';

export interface HomeSearch {
  campus?: string;
  course?: string;
  batch?: string;
  /** The feed's tab: everything, code, projects, PRIME, placements or exams. */
  tab?: string;
}

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value).trim() || undefined
    : undefined;

/** Filters only the Students page has: a link carrying one is an old Students link. */
const STUDENTS_ONLY = ['q', 'sort', 'zone', 'placed', 'group'];

// Home: what students are doing, as a feed, with what is trending beside it. Students was the
// home page before; its old links (with Students-only filters) still open Students.
export const Route = createFileRoute('/')({
  beforeLoad: ({ location }) => {
    const params = new URLSearchParams(location.searchStr);
    if (STUDENTS_ONLY.some((key) => params.get(key))) {
      throw redirect({ href: `/students${location.searchStr}`, replace: true });
    }
  },
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    campus: text(search.campus),
    course: text(search.course),
    batch: text(search.batch),
    tab: text(search.tab),
  }),
  component: () => (
    <RequireLogin>
      <HomePage />
    </RequireLogin>
  ),
});
