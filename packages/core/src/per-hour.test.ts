import { describe, expect, it } from 'vitest';
import { perHour, countsAsWork, IDLE_MS } from './per-hour.ts';
import type { Post } from './publishing.ts';

const post = (id: string, projectId: string, over: Partial<Post> = {}): Post => ({
  id,
  renderId: 'r',
  projectId,
  platform: 'youtube',
  accountId: null,
  lang: 'en',
  title: id,
  description: '',
  hashtags: [],
  privacy: 'public',
  aiLabel: false,
  scheduledAt: null,
  status: 'published',
  remoteId: null,
  remoteUrl: null,
  publishedAt: '2027-01-10T00:00:00Z',
  error: null,
  attempts: 0,
  createdAt: '2027-01-10T00:00:00Z',
  ...over,
});

describe('countsAsWork', () => {
  it('counts only when the page is visible and the user did something recently', () => {
    expect(countsAsWork({ now: 100_000, lastActivity: 100_000 - IDLE_MS + 1, visible: true })).toBe(true);
    expect(countsAsWork({ now: 100_000, lastActivity: 100_000 - IDLE_MS - 1, visible: true })).toBe(false);
    expect(countsAsWork({ now: 100_000, lastActivity: 99_000, visible: false })).toBe(false);
  });
});

describe('perHour', () => {
  const posts = [
    post('a-yt', 'A', { platform: 'youtube', lang: 'en' }),
    post('a-tt', 'A', { platform: 'tiktok', lang: 'en' }),
    post('b-yt', 'B', { platform: 'youtube', lang: 'vi' }),
    post('c-yt', 'C', { status: 'queued' }),
  ];
  const r = perHour({
    posts,
    views: { 'a-yt': 3000, 'a-tt': 1000, 'b-yt': 500 },
    workSeconds: { A: 3600, B: 1800, C: 600, D: 1200 },
    styleOf: (p) => (p.projectId === 'A' ? 'funny' : 'clean'),
    profit: 45,
  });

  it('adds up all work time and gives profit and views per hour', () => {
    expect(r.hours).toBeCloseTo(2);
    expect(r.profitPerHour).toBeCloseTo(22.5);
    expect(r.viewsPerHour).toBeCloseTo(4500 / 2);
  });

  it('splits a project\u2019s time between its posts and compares groups by views per hour', () => {
    // A: 1 h split over 2 posts; B: 0.5 h
    expect(r.byPlatform).toEqual([
      { key: 'youtube', hours: 1, views: 3500, viewsPerHour: 3500, earnedPerHour: 0 },
      { key: 'tiktok', hours: 0.5, views: 1000, viewsPerHour: 2000, earnedPerHour: 0 },
    ]);
    expect(r.byStyle.map((g) => [g.key, g.viewsPerHour])).toEqual([
      ['funny', 4000],
      ['clean', 1000],
    ]);
    expect(r.byLang[0]!.key).toBe('en');
  });

  it('counts time on unpublished projects as unused time', () => {
    expect(r.unpostedHours).toBeCloseTo((600 + 1200) / 3600);
  });

  it('has no rates without work time', () => {
    const empty = perHour({ posts: [], views: {}, workSeconds: {}, styleOf: () => 'clean', profit: 10 });
    expect(empty).toMatchObject({ hours: 0, profitPerHour: null, viewsPerHour: null, byPlatform: [] });
  });

  it('gives no rates under 30 minutes of work (a few minutes would make silly numbers)', () => {
    const few = perHour({ posts: [post('x', 'X')], views: { x: 900 }, workSeconds: { X: 180 }, styleOf: () => 'clean', profit: 10 });
    expect(few).toMatchObject({ profitPerHour: null, viewsPerHour: null, enough: false });
    expect(r.enough).toBe(true);
  });

  it('names a best style only when there are 2+ styles and it has views', () => {
    expect(r.bestStyle).toBe('funny');
    const one = perHour({ posts: [post('x', 'X')], views: { x: 900 }, workSeconds: { X: 3600 }, styleOf: () => 'clean', profit: 0 });
    expect(one.bestStyle).toBeNull();
  });
});

describe('perHour with shop earnings', () => {
  it('adds money per hour of work to each group when posts earned commission', () => {
    const posts = [post('a', 'A', { platform: 'tiktok' }), post('b', 'B', { platform: 'tiktok' }), post('c', 'C', { platform: 'youtube' })];
    const r = perHour({
      posts,
      views: { a: 1000, b: 1000, c: 1000 },
      workSeconds: { A: 1800, B: 1800, C: 1800 },
      styleOf: (p) => (p.projectId === 'A' ? 'funny' : 'clean'),
      profit: 0,
      earnedUsd: { a: 6, b: 1.5 },
    });
    expect(r.byPlatform.map((g) => [g.key, g.earnedPerHour])).toEqual([
      ['tiktok', 7.5],
      ['youtube', 0],
    ]);
    expect(r.byStyle.find((g) => g.key === 'funny')!.earnedPerHour).toBe(12);
    expect(r.topEarners).toEqual([
      { postId: 'a', earnedUsd: 6, hours: 0.5, perHour: 12 },
      { postId: 'b', earnedUsd: 1.5, hours: 0.5, perHour: 3 },
    ]);
  });
  it('has no earnings fields set when nothing was sold', () => {
    const r = perHour({ posts: [post('a', 'A')], views: { a: 1 }, workSeconds: { A: 3600 }, styleOf: () => 'clean', profit: 0 });
    expect(r.byStyle[0]!.earnedPerHour).toBe(0);
    expect(r.topEarners).toEqual([]);
  });
});
