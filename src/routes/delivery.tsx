import { createFileRoute } from '@tanstack/react-router';

import { validateDeliverySearch } from '@/lib/deliverySearch';

// The page itself is in delivery.lazy.tsx, downloaded only when someone opens it.
export const Route = createFileRoute('/delivery')({
  validateSearch: validateDeliverySearch,
});
