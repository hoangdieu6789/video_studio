import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, type Store } from './store.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-pub-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (over: Record<string, unknown> = {}) => ({
  renderId: 'r1',
  projectId: 'p1',
  platform: 'youtube' as const,
  accountId: null,
  lang: 'en' as const,
  title: 'Dad vs cat',
  description: 'A small story',
  hashtags: ['#shorts', '#cat'],
  privacy: 'public' as const,
  aiLabel: false,
  scheduledAt: null,
  ...over,
});

describe('accounts', () => {
  it('upserts by platform + channel id and hides tokens in list()', () => {
    const a = store.accounts.upsert({ platform: 'youtube', remoteId: 'UC1', handle: 'Dad & Cat', tokens: { refresh_token: 'secret' } });
    store.accounts.upsert({ platform: 'youtube', remoteId: 'UC1', handle: 'Dad and Cat', tokens: { refresh_token: 'new' } });
    expect(store.accounts.list()).toEqual([expect.objectContaining({ id: a.id, handle: 'Dad and Cat', platform: 'youtube' })]);
    expect(JSON.stringify(store.accounts.list())).not.toContain('new');
    expect(store.accounts.tokens(a.id)).toEqual({ refresh_token: 'new' });
  });
});

describe('posts', () => {
  it('creates queued posts, finds due ones, and records the result', () => {
    const now = new Date('2026-12-28T10:00:00Z');
    const p1 = store.posts.create(post());
    const p2 = store.posts.create(post({ scheduledAt: '2026-12-28T12:00:00Z' }));
    const p3 = store.posts.create(post({ platform: 'tiktok' }));
    expect(store.posts.get(p1.id)).toMatchObject({ status: 'queued', hashtags: ['#shorts', '#cat'] });
    expect(store.posts.due(now).map((p) => p.id)).toEqual([p1.id, p3.id]);
    store.posts.update(p1.id, { status: 'published', remoteId: 'vid1', remoteUrl: 'https://youtu.be/vid1', publishedAt: now.toISOString() });
    expect(store.posts.get(p1.id)).toMatchObject({ status: 'published', remoteId: 'vid1' });
    expect(store.posts.due(new Date('2026-12-28T13:00:00Z')).map((p) => p.id)).toEqual([p2.id, p3.id]);
  });

  it('lists posts newest first, optionally per project', () => {
    store.posts.create(post());
    store.posts.create(post({ projectId: 'p2' }));
    expect(store.posts.list().length).toBe(2);
    expect(store.posts.list({ projectId: 'p2' }).length).toBe(1);
  });
});

describe('metrics', () => {
  it('stores snapshots and returns the latest per post', () => {
    const p = store.posts.create(post());
    store.metrics.add({ postId: p.id, views: 10, likes: 1, comments: 0, shares: 0, watchSeconds: 50, capturedAt: '2026-12-28T11:00:00Z' });
    store.metrics.add({ postId: p.id, views: 120, likes: 9, comments: 2, shares: 1, watchSeconds: 700, capturedAt: '2026-12-29T10:00:00Z' });
    expect(store.metrics.latest()).toEqual([expect.objectContaining({ postId: p.id, views: 120, likes: 9 })]);
    expect(store.metrics.history(p.id).map((m) => m.views)).toEqual([10, 120]);
  });
});

describe('money', () => {
  it('sums revenue and cost in a date range', () => {
    store.money.add({ kind: 'revenue', source: 'youtube', amountUsd: 3.5, date: '2026-12-01', note: '' });
    store.money.add({ kind: 'revenue', source: 'tiktok_shop', amountUsd: 10, date: '2026-12-20', note: 'affiliate' });
    store.money.add({ kind: 'cost', source: 'gemini', amountUsd: 0.7, date: '2026-12-21', note: 'tts' });
    store.money.add({ kind: 'revenue', source: 'youtube', amountUsd: 99, date: '2026-10-01', note: 'old' });
    expect(store.money.totals('2026-12-01', '2026-12-31')).toEqual({ revenue: 13.5, cost: 0.7 });
    expect(store.money.list({ from: '2026-12-01', to: '2026-12-31' }).length).toBe(3);
  });

  it('replaces the daily YouTube revenue instead of adding it twice', () => {
    store.money.setDaily('youtube', '2026-12-01', 1.2);
    store.money.setDaily('youtube', '2026-12-01', 1.5);
    expect(store.money.totals('2026-12-01', '2026-12-01').revenue).toBe(1.5);
  });
});

describe('channels', () => {
  it('keeps channel snapshots in order', () => {
    store.channels.add({ accountId: 'a', subscribers: 10, shortsViews90d: 1000, watchHours12m: 1, capturedAt: '2026-12-01T00:00:00Z' });
    store.channels.add({ accountId: 'a', subscribers: 30, shortsViews90d: 5000, watchHours12m: 2, capturedAt: '2026-12-08T00:00:00Z' });
    expect(store.channels.history('a').map((c) => c.subscribers)).toEqual([10, 30]);
  });
});
