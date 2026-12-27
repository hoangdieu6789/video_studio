import { describe, expect, it } from 'vitest';
import { securityTimestamp } from './overlays.tsx';
import { pageAt } from './Captions.tsx';

describe('securityTimestamp', () => {
  it('starts at a fixed time and ticks with the video', () => {
    expect(securityTimestamp(0, 30)).toBe('2026-10-08 22:34:00');
    expect(securityTimestamp(95, 30)).toBe('2026-10-08 22:34:03');
  });
});

describe('pageAt', () => {
  const page = (s: number, e: number) => ({ startMs: s, endMs: e, words: [{ text: 'x', startMs: s, endMs: e }] });
  const pages = [page(0, 500), page(600, 1000), page(5000, 5500)];
  it('shows a page while it is spoken', () => {
    expect(pageAt(pages, 100)).toBe(pages[0]);
  });
  it('hands over to the next page when it starts', () => {
    expect(pageAt(pages, 650)).toBe(pages[1]);
  });
  it('lingers a little after the last word, then hides', () => {
    expect(pageAt(pages, 1200)).toBe(pages[1]);
    expect(pageAt(pages, 3000)).toBeNull();
  });
});
