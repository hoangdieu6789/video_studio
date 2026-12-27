import { describe, expect, it } from 'vitest';
import { createProject, projectDurationFrames } from './project.ts';
import { moveClip, removeClip, setClipLength, setHook, relayout } from './editing.ts';

const base = () =>
  createProject({
    id: 'p',
    name: 'x',
    assets: [
      { id: 'a', kind: 'video', durationMs: 1000 },
      { id: 'b', kind: 'video', durationMs: 2000 },
      { id: 'c', kind: 'image' },
    ],
  });
const order = (p: ReturnType<typeof base>) => p.tracks[0]!.items.map((i) => ('assetId' in i ? i.assetId : i.id));
const starts = (p: ReturnType<typeof base>) => p.tracks[0]!.items.map((i) => i.startFrame);

describe('editing helpers (main video track stays gap-free)', () => {
  it('relayout packs clips back to back', () => {
    const p = base();
    p.tracks[0]!.items[1]!.startFrame = 500;
    expect(starts(relayout(p))).toEqual([0, 30, 90]);
  });

  it('moves a clip earlier or later', () => {
    const p = base();
    const id = p.tracks[0]!.items[2]!.id;
    const moved = moveClip(p, id, -1);
    expect(order(moved)).toEqual(['a', 'c', 'b']);
    expect(starts(moved)).toEqual([0, 30, 120]);
    expect(order(moveClip(moved, moved.tracks[0]!.items[0]!.id, -1))).toEqual(['a', 'c', 'b']); // already first
  });

  it('removes a clip and closes the gap', () => {
    const p = base();
    const r = removeClip(p, p.tracks[0]!.items[0]!.id);
    expect(order(r)).toEqual(['b', 'c']);
    expect(starts(r)).toEqual([0, 60]);
  });

  it('changes a clip length and shifts the rest', () => {
    const p = base();
    const r = setClipLength(p, p.tracks[0]!.items[0]!.id, 45);
    expect(starts(r)).toEqual([0, 45, 105]);
    expect(projectDurationFrames(r)).toBe(195);
  });

  it('sets, replaces and clears the hook text', () => {
    let p = setHook(base(), 'Wait for it…');
    const ov = p.tracks.find((t) => t.id === 'hook')!;
    expect(ov.items[0]).toMatchObject({ type: 'text', text: 'Wait for it…', startFrame: 0, durationFrames: 75, variant: 'hook' });
    p = setHook(p, 'New');
    expect(p.tracks.filter((t) => t.id === 'hook').length).toBe(1);
    expect((p.tracks.find((t) => t.id === 'hook')!.items[0] as { text: string }).text).toBe('New');
    p = setHook(p, '  ');
    expect(p.tracks.find((t) => t.id === 'hook')).toBeUndefined();
  });
});
