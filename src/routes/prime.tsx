import { createFileRoute, redirect } from '@tanstack/react-router';

// PRIME Coding is now part of Campuses (src/pages/CampusHubPage.tsx); old links and bookmarks
// open the same section there, with the same campus, program, batch and AMCAT choices.
const VIEWS: Record<string, string> = {
  amcat: 'amcat',
  readiness: 'readiness',
  delivery: 'syllabus',
  movement: 'cohort',
};

export const Route = createFileRoute('/prime')({
  beforeLoad: ({ search }) => {
    const { tab, ...rest } = search as Record<string, unknown>;
    throw redirect({
      to: '/campuses',
      search: { ...rest, view: VIEWS[String(tab)] ?? 'amcat' } as never,
      replace: true,
    });
  },
});
