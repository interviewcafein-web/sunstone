import { createFileRoute, redirect } from '@tanstack/react-router';

// The 360° View is now the Overview of Campuses (src/pages/CampusHubPage.tsx). Its links name
// the campus (/insights?campus=SAGE University&batch=2024), so the name is passed on and turned
// into the campus there.
export const Route = createFileRoute('/insights')({
  beforeLoad: ({ search }) => {
    const { campus, batch } = search as Record<string, unknown>;
    throw redirect({
      to: '/campuses',
      search: {
        campusName: typeof campus === 'string' && campus ? campus : undefined,
        batch: batch ? Number(batch) || undefined : undefined,
      } as never,
      replace: true,
    });
  },
});
