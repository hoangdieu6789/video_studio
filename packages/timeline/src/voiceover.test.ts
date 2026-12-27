import { describe, expect, it } from 'vitest';
import { applyVoiceover, getVoiceover, removeVoiceover, scriptWords, splitScript, VOICEOVER_TRACK } from './voiceover.ts';
import { createProject } from './project.ts';
import { projectDurationFrames } from './project.ts';

const base = () => createProject({ id: 'p', name: 'Dad', assets: [{ id: 'v1', kind: 'video', durationMs: 10_000 }] });
const words = [
  { text: 'Bố', startMs: 100, endMs: 400 },
  { text: 'về!', startMs: 400, endMs: 900 },
];

describe('applyVoiceover', () => {
  it('adds the voice on its own audio track from the start, with the AI voice label', () => {
    const p = applyVoiceover(base(), { assetId: 'vo1', durationMs: 4000, words, lang: 'vi', duckVideo: null });
    const track = p.tracks.find((t) => t.id === VOICEOVER_TRACK)!;
    expect(track.kind).toBe('audio');
    expect(track.items).toEqual([expect.objectContaining({ type: 'audio', assetId: 'vo1', startFrame: 0, durationFrames: 120, volume: 1 })]);
    expect(p.disclosure.aiVoice).toBe(true);
  });

  it('uses the voice words as captions (timeline time) and keeps the caption look', () => {
    const withLook = { ...base(), captions: { lang: 'en' as const, styleId: 'pop' as const, maxWordsPerPage: 2, y: 60, words: [] } };
    const p = applyVoiceover(withLook, { assetId: 'vo1', durationMs: 4000, words, lang: 'vi', duckVideo: null });
    expect(p.captions).toEqual({ lang: 'vi', styleId: 'pop', maxWordsPerPage: 2, y: 60, words });
  });

  it('lowers the original sound when asked, and replaces an older voice-over', () => {
    const once = applyVoiceover(base(), { assetId: 'vo1', durationMs: 4000, words, lang: 'vi', duckVideo: 0.2 });
    const twice = applyVoiceover(once, { assetId: 'vo2', durationMs: 3000, words, lang: 'vi', duckVideo: 0.2 });
    expect(twice.tracks.filter((t) => t.id === VOICEOVER_TRACK).length).toBe(1);
    expect(getVoiceover(twice)?.assetId).toBe('vo2');
    const clip = twice.tracks.find((t) => t.kind === 'video')!.items[0] as { volume: number };
    expect(clip.volume).toBe(0.2);
  });

  it('does not make the video longer than the clips', () => {
    const p = applyVoiceover(base(), { assetId: 'vo1', durationMs: 25_000, words: [{ text: 'x', startMs: 0, endMs: 24_000 }], lang: 'en', duckVideo: null });
    expect(projectDurationFrames(p)).toBe(300);
  });
});

describe('removeVoiceover', () => {
  it('removes the track, restores the sound and clears the AI voice label', () => {
    const p = removeVoiceover(applyVoiceover(base(), { assetId: 'vo1', durationMs: 4000, words, lang: 'vi', duckVideo: 0.2 }));
    expect(getVoiceover(p)).toBeNull();
    expect((p.tracks.find((t) => t.kind === 'video')!.items[0] as { volume: number }).volume).toBe(1);
    expect(p.disclosure.aiVoice).toBe(false);
  });
});

describe('splitScript', () => {
  it('splits by sentence and keeps chunks under the limit', () => {
    expect(splitScript('Bố về rồi. Con mèo chạy ra!  Nó kêu meo meo?', 20)).toEqual(['Bố về rồi.', 'Con mèo chạy ra!', 'Nó kêu meo meo?']);
    expect(splitScript('One. Two. Three.', 200)).toEqual(['One. Two. Three.']);
  });
  it('splits a long sentence at commas, then spaces', () => {
    const parts = splitScript('a'.repeat(15) + ', ' + 'b'.repeat(15) + ' ' + 'c'.repeat(15), 20);
    expect(parts).toEqual(['a'.repeat(15) + ',', 'b'.repeat(15), 'c'.repeat(15)]);
  });
  it('drops empty lines and extra spaces', () => {
    expect(splitScript('\n\n  Xin   chào.\n\n', 100)).toEqual(['Xin chào.']);
  });
});

describe('scriptWords', () => {
  const heard = [
    { text: 'Bố', startMs: 100, endMs: 400 },
    { text: 'về', startMs: 400, endMs: 700 },
    { text: 'méch', startMs: 800, endMs: 1200 },
  ];
  it('keeps the script spelling and whisper timings when the words line up', () => {
    expect(scriptWords(heard, 'Bố về méc!')).toEqual([
      { text: 'Bố', startMs: 100, endMs: 400 },
      { text: 'về', startMs: 400, endMs: 700 },
      { text: 'méc!', startMs: 800, endMs: 1200 },
    ]);
  });
  it('spreads script words over the heard time when the counts differ, and drops emotion cues', () => {
    const w = scriptWords(heard, '[cười] Bố về rồi nè');
    expect(w.map((x) => x.text)).toEqual(['Bố', 'về', 'rồi', 'nè']);
    expect(w[0]!.startMs).toBe(100);
    expect(w.at(-1)!.endMs).toBe(1200);
    for (let i = 1; i < w.length; i++) expect(w[i]!.startMs).toBeGreaterThanOrEqual(w[i - 1]!.startMs);
  });
  it('returns the heard words when the script is empty', () => {
    expect(scriptWords(heard, '  ')).toEqual(heard);
  });
});

describe('applyVoiceover with extendVideo', () => {
  it('repeats the clips so the whole voice fits instead of cutting it', () => {
    const p = applyVoiceover(base(), { assetId: 'vo1', durationMs: 25_000, words: [{ text: 'x', startMs: 0, endMs: 24_000 }], lang: 'en', duckVideo: null, extendVideo: true });
    expect(projectDurationFrames(p)).toBe(750);
    expect(getVoiceover(p)?.durationFrames).toBe(750);
    expect(p.captions?.words[0]!.endMs).toBe(24_000);
  });
});
