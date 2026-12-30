import { describe, expect, it } from 'vitest';
import { placeText, replaceAsset, setClipSpeed, setFades, setItemVolume, setTextProps } from './clip-props.ts';
import { audioDefaults, parseProject, type Project } from './schema.ts';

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
          { id: 'a', type: 'video', assetId: 'A', startFrame: 0, durationFrames: 60 },
          { id: 'b', type: 'video', assetId: 'B', startFrame: 60, durationFrames: 60 },
        ],
      },
      { id: 'texts', kind: 'overlay', items: [{ id: 't', type: 'text', text: 'Hi', startFrame: 0, durationFrames: 30 }] },
      { id: 'music', kind: 'audio', items: [{ ...audioDefaults, id: 'm', type: 'audio', assetId: 'M', startFrame: 0, durationFrames: 90 }] },
    ],
    captions: { lang: 'en', words: [{ text: 'later', startMs: 2500, endMs: 2800 }] },
  });
}
const item = (p: Project, id: string) => p.tracks.flatMap((t) => t.items).find((i) => i.id === id)!;
const src = (id: string) => ({ A: 300, B: 90, C: 45 })[id];

describe('setClipSpeed', () => {
  it('keeps the same footage: 2x plays it in half the time, and what follows closes up with its captions', () => {
    const p = setClipSpeed(proj(), 'a', 2, { sourceFrames: src });
    expect(item(p, 'a')).toMatchObject({ speed: 2, durationFrames: 30 });
    expect(item(p, 'b').startFrame).toBe(30);
    expect(p.captions!.words[0]!.startMs).toBe(1500);
  });
  it('slowing down makes the clip longer with the same footage; the speed stays within 0.25-4', () => {
    expect(item(setClipSpeed(proj(), 'b', 0.5, { sourceFrames: src }), 'b').durationFrames).toBe(120);
    expect(item(setClipSpeed(proj(), 'a', 9, {}), 'a')).toMatchObject({ speed: 4, durationFrames: 15 });
    expect((item(setClipSpeed(proj(), 'a', 0.01, {}), 'a') as { speed: number }).speed).toBe(0.25);
  });
});

describe('setItemVolume / setFades', () => {
  it('sets volume 0-200% on videos and sounds, ignores texts', () => {
    expect(item(setItemVolume(proj(), 'a', 0), 'a')).toMatchObject({ volume: 0 });
    expect(item(setItemVolume(proj(), 'm', 5), 'm')).toMatchObject({ volume: 2 });
    expect(setItemVolume(proj(), 't', 1)).toEqual(proj());
  });
  it('fades never add up to more than the sound itself', () => {
    expect(item(setFades(proj(), 'm', 30, 15), 'm')).toMatchObject({ fadeInFrames: 30, fadeOutFrames: 15 });
    expect(item(setFades(proj(), 'm', 80, 80), 'm')).toMatchObject({ fadeInFrames: 45, fadeOutFrames: 45 });
    expect(item(setFades(proj(), 'm', -5, 0), 'm')).toMatchObject({ fadeInFrames: 0 });
  });
});

describe('replaceAsset', () => {
  it('puts another file in the same place; a shorter file shortens the clip and the track closes up', () => {
    const p = replaceAsset(proj(), 'a', { id: 'C', kind: 'video' }, { sourceFrames: src });
    expect(item(p, 'a')).toMatchObject({ type: 'video', assetId: 'C', startFrame: 0, durationFrames: 45, trimInFrame: 0 });
    expect(item(p, 'b').startFrame).toBe(45);
  });
  it('a picture keeps the length; the words of the old clip go away', () => {
    const p = replaceAsset(proj(), 'b', { id: 'IMG', kind: 'image' }, { sourceFrames: src });
    expect(item(p, 'b')).toMatchObject({ type: 'image', assetId: 'IMG', durationFrames: 60, fit: 'cover' });
    expect(p.captions!.words).toEqual([]);
  });
});

describe('setTextProps', () => {
  it('changes the words, place and look of a text; empty words are refused', () => {
    const p = setTextProps(proj(), 't', { text: 'Wait for it', position: 'center', variant: 'label' });
    expect(item(p, 't')).toMatchObject({ text: 'Wait for it', position: 'center', variant: 'label' });
    expect(item(setTextProps(proj(), 't', { text: '   ' }), 't')).toMatchObject({ text: 'Hi' });
  });
});

describe('placeText', () => {
  it('puts a text anywhere on the picture (% of the frame), kept inside, snapping to the middle lines', () => {
    expect(item(placeText(proj(), 't', 30, 70), 't')).toMatchObject({ x: 30, y: 70 });
    expect(item(placeText(proj(), 't', 51.5, 48.8), 't')).toMatchObject({ x: 50, y: 50 });
    expect(item(placeText(proj(), 't', -10, 120), 't')).toMatchObject({ x: 5, y: 95 });
  });
  it('picking Top / Middle / Bottom again drops the free place', () => {
    const p = setTextProps(placeText(proj(), 't', 30, 70), 't', { position: 'bottom' });
    expect(item(p, 't')).toMatchObject({ position: 'bottom' });
    expect(item(p, 't')).not.toHaveProperty('x');
    expect(item(p, 't')).not.toHaveProperty('y');
  });
});
