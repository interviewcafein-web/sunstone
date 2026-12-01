import { useEffect, useRef, useState } from 'react';

import { DURATION } from '@/lib/motion';

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs `start` once the intro animation in index.html has gone, so counting happens in view. */
export function afterIntro(start: () => void): () => void {
  const root = document.documentElement;
  if (root.classList.contains('splash-gone')) {
    start();
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (!root.classList.contains('splash-gone')) return;
    observer.disconnect();
    start();
  });
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/**
 * #5 Count-up: a number that counts from its previous value to the new one (from 0 when it
 * first shows), easing out over 0.8s once the intro has gone. `format` writes it as it counts
 * ("71%", "₹18,420", "4.5"); `decimals` keeps that many places while counting.
 */
export function CountUp({
  value,
  duration = DURATION.slow,
  decimals = 0,
  format = (shown: number) =>
    shown.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }),
}: {
  value: number;
  duration?: number;
  decimals?: number;
  format?: (value: number) => string;
}) {
  const [display, setDisplay] = useState(0);
  const current = useRef(0);
  const factor = 10 ** decimals;

  useEffect(() => {
    if (prefersReducedMotion()) {
      current.current = value;
      setDisplay(value);
      return;
    }

    let frame = 0;
    const stopWaiting = afterIntro(() => {
      const from = current.current;
      const startedAt = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        // Ease-out expo, as the rest of the site's entrances.
        const eased = progress === 1 ? 1 : 1 - 2 ** (-10 * progress);
        current.current = Math.round((from + (value - from) * eased) * factor) / factor;
        setDisplay(current.current);
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });

    return () => {
      stopWaiting();
      cancelAnimationFrame(frame);
    };
  }, [value, duration, factor]);

  return (
    <>
      <span aria-hidden className="tabular-nums">
        {format(display)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
