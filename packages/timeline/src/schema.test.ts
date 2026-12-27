import { describe, expect, it } from 'vitest';
import { parseProject, safeParseProject } from './schema.ts';

const minimal = {
  version: 1,
  id: 'p1',
  name: 'Dad and the kitten',
  fps: 30,
  width: 1080,
  height: 1920,
  tracks: [
    {
      id: 't1',
      kind: 'video',
      items: [{ id: 'i1', type: 'video', assetId: 'a1', startFrame: 0, durationFrames: 90 }],
    },
  ],
};

describe('project schema', () => {
  it('parses a minimal project and fills defaults', () => {
    const p = parseProject(minimal);
    const item = p.tracks[0]!.items[0]!;
    expect(item.type).toBe('video');
    if (item.type !== 'video') throw new Error('unreachable');
    expect(item.trimInFrame).toBe(0);
    expect(item.speed).toBe(1);
    expect(item.fit).toBe('cover');
    expect(item.focusX).toBe(0.5);
    expect(item.effects).toEqual([]);
    expect(p.style).toBe('clean');
    expect(p.disclosure).toEqual({ syntheticScenes: false, aiVoice: false, aiMusic: false });
  });

  it('rejects a clip with zero length', () => {
    const bad = structuredClone(minimal);
    bad.tracks[0]!.items[0]!.durationFrames = 0;
    expect(safeParseProject(bad).success).toBe(false);
  });

  it('rejects an unknown effect type', () => {
    const bad = structuredClone(minimal) as any;
    bad.tracks[0].items[0].effects = [{ type: 'explode' }];
    expect(safeParseProject(bad).success).toBe(false);
  });

  it('accepts known effects with params', () => {
    const ok = structuredClone(minimal) as any;
    ok.tracks[0].items[0].effects = [
      { type: 'kenburns', fromScale: 1, toScale: 1.2 },
      { type: 'zoomPunch', atFrame: 30 },
      { type: 'shake' },
    ];
    const p = parseProject(ok);
    const item = p.tracks[0]!.items[0]! as any;
    expect(item.effects[1]).toMatchObject({ type: 'zoomPunch', atFrame: 30, scale: 1.25, durationFrames: 8 });
    expect(item.effects[2]).toMatchObject({ type: 'shake', intensity: 0.5 });
  });

  it('accepts text items and captions', () => {
    const ok = structuredClone(minimal) as any;
    ok.tracks.push({
      id: 't2',
      kind: 'overlay',
      items: [{ id: 'x', type: 'text', text: 'Wait for it…', startFrame: 0, durationFrames: 45 }],
    });
    ok.captions = { lang: 'vi', words: [{ text: 'Bố', startMs: 0, endMs: 300 }] };
    const p = parseProject(ok);
    expect(p.captions?.styleId).toBe('karaoke');
    expect(p.captions?.maxWordsPerPage).toBe(3);
    expect((p.tracks[1]!.items[0] as any).position).toBe('top');
  });

  it('rejects a caption word that ends before it starts', () => {
    const bad = structuredClone(minimal) as any;
    bad.captions = { lang: 'en', words: [{ text: 'hi', startMs: 500, endMs: 100 }] };
    expect(safeParseProject(bad).success).toBe(false);
  });
});
