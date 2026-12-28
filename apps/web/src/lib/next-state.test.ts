import { describe, expect, it } from 'vitest';
import { buildNextState } from './next-state.ts';

const now = Date.parse('2027-01-10T12:00:00Z');
const daysAgo = (d: number) => new Date(now - d * 864e5).toISOString();
const render = (id: string, projectId: string, createdAt: string) => ({ id, projectId, createdAt });
const post = (id: string, renderId: string, platform: 'tiktok' | 'youtube', status: string, publishedAt: string | null = null) => ({ id, renderId, platform, status, publishedAt, title: `Post ${id}` });

describe('buildNextState', () => {
  const base = {
    now,
    workerOnline: true,
    clips: 2,
    projectNames: new Map([
      ['A', 'Mèo chui hầm'],
      ['B', 'Bố ngủ'],
    ]),
    youtubeConnected: true,
    shop: { level: 'cap' as const, left: 2, products: 1 },
    unusedMoments: 0,
    followersDay: '2027-01-08',
    measured: new Set<string>(),
  };

  it('keeps only the newest export per project and lists platforms it is not on yet', () => {
    const s = buildNextState({
      ...base,
      renders: [render('a1', 'A', daysAgo(3)), render('a2', 'A', daysAgo(1)), render('b1', 'B', daysAgo(2))],
      posts: [post('p1', 'b1', 'tiktok', 'published', daysAgo(1)), post('p2', 'b1', 'youtube', 'queued')],
    });
    expect(s.unposted).toEqual([{ renderId: 'a2', title: 'Mèo chui hầm', missing: ['tiktok', 'youtube'] }]);
  });

  it('does not count a failed post as posted, and skips YouTube when it is not connected', () => {
    const s = buildNextState({ ...base, youtubeConnected: false, renders: [render('a1', 'A', daysAgo(1))], posts: [post('p1', 'a1', 'tiktok', 'failed')] });
    expect(s.unposted).toEqual([{ renderId: 'a1', title: 'Mèo chui hầm', missing: ['tiktok'] }]);
  });

  it('asks for numbers of posts published over 2 days ago without any numbers', () => {
    const s = buildNextState({
      ...base,
      measured: new Set(['p3']),
      renders: [],
      posts: [post('p1', 'x', 'tiktok', 'published', daysAgo(3)), post('p2', 'x', 'tiktok', 'published', daysAgo(1)), post('p3', 'x', 'tiktok', 'published', daysAgo(5))],
    });
    expect(s.needNumbers).toEqual([{ postId: 'p1', title: 'Post p1' }]);
  });

  it('counts days since followers were typed in (null if never)', () => {
    expect(buildNextState({ ...base, renders: [], posts: [] }).followersAgeDays).toBe(2);
    expect(buildNextState({ ...base, followersDay: null, renders: [], posts: [] }).followersAgeDays).toBeNull();
  });
});
