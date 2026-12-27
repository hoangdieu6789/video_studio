import { describe, expect, it } from 'vitest';
import { paginateWords, activeWordIndex } from './captions.ts';

const w = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });

describe('paginateWords', () => {
  it('groups words into pages of at most N words', () => {
    const pages = paginateWords([w('a', 0, 100), w('b', 100, 200), w('c', 200, 300), w('d', 300, 400)], { maxWords: 3 });
    expect(pages.map((p) => p.words.map((x) => x.text))).toEqual([['a', 'b', 'c'], ['d']]);
    expect(pages[0]).toMatchObject({ startMs: 0, endMs: 300 });
  });

  it('starts a new page after a pause', () => {
    const pages = paginateWords([w('a', 0, 100), w('b', 900, 1000)], { maxWords: 3, pauseMs: 500 });
    expect(pages.length).toBe(2);
  });

  it('starts a new page after a sentence end', () => {
    const pages = paginateWords([w('Xin', 0, 100), w('chào.', 100, 200), w('Bố', 200, 300)], { maxWords: 5 });
    expect(pages.map((p) => p.words.length)).toEqual([2, 1]);
  });

  it('keeps Vietnamese diacritics as-is', () => {
    const pages = paginateWords([w('Bố', 0, 100), w('ơi', 100, 200)], { maxWords: 3 });
    expect(pages[0]!.words.map((x) => x.text).join(' ')).toBe('Bố ơi');
  });

  it('returns no pages for no words', () => {
    expect(paginateWords([], { maxWords: 3 })).toEqual([]);
  });
});

describe('activeWordIndex', () => {
  const words = [w('a', 0, 100), w('b', 150, 300)];
  it('finds the word being spoken', () => {
    expect(activeWordIndex(words, 50)).toBe(0);
    expect(activeWordIndex(words, 200)).toBe(1);
  });
  it('keeps the last word lit during a short gap', () => {
    expect(activeWordIndex(words, 120)).toBe(0);
  });
  it('returns -1 before the first word', () => {
    expect(activeWordIndex([w('a', 500, 600)], 100)).toBe(-1);
  });
});
