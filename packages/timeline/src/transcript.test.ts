import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/whisper-vi.json' with { type: 'json' };
import { parseWhisperJson, captionsFromTranscripts, cutSilences, editCaptionPage, speechRanges, withCaptions } from './transcript.ts';
import { createProject } from './project.ts';
import type { CaptionWord } from './schema.ts';

const w = (text: string, startMs: number, endMs: number): CaptionWord => ({ text, startMs, endMs });

describe('parseWhisperJson', () => {
  it('reads words, language, and drops empty tokens', () => {
    const t = parseWhisperJson(fixture);
    expect(t.lang).toBe('vi');
    expect(t.words[0]).toEqual({ text: 'Của', startMs: 510, endMs: 860 });
    expect(t.words.some((x) => x.text === '')).toBe(false);
    expect(t.words.length).toBe(19);
  });

  it('caps words that swallow a pause (whisper puts silence inside the word before it)', () => {
    const t = parseWhisperJson(fixture);
    const thich = t.words.find((x) => x.text === 'thích,')!;
    expect(thich.startMs).toBe(1140);
    expect(thich.endMs - thich.startMs).toBeLessThan(1000); // was 1720 ms in the raw output
  });

  it('keeps times increasing and glues sub-word tokens to the previous word', () => {
    const t = parseWhisperJson({
      result: { language: 'en' },
      transcription: [
        { text: ' Hel', offsets: { from: 0, to: 100 } },
        { text: 'lo', offsets: { from: 100, to: 200 } },
        { text: ' there', offsets: { from: 150, to: 400 } },
        { text: ' [Music]', offsets: { from: 400, to: 900 } },
      ],
    });
    expect(t.words).toEqual([w('Hello', 0, 200), w('there', 200, 400)]);
  });
});

describe('captionsFromTranscripts', () => {
  it('maps source times to timeline times through trim, start and speed', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 10_000 }, { id: 'b', kind: 'video', durationMs: 10_000 }], maxClipSeconds: 2 });
    // item a: 0-60 frames (0-2 s) of source 0-2 s; item b: 60-120 frames, trimmed to start 1 s into b
    p.tracks[0]!.items[1] = { ...p.tracks[0]!.items[1]!, trimInFrame: 30 } as never;
    const words = captionsFromTranscripts(p, {
      a: [w('one', 500, 800), w('late', 2500, 2800)],
      b: [w('early', 200, 400), w('two', 1500, 1700)],
    });
    expect(words).toEqual([w('one', 500, 800), w('two', 2500, 2700)]);
  });

  it('skips images and assets with no transcript', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'img', kind: 'image' }, { id: 'a', kind: 'video', durationMs: 1000 }] });
    expect(captionsFromTranscripts(p, { a: [w('hi', 100, 300)] })).toEqual([w('hi', 3100, 3300)]);
  });
});

describe('speechRanges', () => {
  it('merges words into ranges, splitting at long gaps, with padding', () => {
    const r = speechRanges([w('a', 1000, 1200), w('b', 1300, 1500), w('c', 4000, 4200)], { minGapMs: 700, padMs: 100 });
    expect(r).toEqual([
      { startMs: 900, endMs: 1600 },
      { startMs: 3900, endMs: 4300 },
    ]);
  });
});

describe('cutSilences', () => {
  it('splits a clip into the parts with speech and closes the gaps', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 10_000 }] });
    const out = cutSilences(p, { a: [w('a', 1000, 1500), w('b', 6000, 6500)] }, { minGapMs: 700, padMs: 0 });
    const items = out.tracks[0]!.items as { trimInFrame: number; startFrame: number; durationFrames: number }[];
    expect(items.map((i) => [i.trimInFrame, i.startFrame, i.durationFrames])).toEqual([
      [30, 0, 15],
      [180, 15, 15],
    ]);
  });

  it('keeps clips without a transcript (or without speech) unchanged', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 2000 }] });
    expect(cutSilences(p, {}, { minGapMs: 700, padMs: 0 }).tracks[0]!.items).toEqual(p.tracks[0]!.items);
    expect(cutSilences(p, { a: [] }, { minGapMs: 700, padMs: 0 }).tracks[0]!.items).toEqual(p.tracks[0]!.items);
  });

  it('gives each piece a unique id', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 10_000 }] });
    const out = cutSilences(p, { a: [w('a', 0, 500), w('b', 3000, 3500), w('c', 8000, 8500)] }, { minGapMs: 700, padMs: 0 });
    const ids = out.tracks[0]!.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('editCaptionPage', () => {
  const words = [w('Bố', 0, 200), w('ơi', 200, 400), w('mèo', 400, 600), w('kìa', 600, 800)];

  it('keeps timings when the word count is the same', () => {
    expect(editCaptionPage(words, 0, 2, 'Bố ới')).toEqual([w('Bố', 0, 200), w('ới', 200, 400), w('mèo', 400, 600), w('kìa', 600, 800)]);
  });

  it('spreads the page time evenly when the word count changes', () => {
    expect(editCaptionPage(words, 2, 2, 'con mèo kìa').slice(2)).toEqual([w('con', 400, 533), w('mèo', 533, 667), w('kìa', 667, 800)]);
  });

  it('removes the page when the text is empty', () => {
    expect(editCaptionPage(words, 0, 2, '  ')).toEqual([w('mèo', 400, 600), w('kìa', 600, 800)]);
  });
});

describe('withCaptions', () => {
  const p0 = () => createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 5000 }] });

  it('adds captions in the caption style of the current preset', () => {
    const p = withCaptions({ ...p0(), style: 'funny' }, { a: [w('hi', 0, 200)] }, 'en');
    expect(p.captions).toMatchObject({ lang: 'en', styleId: 'pop', words: [w('hi', 0, 200)] });
  });

  it('keeps a caption style the user picked', () => {
    const base = withCaptions(p0(), { a: [] }, 'vi');
    const picked = { ...base, captions: { ...base.captions!, styleId: 'news' as const, y: 40 } };
    const p = withCaptions(picked, { a: [w('Bố', 0, 200)] }, 'vi');
    expect(p.captions).toMatchObject({ styleId: 'news', y: 40, words: [w('Bố', 0, 200)] });
  });
});
