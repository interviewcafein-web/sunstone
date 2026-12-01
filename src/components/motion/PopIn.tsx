// #16 Popovers and menus: fade and grow from 0.96 at their trigger, and shrink away when they
// close. Use inside <AnimatePresence> so the closing animation can play.

import { m, type HTMLMotionProps } from 'motion/react';

import { DURATION, EASE } from '@/lib/motion';

export function PopIn({
  origin = 'top right',
  style,
  ...props
}: HTMLMotionProps<'div'> & { origin?: string }) {
  return (
    <m.div
      initial={{ opacity: 0, scale: 0.96, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 4, transition: { duration: 0.12 } }}
      transition={{ duration: DURATION.fast / 1000 + 0.05, ease: EASE.outQuint }}
      style={{ transformOrigin: origin, ...style }}
      {...props}
    />
  );
}
