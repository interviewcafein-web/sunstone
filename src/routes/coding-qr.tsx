import { createFileRoute } from '@tanstack/react-router';

import { RequireLogin } from '@/components/common/RequireLogin';
import CodingQrPage from '@/pages/CodingQrPage';

// Staff: a QR code for the student coding-profiles form, to show in class.
export const Route = createFileRoute('/coding-qr')({
  component: () => (
    <RequireLogin>
      <CodingQrPage />
    </RequireLogin>
  ),
});
