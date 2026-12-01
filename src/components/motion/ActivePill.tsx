// #3 / #16 Sliding active pill: the highlight behind the active nav item, tab or switch option
// glides to the next one (a shared layout animation), instead of jumping. Place it inside the
// active item, which needs `relative`; give each group its own `id`.

import { m } from 'motion/react';

import { SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';

export function ActivePill({ id, className }: { id: string; className?: string }) {
  return (
    <m.span
      layoutId={id}
      aria-hidden
      transition={SPRING}
      className={cn('absolute inset-0 -z-10 rounded-full', className)}
    />
  );
}
