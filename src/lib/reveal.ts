// #1 Orchestrated entrance and #4 / #17 card reveal, for every card on the site at once.
//
// Every card (an element with the `shadow-card` class, or `data-reveal-card`) is marked as it
// appears in the page, before it paints:
//   - first visit of the session, on screen: it rises in from a blur after the intro has gone,
//     the cards on screen one after another (top to bottom, left to right);
//   - later (other pages, other tabs), on screen: a short fade;
//   - below the fold: hidden until it scrolls into view, then it rises in, once.
// Cards inside another card, floating ones (menus, the loading pill) and hidden ones are left
// alone. The marks are data attributes React does not manage, so re-renders keep them.
// `html.entered` is set once the first entrance has played (and kept for the session).

import { ENTERED_KEY, STAGGER, prefersReducedMotion } from '@/lib/motion';

const CARD = '.shadow-card, [data-reveal-card]';
/** Cards on screen at once come in this far apart, at most this many steps. */
const STEP = STAGGER.section;
const MAX_STEPS = 6;
/** How long the first entrance takes before later mounts switch to a short fade. */
const ENTRANCE_MS = 1300;

type Mark = 'wait' | 'in' | 'quick' | 'skip';

function setMark(element: HTMLElement, mark: Mark, delay = 0) {
  if (delay) element.style.setProperty('--reveal-delay', `${delay}ms`);
  element.dataset.reveal = mark;
}

export function startReveal() {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
  const root = document.documentElement;
  if (prefersReducedMotion()) {
    root.classList.add('entered');
    return;
  }

  let entered = false;
  try {
    entered = sessionStorage.getItem(ENTERED_KEY) === '1';
  } catch {
    // Storage blocked: play the entrance on each load.
  }
  if (entered) root.classList.add('entered');
  const introGone = () => root.classList.contains('splash-gone');
  /** First-visit cards held behind the intro, revealed together when it goes. */
  let held: HTMLElement[] = [];

  const markEntered = () => {
    if (entered) return;
    entered = true;
    root.classList.add('entered');
    try {
      sessionStorage.setItem(ENTERED_KEY, '1');
    } catch {
      // Not kept: the next load plays the entrance again.
    }
  };

  const revealTogether = (cards: HTMLElement[]) => {
    const ordered = [...cards].sort((a, b) => {
      const x = a.getBoundingClientRect();
      const y = b.getBoundingClientRect();
      return Math.round(x.top / 24) - Math.round(y.top / 24) || x.left - y.left;
    });
    ordered.forEach((card, index) => setMark(card, 'in', Math.min(index, MAX_STEPS) * STEP));
  };

  const onIntroGone = () => {
    if (held.length) revealTogether(held);
    held = [];
    window.setTimeout(markEntered, ENTRANCE_MS);
  };
  if (introGone()) onIntroGone();
  else {
    const watch = new MutationObserver(() => {
      if (!introGone()) return;
      watch.disconnect();
      onIntroGone();
    });
    watch.observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  const scrolled = new IntersectionObserver(
    (entries) => {
      const shown = entries
        .filter((entry) => entry.isIntersecting)
        .map((entry) => entry.target as HTMLElement);
      for (const card of shown) scrolled.unobserve(card);
      if (shown.length) revealTogether(shown);
    },
    { rootMargin: '0px 0px -6% 0px', threshold: 0.06 }
  );

  const consider = (card: HTMLElement) => {
    if (card.dataset.reveal || card.hasAttribute('data-no-reveal')) return;
    // Inside another card: its card brings it in.
    const parent = card.parentElement?.closest<HTMLElement>(CARD);
    if (parent) return setMark(card, 'skip');
    const style = getComputedStyle(card);
    if (
      style.position === 'fixed' ||
      style.position === 'absolute' ||
      style.animationName !== 'none'
    )
      return setMark(card, 'skip');
    const box = card.getBoundingClientRect();
    if (!box.width && !box.height) return setMark(card, 'skip');
    const onScreen = box.top < window.innerHeight && box.bottom > 0;
    if (!onScreen) {
      setMark(card, 'wait');
      scrolled.observe(card);
    } else if (entered) {
      setMark(card, 'quick');
    } else if (!introGone()) {
      setMark(card, 'wait');
      held.push(card);
    } else {
      return card;
    }
    return undefined;
  };

  const scan = (nodes: Iterable<Node>) => {
    const fresh: HTMLElement[] = [];
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) continue;
      const cards = node.matches(CARD) ? [node] : [];
      cards.push(...node.querySelectorAll<HTMLElement>(CARD));
      for (const card of cards) {
        const now = consider(card);
        if (now) fresh.push(now);
      }
    }
    // First entrance, intro gone: the cards on screen come in together, in order.
    if (fresh.length) revealTogether(fresh);
  };

  new MutationObserver((records) => {
    const added: Node[] = [];
    for (const record of records) added.push(...record.addedNodes);
    if (added.length) scan(added);
  }).observe(document.body, { childList: true, subtree: true });
  scan([document.body]);
}
