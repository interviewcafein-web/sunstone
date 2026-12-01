// #14 Accordion: a panel opens and closes by animating its height (the grid 0fr → 1fr trick,
// so no measuring), its content fading in as it opens.

import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function Collapse({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out-expo)] motion-reduce:transition-none',
        open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
        className
      )}
      aria-hidden={!open}
      // Closed: nothing inside can be tabbed to (React 18 has no typed `inert`).
      {...((open ? {} : { inert: '' }) as Record<string, string>)}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
