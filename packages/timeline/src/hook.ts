import { getHook, relayout } from './editing.ts';
import { projectDurationFrames } from './project.ts';
import type { Project } from './schema.ts';
import { VOICEOVER_TRACK } from './voiceover.ts';

/**
 * Hook check: the first second decides whether people keep watching a Short. Rules are simple and
 * explainable; each issue may carry a one-click fix.
 */

/** Cut `ms` from the start of the video (first clip), moving captions and other items earlier. */
export function trimStart(project: Project, ms: number): Project {
  const next = structuredClone(project);
  const fps = next.fps;
  const main = next.tracks.find((t) => t.kind === 'video');
  const first = main?.items[0];
  if (!main || !first) return next;
  const frames = Math.min(Math.round((ms / 1000) * fps), first.durationFrames - 1);
  if (frames <= 0) return next;
  if (first.type === 'video') first.trimInFrame += Math.round(frames * first.speed);
  first.durationFrames -= frames;
  for (const t of next.tracks) {
    if (t === main) continue;
    for (const i of t.items) {
      if (t.kind === 'overlay' && i.startFrame === 0) continue; // the hook stays at the start
      if (i.startFrame >= frames) i.startFrame -= frames;
      else {
        i.durationFrames = Math.max(1, i.durationFrames - (frames - i.startFrame));
        i.startFrame = 0;
      }
    }
  }
  if (next.captions) {
    const shift = Math.round((frames / fps) * 1000);
    next.captions.words = next.captions.words.filter((w) => w.startMs >= shift).map((w) => ({ ...w, startMs: w.startMs - shift, endMs: w.endMs - shift }));
  }
  return relayout(next);
}

/** End the video at `ms` (cuts or drops the last clips; other items and captions follow). */
export function trimEnd(project: Project, ms: number): Project {
  const next = structuredClone(project);
  const end = Math.max(1, Math.round((ms / 1000) * next.fps));
  for (const t of next.tracks) {
    t.items = t.items.filter((i) => i.startFrame < end);
    for (const i of t.items) i.durationFrames = Math.min(i.durationFrames, end - i.startFrame);
  }
  if (next.captions) next.captions.words = next.captions.words.filter((w) => w.startMs < ms).map((w) => ({ ...w, endMs: Math.min(w.endMs, ms) }));
  return relayout(next);
}

export type HookFix = { kind: 'trimStart'; ms: number } | { kind: 'trimEnd'; ms: number };
export type HookIssueId = 'deadStart' | 'noHook' | 'longHook' | 'deadEnd' | 'tooLong' | 'tooShort';

export interface HookIssue {
  id: HookIssueId;
  /** Seconds, for messages ("no talking for the first 2.5 s"). */
  seconds?: number;
  fix: HookFix | null;
}

const PENALTY: Record<HookIssueId, number> = { deadStart: 30, noHook: 25, longHook: 10, deadEnd: 15, tooLong: 15, tooShort: 10 };
const DEAD_START_MS = 700;
const DEAD_END_MS = 2000;
export const HOOK_MAX_WORDS = 7;

export function applyHookFix(project: Project, fix: HookFix): Project {
  return fix.kind === 'trimStart' ? trimStart(project, fix.ms) : trimEnd(project, fix.ms);
}

export function hookCheck(project: Project): { score: number; issues: HookIssue[] } {
  const issues: HookIssue[] = [];
  const totalMs = (projectDurationFrames(project) / project.fps) * 1000;
  const words = project.captions?.words ?? [];
  // Captions from a voice-over follow the script, not the footage: silence rules do not apply.
  const voiced = project.tracks.some((t) => t.id === VOICEOVER_TRACK);
  if (words.length && !voiced) {
    const first = words[0]!.startMs;
    if (first > DEAD_START_MS) {
      const firstClip = project.tracks.find((t) => t.kind === 'video')?.items[0];
      const cut = first - 150;
      // Only offer the cut if the video stays at least 5 s long (else it becomes "too short").
      issues.push({ id: 'deadStart', seconds: first / 1000, fix: firstClip && totalMs - cut >= 5000 ? { kind: 'trimStart', ms: cut } : null });
    }
    const last = words.at(-1)!.endMs;
    if (totalMs - last > DEAD_END_MS) issues.push({ id: 'deadEnd', seconds: (totalMs - last) / 1000, fix: { kind: 'trimEnd', ms: last + 500 } });
  }
  const hook = getHook(project).trim();
  if (!hook) issues.push({ id: 'noHook', fix: null });
  else if (hook.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length > HOOK_MAX_WORDS) issues.push({ id: 'longHook', fix: null });
  if (project.kind === 'compilation') {
    // long on purpose: no Shorts length rules
  } else if (totalMs > 60_000) issues.push({ id: 'tooLong', seconds: totalMs / 1000, fix: null });
  else if (totalMs > 0 && totalMs < 5000) issues.push({ id: 'tooShort', seconds: totalMs / 1000, fix: null });
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + PENALTY[i.id], 0));
  return { score, issues };
}
