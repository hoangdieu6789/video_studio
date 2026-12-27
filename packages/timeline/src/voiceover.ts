import { audioDefaults, type AudioItem, type CaptionWord, type Project } from './schema.ts';
import { STYLE_PRESETS } from './presets.ts';
import { fillToFrames } from './plan.ts';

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
  /** Repeat the clips so the whole voice fits (default: cut the voice at the end of the clips). */
  extendVideo?: boolean;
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
export function applyVoiceover(input: Project, v: VoiceoverInput): Project {
  const fps = input.fps;
  const voiceFrames = Math.max(1, Math.ceil((v.durationMs / 1000) * fps));
  const project = v.extendVideo ? fillToFrames(input, voiceFrames) : input;
  const videoEnd = visualEndFrame(project);
  // Never make the video longer than the clips: cut the voice (and its captions) at the end.
  const durationFrames = videoEnd > 0 ? Math.min(voiceFrames, videoEnd) : voiceFrames;
  const endMs = (durationFrames / fps) * 1000;
  const words = v.words.filter((w) => w.startMs < endMs).map((w) => ({ ...w, endMs: Math.min(w.endMs, endMs) }));
  const item: AudioItem = { ...audioDefaults, id: 'vo', type: 'audio', assetId: v.assetId, startFrame: 0, durationFrames };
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

/**
 * Captions for a voice-over: the text the user wrote (right spelling) with the timings whisper
 * heard. Same word count: 1-to-1. Otherwise each script word gets the time at the same relative
 * character position of the heard speech.
 */
export function scriptWords(heard: CaptionWord[], script: string): CaptionWord[] {
  const tokens = script
    .replace(/\[[^\]]*\]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length || !heard.length) return heard;
  if (tokens.length === heard.length) return heard.map((w, i) => ({ ...w, text: tokens[i]! }));
  // Character positions of heard words -> time, then look up each script word's position.
  const hTotal = heard.reduce((n, w) => n + w.text.length, 0) || 1;
  const anchors: { pos: number; ms: number }[] = [];
  let acc = 0;
  for (const w of heard) {
    anchors.push({ pos: acc / hTotal, ms: w.startMs });
    acc += w.text.length;
    anchors.push({ pos: acc / hTotal, ms: w.endMs });
  }
  const timeAt = (pos: number) => {
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1]!;
      const b = anchors[i]!;
      if (pos <= b.pos) return Math.round(b.pos === a.pos ? b.ms : a.ms + ((pos - a.pos) / (b.pos - a.pos)) * (b.ms - a.ms));
    }
    return anchors[anchors.length - 1]!.ms;
  };
  const sTotal = tokens.reduce((n, t) => n + t.length, 0);
  let pos = 0;
  return tokens.map((text) => {
    const startMs = timeAt(pos / sTotal);
    pos += text.length;
    return { text, startMs, endMs: Math.max(startMs, timeAt(pos / sTotal)) };
  });
}
