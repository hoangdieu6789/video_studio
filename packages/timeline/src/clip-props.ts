import { relayout } from './editing.ts';
import { MIN_ITEM_FRAMES, remapCaptions, type ManualOpts } from './manual.ts';
import type { Item, Project, TextItem, VisualItem } from './schema.ts';

/**
 * The properties panel of the manual editor: speed, volume, fades, replace the file, text.
 * Each returns a new project (one undo step); main-track changes keep the track gap-free and the
 * captions with their footage.
 */

export const SPEED_MIN = 0.25;
export const SPEED_MAX = 4;

function edit(project: Project, id: string, fn: (it: Item, isMain: boolean) => Item | null): Project {
  const next = structuredClone(project);
  for (const t of next.tracks) {
    const i = t.items.findIndex((x) => x.id === id);
    if (i < 0) continue;
    const out = fn(t.items[i]!, t.kind === 'video');
    if (!out) return project;
    t.items[i] = out;
    return t.kind === 'video' ? remapCaptions(project, relayout(next)) : next;
  }
  return project;
}

/** Same footage, new speed: 2x plays it in half the time. */
export function setClipSpeed(project: Project, id: string, speed: number, _opts: ManualOpts): Project {
  const s = Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(speed * 100) / 100));
  return edit(project, id, (it) => {
    if (it.type !== 'video') return null;
    const footage = it.durationFrames * it.speed;
    return { ...it, speed: s, durationFrames: Math.max(MIN_ITEM_FRAMES, Math.round(footage / s)) };
  });
}

/** 0 = mute, 1 = as recorded, 2 = twice as loud. */
export function setItemVolume(project: Project, id: string, volume: number): Project {
  const v = Math.min(2, Math.max(0, volume));
  return edit(project, id, (it) => (it.type === 'video' || it.type === 'audio' ? { ...it, volume: v } : null));
}

/** Fade in / out of a sound, in frames; together never longer than the sound. */
export function setFades(project: Project, id: string, inFrames: number, outFrames: number): Project {
  return edit(project, id, (it) => {
    if (it.type !== 'audio') return null;
    let a = Math.max(0, Math.round(inFrames));
    let b = Math.max(0, Math.round(outFrames));
    if (a + b > it.durationFrames) {
      const k = it.durationFrames / (a + b);
      a = Math.floor(a * k);
      b = Math.floor(b * k);
    }
    return { ...it, fadeInFrames: a, fadeOutFrames: b };
  });
}

/** Put another video or picture in the same place, from its start. A shorter video shortens the clip. */
export function replaceAsset(project: Project, id: string, asset: { id: string; kind: 'video' | 'image' }, opts: ManualOpts): Project {
  return edit(project, id, (it) => {
    if (it.type !== 'video' && it.type !== 'image') return null;
    const keep = { id: it.id, startFrame: it.startFrame, fit: it.fit, focusX: it.focusX, effects: it.effects, transitionIn: it.transitionIn };
    if (asset.kind === 'image') return { ...keep, type: 'image', assetId: asset.id, durationFrames: it.durationFrames } satisfies VisualItem;
    const speed = it.type === 'video' ? it.speed : 1;
    const src = opts.sourceFrames?.(asset.id);
    const max = src ? Math.floor(src / speed) : Infinity;
    return {
      ...keep,
      type: 'video',
      assetId: asset.id,
      trimInFrame: 0,
      speed,
      volume: it.type === 'video' ? it.volume : 1,
      durationFrames: Math.max(MIN_ITEM_FRAMES, Math.min(max, it.durationFrames)),
    } satisfies VisualItem;
  });
}

export function setTextProps(project: Project, id: string, patch: Partial<Pick<TextItem, 'text' | 'position' | 'variant'>>): Project {
  return edit(project, id, (it) => {
    if (it.type !== 'text') return null;
    const text = patch.text === undefined ? it.text : patch.text.trim().slice(0, 200);
    if (!text) return null;
    const out: TextItem = { ...it, ...patch, text };
    // Picking a preset place again drops the free (dragged) place.
    if (patch.position) {
      delete out.x;
      delete out.y;
    }
    return out;
  });
}

/** Snap distance to the middle lines, in % of the frame. */
const TEXT_SNAP = 2.5;
const clampPct = (v: number) => Math.min(95, Math.max(5, v));
const snapMid = (v: number) => (Math.abs(v - 50) <= TEXT_SNAP ? 50 : Math.round(v * 10) / 10);

/** Put a text anywhere on the picture: its centre at x% / y% of the frame (kept inside, snaps to the middle). */
export function placeText(project: Project, id: string, x: number, y: number): Project {
  return edit(project, id, (it) => (it.type === 'text' ? { ...it, x: snapMid(clampPct(x)), y: snapMid(clampPct(y)) } : null));
}
