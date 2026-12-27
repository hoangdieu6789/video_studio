import type { Health } from './health-types.ts';

export interface SetupCounts {
  assets: number;
  projects: number;
  renders: number;
  accounts: number;
  posts: number;
}

export type SetupStepId = 'worker' | 'whisper' | 'claude' | 'voices' | 'import' | 'export' | 'youtube' | 'post';

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  /** Where to go to do it (in-app page), or null when it is a Terminal command. */
  href: string | null;
}

/** The first-run checklist on the dashboard: tools, then the first video from import to post. */
export function setupSteps(h: Health, c: SetupCounts) {
  const steps: SetupStep[] = [
    { id: 'worker', done: h.worker, href: null },
    { id: 'whisper', done: h.whisper, href: null },
    { id: 'claude', done: h.claude, href: null },
    { id: 'voices', done: h.voicesVi, href: null },
    { id: 'import', done: c.assets > 0, href: '/library' },
    { id: 'export', done: c.renders > 0, href: '/projects' },
    { id: 'youtube', done: c.accounts > 0, href: '/settings' },
    { id: 'post', done: c.posts > 0, href: '/publish' },
  ];
  const done = steps.filter((s) => s.done).length;
  return { steps, done, complete: done === steps.length, next: steps.find((s) => !s.done) ?? null };
}
