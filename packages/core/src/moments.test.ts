import { describe, expect, it } from 'vitest';
import { audioRawArgs, findMoments, motionPerWindow, motionRawArgs, rmsPerWindow, localLabel, MOTION_W, MOTION_H } from './moments.ts';

describe('ffmpeg args', () => {
  it('decodes mono 8 kHz PCM and tiny gray frames at 2 fps without filters missing from the bundled ffmpeg', () => {
    const a = audioRawArgs('/in.mov', '/out.pcm');
    expect(a).toEqual(expect.arrayContaining(['-ac', '1', '-ar', '8000', '-f', 's16le', '/out.pcm']));
    const m = motionRawArgs('/in.mov', '/out.gray');
    expect(m.join(' ')).toContain(`scale=${MOTION_W}:${MOTION_H}`);
    expect(m).toEqual(expect.arrayContaining(['-r', '2', '-pix_fmt', 'gray', '-f', 'rawvideo']));
    expect(m.join(' ')).not.toMatch(/fps=|format=/);
  });
});

describe('rmsPerWindow', () => {
  it('gives loudness in dB per window', () => {
    const sr = 8000;
    const pcm = new Int16Array(sr); // 1 s: first half silent, second half loud
    for (let i = sr / 2; i < sr; i++) pcm[i] = i % 2 ? 16000 : -16000;
    const db = rmsPerWindow(pcm, sr, 500);
    expect(db.length).toBe(2);
    expect(db[0]).toBeLessThan(-80);
    expect(db[1]).toBeGreaterThan(-7);
  });
});

describe('motionPerWindow', () => {
  it('is the mean pixel change from the previous frame (first frame = 0)', () => {
    const size = MOTION_W * MOTION_H;
    const frames = new Uint8Array(size * 3);
    frames.fill(10, 0, size);
    frames.fill(10, size, size * 2);
    frames.fill(60, size * 2);
    expect(motionPerWindow(frames)).toEqual([0, 0, 50]);
  });
});

describe('findMoments', () => {
  // 30 s at 0.5 s windows = 60 windows. Quiet and still, except a loud + moving burst around 10 s
  // and a laugh at 22 s.
  const n = 60;
  const loud = Array.from({ length: n }, (_, i) => (i >= 19 && i <= 22 ? -12 : -40));
  const motion = Array.from({ length: n }, (_, i) => (i >= 18 && i <= 23 ? 30 : 2));
  const words = [
    { text: 'haha', startMs: 22_000, endMs: 22_400 },
    { text: 'trời', startMs: 9_400, endMs: 9_800 },
    { text: 'ơi!', startMs: 9_800, endMs: 10_100 },
  ];

  it('finds the burst and the laugh, best first, 3-12 s long, not overlapping', () => {
    const m = findMoments({ loud, motion, words, windowMs: 500, durationMs: 30_000 });
    expect(m.length).toBe(2);
    expect(m[0]!.startMs).toBeLessThanOrEqual(9_400);
    expect(m[0]!.endMs).toBeGreaterThanOrEqual(11_500);
    expect(m[0]!.reasons).toEqual(expect.arrayContaining(['loud', 'motion']));
    expect(m[1]!.reasons).toContain('laugh');
    for (const x of m) {
      expect(x.endMs - x.startMs).toBeGreaterThanOrEqual(3000);
      expect(x.endMs - x.startMs).toBeLessThanOrEqual(12_000);
      expect(x.score).toBeGreaterThan(0);
      expect(x.score).toBeLessThanOrEqual(100);
    }
    expect(m[0]!.endMs <= m[1]!.startMs || m[1]!.endMs <= m[0]!.startMs).toBe(true);
    expect(m[0]!.score).toBeGreaterThan(m[1]!.score);
  });

  it('does not start in the middle of a word', () => {
    const m = findMoments({ loud, motion, words, windowMs: 500, durationMs: 30_000 });
    for (const x of m) for (const w of words) expect(x.startMs > w.startMs && x.startMs < w.endMs).toBe(false);
  });

  it('finds nothing in a flat clip and respects max', () => {
    expect(findMoments({ loud: Array(40).fill(-30), motion: Array(40).fill(3), words: [], windowMs: 500, durationMs: 20_000 })).toEqual([]);
    expect(findMoments({ loud, motion, words, windowMs: 500, durationMs: 30_000, max: 1 }).length).toBe(1);
  });

  it('works for short clips (whole clip at most)', () => {
    const m = findMoments({ loud: [-40, -10, -10, -40, -40, -40], motion: [0, 20, 20, 0, 0, 0], words: [], windowMs: 500, durationMs: 3000 });
    expect(m[0]).toMatchObject({ startMs: 0, endMs: 3000 });
  });
});

describe('localLabel', () => {
  it('labels from the reasons when Claude is not available', () => {
    expect(localLabel(['laugh'])).toBe('funny');
    expect(localLabel(['loud', 'speech'])).toBe('reaction');
    expect(localLabel(['motion'])).toBe('action');
    expect(localLabel(['loud'])).toBe('reaction');
  });
});
