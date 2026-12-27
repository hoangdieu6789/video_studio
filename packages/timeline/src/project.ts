import { audioDefaults, parseProject, type Item, type Project } from './schema.ts';

export function secondsToFrames(seconds: number, fps: number): number {
  return Math.floor(seconds * fps + 1e-9);
}

export function framesToMs(frames: number, fps: number): number {
  return Math.round((frames / fps) * 1000);
}

export interface AssetRef {
  id: string;
  kind: 'video' | 'image' | 'audio';
  durationMs?: number;
}

export interface CreateProjectOptions {
  id: string;
  name: string;
  assets: AssetRef[];
  fps?: number;
  /** Seconds a photo stays on screen. */
  imageSeconds?: number;
  /** Long clips are cut to this length in the first draft. */
  maxClipSeconds?: number;
}

/** First draft: visuals one after another on one track, audio on its own track. */
export function createProject(opts: CreateProjectOptions): Project {
  const fps = opts.fps ?? 30;
  const imageFrames = secondsToFrames(opts.imageSeconds ?? 3, fps);
  const maxFrames = secondsToFrames(opts.maxClipSeconds ?? 60, fps);
  const visual: Item[] = [];
  const audio: Item[] = [];
  let cursor = 0;
  let n = 0;
  for (const a of opts.assets) {
    n += 1;
    if (a.kind === 'audio') {
      const d = Math.max(1, secondsToFrames((a.durationMs ?? 1000) / 1000, fps));
      audio.push({ ...audioDefaults, id: `item-${n}`, type: 'audio', assetId: a.id, startFrame: 0, durationFrames: d, volume: 0.6 });
      continue;
    }
    if (a.kind === 'image') {
      visual.push({
        id: `item-${n}`,
        type: 'image',
        assetId: a.id,
        startFrame: cursor,
        durationFrames: imageFrames,
        fit: 'cover',
        focusX: 0.5,
        effects: [{ type: 'kenburns', source: 'user', fromScale: 1, toScale: 1.15, panX: 0, panY: 0 }],
      });
      cursor += imageFrames;
      continue;
    }
    const d = Math.min(maxFrames, Math.max(1, secondsToFrames((a.durationMs ?? 1000) / 1000, fps)));
    visual.push({
      id: `item-${n}`,
      type: 'video',
      assetId: a.id,
      startFrame: cursor,
      durationFrames: d,
      trimInFrame: 0,
      speed: 1,
      volume: 1,
      fit: 'cover',
      focusX: 0.5,
      effects: [],
    });
    cursor += d;
  }
  const tracks: Project['tracks'] = [{ id: 'video', kind: 'video', items: visual }];
  if (audio.length) tracks.push({ id: 'audio', kind: 'audio', items: audio });
  return parseProject({ version: 1, id: opts.id, name: opts.name, fps, width: 1080, height: 1920, tracks });
}

/** Length of the whole video in frames (at least 1 second). */
export function projectDurationFrames(p: Project): number {
  let end = 0;
  for (const t of p.tracks) for (const i of t.items) end = Math.max(end, i.startFrame + i.durationFrames);
  if (p.captions?.words.length) {
    const last = p.captions.words[p.captions.words.length - 1]!;
    end = Math.max(end, Math.ceil((last.endMs / 1000) * p.fps));
  }
  return Math.max(end, p.fps);
}

export function findItem(p: Project, itemId: string): { track: number; index: number } | null {
  for (let t = 0; t < p.tracks.length; t++) {
    const index = p.tracks[t]!.items.findIndex((i) => i.id === itemId);
    if (index >= 0) return { track: t, index };
  }
  return null;
}
