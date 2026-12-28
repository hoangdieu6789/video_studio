import { describe, expect, it } from 'vitest';
import { buildCompilation, chapterList, compilationStats } from './compilation.ts';
import { setHook } from './editing.ts';
import { createProject, projectDurationFrames } from './project.ts';
import { applyVoiceover } from './voiceover.ts';
import { parseProject, type Project } from './schema.ts';

function short(id: string, seconds: number, words: string[] = []): Project {
  const p = createProject({ id, name: `Video ${id}`, assets: [{ id: `a-${id}`, kind: 'video', durationMs: seconds * 1000 }] });
  // createProject caps clips for Shorts; compilations use whole videos, so set the length here.
  p.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = seconds * 30;
  if (words.length) p.captions = { lang: 'vi', styleId: 'pop', maxWordsPerPage: 3, y: 70, words: words.map((text, i) => ({ text, startMs: i * 1000, endMs: i * 1000 + 500 })) };
  return setHook(p, `Hook ${id}`);
}

describe('buildCompilation', () => {
  const a = short('a', 20, ['một', 'hai']);
  const b = applyVoiceover(short('b', 30), { assetId: 'vo-b', durationMs: 25_000, words: [{ text: 'xin', startMs: 500, endMs: 900 }], lang: 'vi', duckVideo: 0.3 });
  const c = short('c', 15, ['ba']);
  const comp = buildCompilation({ id: 'comp', name: 'Best of the cat', sources: [a, b, c], chapterTitles: ['Start', 'The voice', 'End'], hook: 'Best cat moments' });

  it('plays the videos one after another as a valid compilation project', () => {
    expect(() => parseProject(comp)).not.toThrow();
    expect(comp.kind).toBe('compilation');
    expect(projectDurationFrames(comp)).toBe((20 + 30 + 15) * 30);
    const main = comp.tracks.find((t) => t.kind === 'video')!.items;
    expect(main.map((i) => (i.type === 'video' ? i.assetId : null))).toEqual(['a-a', 'a-b', 'a-c']);
    expect(new Set(main.map((i) => i.id)).size).toBe(3);
  });

  it('keeps chapters, with a title card at the start of each', () => {
    expect(comp.chapters).toEqual([
      { title: 'Start', startFrame: 0 },
      { title: 'The voice', startFrame: 600 },
      { title: 'End', startFrame: 1500 },
    ]);
    const cards = comp.tracks.find((t) => t.id === 'chapters')!.items;
    // the first card waits for the hook to finish (both sit at the top)
    expect(cards.map((i) => i.startFrame)).toEqual([75, 600, 1500]);
    expect(cards.every((i) => i.type === 'text' && i.variant === 'label')).toBe(true);
    const noHook = buildCompilation({ id: 'x', name: 'x', sources: [a, c] }).tracks.find((t) => t.id === 'chapters')!.items;
    expect(noHook[0]!.startFrame).toBe(0);
  });

  it('moves captions and voice-overs to their place, drops each short hook, adds one hook', () => {
    expect(comp.captions!.words.map((w) => [w.text, w.startMs])).toEqual([
      ['một', 0],
      ['hai', 1000],
      ['xin', 20_500],
      ['ba', 50_000],
    ]);
    const vo = comp.tracks.filter((t) => t.kind === 'audio').flatMap((t) => t.items);
    expect(vo).toEqual([expect.objectContaining({ assetId: 'vo-b', startFrame: 600 })]);
    const hooks = comp.tracks.find((t) => t.id === 'hook')!.items;
    expect(hooks).toEqual([expect.objectContaining({ text: 'Best cat moments', startFrame: 0 })]);
    expect(comp.disclosure.aiVoice).toBe(true);
  });

  it('uses the project names when no chapter titles are given', () => {
    expect(buildCompilation({ id: 'x', name: 'x', sources: [a, c] }).chapters.map((c) => c.title)).toEqual(['Video a', 'Video c']);
  });
});

describe('chapterList', () => {
  it('writes YouTube chapter lines starting at 0:00', () => {
    const p = buildCompilation({ id: 'x', name: 'x', sources: [short('a', 75), short('b', 3600), short('c', 20)], chapterTitles: ['A', 'B', 'C'] });
    expect(chapterList(p)).toBe('0:00 A\n1:15 B\n1:01:15 C');
  });
  it('is empty when YouTube would not accept the chapters (under 3, or one under 10 s)', () => {
    expect(chapterList(buildCompilation({ id: 'x', name: 'x', sources: [short('a', 30), short('b', 30)] }))).toBe('');
    expect(chapterList(buildCompilation({ id: 'x', name: 'x', sources: [short('a', 30), short('b', 5), short('c', 30)] }))).toBe('');
  });
});

describe('compilationStats', () => {
  it('reports minutes against the 8 minute long-form goal and the 3 minute Shorts limit', () => {
    const p = buildCompilation({ id: 'x', name: 'x', sources: [short('a', 120), short('b', 120)] });
    expect(compilationStats(p)).toEqual({ minutes: 4, goalMinutes: 8, ratio: 0.5, isLongForm: true });
    expect(compilationStats(buildCompilation({ id: 'y', name: 'y', sources: [short('a', 60)] })).isLongForm).toBe(false);
  });
});
