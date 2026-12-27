import { describe, expect, it } from 'vitest';
import { createProject, projectDurationFrames, secondsToFrames, framesToMs } from './project.ts';

describe('time helpers', () => {
  it('converts seconds to whole frames', () => {
    expect(secondsToFrames(1.5, 30)).toBe(45);
    expect(secondsToFrames(0.01, 30)).toBe(0);
  });
  it('converts frames to ms', () => {
    expect(framesToMs(45, 30)).toBe(1500);
  });
});

describe('createProject', () => {
  it('lays clips one after another on one video track', () => {
    const p = createProject({
      id: 'p1',
      name: 'Test',
      assets: [
        { id: 'a', kind: 'video', durationMs: 2000 },
        { id: 'b', kind: 'image' },
        { id: 'c', kind: 'video', durationMs: 1000 },
      ],
    });
    expect(p.width).toBe(1080);
    expect(p.height).toBe(1920);
    expect(p.fps).toBe(30);
    const items = p.tracks[0]!.items;
    expect(items.map((i) => [i.startFrame, i.durationFrames])).toEqual([
      [0, 60],
      [60, 90],
      [150, 30],
    ]);
    expect(items[1]!.type).toBe('image');
    // photos get a slow zoom so they don't look frozen
    expect((items[1] as any).effects[0].type).toBe('kenburns');
    expect(projectDurationFrames(p)).toBe(180);
  });

  it('caps long clips at maxClipSeconds', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 120_000 }], maxClipSeconds: 20 });
    expect(p.tracks[0]!.items[0]!.durationFrames).toBe(600);
  });

  it('puts audio assets on their own track', () => {
    const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'v', kind: 'video', durationMs: 1000 }, { id: 'm', kind: 'audio', durationMs: 5000 }] });
    expect(p.tracks.map((t) => t.kind)).toEqual(['video', 'audio']);
  });

  it('has a 1 second minimum duration even when empty', () => {
    const p = createProject({ id: 'p', name: 'empty', assets: [] });
    expect(projectDurationFrames(p)).toBe(30);
  });
});
