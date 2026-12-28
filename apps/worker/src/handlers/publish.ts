import fs from 'node:fs';
import {
  analytics,
  fetchTokens,
  myChannel,
  needsRefresh,
  parseContentTypeViews,
  parseDailyRevenue,
  setThumbnail,
  tokenRequestBody,
  uploadVideo,
  videoStats,
  videoUrl,
  parseRetentionCurve,
  parseVideoAnalytics,
  type GoogleTokens,
  type Post,
  type Retention,
  type Store,
} from '@vs/core';

export interface PublishContext {
  store: Store;
  fetch: typeof fetch;
  google: { clientId: string | null; clientSecret: string | null };
  now: () => number;
}

/** A valid access token for a YouTube account (refreshed and saved when needed). */
async function accessToken(ctx: PublishContext, accountId: string): Promise<string> {
  const tokens = (ctx.store.accounts.tokens(accountId) ?? {}) as GoogleTokens;
  if (!needsRefresh(tokens, ctx.now())) return tokens.access_token!;
  if (!tokens.refresh_token) throw new Error('YouTube login expired: connect the channel again in Settings');
  if (!ctx.google.clientId || !ctx.google.clientSecret) throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set');
  const fresh = await fetchTokens(ctx.fetch, tokenRequestBody({ clientId: ctx.google.clientId, clientSecret: ctx.google.clientSecret, refreshToken: tokens.refresh_token }), ctx.now());
  const merged = { ...tokens, ...fresh, refresh_token: fresh.refresh_token ?? tokens.refresh_token };
  ctx.store.accounts.setTokens(accountId, merged as Record<string, unknown>);
  return merged.access_token!;
}

/**
 * Publish one post. YouTube goes through the official API. TikTok/Instagram/Facebook are marked
 * `manual_required`: the UI gives the file + caption and opens the upload page (TikTok only allows
 * private API posts for personal tools; Meta needs an app set up first).
 */
export async function publishPost(ctx: PublishContext, postId: string) {
  const post = ctx.store.posts.get(postId);
  if (!post) throw new Error(`no post ${postId}`);
  if (post.platform !== 'youtube') {
    ctx.store.posts.update(postId, { status: 'manual_required', error: null });
    return { status: 'manual_required' };
  }
  try {
    if (!post.accountId) throw new Error('no YouTube channel chosen');
    const render = ctx.store.renders.get(post.renderId);
    if (!render || !fs.existsSync(render.path)) throw new Error('the exported video file is missing');
    ctx.store.posts.update(postId, { status: 'uploading', error: null });
    const token = await accessToken(ctx, post.accountId);
    const bytes = fs.readFileSync(render.path);
    const description = [post.description, post.hashtags.join(' ')].filter(Boolean).join('\n\n');
    const publishAt = post.scheduledAt && Date.parse(post.scheduledAt) > ctx.now() + 60_000 ? post.scheduledAt : undefined;
    const id = await uploadVideo(ctx.fetch, token, { body: bytes, size: bytes.length }, {
      title: post.title,
      description,
      tags: post.hashtags,
      privacy: post.privacy,
      aiLabel: post.aiLabel,
      lang: post.lang,
      publishAt,
    });
    const cover = render.path.replace(/\.mp4$/, '.jpg');
    // Custom thumbnails need a verified channel; a failure here should not fail the post.
    if (fs.existsSync(cover)) await setThumbnail(ctx.fetch, token, id, fs.readFileSync(cover)).catch(() => {});
    const kind = ctx.store.projects.get(post.projectId)?.timeline.kind ?? 'short';
    ctx.store.posts.update(postId, { status: 'published', remoteId: id, remoteUrl: videoUrl(id, kind), publishedAt: new Date(ctx.now()).toISOString(), error: null });
    return { status: 'published', videoId: id };
  } catch (e) {
    ctx.store.posts.update(postId, { status: 'failed', error: (e as Error).message.slice(0, 1000), attempts: post.attempts + 1 });
    throw e;
  }
}

/** Queue publish jobs for posts whose time has come. Returns how many were queued. */
export function duePublishJobs(store: Store, at: Date): number {
  let n = 0;
  for (const p of store.posts.due(at)) {
    store.posts.update(p.id, { status: 'uploading' });
    store.jobs.enqueue('publish', { postId: p.id });
    n++;
  }
  return n;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Curves are pulled for videos from the last 28 days (older ones barely change). */
const CURVE_DAYS = 28;

/** Per-video averages for every published video, plus the retention curve for recent ones. */
async function syncRetention(ctx: PublishContext, token: string, posts: Post[]) {
  if (!posts.length) return;
  const start = day(Math.min(...posts.map((p) => Date.parse(p.publishedAt ?? p.createdAt))));
  const end = day(ctx.now());
  const per = parseVideoAnalytics(
    await analytics(ctx.fetch, token, {
      startDate: start,
      endDate: end,
      metrics: ['views', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'shares'],
      dimensions: ['video'],
      filters: `video==${posts.map((p) => p.remoteId).join(',')}`,
      sort: '-views',
      maxResults: 200,
    }),
  );
  for (const p of posts) {
    const v = per[p.remoteId!];
    const data: Retention = v ? { avgViewPct: v.avgViewPct, avgViewSeconds: v.avgViewSeconds, subsGained: v.subsGained, shares: v.shares } : {};
    if (Date.parse(p.publishedAt ?? p.createdAt) >= ctx.now() - CURVE_DAYS * 864e5) {
      const curve = parseRetentionCurve(
        await analytics(ctx.fetch, token, { startDate: start, endDate: end, metrics: ['audienceWatchRatio'], dimensions: ['elapsedVideoTimeRatio'], filters: `video==${p.remoteId}` }),
      );
      if (curve.length) data.curve = curve;
    }
    if (Object.keys(data).length) ctx.store.retention.set(p.id, data);
  }
}

/** Pull video stats, channel numbers and daily revenue for every connected YouTube channel. */
export async function syncStats(ctx: PublishContext) {
  const warnings: string[] = [];
  const accounts = ctx.store.accounts.list().filter((a) => a.platform === 'youtube');
  const capturedAt = new Date(ctx.now()).toISOString();
  for (const acc of accounts) {
    try {
      const token = await accessToken(ctx, acc.id);
      const posts = ctx.store.posts.list({ limit: 500 }).filter((p) => p.accountId === acc.id && p.status === 'published' && p.remoteId);
      for (let i = 0; i < posts.length; i += 50) {
        const chunk = posts.slice(i, i + 50);
        const stats = await videoStats(ctx.fetch, token, chunk.map((p) => p.remoteId!));
        for (const p of chunk) {
          const s = stats[p.remoteId!];
          if (s) ctx.store.metrics.add({ postId: p.id, views: s.views, likes: s.likes, comments: s.comments, shares: 0, watchSeconds: 0, capturedAt });
        }
      }
      const ch = await myChannel(ctx.fetch, token);
      let shortsViews90d = 0;
      let watchHours12m = 0;
      try {
        const v90 = parseContentTypeViews(await analytics(ctx.fetch, token, { startDate: day(ctx.now() - 90 * 864e5), endDate: day(ctx.now()), metrics: ['views', 'estimatedMinutesWatched'], dimensions: ['creatorContentType'] }));
        const v365 = parseContentTypeViews(await analytics(ctx.fetch, token, { startDate: day(ctx.now() - 365 * 864e5), endDate: day(ctx.now()), metrics: ['views', 'estimatedMinutesWatched'], dimensions: ['creatorContentType'] }));
        shortsViews90d = v90.shortsViews;
        watchHours12m = v365.watchHours;
      } catch (e) {
        warnings.push(`${acc.handle} views: ${(e as Error).message}`);
      }
      ctx.store.channels.add({ accountId: acc.id, subscribers: ch.subscribers, shortsViews90d, watchHours12m, capturedAt });
      try {
        await syncRetention(ctx, token, posts);
      } catch (e) {
        warnings.push(`${acc.handle} retention: ${(e as Error).message}`);
      }
      try {
        const rev = parseDailyRevenue(await analytics(ctx.fetch, token, { startDate: day(ctx.now() - 30 * 864e5), endDate: day(ctx.now()), metrics: ['estimatedRevenue'], dimensions: ['day'] }));
        for (const r of rev) ctx.store.money.setDaily(`youtube:${acc.remoteId}`, r.date, r.usd);
      } catch (e) {
        warnings.push(`${acc.handle} revenue: ${(e as Error).message}`);
      }
    } catch (e) {
      warnings.push(`${acc.handle}: ${(e as Error).message}`);
    }
  }
  return { accounts: accounts.length, warnings };
}
