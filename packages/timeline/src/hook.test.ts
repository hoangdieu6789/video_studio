import { describe, expect, it } from 'vitest';
import { hookCheck, trimEnd, trimStart } from './hook.ts';
import { setHook } from './editing.ts';
import { createProject, projectDurationFrames } from './project.ts';
import { applyVoiceover } from './voiceover.ts';
import { setMusic } from './music.ts';
import type { Project } from './schema.ts';

/** 20 s clip from source 2 s; speech from 2.5 s to 17 s on the timeline. */
function proj(firstWordMs = 2500, lastWordEndMs = 17_000): Project {
  const p = createProject({ id: 'p', name: 'Dad', assets: [{ id: 'v', kind: 'video', durationMs: 30_000 }] });
  const item = p.tracks.find((t) => t.kind === 'video')!.items[0]!;
  Object.assign(item, { trimInFrame: 60, durationFrames: 600 });
  p.captions = {
    lang: 'en',
    styleId: 'pop',
    maxWordsPerPage: 3,
    y: 70,
    words: [
      { text: 'Look', startMs: firstWordMs, endMs: firstWordMs + 300 },
      { text: 'at', startMs: 8000, endMs: 8200 },
      { text: 'him!', startMs: lastWordEndMs - 400, endMs: lastWordEndMs },
    ],
  };
  return p;
}

describe('trimStart', () => {
  it('cuts the start of the first clip and moves captions earlier', () => {
    const p = trimStart(proj(), 2350);
    const item = p.tracks.find((t) => t.kind === 'video')!.items[0]!;
    expect(item.type === 'video' && item.trimInFrame).toBe(60 + 71);
    expect(item.durationFrames).toBe(600 - 71);
    expect(p.captions!.words[0]!.startMs).toBe(2500 - Math.round((71 / 30) * 1000));
    expect(projectDurationFrames(p)).toBe(529);
  });
  it('drops caption words that were cut and shortens the music bed', () => {
    const p = trimStart(setMusic(proj(), { assetId: 'm', durationMs: 60_000, volume: 0.2, duck: true, credit: '' }), 9000);
    expect(p.captions!.words.map((w) => w.text)).toEqual(['him!']);
    const music = p.tracks.find((t) => t.id === 'music')!.items[0]!;
    expect(music.durationFrames).toBe(600 - 270);
  });
});

describe('trimEnd', () => {
  it('ends the video a bit after the last word', () => {
    const p = trimEnd(proj(2500, 12_000), 12_500);
    expect(projectDurationFrames(p)).toBe(375);
  });
});

describe('hookCheck', () => {
  it('passes a tight video with a short hook', () => {
    const r = hookCheck(setHook(proj(200, 19_800), 'He did NOT see this'));
    expect(r.issues).toEqual([]);
    expect(r.score).toBe(100);
  });

  it('flags a silent start with a fix that starts just before the first word', () => {
    const r = hookCheck(setHook(proj(), 'Wait for it'));
    const dead = r.issues.find((i) => i.id === 'deadStart')!;
    expect(dead.seconds).toBeCloseTo(2.5);
    expect(dead.fix).toEqual({ kind: 'trimStart', ms: 2350 });
    expect(r.score).toBeLessThan(100);
  });

  it('does not offer a cut that would leave less than 5 s', () => {
    const short = proj(1400, 3000);
    short.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = 93;
    expect(hookCheck(setHook(short, 'Wait')).issues.find((i) => i.id === 'deadStart')?.fix).toBeNull();
  });

  it('flags a missing or long hook', () => {
    expect(hookCheck(proj(200, 19_800)).issues.map((i) => i.id)).toContain('noHook');
    expect(hookCheck(setHook(proj(200, 19_800), 'This is what happens when dad leaves the cat alone at home')).issues.map((i) => i.id)).toContain('longHook');
  });

  it('does not count emoji as words', () => {
    expect(hookCheck(setHook(proj(200, 19_800), 'Đợi đến lúc mèo ra phơi nắng 😹')).issues).toEqual([]);
  });

  it('flags a long silent tail with a fix', () => {
    const r = hookCheck(setHook(proj(200, 14_000), 'Wait for it'));
    expect(r.issues.find((i) => i.id === 'deadEnd')?.fix).toEqual({ kind: 'trimEnd', ms: 14_500 });
  });

  it('flags length outside 5-60 s', () => {
    const long = proj(200, 19_800);
    long.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = 30 * 75;
    expect(hookCheck(setHook(long, 'Wait')).issues.map((i) => i.id)).toContain('tooLong');
    // a compilation is meant to be long
    expect(hookCheck(setHook({ ...long, kind: 'compilation' }, 'Wait')).issues.map((i) => i.id)).not.toContain('tooLong');
  });

  it('does not judge silence when a voice-over drives the captions, or when there are no captions', () => {
    const vo = applyVoiceover(proj(), { assetId: 'vo', durationMs: 20_000, words: [{ text: 'Hi', startMs: 3000, endMs: 3300 }], lang: 'en', duckVideo: null });
    expect(hookCheck(setHook(vo, 'Wait')).issues.map((i) => i.id)).not.toContain('deadStart');
    const none = proj();
    none.captions = undefined;
    expect(hookCheck(setHook(none, 'Wait')).issues).toEqual([]);
  });
});
