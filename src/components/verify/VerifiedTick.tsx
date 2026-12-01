// The blue tick: a student whose coding profiles campus staff or HQ have checked (every linked
// profile), or one profile that has been checked. Vertex blue, with a white check.

import { cn } from '@/lib/utils';

export function VerifiedTick({
  title = 'Coding profiles verified',
  className,
}: {
  title?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={title}
      className={cn('inline-block size-4 shrink-0 align-[-0.15em]', className)}
    >
      <title>{title}</title>
      {/* The rosette, as on verified accounts, then the check. */}
      <path
        fill="var(--color-brand-500)"
        d="M12 1.5l2.4 1.8 3-.2 1 2.8 2.6 1.5-.6 2.9 1.2 2.7-2.2 2 .1 3-2.9.7-1.6 2.6-2.8-1-2.8 1-1.6-2.6-2.9-.7.1-3-2.2-2 1.2-2.7-.6-2.9 2.6-1.5 1-2.8 3 .2z"
      />
      <path
        d="M7.6 12.3l3 3 5.8-6.1"
        fill="none"
        stroke="#fff"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
