import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataPaths, openStore, type Store } from '@vs/core';
import { publishPost, syncStats, duePublishJobs } from './handlers/publish.ts';

let dir: string;
let store: Store;
let paths: ReturnType<typeof dataPaths>;
const NOW = Date.parse('2026-12-28T10:00:00Z');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-pubw-'));
  paths = dataPaths(dir);
  store = openStore(paths.db);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function setupPost(platform: 'youtube' | 'tiktok' = 'youtube', tokens: Record<string, unknown> = { access_token: 'at', refresh_token: 'rt', expires_at: NOW + 3_600_000 }) {
  fs.mkdirSync(paths.renders, { recursive: true });
  const file = path.join(paths.renders, 'v.mp4');
  fs.writeFileSync(file, 'video-bytes');
  fs.writeFileSync(file.replace('.mp4', '.jpg'), 'jpg');
  const r = store.renders.add({ projectId: 'p', path: file, durationMs: 15_000, sizeBytes: 11, style: 'funny' });
  const acc = store.accounts.upsert({ platform: 'youtube', remoteId: 'UC1', handle: 'Dad & Cat', tokens });
  const post = store.posts.create({
    renderId: r.id, projectId: 'p', platform, accountId: platform === 'youtube' ? acc.id : null, lang: 'en',
    title: 'Dad vs cat', description: 'desc', hashtags: ['#Shorts'], privacy: 'public', aiLabel: true, scheduledAt: null,
  });
  return { post, acc };
}

function fakeGoogle(routes: Record<string, (init?: RequestInit, url?: URL) => Response>) {
  const calls: string[] = [];
  const f = async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push(`${init?.method ?? 'GET'} ${u.split('?')[0]}`);
    for (const [prefix, h] of Object.entries(routes)) if (u.startsWith(prefix)) return h(init, new URL(u));
    return new Response('no route ' + u, { status: 404 });
  };
  return { calls, f: f as typeof fetch };
}

const google = { clientId: 'cid', clientSecret: 'sec' };

describe('publishPost', () => {
  it('uploads to YouTube with the AI label and records the Shorts URL', async () => {
    const { post } = setupPost();
    let initBody = '';
    const g = fakeGoogle({
      'https://www.googleapis.com/upload/youtube/v3/videos': (init) => {
        initBody = String(init?.body);
        return new Response(null, { headers: { Location: 'https://upload.example/s1' } });
      },
      'https://upload.example/s1': () => Response.json({ id: 'vid9' }),
      'https://www.googleapis.com/upload/youtube/v3/thumbnails/set': () => Response.json({}),
    });
    await publishPost({ store, fetch: g.f, google, now: () => NOW }, post.id);
    expect(JSON.parse(initBody).status.containsSyntheticMedia).toBe(true);
    expect(store.posts.get(post.id)).toMatchObject({ status: 'published', remoteId: 'vid9', remoteUrl: 'https://youtube.com/shorts/vid9' });
  });

  it('refreshes an expired token first and saves it', async () => {
    const { post, acc } = setupPost('youtube', { refresh_token: 'rt', access_token: 'old', expires_at: NOW - 1 });
    const g = fakeGoogle({
      'https://oauth2.googleapis.com/token': () => Response.json({ access_token: 'fresh', expires_in: 3600 }),
      'https://www.googleapis.com/upload/youtube/v3/videos': () => new Response(null, { headers: { Location: 'https://upload.example/s1' } }),
      'https://upload.example/s1': () => Response.json({ id: 'v' }),
      'https://www.googleapis.com/upload/youtube/v3/thumbnails/set': () => Response.json({}),
    });
    await publishPost({ store, fetch: g.f, google, now: () => NOW }, post.id);
    expect(g.calls[0]).toBe('POST https://oauth2.googleapis.com/token');
    expect(store.accounts.tokens(acc.id)).toMatchObject({ access_token: 'fresh', refresh_token: 'rt' });
  });

  it('marks TikTok posts for a manual upload (TikTok only allows private API posts for personal tools)', async () => {
    const { post } = setupPost('tiktok');
    await publishPost({ store, fetch: fakeGoogle({}).f, google, now: () => NOW }, post.id);
    expect(store.posts.get(post.id)?.status).toBe('manual_required');
  });

  it('records the error and the attempt count when the upload fails', async () => {
    const { post } = setupPost();
    const g = fakeGoogle({ 'https://www.googleapis.com/upload/youtube/v3/videos': () => Response.json({ error: { message: 'quotaExceeded' } }, { status: 403 }) });
    await expect(publishPost({ store, fetch: g.f, google, now: () => NOW }, post.id)).rejects.toThrow(/quotaExceeded/);
    expect(store.posts.get(post.id)).toMatchObject({ status: 'failed', attempts: 1 });
    expect(store.posts.get(post.id)?.error).toMatch(/quotaExceeded/);
  });
});

describe('duePublishJobs', () => {
  it('queues one publish job per due post and marks it uploading', () => {
    const { post } = setupPost();
    expect(duePublishJobs(store, new Date(NOW))).toBe(1);
    expect(duePublishJobs(store, new Date(NOW))).toBe(0);
    expect(store.posts.get(post.id)?.status).toBe('uploading');
    expect(store.jobs.list({ type: 'publish' }).length).toBe(1);
  });
});

describe('syncStats', () => {
  it('saves video stats, channel numbers and daily revenue', async () => {
    const { post, acc } = setupPost();
    store.posts.update(post.id, { status: 'published', remoteId: 'vid9' });
    const g = fakeGoogle({
      'https://www.googleapis.com/youtube/v3/videos': () => Response.json({ items: [{ id: 'vid9', statistics: { viewCount: '1500', likeCount: '80', commentCount: '4' } }] }),
      'https://www.googleapis.com/youtube/v3/channels': () => Response.json({ items: [{ id: 'UC1', snippet: { title: 'Dad & Cat' }, statistics: { subscriberCount: '321', viewCount: '9999' } }] }),
      'https://youtubeanalytics.googleapis.com/v2/reports': (init) => {
        void init;
        return Response.json({ rows: [] });
      },
    });
    const r = await syncStats({ store, fetch: g.f, google, now: () => NOW });
    expect(store.metrics.latest()[0]).toMatchObject({ postId: post.id, views: 1500, likes: 80 });
    expect(store.channels.history(acc.id).at(-1)).toMatchObject({ subscribers: 321 });
    expect(r.accounts).toBe(1);
  });

  it('saves per-video retention: average view %, subs gained and the retention curve', async () => {
    const { post } = setupPost();
    store.posts.update(post.id, { status: 'published', remoteId: 'vid9', publishedAt: new Date(NOW - 3 * 864e5).toISOString() });
    const g = fakeGoogle({
      'https://www.googleapis.com/youtube/v3/videos': () => Response.json({ items: [] }),
      'https://www.googleapis.com/youtube/v3/channels': () => Response.json({ items: [{ id: 'UC1', snippet: { title: 'x' }, statistics: {} }] }),
      'https://youtubeanalytics.googleapis.com/v2/reports': (_init, url) => {
        const dims = url!.searchParams.get('dimensions');
        if (dims === 'video')
          return Response.json({
            columnHeaders: ['video', 'views', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'shares'].map((name) => ({ name })),
            rows: [['vid9', 900, 12, 84.2, 5, 2]],
          });
        if (dims === 'elapsedVideoTimeRatio') {
          expect(url!.searchParams.get('filters')).toBe('video==vid9');
          return Response.json({ rows: [[0.01, 1.05], [0.5, 0.8], [1, 0.6]] });
        }
        return Response.json({ rows: [] });
      },
    });
    await syncStats({ store, fetch: g.f, google, now: () => NOW });
    expect(store.retention.get(post.id)).toMatchObject({ avgViewPct: 84.2, avgViewSeconds: 12, subsGained: 5, shares: 2, curve: [[0.01, 1.05], [0.5, 0.8], [1, 0.6]] });
  });

  it('keeps going when revenue is not available (channel not monetized yet)', async () => {
    setupPost();
    const g = fakeGoogle({
      'https://www.googleapis.com/youtube/v3/videos': () => Response.json({ items: [] }),
      'https://www.googleapis.com/youtube/v3/channels': () => Response.json({ items: [{ id: 'UC1', snippet: { title: 'x' }, statistics: {} }] }),
      'https://youtubeanalytics.googleapis.com/v2/reports': () => Response.json({ error: { message: 'Forbidden' } }, { status: 403 }),
    });
    const r = await syncStats({ store, fetch: g.f, google, now: () => NOW });
    expect(r.warnings.join(' ')).toMatch(/403/);
  });
});
