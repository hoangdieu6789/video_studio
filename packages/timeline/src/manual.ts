import { relayout } from './editing.ts';
import { NARRATION_TRACK } from './narration.ts';
import type { CaptionWord, Item, Project, Track } from './schema.ts';
import { VOICEOVER_TRACK } from './voiceover.ts';

/**
 * Hand edits for the manual (CapCut-like) timeline: split, trim, move, delete, snap, J/K/L.
 * Ideas ported from OpenFilm's studio timeline (github.com/openfilm/openfilm, MIT: lib/timeline-edit,
 * lib/timeline-drag, lib/timeline-keys), in frames instead of ms. Rules every edit keeps:
 *  · the main video track stays gap-free (always "magnet"): what follows a trim or a delete closes up;
 *  · clips on one track never overlap: a clip put down where the time is taken goes to a free track;
 *  · captions follow the footage they belong to (remapCaptions), except words of a generated voice.
 * Pure functions: each returns a new project, so each is one undo step in the editor.
 */

/** The shortest a clip can get (0.1 s at 30 fps). */
export const MIN_ITEM_FRAMES = 3;

export interface ManualOpts {
  /** Source length in project frames (videos and audio), to stop a trim past the end of the file. */
  sourceFrames?: (assetId: string) => number | undefined;
}

const isMain = (t: Track) => t.kind === 'video';
const mainOf = (p: Project) => p.tracks.find(isMain);
const endOf = (i: Item) => i.startFrame + i.durationFrames;
const trackOf = (p: Project, id: string) => p.tracks.find((t) => t.items.some((i) => i.id === id));
const speedOf = (i: Item) => (i.type === 'video' ? i.speed : 1);

function freshId(p: Project, base: string): string {
  const taken = new Set(p.tracks.flatMap((t) => t.items.map((i) => i.id)));
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Cut a clip in two at `atFrame` (project time). Null id when the cut is too close to an edge. */
export function splitAt(project: Project, itemId: string, atFrame: number): { project: Project; newId: string | null } {
  const next = structuredClone(project);
  const track = trackOf(next, itemId);
  const idx = track?.items.findIndex((i) => i.id === itemId) ?? -1;
  const it = track?.items[idx];
  if (!track || !it) return { project, newId: null };
  const at = Math.round(atFrame);
  const offset = at - it.startFrame;
  if (offset < MIN_ITEM_FRAMES || it.durationFrames - offset < MIN_ITEM_FRAMES) return { project, newId: null };
  const second = structuredClone(it);
  second.id = freshId(next, it.id);
  second.startFrame = at;
  second.durationFrames = it.durationFrames - offset;
  if (second.type === 'video') second.trimInFrame += Math.round(offset * second.speed);
  if (second.type === 'audio') {
    second.trimInFrame += offset;
    second.fadeInFrames = 0;
  }
  if (second.type === 'video' || second.type === 'image') delete second.transitionIn;
  it.durationFrames = offset;
  if (it.type === 'audio') it.fadeOutFrames = 0;
  track.items.splice(idx + 1, 0, second);
  return { project: next, newId: second.id };
}

/** Move one edge of a clip to `toFrame` (project time). */
export function trimEdge(project: Project, itemId: string, edge: 'start' | 'end', toFrame: number, opts: ManualOpts): Project {
  const next = structuredClone(project);
  const track = trackOf(next, itemId);
  const it = track?.items.find((i) => i.id === itemId);
  if (!track || !it) return project;
  const to = Math.round(toFrame);
  const hasSource = it.type === 'video' || (it.type === 'audio' && !it.loop);
  const src = hasSource && 'assetId' in it ? opts.sourceFrames?.(it.assetId) || (it.type === 'audio' ? it.sourceFrames : 0) || 0 : 0;
  const trimIn = it.type === 'video' || it.type === 'audio' ? it.trimInFrame : 0;
  const speed = speedOf(it);
  // How far the end may go: to the end of the file (if known), and on side tracks to the next clip.
  const others = isMain(track) ? [] : track.items.filter((i) => i !== it);
  if (edge === 'end') {
    let max = Infinity;
    if (src > 0) max = Math.floor((src - trimIn) / speed);
    for (const o of others) if (o.startFrame >= endOf(it)) max = Math.min(max, o.startFrame - it.startFrame);
    it.durationFrames = Math.max(MIN_ITEM_FRAMES, Math.min(max, to - it.startFrame));
  } else {
    let delta = to - it.startFrame;
    // Not before the start of the footage, nor before 0 / the previous clip on side tracks.
    if (hasSource) delta = Math.max(delta, -Math.floor(trimIn / speed));
    if (!isMain(track)) {
      let floor = 0;
      for (const o of others) if (endOf(o) <= it.startFrame) floor = Math.max(floor, endOf(o));
      delta = Math.max(delta, floor - it.startFrame);
    }
    delta = Math.min(delta, it.durationFrames - MIN_ITEM_FRAMES);
    if (it.type === 'video') it.trimInFrame = Math.max(0, it.trimInFrame + Math.round(delta * it.speed));
    if (it.type === 'audio') it.trimInFrame = Math.max(0, it.trimInFrame + delta);
    it.durationFrames -= delta;
    if (!isMain(track)) it.startFrame += delta;
  }
  return isMain(track) ? relayout(next) : next;
}

const overlaps = (items: Item[], start: number, end: number) => items.some((o) => o.startFrame < end && endOf(o) > start);

/** Drop a clip with its start at `toFrame`. Main track: reorder by the clip's middle. Others: free, on a free track. */
export function moveItem(project: Project, itemId: string, toFrame: number): Project {
  const next = structuredClone(project);
  const track = trackOf(next, itemId);
  const it = track?.items.find((i) => i.id === itemId);
  if (!track || !it) return project;
  if (isMain(track)) {
    // Compare with the clips where they are on screen while dragging.
    const center = toFrame + it.durationFrames / 2;
    const rest = track.items.filter((i) => i !== it);
    const index = rest.filter((o) => o.startFrame + o.durationFrames / 2 < center).length;
    rest.splice(index, 0, it);
    track.items = rest;
    return relayout(next);
  }
  const start = Math.max(0, Math.round(toFrame));
  const end = start + it.durationFrames;
  track.items = track.items.filter((i) => i !== it);
  it.startFrame = start;
  const home = overlaps(track.items, start, end) ? next.tracks.find((t) => t.kind === track.kind && !isMain(t) && t !== track && !overlaps(t.items, start, end)) : track;
  if (home) home.items.push(it);
  else
    next.tracks.push({
      id: freshTrackId(next, track.kind),
      kind: track.kind,
      items: [it],
    });
  for (const t of next.tracks) if (!isMain(t)) t.items.sort((a, b) => a.startFrame - b.startFrame);
  return next;
}

function freshTrackId(p: Project, kind: Track['kind']): string {
  const taken = new Set(p.tracks.map((t) => t.id));
  for (let n = 2; ; n++) if (!taken.has(`${kind}-${n}`)) return `${kind}-${n}`;
}

/** Delete clips. The main track closes up; side tracks keep the gap; empty side tracks go away. */
export function deleteItems(project: Project, ids: readonly string[]): Project {
  const gone = new Set(ids);
  const next = structuredClone(project);
  for (const t of next.tracks) t.items = t.items.filter((i) => !gone.has(i.id));
  next.tracks = next.tracks.filter((t) => isMain(t) || t.items.length > 0);
  return relayout(next);
}

/**
 * After a main-track edit: each caption word goes to where its moment of footage now is (by asset and
 * source time), or away when that moment was cut. Words under a generated voice stay put.
 */
export function remapCaptions(before: Project, after: Project): Project {
  if (!before.captions?.words.length) return after;
  const fps = before.fps;
  const ms = (f: number) => (f / fps) * 1000;
  const voiced = before.tracks
    .filter((t) => t.id === VOICEOVER_TRACK || t.id === NARRATION_TRACK)
    .flatMap((t) => t.items)
    .map((i) => [ms(i.startFrame), ms(endOf(i))] as const);
  const windows = (p: Project) =>
    (mainOf(p)?.items ?? []).flatMap((i) =>
      i.type === 'video'
        ? [
            {
              id: i.id,
              assetId: i.assetId,
              start: ms(i.startFrame),
              end: ms(endOf(i)),
              src: ms(i.trimInFrame),
              speed: i.speed,
            },
          ]
        : [],
    );
  const old = windows(before);
  const now = windows(after);
  const words: CaptionWord[] = [];
  for (const w of before.captions.words) {
    if (voiced.some(([a, b]) => w.startMs >= a && w.startMs < b)) {
      words.push(w);
      continue;
    }
    const from = old.find((x) => w.startMs >= x.start && w.startMs < x.end);
    if (!from) {
      words.push(w);
      continue;
    }
    const srcAt = (t: number) => from.src + (t - from.start) * from.speed;
    const s = srcAt(w.startMs);
    const fits = now.filter((x) => x.assetId === from.assetId && s >= x.src && s < x.src + (x.end - x.start) * x.speed);
    const to = fits.find((x) => x.id === from.id) ?? fits.find((x) => x.id.startsWith(from.id)) ?? fits[0];
    if (!to) continue;
    const toTime = (src: number) => Math.round(to.start + (src - to.src) / to.speed);
    words.push({
      text: w.text,
      startMs: toTime(s),
      endMs: Math.min(Math.round(to.end), toTime(srcAt(w.endMs))),
    });
  }
  return {
    ...after,
    captions: {
      ...after.captions!,
      words: words.sort((a, b) => a.startMs - b.startMs),
    },
  };
}

/** Clip edges (except the ones being dragged) plus extra points such as the playhead. */
export function snapTargets(project: Project, exclude: readonly string[], extra: readonly number[] = []): number[] {
  const skip = new Set(exclude);
  const pts = new Set<number>([0, ...extra.map(Math.round)]);
  for (const t of project.tracks) for (const i of t.items) if (!skip.has(i.id)) pts.add(i.startFrame).add(endOf(i));
  return [...pts].sort((a, b) => a - b);
}

/** The nearest target within `threshold` frames, else the frame itself. */
export function snapFrame(frame: number, targets: readonly number[], threshold: number): number {
  let best = frame;
  let dist = threshold + 1;
  for (const t of targets) {
    const d = Math.abs(t - frame);
    if (d <= threshold && d < dist) {
      best = t;
      dist = d;
    }
  }
  return best;
}

/** Every clip start and end (for ↑ / ↓ jumps). */
export function cutPoints(project: Project): number[] {
  return snapTargets(project, []);
}

export function nextCut(points: readonly number[], now: number, dir: 1 | -1): number | null {
  const hit = dir > 0 ? points.find((p) => p > now) : [...points].reverse().find((p) => p < now);
  return hit ?? null;
}

/** J / K / L: L plays forward and doubles (1×, 2×, 4×), J the same backwards, K stops. */
export const SHUTTLE_MAX = 4;
export function shuttleRate(rate: number, key: 'j' | 'k' | 'l'): number {
  if (key === 'k') return 0;
  if (key === 'l') return rate > 0 ? Math.min(SHUTTLE_MAX, rate * 2) : 1;
  return rate < 0 ? Math.max(-SHUTTLE_MAX, rate * 2) : -1;
}
