import type { Project } from './schema.ts';

/**
 * Editing helpers for the simple editor. The main video track is kept gap-free: clips play one
 * after another, so moving/removing/resizing a clip shifts the ones after it.
 */

const mainTrack = (p: Project) => p.tracks.find((t) => t.kind === 'video');

export function relayout(project: Project): Project {
  const next = structuredClone(project);
  const track = mainTrack(next);
  if (!track) return next;
  let cursor = 0;
  for (const item of track.items) {
    item.startFrame = cursor;
    cursor += item.durationFrames;
  }
  return next;
}

export function moveClip(project: Project, itemId: string, delta: -1 | 1): Project {
  const next = structuredClone(project);
  const track = mainTrack(next);
  if (!track) return next;
  const i = track.items.findIndex((x) => x.id === itemId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= track.items.length) return next;
  [track.items[i], track.items[j]] = [track.items[j]!, track.items[i]!];
  return relayout(next);
}

export function removeClip(project: Project, itemId: string): Project {
  const next = structuredClone(project);
  const track = mainTrack(next);
  if (!track) return next;
  track.items = track.items.filter((x) => x.id !== itemId);
  return relayout(next);
}

export function setClipLength(project: Project, itemId: string, durationFrames: number): Project {
  const next = structuredClone(project);
  const item = mainTrack(next)?.items.find((x) => x.id === itemId);
  if (!item) return next;
  item.durationFrames = Math.max(1, Math.round(durationFrames));
  return relayout(next);
}

const HOOK_TRACK = 'hook';

/** Big text in the first 2.5 seconds ("hook"). Empty text removes it. */
export function setHook(project: Project, text: string): Project {
  const next = structuredClone(project);
  next.tracks = next.tracks.filter((t) => t.id !== HOOK_TRACK);
  const clean = text.trim();
  if (!clean) return next;
  next.tracks.push({
    id: HOOK_TRACK,
    kind: 'overlay',
    items: [{ id: 'hook-text', type: 'text', text: clean.slice(0, 200), startFrame: 0, durationFrames: Math.round(next.fps * 2.5), position: 'top', variant: 'hook' }],
  });
  return next;
}

export function getHook(project: Project): string {
  const item = project.tracks.find((t) => t.id === HOOK_TRACK)?.items[0];
  return item && item.type === 'text' ? item.text : '';
}
