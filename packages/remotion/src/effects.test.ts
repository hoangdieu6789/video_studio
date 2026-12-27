import { describe, expect, it } from 'vitest';
import type { VideoItem } from '@vs/timeline';
import { visualTransform, transitionStyle, gradeFor, coverObjectPosition } from './effects.ts';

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
