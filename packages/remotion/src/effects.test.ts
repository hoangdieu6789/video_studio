import { describe, expect, it } from 'vitest';
import type { VideoItem } from '@vs/timeline';
import { visualTransform, transitionStyle, gradeFor, coverObjectPosition, audioVolume, loopSegments, duckFactor, textBox } from './effects.ts';

const item = (effects: VideoItem['effects'], durationFrames = 60): VideoItem => ({
  id: 'i',
  type: 'video',
  assetId: 'a',
  startFrame: 0,
  durationFrames,
  trimInFrame: 0,
  speed: 1,
  volume: 1,
  fit: 'cover',
  focusX: 0.5,
  effects,
});

describe('visualTransform', () => {
  it('is identity with no effects', () => {
    expect(visualTransform(item([]), 10)).toEqual({ scale: 1, x: 0, y: 0, rotate: 0 });
  });

  it('ken burns goes from fromScale to toScale over the item', () => {
    const it0 = item([{ type: 'kenburns', source: 'user', fromScale: 1, toScale: 1.2, panX: 10, panY: 0 }], 61);
    expect(visualTransform(it0, 0).scale).toBeCloseTo(1);
    expect(visualTransform(it0, 60).scale).toBeCloseTo(1.2);
    expect(visualTransform(it0, 60).x).toBeCloseTo(10);
    const mid = visualTransform(it0, 30).scale;
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(1.2);
  });

  it('zoom punch peaks right after atFrame and settles back', () => {
    const it0 = item([{ type: 'zoomPunch', source: 'user', atFrame: 20, scale: 1.3, durationFrames: 8 }]);
    expect(visualTransform(it0, 10).scale).toBe(1);
    expect(visualTransform(it0, 22).scale).toBeGreaterThan(1.2);
    expect(visualTransform(it0, 40).scale).toBeCloseTo(1.3, 1); // stays punched in
  });

  it('shake moves the frame but is deterministic', () => {
    const it0 = item([{ type: 'shake', source: 'user', intensity: 1 }]);
    const a = visualTransform(it0, 7);
    expect(a).toEqual(visualTransform(it0, 7));
    expect(Math.abs(a.x) + Math.abs(a.y)).toBeGreaterThan(0);
    // shake needs a small overscale so edges never show
    expect(a.scale).toBeGreaterThan(1);
  });
});

describe('transitionStyle', () => {
  it('fades in over its duration', () => {
    expect(transitionStyle({ type: 'fade', durationFrames: 10 }, 0, 1080).opacity).toBe(0);
    expect(transitionStyle({ type: 'fade', durationFrames: 10 }, 10, 1080).opacity).toBe(1);
  });
  it('slide starts off-screen', () => {
    expect(transitionStyle({ type: 'slide', durationFrames: 10 }, 0, 1080).translateX).toBe(1080);
    expect(transitionStyle({ type: 'slide', durationFrames: 10 }, 10, 1080).translateX).toBe(0);
  });
  it('no transition is fully visible', () => {
    expect(transitionStyle(undefined, 0, 1080)).toMatchObject({ opacity: 1, translateX: 0 });
  });
});

describe('gradeFor', () => {
  it('security cam is desaturated with an overlay', () => {
    const g = gradeFor('security_cam');
    expect(g.filter).toMatch(/grayscale/);
    expect(g.overlay).toBe('security');
  });
  it('clean has no filter', () => {
    expect(gradeFor('clean')).toEqual({ filter: 'none', overlay: null });
  });
});

describe('coverObjectPosition', () => {
  it('maps focusX to a CSS object-position', () => {
    expect(coverObjectPosition(0.5)).toBe('50% 50%');
    expect(coverObjectPosition(0)).toBe('0% 50%');
  });
});

describe('audioVolume', () => {
  const music = { id: 'music', type: 'audio' as const, assetId: 'm', startFrame: 0, durationFrames: 300, trimInFrame: 0, volume: 0.4, loop: true, sourceFrames: 180, fadeInFrames: 15, fadeOutFrames: 45, duckUnderSpeech: true, credit: '' };
  const speech: [number, number][] = [[100, 160]];

  it('fades in from silence and out to silence', () => {
    expect(audioVolume(music, 0, speech)).toBe(0);
    expect(audioVolume(music, 15, speech)).toBeCloseTo(0.4);
    expect(audioVolume(music, 299, speech)).toBeLessThan(0.02);
  });
  it('dips to ~25% while someone speaks, with short ramps around the speech', () => {
    expect(audioVolume(music, 50, speech)).toBeCloseTo(0.4);
    expect(audioVolume(music, 130, speech)).toBeCloseTo(0.1);
    const ramp = audioVolume(music, 96, speech);
    expect(ramp).toBeGreaterThan(0.1);
    expect(ramp).toBeLessThan(0.4);
    expect(audioVolume(music, 175, speech)).toBeCloseTo(0.4);
  });
  it('ignores speech when ducking is off, and plain audio keeps its volume', () => {
    expect(audioVolume({ ...music, duckUnderSpeech: false }, 130, speech)).toBeCloseTo(0.4);
    expect(audioVolume({ ...music, fadeInFrames: 0, fadeOutFrames: 0, duckUnderSpeech: false, volume: 1 }, 0, speech)).toBe(1);
  });
});

describe('loopSegments', () => {
  const base = { id: 'music', type: 'audio' as const, assetId: 'm', startFrame: 0, durationFrames: 400, trimInFrame: 0, volume: 0.4, loop: true, fadeInFrames: 15, fadeOutFrames: 45, duckUnderSpeech: true, credit: '', sourceFrames: 180 };
  it('repeats the file back to back to fill the item; each piece knows its offset in the item', () => {
    expect(loopSegments(base)).toEqual([
      { from: 0, durationFrames: 180, offset: 0 },
      { from: 180, durationFrames: 180, offset: 180 },
      { from: 360, durationFrames: 40, offset: 360 },
    ]);
  });
  it('is one piece when not looping or the length is unknown', () => {
    expect(loopSegments({ ...base, loop: false })).toEqual([{ from: 0, durationFrames: 400, offset: 0 }]);
    expect(loopSegments({ ...base, sourceFrames: 0 })).toEqual([{ from: 0, durationFrames: 400, offset: 0 }]);
  });
});

describe('duckFactor', () => {
  const ranges: [number, number][] = [[100, 160]];
  it('is 1 away from narration, 0.25 inside, with short ramps', () => {
    expect(duckFactor(50, ranges)).toBe(1);
    expect(duckFactor(130, ranges)).toBeCloseTo(0.25);
    const r = duckFactor(96, ranges);
    expect(r).toBeGreaterThan(0.25);
    expect(r).toBeLessThan(1);
    expect(duckFactor(175, ranges)).toBe(1);
    expect(duckFactor(10, [])).toBe(1);
  });
});

describe('textBox', () => {
  const base = { id: 't', type: 'text' as const, text: 'Hi', startFrame: 0, durationFrames: 30, variant: 'hook' as const };
  it('keeps the old places for Top / Middle / Bottom (top edge at 12 / 45 / 80%)', () => {
    expect(textBox({ ...base, position: 'top' })).toEqual({ left: '50%', top: '12%', shiftY: '0%' });
    expect(textBox({ ...base, position: 'bottom' })).toEqual({ left: '50%', top: '80%', shiftY: '0%' });
  });
  it('a dragged text is centred on its point', () => {
    expect(textBox({ ...base, position: 'top', x: 30, y: 70 })).toEqual({ left: '30%', top: '70%', shiftY: '-50%' });
  });
});
