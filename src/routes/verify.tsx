import { createFileRoute } from '@tanstack/react-router';

export interface VerifySearch {
  campus?: string;
  batch?: string;
  /** To check (default), verified or everyone. */
  show?: 'done' | 'all';
  q?: string;
}

// Checking students' coding profiles (src/pages/VerifyPage.tsx); the page is in verify.lazy.tsx.
export const Route = createFileRoute('/verify')({
  validateSearch: (search: Record<string, unknown>): VerifySearch => ({
    campus: typeof search.campus === 'string' && search.campus ? search.campus : undefined,
    batch: typeof search.batch === 'string' && search.batch ? search.batch : undefined,
    show: search.show === 'done' || search.show === 'all' ? search.show : undefined,
    q: typeof search.q === 'string' && search.q ? search.q : undefined,
  }),
});
