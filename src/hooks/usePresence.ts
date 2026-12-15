import { useEffect, useRef } from 'react';
import { useRouterState } from '@tanstack/react-router';

// Tells the server that a signed-in staff member is using Vertex (POST /api/me, action
// "ping"), for the Team page's Login Activity: once per page opened, and every two minutes
// while the tab is in view and they have touched it in the last five minutes. A tab left open
// in the background does not count as use.

const BEAT_MS = 2 * 60_000;
const IDLE_MS = 5 * 60_000;

const ping = (path: string) =>
  fetch('/api/me', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'ping', path }),
    keepalive: true,
  }).catch(() => undefined);

export function usePresence(signedIn: boolean) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const lastInput = useRef(Date.now());

  // A page opened.
  useEffect(() => {
    if (signedIn) void ping(path);
  }, [signedIn, path]);

  // Still using it.
  useEffect(() => {
    if (!signedIn) return;
    const touched = () => {
      lastInput.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    for (const name of events) window.addEventListener(name, touched, { passive: true });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastInput.current < IDLE_MS) {
        void ping('');
      }
    }, BEAT_MS);
    return () => {
      window.clearInterval(timer);
      for (const name of events) window.removeEventListener(name, touched);
    };
  }, [signedIn]);
}
