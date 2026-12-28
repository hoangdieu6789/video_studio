import { describe, expect, it } from 'vitest';
import {
  youtubeAuthUrl,
  tokenRequestBody,
  needsRefresh,
  uploadInitRequest,
  uploadVideo,
  parseVideoStats,
  analyticsUrl,
  parseDailyRevenue,
  parseContentTypeViews,
  YOUTUBE_SCOPES,
} from './youtube.ts';
import { suggestPostText, videoUrl } from './post-text.ts';
import { createProject, setHook } from '@vs/timeline';

describe('OAuth', () => {
  it('asks for upload, read and analytics scopes with offline access', () => {
    const url = new URL(youtubeAuthUrl({ clientId: 'cid', redirectUri: 'http://localhost:4700/api/oauth/youtube/callback', state: 's1' }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('s1');
    for (const s of YOUTUBE_SCOPES) expect(url.searchParams.get('scope')).toContain(s);
  });

  it('builds code and refresh token requests', () => {
    expect(tokenRequestBody({ clientId: 'c', clientSecret: 's', code: 'abc', redirectUri: 'r' }).toString()).toBe('client_id=c&client_secret=s&grant_type=authorization_code&code=abc&redirect_uri=r');
    expect(tokenRequestBody({ clientId: 'c', clientSecret: 's', refreshToken: 'rt' }).get('grant_type')).toBe('refresh_token');
  });

  it('refreshes a minute before the token expires', () => {
    const t0 = Date.parse('2026-12-28T10:00:00Z');
    expect(needsRefresh({ access_token: 'a', expires_at: t0 + 120_000 }, t0)).toBe(false);
    expect(needsRefresh({ access_token: 'a', expires_at: t0 + 30_000 }, t0)).toBe(true);
    expect(needsRefresh({}, t0)).toBe(true);
  });
});

describe('upload', () => {
  const meta = { title: 'Dad vs cat', description: 'desc', tags: ['cat'], privacy: 'public' as const, aiLabel: true, lang: 'en' as const };

  it('sets the AI label, not made for kids, and People & Blogs', () => {
    const r = uploadInitRequest(meta, 1234);
    expect(r.url).toBe('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status');
    expect(r.headers['X-Upload-Content-Length']).toBe('1234');
    const body = JSON.parse(r.body);
    expect(body.status).toEqual({ privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(body.snippet).toMatchObject({ title: 'Dad vs cat', categoryId: '22', defaultLanguage: 'en', tags: ['cat'] });
  });

  it('schedules by uploading private with publishAt', () => {
    const body = JSON.parse(uploadInitRequest({ ...meta, publishAt: '2026-12-29T01:00:00.000Z' }, 1).body);
    expect(body.status.privacyStatus).toBe('private');
    expect(body.status.publishAt).toBe('2026-12-29T01:00:00.000Z');
  });

  it('starts a resumable session, then PUTs the file and returns the video id', async () => {
    const calls: { url: string; method: string }[] = [];
    const fakeFetch = async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET' });
      if (calls.length === 1) return new Response(null, { status: 200, headers: { Location: 'https://upload.example/session1' } });
      return Response.json({ id: 'vid123' });
    };
    const id = await uploadVideo(fakeFetch as typeof fetch, 'token', { body: new Uint8Array([1, 2, 3]), size: 3 }, meta);
    expect(id).toBe('vid123');
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PUT']);
    expect(calls[1]!.url).toBe('https://upload.example/session1');
  });

  it('explains API errors', async () => {
    const fakeFetch = async () => Response.json({ error: { message: 'quotaExceeded' } }, { status: 403 });
    await expect(uploadVideo(fakeFetch as typeof fetch, 't', { body: new Uint8Array(), size: 0 }, meta)).rejects.toThrow(/403.*quotaExceeded/);
  });
});

describe('stats', () => {
  it('reads video statistics', () => {
    expect(parseVideoStats({ items: [{ id: 'v1', statistics: { viewCount: '120', likeCount: '9', commentCount: '2' } }] })).toEqual({
      v1: { views: 120, likes: 9, comments: 2 },
    });
  });

  it('asks YouTube Analytics for daily revenue', () => {
    const url = new URL(analyticsUrl({ startDate: '2026-12-01', endDate: '2026-12-27', metrics: ['estimatedRevenue'], dimensions: ['day'] }));
    expect(url.searchParams.get('ids')).toBe('channel==MINE');
    expect(url.searchParams.get('metrics')).toBe('estimatedRevenue');
    expect(parseDailyRevenue({ rows: [['2026-12-01', 0.42], ['2026-12-02', 1.1]] })).toEqual([
      { date: '2026-12-01', usd: 0.42 },
      { date: '2026-12-02', usd: 1.1 },
    ]);
  });

  it('splits views by content type (Shorts vs long videos)', () => {
    expect(parseContentTypeViews({ rows: [['SHORTS', 2500, 300], ['VIDEO_ON_DEMAND', 100, 400]] })).toEqual({ shortsViews: 2500, watchHours: 400 / 60 }); // YPP watch hours exclude Shorts
  });
});

describe('suggestPostText', () => {
  const project = setHook(createProject({ id: 'p', name: 'Bố và mèo', assets: [] }), 'Wait for the end 😹');

  it('YouTube: hook as title, #Shorts tag, caption text in the description', () => {
    const p = { ...project, captions: { lang: 'en' as const, styleId: 'pop' as const, maxWordsPerPage: 3, y: 70, words: [{ text: 'Dad', startMs: 0, endMs: 1 }, { text: 'sleeps.', startMs: 1, endMs: 2 }] } };
    const s = suggestPostText(p, 'youtube', 'en');
    expect(s.title).toBe('Wait for the end 😹');
    expect(s.hashtags).toContain('#Shorts');
    expect(s.description).toContain('Dad sleeps.');
  });

  it('TikTok in Vietnamese: Vietnamese tags, title within 100 chars', () => {
    const s = suggestPostText({ ...project, name: 'x'.repeat(150) }, 'tiktok', 'vi');
    expect(s.hashtags).toContain('#xuhuong');
    expect(s.title.length).toBeLessThanOrEqual(100);
  });
});

describe('suggestPostText music credit', () => {
  it('adds the music credit to the description', async () => {
    const { setMusic } = await import('@vs/timeline');
    const p = setMusic(createProject({ id: 'p', name: 'Dad', assets: [{ id: 'v', kind: 'video', durationMs: 5000 }] }), { assetId: 'm', durationMs: 5000, volume: 0.2, duck: true, credit: 'Sunny by Kevin MacLeod (CC BY 4.0)' });
    expect(suggestPostText(p, 'youtube', 'en').description).toContain('Music: Sunny by Kevin MacLeod (CC BY 4.0)');
    expect(suggestPostText(p, 'tiktok', 'vi').description).toContain('Nhạc: Sunny by Kevin MacLeod (CC BY 4.0)');
  });
});

describe('suggestPostText for compilations', () => {
  it('uses the compilation name, adds chapters and no #Shorts', async () => {
    const { buildCompilation } = await import('@vs/timeline');
    const src = (id: string) => {
      const p = createProject({ id, name: `Clip ${id}`, assets: [{ id: `a${id}`, kind: 'video', durationMs: 30_000 }] });
      p.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = 900;
      return p;
    };
    const comp = buildCompilation({ id: 'c', name: 'Best of the cat', sources: [src('1'), src('2'), src('3')], chapterTitles: ['One', 'Two', 'Three'], hook: 'Cat moments' });
    const t = suggestPostText(comp, 'youtube', 'en');
    expect(t.title).toBe('Best of the cat');
    expect(t.description).toContain('0:00 One\n0:30 Two\n1:00 Three');
    expect(t.hashtags).not.toContain('#Shorts');
  });
});

describe('videoUrl', () => {
  it('links Shorts and long videos the right way', () => {
    expect(videoUrl('abc', 'short')).toBe('https://youtube.com/shorts/abc');
    expect(videoUrl('abc', 'compilation')).toBe('https://www.youtube.com/watch?v=abc');
  });
});
