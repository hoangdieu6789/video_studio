import { describe, expect, it } from 'vitest';
import { addNarration, NARRATION_TRACK, narrationFrames } from './narration.ts';
import { createProject } from './project.ts';
import type { Project } from './schema.ts';

function base(): Project {
  const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'v', kind: 'video', durationMs: 40_000 }] });
  p.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = 1200;
  p.captions = {
    lang: 'en',
    styleId: 'pop',
    maxWordsPerPage: 3,
    y: 70,
    words: [
      { text: 'old1', startMs: 500, endMs: 900 },
      { text: 'old2', startMs: 5000, endMs: 5400 },
      { text: 'old3', startMs: 20_500, endMs: 20_900 },
      { text: 'old4', startMs: 30_000, endMs: 30_400 },
    ],
  };
  return p;
}

describe('addNarration', () => {
  const p = addNarration(base(), [
    { atFrame: 0, assetId: 'n0', durationMs: 3000, words: [{ text: 'Welcome', startMs: 100, endMs: 600 }] },
    { atFrame: 600, assetId: 'n1', durationMs: 2000, words: [{ text: 'Next', startMs: 0, endMs: 400 }] },
  ]);

  it('puts each line on the narration track at its frame', () => {
    const items = p.tracks.find((t) => t.id === NARRATION_TRACK)!.items;
    expect(items.map((i) => [i.type === 'audio' && i.assetId, i.startFrame, i.durationFrames])).toEqual([
      ['n0', 0, 90],
      ['n1', 600, 60],
    ]);
  });

  it('replaces captions under each line with the narration words', () => {
    expect(p.captions!.words.map((w) => [w.text, w.startMs])).toEqual([
      ['Welcome', 100],
      ['old2', 5000],
      ['Next', 20_000],
      ['old4', 30_000],
    ]);
  });

  it('marks the AI voice and gives the ranges where clip sound dips', () => {
    expect(p.disclosure.aiVoice).toBe(true);
    expect(narrationFrames(p)).toEqual([
      [0, 90],
      [600, 660],
    ]);
  });

  it('skips a line that does not fit in the video and replaces older narration', () => {
    const again = addNarration(p, [{ atFrame: 1190, assetId: 'n9', durationMs: 3000, words: [] }]);
    expect(again.tracks.find((t) => t.id === NARRATION_TRACK)).toBeUndefined();
    expect(narrationFrames(base())).toEqual([]);
  });

  it('skips a line that would talk over an existing voice-over', () => {
    const withVo = base();
    withVo.tracks.push({ id: 'voiceover-s2', kind: 'audio', items: [{ id: 'vo', type: 'audio', assetId: 'vo', startFrame: 600, durationFrames: 300, trimInFrame: 0, volume: 1, loop: false, sourceFrames: 0, fadeInFrames: 0, fadeOutFrames: 0, duckUnderSpeech: false, credit: '' }] });
    const r = addNarration(withVo, [
      { atFrame: 0, assetId: 'n0', durationMs: 3000, words: [] },
      { atFrame: 600, assetId: 'n1', durationMs: 2000, words: [] },
    ]);
    expect(narrationFrames(r)).toEqual([[0, 90]]);
  });
});
