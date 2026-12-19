import { createLazyFileRoute } from '@tanstack/react-router';

import { RequireLogin } from '@/components/common/RequireLogin';
import DeliveryPage from '@/pages/DeliveryPage';

export const Route = createLazyFileRoute('/delivery')({
  component: Delivery,
});

function Delivery() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RequireLogin>
      <DeliveryPage
        search={search}
        setSearch={(patch) =>
          navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true })
        }
      />
    </RequireLogin>
  );
}
