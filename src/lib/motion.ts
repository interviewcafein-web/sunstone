// Motion tokens: every animation on the Vertex site takes its timing from here (TypeScript) or
// from the matching CSS variables in src/globals.css (--ease-*, --duration-*, --stagger-*).
// ANIMATIONS.md lists each animation and where it is used.

/** Easings, as cubic-bezier control points (motion) and CSS strings. */
export const EASE = {
  /** Entrances: fast start, long soft landing. */
  outExpo: [0.16, 1, 0.3, 1] as const,
  outQuint: [0.22, 1, 0.36, 1] as const,
  /** Loops and sweeps. */
  inOut: [0.65, 0, 0.35, 1] as const,
};
export const EASE_CSS = {
  outExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  outQuint: 'cubic-bezier(0.22, 1, 0.36, 1)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
};

/** Durations in milliseconds. */
export const DURATION = {
  /** Hover, press. */
  fast: 150,
  /** Most entrances. */
  base: 400,
  /** Charts, count-ups, sweeps. */
  slow: 800,
};

/** Gaps between items that come in one after another, in milliseconds. */
export const STAGGER = {
  /** List rows, legend items, words. */
  small: 40,
  /** Cards in a grid, page sections. */
  section: 80,
};

/** The snappy spring for things that slide (the active tab pill). */
export const SPRING = { type: 'spring', stiffness: 260, damping: 26 } as const;

/** The full entrance plays once per browser session; after that, routes just fade in. */
export const ENTERED_KEY = 'vertex.entered';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Recharts series (Bar, Line, Area, Pie): the shared timing, off when the viewer asks for less
 * motion. Recharts takes only named easings, so ease-out stands in for the expo curve.
 */
export const chartMotion = (index = 0) => ({
  isAnimationActive: !prefersReducedMotion(),
  animationBegin: index * STAGGER.section,
  animationDuration: DURATION.slow,
  animationEasing: 'ease-out' as const,
});
