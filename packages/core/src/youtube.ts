/**
 * YouTube Data API v3 + YouTube Analytics API v2, for the user's own channel.
 * Docs: developers.google.com/youtube/v3/docs/videos/insert, developers.google.com/youtube/analytics.
 * Pure request builders + small helpers that take `fetch`, so they are easy to test.
 */

export const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly',
];

export function youtubeAuthUrl(o: { clientId: string; redirectUri: string; state: string }): string {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', o.clientId);
  u.searchParams.set('redirect_uri', o.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', YOUTUBE_SCOPES.join(' '));
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('state', o.state);
  return u.toString();
}

export const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function tokenRequestBody(o: { clientId: string; clientSecret: string; code?: string; redirectUri?: string; refreshToken?: string }): URLSearchParams {
  const b = new URLSearchParams({ client_id: o.clientId, client_secret: o.clientSecret });
  if (o.refreshToken) {
    b.set('grant_type', 'refresh_token');
    b.set('refresh_token', o.refreshToken);
  } else {
    b.set('grant_type', 'authorization_code');
    b.set('code', o.code ?? '');
    b.set('redirect_uri', o.redirectUri ?? '');
  }
  return b;
}

export interface GoogleTokens {
  access_token?: string;
  refresh_token?: string;
  /** ms since epoch */
  expires_at?: number;
}

export function needsRefresh(t: GoogleTokens, nowMs: number): boolean {
  return !t.access_token || !t.expires_at || t.expires_at - nowMs < 60_000;
}

async function check(res: Response, what: string): Promise<Response> {
  if (res.ok) return res;
  let msg = res.statusText;
  try {
    const j = (await res.json()) as { error?: { message?: string } | string; error_description?: string };
    msg = typeof j.error === 'string' ? `${j.error} ${j.error_description ?? ''}` : (j.error?.message ?? msg);
  } catch {
    /* not JSON */
  }
  throw new Error(`${what} failed (${res.status}): ${msg}`.trim());
}

/** Exchange a code or refresh token; returns tokens with an absolute expiry. */
export async function fetchTokens(f: typeof fetch, body: URLSearchParams, nowMs = Date.now()): Promise<GoogleTokens> {
  const res = await check(await f(TOKEN_URL, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), 'Google sign-in');
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: nowMs + j.expires_in * 1000 };
}

export interface UploadMeta {
  title: string;
  description: string;
  tags: string[];
  privacy: 'public' | 'unlisted' | 'private';
  /** Realistic altered or synthetic content (YouTube's AI disclosure). */
  aiLabel: boolean;
  lang: 'en' | 'vi';
  /** ISO time; the video is uploaded private and goes public at this time. */
  publishAt?: string;
}

/**
 * A vertical video of 3 minutes or less becomes a Short automatically (no API flag).
 * Category 22 = People & Blogs.
 */
export function uploadInitRequest(meta: UploadMeta, size: number) {
  const status: Record<string, unknown> = {
    privacyStatus: meta.publishAt ? 'private' : meta.privacy,
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: meta.aiLabel,
  };
  if (meta.publishAt) status.publishAt = meta.publishAt;
  return {
    url: 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify({
      snippet: { title: meta.title.slice(0, 100), description: meta.description.slice(0, 5000), tags: meta.tags.map((t) => t.replace(/^#/, '')).slice(0, 30), categoryId: '22', defaultLanguage: meta.lang },
      status,
    }),
  };
}

export async function uploadVideo(f: typeof fetch, accessToken: string, file: { body: BodyInit; size: number }, meta: UploadMeta): Promise<string> {
  const init = uploadInitRequest(meta, file.size);
  const start = await check(await f(init.url, { method: 'POST', headers: { ...init.headers, Authorization: `Bearer ${accessToken}` }, body: init.body }), 'YouTube upload');
  const session = start.headers.get('Location');
  if (!session) throw new Error('YouTube upload failed: no upload URL');
  const put = await check(
    await f(session, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(file.size) }, body: file.body, duplex: 'half' } as RequestInit),
    'YouTube upload',
  );
  const j = (await put.json()) as { id: string };
  return j.id;
}

export async function setThumbnail(f: typeof fetch, accessToken: string, videoId: string, jpeg: Uint8Array): Promise<void> {
  await check(
    await f(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'image/jpeg' },
      body: jpeg as BodyInit,
    }),
    'YouTube thumbnail',
  );
}

export function parseVideoStats(j: { items?: { id: string; statistics?: Record<string, string> }[] }): Record<string, { views: number; likes: number; comments: number }> {
  const out: Record<string, { views: number; likes: number; comments: number }> = {};
  for (const it of j.items ?? []) {
    const s = it.statistics ?? {};
    out[it.id] = { views: Number(s.viewCount ?? 0), likes: Number(s.likeCount ?? 0), comments: Number(s.commentCount ?? 0) };
  }
  return out;
}

export async function videoStats(f: typeof fetch, accessToken: string, ids: string[]) {
  if (!ids.length) return {};
  const res = await check(
    await f(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.slice(0, 50).map(encodeURIComponent).join(',')}`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    'YouTube stats',
  );
  return parseVideoStats(await res.json());
}

export async function myChannel(f: typeof fetch, accessToken: string): Promise<{ id: string; title: string; subscribers: number; views: number }> {
  const res = await check(await f('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', { headers: { Authorization: `Bearer ${accessToken}` } }), 'YouTube channel');
  const j = (await res.json()) as { items?: { id: string; snippet: { title: string }; statistics: { subscriberCount?: string; viewCount?: string } }[] };
  const c = j.items?.[0];
  if (!c) throw new Error('This Google account has no YouTube channel');
  return { id: c.id, title: c.snippet.title, subscribers: Number(c.statistics.subscriberCount ?? 0), views: Number(c.statistics.viewCount ?? 0) };
}

export function analyticsUrl(q: { startDate: string; endDate: string; metrics: string[]; dimensions?: string[]; filters?: string; sort?: string; maxResults?: number }): string {
  const u = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
  u.searchParams.set('ids', 'channel==MINE');
  u.searchParams.set('startDate', q.startDate);
  u.searchParams.set('endDate', q.endDate);
  u.searchParams.set('metrics', q.metrics.join(','));
  if (q.dimensions?.length) u.searchParams.set('dimensions', q.dimensions.join(','));
  if (q.filters) u.searchParams.set('filters', q.filters);
  if (q.sort) u.searchParams.set('sort', q.sort);
  if (q.maxResults) u.searchParams.set('maxResults', String(q.maxResults));
  return u.toString();
}

export async function analytics(f: typeof fetch, accessToken: string, q: Parameters<typeof analyticsUrl>[0]): Promise<{ columnHeaders?: { name: string }[]; rows?: unknown[][] }> {
  const res = await check(await f(analyticsUrl(q), { headers: { Authorization: `Bearer ${accessToken}` } }), 'YouTube Analytics');
  return res.json() as Promise<{ columnHeaders?: { name: string }[]; rows?: unknown[][] }>;
}

/** `estimatedRevenue` by day. Only works for monetized channels (else the API returns an error). */
export function parseDailyRevenue(j: { rows?: unknown[][] }): { date: string; usd: number }[] {
  return (j.rows ?? []).map((r) => ({ date: String(r[0]), usd: Number(r[1] ?? 0) }));
}

/**
 * Rows of [creatorContentType, views, estimatedMinutesWatched].
 * Note: the `creatorContentType` dimension is from YouTube's docs; check it on a real channel.
 */
export function parseContentTypeViews(j: { rows?: unknown[][] }): { shortsViews: number; watchHours: number } {
  let shortsViews = 0;
  let minutes = 0;
  for (const r of j.rows ?? []) {
    if (r[0] === 'SHORTS') shortsViews += Number(r[1] ?? 0);
    else minutes += Number(r[2] ?? 0);
  }
  return { shortsViews, watchHours: minutes / 60 };
}
