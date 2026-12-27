import type { AudioItem, CaptionWord, Project } from './schema.ts';
import { STYLE_PRESETS } from './presets.ts';

/** The voice-over lives on its own audio track so it can be replaced or removed in one step. */
export const VOICEOVER_TRACK = 'voiceover';

export interface VoiceoverInput {
  assetId: string;
  durationMs: number;
  /** Word timings of the voice (from whisper), in timeline time because the voice starts at 0. */
  words: CaptionWord[];
  lang: 'en' | 'vi';
  /** Volume for the original clips while the voice plays (e.g. 0.2), or null to keep it. */
  duckVideo: number | null;
}

function visualEndFrame(project: Project): number {
  let end = 0;
  for (const t of project.tracks) if (t.kind === 'video') for (const i of t.items) end = Math.max(end, i.startFrame + i.durationFrames);
  return end;
}

function setVideoVolume(project: Project, volume: number): Project['tracks'] {
  return project.tracks.map((t) =>
    t.kind === 'video' ? { ...t, items: t.items.map((i) => (i.type === 'video' ? { ...i, volume } : i)) } : t,
  );
}

/** Put a generated voice on the timeline: new audio track, captions from its words, AI voice label. */
export function applyVoiceover(project: Project, v: VoiceoverInput): Project {
  const fps = project.fps;
  const voiceFrames = Math.max(1, Math.ceil((v.durationMs / 1000) * fps));
  const videoEnd = visualEndFrame(project);
  // Never make the video longer than the clips: cut the voice (and its captions) at the end.
  const durationFrames = videoEnd > 0 ? Math.min(voiceFrames, videoEnd) : voiceFrames;
  const endMs = (durationFrames / fps) * 1000;
  const words = v.words.filter((w) => w.startMs < endMs).map((w) => ({ ...w, endMs: Math.min(w.endMs, endMs) }));
  const item: AudioItem = { id: 'vo', type: 'audio', assetId: v.assetId, startFrame: 0, durationFrames, trimInFrame: 0, volume: 1 };
  const base = removeVoiceover(project, { keepLabel: true, keepVolume: v.duckVideo === null });
  const tracks = v.duckVideo === null ? base.tracks : setVideoVolume(base, v.duckVideo);
  const prev = project.captions;
  return {
    ...base,
    tracks: [...tracks, { id: VOICEOVER_TRACK, kind: 'audio', items: [item] }],
    captions: {
      lang: v.lang,
      styleId: prev?.styleId ?? STYLE_PRESETS[project.style].captionStyle,
      maxWordsPerPage: prev?.maxWordsPerPage ?? 3,
      y: prev?.y ?? 70,
      words,
    },
    disclosure: { ...project.disclosure, aiVoice: true },
  };
}

export function getVoiceover(project: Project): AudioItem | null {
  const item = project.tracks.find((t) => t.id === VOICEOVER_TRACK)?.items[0];
  return item?.type === 'audio' ? item : null;
}

/** Remove the voice-over, put the original sound back to full and clear the AI voice label. */
export function removeVoiceover(project: Project, opts: { keepLabel?: boolean; keepVolume?: boolean } = {}): Project {
  const hadVoice = Boolean(getVoiceover(project));
  const next: Project = { ...project, tracks: project.tracks.filter((t) => t.id !== VOICEOVER_TRACK) };
  if (hadVoice && !opts.keepVolume) next.tracks = setVideoVolume(next, 1);
  if (!opts.keepLabel) next.disclosure = { ...project.disclosure, aiVoice: false };
  return next;
}

/**
 * Split a script into chunks a TTS model reads well: sentences first, then commas, then spaces.
 * Every chunk is at most `maxChars` long (unless a single word is longer).
 */
export function splitScript(text: string, maxChars = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]+["”')\]]*|[^.!?…]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
  const pieces: string[] = [];
  const splitLong = (s: string, seps: RegExp[]): string[] => {
    if (s.length <= maxChars || !seps.length) return [s];
    const [sep, ...rest] = seps;
    const parts = s.split(sep!).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) return splitLong(s, rest);
    const out: string[] = [];
    let cur = '';
    for (const p of parts) {
      const next = cur ? `${cur} ${p}` : p;
      if (next.length <= maxChars) cur = next;
      else {
        if (cur) out.push(cur);
        cur = p;
      }
    }
    if (cur) out.push(cur);
    return out.flatMap((o) => splitLong(o, rest));
  };
  for (const s of sentences) pieces.push(...splitLong(s, [/(?<=[,;:])\s+/, /\s+/]));
  // Join short neighbours back together.
  const out: string[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    if (last && `${last} ${p}`.length <= maxChars) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
  }
  return out;
}
