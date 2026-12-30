import { describe, expect, it } from 'vitest';
import { dragLifted, fitPxPerSecond, frameAtX, lanesOf, rulerStep, xOfFrame, zoomStep } from './timeline-view.ts';

describe('timeline view', () => {
  it('fits the whole video in the width, within limits', () => {
    expect(fitPxPerSecond(600, 30, 1000)).toBe(50);
    expect(fitPxPerSecond(30 * 600, 30, 1000)).toBe(10);
    expect(fitPxPerSecond(0, 30, 1000)).toBe(100);
  });
  it('converts between pixels and frames', () => {
    expect(xOfFrame(45, 60, 30)).toBe(90);
    expect(frameAtX(90, 60, 30, 600)).toBe(45);
    expect(frameAtX(-5, 60, 30, 600)).toBe(0);
    expect(frameAtX(1e6, 60, 30, 600)).toBe(600);
  });
  it('zooms in steps of 1.5x, within limits', () => {
    expect(zoomStep(60, 1)).toBe(90);
    expect(zoomStep(60, -1)).toBe(40);
    expect(zoomStep(390, 1)).toBe(400);
    expect(zoomStep(11, -1)).toBe(10);
  });
  it('labels the ruler at least ~60 px apart', () => {
    expect(rulerStep(200)).toBe(0.5);
    expect(rulerStep(60)).toBe(1);
    expect(rulerStep(25)).toBe(5);
    expect(rulerStep(10)).toBe(10);
  });
  it('a drag starts after 5 px (a smaller move is a click)', () => {
    expect(dragLifted(3, 3)).toBe(false);
    expect(dragLifted(6, 0)).toBe(true);
  });
  it('orders lanes like CapCut: texts on top, the main video in the middle, sounds below', () => {
    const lanes = lanesOf([
      { id: 'music', kind: 'audio', items: [] },
      { id: 'main', kind: 'video', items: [] },
      { id: 'hook', kind: 'overlay', items: [] },
      { id: 'voiceover', kind: 'audio', items: [] },
      { id: 'overlay-2', kind: 'overlay', items: [] },
    ]);
    expect(lanes.map((l) => [l.id, l.role])).toEqual([
      ['overlay-2', 'text'],
      ['hook', 'text'],
      ['main', 'main'],
      ['voiceover', 'voice'],
      ['music', 'music'],
    ]);
  });
});
