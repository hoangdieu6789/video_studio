import type { Track } from '@vs/timeline';

/** Pixels and lanes for the manual timeline (zoom in px per second; frames are the unit of the project). */

export const PX_PER_SECOND_MIN = 10;
export const PX_PER_SECOND_MAX = 400;
const clampZoom = (v: number) => Math.min(PX_PER_SECOND_MAX, Math.max(PX_PER_SECOND_MIN, v));

/** Zoom that shows the whole video in `width` px. */
export function fitPxPerSecond(totalFrames: number, fps: number, width: number): number {
  if (totalFrames <= 0) return 100;
  return clampZoom(Math.round(width / (totalFrames / fps)));
}

export const xOfFrame = (frame: number, pxPerSecond: number, fps: number) => (frame / fps) * pxPerSecond;

export function frameAtX(x: number, pxPerSecond: number, fps: number, maxFrame: number): number {
  return Math.min(maxFrame, Math.max(0, Math.round((x / pxPerSecond) * fps)));
}

export function zoomStep(pxPerSecond: number, dir: 1 | -1): number {
  return clampZoom(Math.round(dir > 0 ? pxPerSecond * 1.5 : pxPerSecond / 1.5));
}

/** Seconds between ruler labels, so labels sit at least 60 px apart. */
export function rulerStep(pxPerSecond: number): number {
  return [0.5, 1, 2, 5, 10, 30, 60].find((s) => s * pxPerSecond >= 60) ?? 60;
}

/** A press becomes a drag after this many pixels (from OpenFilm's timeline-drag). */
export const DRAG_THRESHOLD_PX = 5;
export const dragLifted = (dx: number, dy: number) => Math.hypot(dx, dy) > DRAG_THRESHOLD_PX;

export type LaneRole = 'text' | 'main' | 'voice' | 'music' | 'sound';
export interface Lane {
  id: string;
  role: LaneRole;
  track: Track;
}

const audioRole = (t: Track): LaneRole => (t.id === 'voiceover' || t.id === 'narration' ? 'voice' : t.id === 'music' ? 'music' : 'sound');
const AUDIO_ORDER: LaneRole[] = ['voice', 'music', 'sound'];

/** CapCut order: text / overlay tracks on top (newest highest), the main video, then voice, music, other sounds. */
export function lanesOf(tracks: Track[]): Lane[] {
  const top = tracks
    .filter((t) => t.kind === 'overlay')
    .reverse()
    .map((t) => ({ id: t.id, role: 'text' as const, track: t }));
  const main = tracks.filter((t) => t.kind === 'video').map((t) => ({ id: t.id, role: 'main' as const, track: t }));
  const sound = tracks
    .filter((t) => t.kind === 'audio')
    .map((t) => ({ id: t.id, role: audioRole(t), track: t }))
    .sort((a, b) => AUDIO_ORDER.indexOf(a.role) - AUDIO_ORDER.indexOf(b.role));
  return [...top, ...main, ...sound];
}
