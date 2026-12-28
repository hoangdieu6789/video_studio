'use client';

import { useEffect } from 'react';
import { countsAsWork, WORK_TICK_SECONDS } from '@vs/core/per-hour';

/**
 * Count active editing time for a project: every tick, if the page is visible and the user clicked,
 * typed or scrolled in the last 2 minutes, add one tick on the server. A forgotten tab adds nothing.
 */
export function useWorkTimer(projectId: string) {
  useEffect(() => {
    let lastActivity = Date.now();
    const mark = () => {
      lastActivity = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const e of events) window.addEventListener(e, mark, { passive: true });
    const id = setInterval(() => {
      if (!countsAsWork({ now: Date.now(), lastActivity, visible: document.visibilityState === 'visible' })) return;
      void fetch(`/api/projects/${projectId}/work`, { method: 'POST', keepalive: true }).catch(() => {});
    }, WORK_TICK_SECONDS * 1000);
    return () => {
      clearInterval(id);
      for (const e of events) window.removeEventListener(e, mark);
    };
  }, [projectId]);
}
