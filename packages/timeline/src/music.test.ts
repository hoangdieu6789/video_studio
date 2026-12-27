import { describe, expect, it } from 'vitest';
import { getMusic, MUSIC_TRACK, removeMusic, setMusic, speechFrames } from './music.ts';
import { createProject, projectDurationFrames } from './project.ts';
import { applyVoiceover } from './voiceover.ts';

const base = () => createProject({ id: 'p', name: 'Dad', assets: [{ id: 'v1', kind: 'video', durationMs: 20_000 }] });

describe('setMusic', () => {
  it('adds a looping music bed over the whole video, quiet by default, ducked under speech', () => {
    const p = setMusic(base(), { assetId: 'm1', durationMs: 8000, volume: 0.25, duck: true, credit: 'Song by X (CC BY 4.0)' });
    const m = getMusic(p)!;
    expect(p.tracks.find((t) => t.id === MUSIC_TRACK)?.kind).toBe('audio');
    expect(m).toMatchObject({ type: 'audio', assetId: 'm1', startFrame: 0, durationFrames: 600, volume: 0.25, loop: true, sourceFrames: 240, duckUnderSpeech: true, credit: 'Song by X (CC BY 4.0)' });
    expect(m.fadeInFrames).toBe(15);
    expect(m.fadeOutFrames).toBe(45);
    expect(p.disclosure.aiMusic).toBe(false);
  });

  it('does not loop music that is longer than the video, and never makes the video longer', () => {
    const p = setMusic(base(), { assetId: 'm1', durationMs: 90_000, volume: 0.3, duck: false, credit: '' });
    expect(getMusic(p)).toMatchObject({ loop: false, durationFrames: 600, duckUnderSpeech: false, sourceFrames: 2700 });
    expect(projectDurationFrames(p)).toBe(600);
  });

  it('replaces older music and keeps it after the voice-over track', () => {
    const vo = applyVoiceover(base(), { assetId: 'vo', durationMs: 3000, words: [], lang: 'en', duckVideo: null });
    const p = setMusic(setMusic(vo, { assetId: 'm1', durationMs: 5000, volume: 0.2, duck: true, credit: '' }), { assetId: 'm2', durationMs: 5000, volume: 0.2, duck: true, credit: '' });
    expect(p.tracks.filter((t) => t.id === MUSIC_TRACK).length).toBe(1);
    expect(getMusic(p)?.assetId).toBe('m2');
  });

  it('marks AI-made music for the label', () => {
    expect(setMusic(base(), { assetId: 'm', durationMs: 5000, volume: 0.2, duck: true, credit: '', aiMade: true }).disclosure.aiMusic).toBe(true);
  });

  it('removes the music and the AI music label', () => {
    const p = removeMusic(setMusic(base(), { assetId: 'm', durationMs: 5000, volume: 0.2, duck: true, credit: '', aiMade: true }));
    expect(getMusic(p)).toBeNull();
    expect(p.disclosure.aiMusic).toBe(false);
  });
});

describe('speechFrames', () => {
  it('turns caption words into merged speaking ranges in frames (small gaps joined)', () => {
    const p = { ...base(), captions: { lang: 'en' as const, styleId: 'pop' as const, maxWordsPerPage: 3, y: 70, words: [
      { text: 'a', startMs: 1000, endMs: 1200 },
      { text: 'b', startMs: 1300, endMs: 1500 },
      { text: 'c', startMs: 4000, endMs: 4500 },
    ] } };
    expect(speechFrames(p)).toEqual([
      [30, 45],
      [120, 135],
    ]);
  });
  it('is empty without captions', () => {
    expect(speechFrames(base())).toEqual([]);
  });
});
