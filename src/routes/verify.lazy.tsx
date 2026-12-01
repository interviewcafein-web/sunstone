import { createLazyFileRoute } from '@tanstack/react-router';

import { RequireLogin } from '@/components/common/RequireLogin';
import VerifyPage from '@/pages/VerifyPage';

export const Route = createLazyFileRoute('/verify')({
  component: () => (
    <RequireLogin>
      <VerifyPage />
    </RequireLogin>
  ),
});
