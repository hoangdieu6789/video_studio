import { describe, expect, it } from 'vitest';
import { cutPoints, deleteItems, moveItem, nextCut, remapCaptions, shuttleRate, snapFrame, snapTargets, splitAt, trimEdge } from './manual.ts';
import { audioDefaults, parseProject, type Project, type VideoItem } from './schema.ts';

/** Three 2 s clips (60 frames) on the main track, a text on an overlay track, music on an audio track. */
function proj(): Project {
  return parseProject({
    version: 1,
    id: 'p',
    name: 'x',
    tracks: [
      {
        id: 'main',
        kind: 'video',
        items: [
          {
            id: 'a',
            type: 'video',
            assetId: 'A',
            startFrame: 0,
            durationFrames: 60,
            trimInFrame: 30,
          },
          {
            id: 'b',
            type: 'video',
            assetId: 'B',
            startFrame: 60,
            durationFrames: 60,
          },
          {
            id: 'c',
            type: 'image',
            assetId: 'C',
            startFrame: 120,
            durationFrames: 60,
          },
        ],
      },
      {
        id: 'texts',
        kind: 'overlay',
        items: [
          {
            id: 't',
            type: 'text',
            text: 'Hi',
            startFrame: 10,
            durationFrames: 30,
          },
        ],
      },
      {
        id: 'music',
        kind: 'audio',
        items: [
          {
            id: 'm',
            type: 'audio',
            assetId: 'M',
            startFrame: 0,
            durationFrames: 100,
            sourceFrames: 300,
          },
        ],
      },
    ],
  });
}
const main = (p: Project) => p.tracks.find((t) => t.kind === 'video')!.items;
const item = (p: Project, id: string) => p.tracks.flatMap((t) => t.items).find((i) => i.id === id)!;
const sources = (id: string) => ({ A: 150, B: 90, M: 300 })[id];

describe('splitAt', () => {
  it('cuts a clip in two at the playhead; the second half starts later in the footage', () => {
    const { project, newId } = splitAt(proj(), 'a', 20);
    expect(main(project).map((i) => [i.id, i.startFrame, i.durationFrames])).toEqual([
      ['a', 0, 20],
      [newId, 20, 40],
      ['b', 60, 60],
      ['c', 120, 60],
    ]);
    expect((item(project, newId!) as VideoItem).trimInFrame).toBe(50);
  });
  it('uses the speed for the footage offset, and gives each half a unique id', () => {
    const p = proj();
    (main(p)[1] as VideoItem).speed = 2;
    const once = splitAt(p, 'b', 70);
    expect((item(once.project, once.newId!) as VideoItem).trimInFrame).toBe(20);
    const twice = splitAt(once.project, 'b', 65);
    expect(new Set(main(twice.project).map((i) => i.id)).size).toBe(5);
  });
  it('splits texts and audio too; does nothing too close to an edge', () => {
    const { project, newId } = splitAt(proj(), 'm', 40);
    expect(item(project, newId!)).toMatchObject({
      startFrame: 40,
      durationFrames: 60,
      trimInFrame: 40,
    });
    expect(splitAt(proj(), 'a', 1).newId).toBeNull();
    expect(splitAt(proj(), 'a', 60).newId).toBeNull();
  });
});

describe('trimEdge', () => {
  it('main track: trimming the start skips footage and closes up what follows', () => {
    const p = trimEdge(proj(), 'a', 'start', 10, { sourceFrames: sources });
    expect(main(p).map((i) => [i.startFrame, i.durationFrames])).toEqual([
      [0, 50],
      [50, 60],
      [110, 60],
    ]);
    expect((item(p, 'a') as VideoItem).trimInFrame).toBe(40);
  });
  it('main track: cannot go before the start of the footage or past its end; keeps a minimum length', () => {
    expect((item(trimEdge(proj(), 'a', 'start', -100, { sourceFrames: sources }), 'a') as VideoItem).trimInFrame).toBe(0);
    expect(item(trimEdge(proj(), 'a', 'start', -100, { sourceFrames: sources }), 'a').durationFrames).toBe(90);
    expect(item(trimEdge(proj(), 'b', 'end', 400, { sourceFrames: sources }), 'b').durationFrames).toBe(90);
    expect(item(trimEdge(proj(), 'b', 'end', 0, { sourceFrames: sources }), 'b').durationFrames).toBe(3);
    // A picture has no end: any length.
    expect(item(trimEdge(proj(), 'c', 'end', 400, { sourceFrames: sources }), 'c').durationFrames).toBe(280);
  });
  it('other tracks: the clip moves its own edge only and stops at its neighbours', () => {
    const p = proj();
    p.tracks[1]!.items.push({
      id: 't2',
      type: 'text',
      text: 'Yo',
      startFrame: 50,
      durationFrames: 20,
      position: 'top',
      variant: 'label',
    });
    expect(item(trimEdge(p, 't', 'end', 90, {}), 't').durationFrames).toBe(40);
    expect(item(trimEdge(p, 't2', 'start', 0, {}), 't2')).toMatchObject({
      startFrame: 40,
      durationFrames: 30,
    });
    expect(item(trimEdge(proj(), 'm', 'start', 30, { sourceFrames: sources }), 'm')).toMatchObject({ startFrame: 30, durationFrames: 70, trimInFrame: 30 });
    expect(main(trimEdge(proj(), 't', 'end', 90, {})).map((i) => i.startFrame)).toEqual([0, 60, 120]);
  });
});

describe('moveItem', () => {
  it('main track: dropping a clip reorders by its middle and keeps the track gap-free', () => {
    const p = moveItem(proj(), 'a', 100);
    expect(main(p).map((i) => [i.id, i.startFrame])).toEqual([
      ['b', 0],
      ['a', 60],
      ['c', 120],
    ]);
    expect(main(moveItem(proj(), 'c', 0)).map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });
  it('other tracks: moves freely, not before 0; a clip that would cover another goes to a free track', () => {
    expect(item(moveItem(proj(), 't', 150), 't').startFrame).toBe(150);
    expect(item(moveItem(proj(), 't', -20), 't').startFrame).toBe(0);
    const p = proj();
    p.tracks[1]!.items.push({
      id: 't2',
      type: 'text',
      text: 'Yo',
      startFrame: 100,
      durationFrames: 20,
      position: 'top',
      variant: 'label',
    });
    const moved = moveItem(p, 't', 95);
    const home = moved.tracks.find((tr) => tr.items.some((i) => i.id === 't'))!;
    expect(home.id).not.toBe('texts');
    expect(home.kind).toBe('overlay');
    expect(item(moved, 't').startFrame).toBe(95);
  });
});

describe('deleteItems', () => {
  it('main track closes up; other tracks leave the gap; empty side tracks go away', () => {
    const p = deleteItems(proj(), ['b', 't']);
    expect(main(p).map((i) => [i.id, i.startFrame])).toEqual([
      ['a', 0],
      ['c', 60],
    ]);
    expect(p.tracks.some((tr) => tr.id === 'texts')).toBe(false);
    expect(item(p, 'm').startFrame).toBe(0);
  });
});

describe('remapCaptions', () => {
  const withWords = () => {
    const p = proj();
    p.captions = {
      lang: 'vi',
      styleId: 'karaoke',
      maxWordsPerPage: 3,
      y: 70,
      words: [
        { text: 'one', startMs: 500, endMs: 900 }, // clip a
        { text: 'two', startMs: 2500, endMs: 2900 }, // clip b
      ],
    };
    return p;
  };
  it('words follow their footage when clips move, and go away when their footage is cut', () => {
    const before = withWords();
    const after = remapCaptions(before, moveItem(before, 'a', 100));
    expect(after.captions!.words.map((w) => [w.text, w.startMs])).toEqual([
      ['two', 500],
      ['one', 2500],
    ]);
    const trimmed = remapCaptions(before, trimEdge(before, 'a', 'start', 30, { sourceFrames: sources }));
    expect(trimmed.captions!.words.map((w) => [w.text, w.startMs])).toEqual([['two', 1500]]);
  });
  it('words of a generated voice-over stay where they are', () => {
    const before = withWords();
    before.tracks.push({
      id: 'voiceover',
      kind: 'audio',
      items: [
        {
          ...audioDefaults,
          id: 'vo',
          type: 'audio',
          assetId: 'V',
          startFrame: 0,
          durationFrames: 45,
        },
      ],
    });
    const after = remapCaptions(before, moveItem(before, 'a', 100));
    expect(after.captions!.words.find((w) => w.text === 'one')!.startMs).toBe(500);
  });
});

describe('snapping and navigation', () => {
  it('snaps to the nearest edge inside the threshold', () => {
    const targets = snapTargets(proj(), ['t'], [75]);
    expect(targets).toEqual([0, 60, 75, 100, 120, 180]);
    expect(snapFrame(58, targets, 4)).toBe(60);
    expect(snapFrame(90, targets, 4)).toBe(90);
  });
  it('lists cut points and jumps between them', () => {
    const pts = cutPoints(proj());
    expect(pts).toEqual([0, 10, 40, 60, 100, 120, 180]);
    expect(nextCut(pts, 60, 1)).toBe(100);
    expect(nextCut(pts, 60, -1)).toBe(40);
    expect(nextCut(pts, 180, 1)).toBeNull();
  });
  it('J / K / L shuttle: L speeds up forward, J backward, K stops (from openfilm)', () => {
    expect(shuttleRate(0, 'l')).toBe(1);
    expect(shuttleRate(1, 'l')).toBe(2);
    expect(shuttleRate(4, 'l')).toBe(4);
    expect(shuttleRate(2, 'j')).toBe(-1);
    expect(shuttleRate(-1, 'j')).toBe(-2);
    expect(shuttleRate(3, 'k')).toBe(0);
  });
});
