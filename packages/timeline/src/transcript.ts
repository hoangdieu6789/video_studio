import type { CaptionWord, Item, Project, VideoItem } from './schema.ts';
import { relayout } from './editing.ts';
import { STYLE_PRESETS } from './presets.ts';

/** Words per asset, in the asset's own (source) time. */
export type Transcripts = Record<string, CaptionWord[]>;

export interface Transcript {
  lang: string | null;
  words: CaptionWord[];
}

interface WhisperJson {
  result?: { language?: string };
  transcription?: { text: string; offsets: { from: number; to: number } }[];
}

/** Non-speech tags like [Music] or (laughs). */
const NOISE = /^[[(].*[\])]$/;

/** Longest plausible time for a spoken word; whisper often stretches a word over the pause after it. */
export function maxWordMs(text: string): number {
  return Math.min(1200, Math.max(350, text.length * 90));
}

/**
 * Parse whisper.cpp `-ml 1 -sow -ojf` output into clean word timings:
 * empty and [noise] tokens dropped, sub-word tokens glued on, times increasing, long words capped.
 */
export function parseWhisperJson(json: unknown): Transcript {
  const data = json as WhisperJson;
  const words: CaptionWord[] = [];
  for (const seg of data.transcription ?? []) {
    const raw = seg.text;
    const text = raw.trim();
    if (!text || NOISE.test(text)) continue;
    const prev = words[words.length - 1];
    if (prev && !raw.startsWith(' ')) {
      prev.text += text;
      prev.endMs = Math.max(prev.endMs, seg.offsets.to);
      continue;
    }
    const startMs = Math.max(seg.offsets.from, prev?.endMs ?? 0);
    words.push({ text, startMs, endMs: Math.max(startMs, seg.offsets.to) });
  }
  for (const w of words) w.endMs = Math.min(w.endMs, w.startMs + maxWordMs(w.text));
  return { lang: data.result?.language ?? null, words };
}

const ms = (frames: number, fps: number) => (frames / fps) * 1000;

/** Source window (ms) a video item shows, and how to map source time to timeline time. */
function windowOf(item: VideoItem, fps: number) {
  const srcStart = ms(item.trimInFrame, fps);
  const srcEnd = srcStart + ms(item.durationFrames, fps) * item.speed;
  const toTimeline = (t: number) => Math.round(ms(item.startFrame, fps) + (t - srcStart) / item.speed);
  return { srcStart, srcEnd, toTimeline };
}

/** Build timeline caption words from per-asset transcripts (main video track only). */
export function captionsFromTranscripts(project: Project, transcripts: Transcripts): CaptionWord[] {
  const out: CaptionWord[] = [];
  const track = project.tracks.find((t) => t.kind === 'video');
  for (const item of track?.items ?? []) {
    if (item.type !== 'video') continue;
    const words = transcripts[item.assetId];
    if (!words) continue;
    const { srcStart, srcEnd, toTimeline } = windowOf(item, project.fps);
    for (const w of words) {
      if (w.startMs < srcStart || w.startMs >= srcEnd) continue;
      out.push({ text: w.text, startMs: toTimeline(w.startMs), endMs: toTimeline(Math.min(w.endMs, srcEnd)) });
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

export interface SilenceOptions {
  /** Pauses longer than this are cut. */
  minGapMs: number;
  /** Speech kept before/after each part, so words are not clipped. */
  padMs: number;
}

/** Time ranges that contain speech, merged across short pauses. */
export function speechRanges(words: CaptionWord[], opts: SilenceOptions): { startMs: number; endMs: number }[] {
  const ranges: { startMs: number; endMs: number }[] = [];
  for (const w of words) {
    const last = ranges[ranges.length - 1];
    if (last && w.startMs - last.endMs <= opts.minGapMs) last.endMs = Math.max(last.endMs, w.endMs);
    else ranges.push({ startMs: w.startMs, endMs: w.endMs });
  }
  return ranges.map((r) => ({ startMs: Math.max(0, r.startMs - opts.padMs), endMs: r.endMs + opts.padMs }));
}

/** Cut the silent parts out of video clips that have a transcript; the track stays gap-free. */
export function cutSilences(project: Project, transcripts: Transcripts, opts: SilenceOptions): Project {
  const next = structuredClone(project);
  const track = next.tracks.find((t) => t.kind === 'video');
  if (!track) return next;
  const fps = next.fps;
  const items: Item[] = [];
  for (const item of track.items) {
    const words = item.type === 'video' ? transcripts[item.assetId] : undefined;
    if (item.type !== 'video' || !words?.length) {
      items.push(item);
      continue;
    }
    const { srcStart, srcEnd } = windowOf(item, fps);
    const ranges = speechRanges(words, opts)
      .map((r) => ({ startMs: Math.max(r.startMs, srcStart), endMs: Math.min(r.endMs, srcEnd) }))
      .filter((r) => r.endMs > r.startMs);
    if (!ranges.length) {
      items.push(item);
      continue;
    }
    ranges.forEach((r, i) => {
      const trimInFrame = Math.round((r.startMs / 1000) * fps);
      const durationFrames = Math.max(1, Math.round(((r.endMs - r.startMs) / 1000 / item.speed) * fps));
      items.push({ ...structuredClone(item), id: ranges.length === 1 ? item.id : `${item.id}-${i + 1}`, trimInFrame, durationFrames });
    });
  }
  track.items = items;
  return relayout(next);
}

/**
 * Replace the text of one caption page (`count` words from `start`). Same word count keeps the
 * timings; a different count spreads the page's time evenly; empty text removes the page.
 */
export function editCaptionPage(words: CaptionWord[], start: number, count: number, text: string): CaptionWord[] {
  const page = words.slice(start, start + count);
  if (!page.length) return words;
  const parts = text.trim().split(/\s+/).filter(Boolean);
  let replaced: CaptionWord[];
  if (!parts.length) replaced = [];
  else if (parts.length === page.length) replaced = page.map((w, i) => ({ ...w, text: parts[i]! }));
  else {
    const s = page[0]!.startMs;
    const e = page[page.length - 1]!.endMs;
    const step = (e - s) / parts.length;
    replaced = parts.map((p, i) => ({ text: p, startMs: Math.round(s + i * step), endMs: Math.round(s + (i + 1) * step) }));
  }
  return [...words.slice(0, start), ...replaced, ...words.slice(start + count)];
}

/** Set the project's captions from transcripts, keeping the user's caption look if there is one. */
export function withCaptions(project: Project, transcripts: Transcripts, lang: 'en' | 'vi'): Project {
  const words = captionsFromTranscripts(project, transcripts);
  const prev = project.captions;
  return {
    ...project,
    captions: {
      lang,
      styleId: prev?.styleId ?? STYLE_PRESETS[project.style].captionStyle,
      maxWordsPerPage: prev?.maxWordsPerPage ?? 3,
      y: prev?.y ?? 70,
      words,
    },
  };
}
