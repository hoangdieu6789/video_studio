import { audioDefaults, type AudioItem, type CaptionWord, type Project } from './schema.ts';
import { projectDurationFrames } from './project.ts';

/**
 * Narration: short voice lines placed at given moments (an intro, a line at each chapter of a
 * compilation). New commentary is what makes a compilation more than reused clips.
 */
export const NARRATION_TRACK = 'narration';

export interface NarrationLine {
  atFrame: number;
  assetId: string;
  durationMs: number;
  /** Word timings inside the line (ms from the line start). */
  words: CaptionWord[];
}

/** Replace the narration with these lines. Lines that do not fit inside the video are skipped. */
export function addNarration(project: Project, lines: NarrationLine[]): Project {
  const fps = project.fps;
  const rest = project.tracks.filter((t) => t.id !== NARRATION_TRACK);
  const end = projectDurationFrames({ ...project, tracks: rest });
  // Existing voice-overs (a short's own voice in a compilation): never talk over them.
  const voices = rest.filter((t) => t.kind === 'audio' && t.id.startsWith('voiceover')).flatMap((t) => t.items);
  const items: AudioItem[] = [];
  let words = [...(project.captions?.words ?? [])];
  for (const [i, l] of lines.entries()) {
    const frames = Math.max(1, Math.ceil((l.durationMs / 1000) * fps));
    if (l.atFrame + frames > end) continue;
    if (voices.some((v) => v.startFrame < l.atFrame + frames && v.startFrame + v.durationFrames > l.atFrame)) continue;
    items.push({ ...audioDefaults, id: `narration-${i + 1}`, type: 'audio', assetId: l.assetId, startFrame: l.atFrame, durationFrames: frames });
    const startMs = Math.round((l.atFrame / fps) * 1000);
    const endMs = startMs + l.durationMs;
    words = words.filter((w) => w.startMs < startMs || w.startMs >= endMs);
    words.push(...l.words.map((w) => ({ text: w.text, startMs: w.startMs + startMs, endMs: w.endMs + startMs })));
  }
  const next: Project = { ...project, tracks: items.length ? [...rest, { id: NARRATION_TRACK, kind: 'audio', items }] : rest };
  if (!items.length) return next;
  next.disclosure = { ...project.disclosure, aiVoice: true };
  if (project.captions) next.captions = { ...project.captions, words: words.sort((a, b) => a.startMs - b.startMs) };
  return next;
}

/** [start, end) frames where narration plays; the clips' own sound dips there. */
export function narrationFrames(project: Project): [number, number][] {
  return (project.tracks.find((t) => t.id === NARRATION_TRACK)?.items ?? []).map((i) => [i.startFrame, i.startFrame + i.durationFrames]);
}
