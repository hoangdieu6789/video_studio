import { relayout, setHook } from './editing.ts';
import { projectDurationFrames } from './project.ts';
import type { CaptionWord, Item, Project, Track } from './schema.ts';

/**
 * Compilations: several finished shorts joined into one long video with chapters. Long videos
 * earn watch hours (the 8,000 h YPP path) and pay much more per view than Shorts.
 */

const HOOK_TRACK = 'hook';
const CHAPTER_TRACK = 'chapters';
const CARD_SECONDS = 2.5;

export function buildCompilation(input: { id: string; name: string; sources: Project[]; chapterTitles?: string[]; hook?: string }): Project {
  const first = input.sources[0];
  if (!first) throw new Error('a compilation needs at least one video');
  const fps = first.fps;
  const main: Item[] = [];
  const overlays: Item[] = [];
  const cards: Item[] = [];
  const audioTracks: Track[] = [];
  const words: CaptionWord[] = [];
  const chapters: Project['chapters'] = [];
  const disclosure = { syntheticScenes: false, aiVoice: false, aiMusic: false };
  let offset = 0;

  input.sources.forEach((src, i) => {
    const length = projectDurationFrames(src);
    const prefix = `s${i + 1}-`;
    const title = (input.chapterTitles?.[i] ?? src.name).trim().slice(0, 100) || src.name;
    chapters.push({ title, startFrame: offset });
    // The hook (white box, top) covers the first seconds: the first card waits for it.
    const hookFrames = i === 0 && input.hook?.trim() ? Math.round(fps * CARD_SECONDS) : 0;
    const cardFrames = Math.min(length - hookFrames, Math.round(fps * CARD_SECONDS));
    if (cardFrames > 0) cards.push({ id: `${prefix}chapter`, type: 'text', text: title.slice(0, 200), startFrame: offset + hookFrames, durationFrames: cardFrames, position: 'top', variant: 'label' });
    for (const t of src.tracks) {
      if (t.id === HOOK_TRACK) continue; // each short's hook is replaced by the chapter card
      const moved = t.items
        .filter((it) => it.startFrame < length)
        .map((it) => ({ ...structuredClone(it), id: `${prefix}${it.id}`, startFrame: it.startFrame + offset, durationFrames: Math.min(it.durationFrames, length - it.startFrame) }));
      if (t.kind === 'video') main.push(...moved);
      else if (t.kind === 'overlay') overlays.push(...moved);
      else if (moved.length) audioTracks.push({ id: `${t.id}-s${i + 1}`, kind: 'audio', items: moved });
    }
    const shiftMs = Math.round((offset / fps) * 1000);
    for (const w of src.captions?.words ?? []) words.push({ text: w.text, startMs: w.startMs + shiftMs, endMs: w.endMs + shiftMs });
    disclosure.syntheticScenes ||= src.disclosure.syntheticScenes;
    disclosure.aiVoice ||= src.disclosure.aiVoice;
    disclosure.aiMusic ||= src.disclosure.aiMusic;
    offset += length;
  });

  const withCaptions = input.sources.find((s) => s.captions);
  const project: Project = {
    version: 1,
    id: input.id,
    name: input.name.slice(0, 120),
    fps,
    width: first.width,
    height: first.height,
    style: first.style,
    kind: 'compilation',
    chapters,
    tracks: [
      { id: 'main', kind: 'video', items: main },
      ...(overlays.length ? [{ id: 'overlays', kind: 'overlay' as const, items: overlays }] : []),
      { id: CHAPTER_TRACK, kind: 'overlay', items: cards },
      ...audioTracks,
    ],
    captions: withCaptions?.captions ? { ...withCaptions.captions, words } : undefined,
    disclosure,
  };
  const laid = relayout(project);
  return input.hook?.trim() ? setHook(laid, input.hook) : laid;
}

function clock(totalSeconds: number): string {
  const s = Math.floor(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Chapter lines for the description ("0:00 Title"). YouTube only shows chapters with 3 or more,
 * the first at 0:00 and each at least 10 s; otherwise this is empty.
 */
export function chapterList(project: Project): string {
  const ch = project.chapters;
  if (ch.length < 3 || ch[0]!.startFrame !== 0) return '';
  const total = projectDurationFrames(project);
  for (let i = 0; i < ch.length; i++) {
    const end = ch[i + 1]?.startFrame ?? total;
    if ((end - ch[i]!.startFrame) / project.fps < 10) return '';
  }
  return ch.map((c) => `${clock(c.startFrame / project.fps)} ${c.title}`).join('\n');
}

/** Length against the 8-minute goal (mid-roll ads) and the 3-minute Shorts limit. */
export function compilationStats(project: Project) {
  const seconds = projectDurationFrames(project) / project.fps;
  const minutes = Math.round((seconds / 60) * 10) / 10;
  return { minutes, goalMinutes: 8, ratio: Math.min(1, minutes / 8), isLongForm: seconds > 180 };
}
