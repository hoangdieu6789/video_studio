import { describe, expect, it } from 'vitest';
import { createProject, setHook, type Project } from '@vs/timeline';
import { originality, footprint } from './originality.ts';

function proj(id: string, clips: [string, number, number][], words = ''): Project {
  const p = createProject({ id, name: id, assets: [] });
  p.tracks = [
    {
      id: 'video',
      kind: 'video',
      items: clips.map(([assetId, startMs, endMs], i) => ({
        id: `c${i}`,
        type: 'video' as const,
        assetId,
        startFrame: 0,
        durationFrames: Math.round(((endMs - startMs) / 1000) * 30),
        trimInFrame: Math.round((startMs / 1000) * 30),
        speed: 1,
        volume: 1,
        fit: 'cover' as const,
        focusX: 0.5,
        effects: [],
      })),
    },
  ];
  if (words) p.captions = { lang: 'vi', styleId: 'pop', maxWordsPerPage: 3, y: 70, words: words.split(' ').map((text, i) => ({ text, startMs: i * 300, endMs: i * 300 + 250 })) };
  return p;
}

describe('footprint', () => {
  it('keeps the source ranges per clip and the spoken words', () => {
    const f = footprint(setHook(proj('a', [['x', 1000, 3000]], 'Bố về rồi'), 'Xem đến cuối'));
    expect(f.ranges).toEqual({ x: [[1000, 3000]] });
    expect(f.words).toEqual(new Set(['bố', 'về', 'rồi', 'xem', 'đến', 'cuối']));
  });
});

describe('originality', () => {
  const posted = [
    { id: 'p1', title: 'Mèo méc bố', platform: 'tiktok', footprint: footprint(proj('p1', [['cat', 0, 10_000]], 'con mèo méc bố chuyện ở nhà')) },
    { id: 'p2', title: 'Other', platform: 'youtube', footprint: footprint(proj('p2', [['dog', 0, 10_000]], 'a dog at the beach')) },
  ];

  it('flags a near copy of a posted video', () => {
    const r = originality(footprint(proj('n', [['cat', 0, 9_000]], 'con mèo méc bố chuyện ở nhà')), posted);
    expect(r.closest?.id).toBe('p1');
    expect(r.closest!.score).toBeGreaterThan(0.8);
    expect(r.level).toBe('high');
  });

  it('is fine for new footage and new words', () => {
    const r = originality(footprint(proj('n', [['bird', 0, 9_000]], 'chim hót buổi sáng')), posted);
    expect(r.level).toBe('ok');
    expect(r.closest?.score ?? 0).toBeLessThan(0.3);
  });

  it('is a medium warning when the same footage gets a different story', () => {
    const r = originality(footprint(proj('n', [['cat', 0, 9_000]], 'một ngày của boss mèo trong vườn')), posted);
    expect(r.level).toBe('medium');
  });

  it('ignores itself and handles nothing posted yet', () => {
    expect(originality(footprint(proj('n', [['cat', 0, 1000]])), []).level).toBe('ok');
  });
});
