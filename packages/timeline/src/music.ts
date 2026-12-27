import type { AudioItem, Project } from './schema.ts';

/** Background music lives on its own audio track, like the voice-over. */
export const MUSIC_TRACK = 'music';

export interface MusicInput {
  assetId: string;
  durationMs: number;
  /** 0..1 — music is a bed under speech, so ~0.2-0.3 is usual. */
  volume: number;
  /** Lower the music automatically while someone speaks (from caption timings). */
  duck: boolean;
  /** Who made it and under what license, e.g. "Song by X (CC BY 4.0)". Goes in post descriptions. */
  credit: string;
  /** Music made with AI (needs the AI label on some platforms). */
  aiMade?: boolean;
}

function videoEndFrame(project: Project): number {
  let end = 0;
  for (const t of project.tracks) if (t.kind === 'video') for (const i of t.items) end = Math.max(end, i.startFrame + i.durationFrames);
  return end;
}

/** Add or replace the music bed. It spans the whole video, loops if short, fades in and out. */
export function setMusic(project: Project, m: MusicInput): Project {
  const fps = project.fps;
  const musicFrames = Math.max(1, Math.round((m.durationMs / 1000) * fps));
  const end = videoEndFrame(project) || musicFrames;
  const item: AudioItem = {
    id: 'music',
    type: 'audio',
    assetId: m.assetId,
    startFrame: 0,
    durationFrames: end,
    trimInFrame: 0,
    volume: m.volume,
    loop: musicFrames < end,
    sourceFrames: musicFrames,
    fadeInFrames: Math.round(fps * 0.5),
    fadeOutFrames: Math.round(fps * 1.5),
    duckUnderSpeech: m.duck,
    credit: m.credit.trim().slice(0, 200),
  };
  const rest = project.tracks.filter((t) => t.id !== MUSIC_TRACK);
  return {
    ...project,
    tracks: [...rest, { id: MUSIC_TRACK, kind: 'audio', items: [item] }],
    disclosure: { ...project.disclosure, aiMusic: Boolean(m.aiMade) },
  };
}

export function getMusic(project: Project): AudioItem | null {
  const item = project.tracks.find((t) => t.id === MUSIC_TRACK)?.items[0];
  return item?.type === 'audio' ? item : null;
}

export function removeMusic(project: Project): Project {
  return { ...project, tracks: project.tracks.filter((t) => t.id !== MUSIC_TRACK), disclosure: { ...project.disclosure, aiMusic: false } };
}

/**
 * Speaking ranges [startFrame, endFrame) from the caption words, with gaps under 0.4 s joined,
 * so ducked music does not pump between words.
 */
export function speechFrames(project: Project, joinGapMs = 400): [number, number][] {
  const words = project.captions?.words ?? [];
  const out: [number, number][] = [];
  const toFrame = (ms: number) => Math.round((ms / 1000) * project.fps);
  let cur: [number, number] | null = null;
  for (const w of words) {
    if (cur && w.startMs - cur[1] <= joinGapMs) cur[1] = Math.max(cur[1], w.endMs);
    else {
      if (cur) out.push([toFrame(cur[0]), toFrame(cur[1])]);
      cur = [w.startMs, w.endMs];
    }
  }
  if (cur) out.push([toFrame(cur[0]), toFrame(cur[1])]);
  return out;
}
