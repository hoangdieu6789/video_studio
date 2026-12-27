import { describe, expect, it } from 'vitest';
import { summarize } from './dashboard.ts';
import type { ChannelSnapshot, Metric, Post } from './publishing.ts';

const NOW = Date.parse('2026-12-28T00:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * 864e5).toISOString();

const post = (id: string, over: Partial<Post> = {}): Post => ({
  id, renderId: 'r', projectId: 'p', platform: 'youtube', accountId: 'a', lang: 'en', title: id, description: '', hashtags: [],
  privacy: 'public', aiLabel: false, scheduledAt: null, status: 'published', remoteId: id, remoteUrl: null,
  publishedAt: daysAgo(3), error: null, attempts: 0, createdAt: daysAgo(3), ...over,
});
const metric = (postId: string, views: number, likes = 0): Metric => ({ postId, views, likes, comments: 0, shares: 0, watchSeconds: 0, capturedAt: daysAgo(0) });
const snap = (d: number, subscribers: number, shortsViews90d: number): ChannelSnapshot => ({ accountId: 'a', subscribers, shortsViews90d, watchHours12m: 0, capturedAt: daysAgo(d) });

describe('summarize', () => {
  const posts = [
    post('a', { lang: 'en' }),
    post('b', { lang: 'vi', platform: 'tiktok' }),
    post('old', { publishedAt: daysAgo(60) }),
    post('queued', { status: 'queued', publishedAt: null }),
  ];
  const styles = { a: 'funny', b: 'story', old: 'funny', queued: 'funny' } as Record<string, string>;
  const s = summarize({
    now: NOW,
    periodDays: 28,
    posts,
    latestMetrics: [metric('a', 1000, 50), metric('b', 300, 10), metric('old', 5000)],
    styleOf: (p) => styles[p.id] ?? 'clean',
    money: { revenue: 4.5, cost: 0.5 },
    usShare: 0.5,
    channels: [snap(28, 100, 10_000), snap(14, 150, 50_000), snap(0, 220, 120_000)],
  });

  it('counts views and posts published in the period', () => {
    expect(s.kpis.views).toBe(1300);
    expect(s.kpis.posts).toBe(2);
  });
  it('computes new followers from channel snapshots', () => {
    expect(s.kpis.newFollowers).toBe(120);
  });
  it('estimates profit after the 30% US tax on the US share of revenue', () => {
    expect(s.kpis.revenue).toBe(4.5);
    expect(s.kpis.cost).toBe(0.5);
    expect(s.kpis.tax).toBeCloseTo(0.675);
    expect(s.kpis.profit).toBeCloseTo(3.325);
  });
  it('ranks top posts and compares groups by average views', () => {
    expect(s.top.map((t) => t.post.id)).toEqual(['a', 'b']);
    expect(s.byStyle).toEqual([
      { key: 'funny', posts: 1, avgViews: 1000 },
      { key: 'story', posts: 1, avgViews: 300 },
    ]);
    expect(s.byLang.map((g) => g.key)).toEqual(['en', 'vi']);
    expect(s.byPlatform.map((g) => g.key)).toEqual(['youtube', 'tiktok']);
  });
  it('gives the channel pace for the goal tracker', () => {
    expect(s.channel).toMatchObject({ subscribers: 220, shortsViews90d: 120_000 });
    expect(s.channel?.subscribersPerDay).toBeCloseTo(120 / 28);
  });
  it('lists posts that need attention', () => {
    const t = summarize({ now: NOW, periodDays: 7, posts: [post('f', { status: 'failed', error: 'quota' }), post('m', { status: 'manual_required' })], latestMetrics: [], styleOf: () => 'clean', money: { revenue: 0, cost: 0 }, usShare: 0, channels: [] });
    expect(t.attention.map((p) => p.id)).toEqual(['f', 'm']);
    expect(t.channel).toBeNull();
  });
});
