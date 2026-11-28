import { createLazyFileRoute } from '@tanstack/react-router';

import { RequireLogin } from '@/components/common/RequireLogin';
import CampusHubPage from '@/pages/CampusHubPage';

// The Campuses page (and its charts) downloads only when someone opens it.
export const Route = createLazyFileRoute('/campuses')({
  component: () => (
    <RequireLogin>
      <CampusHubPage />
    </RequireLogin>
  ),
});
