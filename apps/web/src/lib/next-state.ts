import type { NextState, Platform, ShopLevel } from '@vs/core';

/** Gather the dashboard "Do this next" state from store rows (kept pure for tests). */
export function buildNextState(i: {
  now: number;
  workerOnline: boolean;
  clips: number;
  renders: { id: string; projectId: string; createdAt: string }[];
  posts: { id: string; renderId: string; platform: Platform; status: string; publishedAt: string | null; title: string }[];
  projectNames: Map<string, string>;
  youtubeConnected: boolean;
  shop: { level: ShopLevel; left: number | null; products: number };
  unusedMoments: number;
  /** Day (YYYY-MM-DD) the TikTok follower count was last typed in. */
  followersDay: string | null;
  /** Post ids that already have numbers (stats or retention). */
  measured: Set<string>;
}): NextState {
  const targets: Platform[] = i.youtubeConnected ? ['tiktok', 'youtube'] : ['tiktok'];
  // A failed post does not count as posted.
  const live = i.posts.filter((p) => p.status !== 'failed');
  const newest = new Map<string, (typeof i.renders)[number]>();
  for (const r of i.renders) {
    const cur = newest.get(r.projectId);
    if (!cur || r.createdAt > cur.createdAt) newest.set(r.projectId, r);
  }
  const unposted = [...newest.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({ renderId: r.id, title: i.projectNames.get(r.projectId) ?? '—', missing: targets.filter((pl) => !live.some((p) => p.renderId === r.id && p.platform === pl)) }))
    .filter((r) => r.missing.length > 0);

  const needNumbers = i.posts
    .filter((p) => p.status === 'published' && p.publishedAt && i.now - Date.parse(p.publishedAt) > 2 * 864e5 && !i.measured.has(p.id))
    .map((p) => ({ postId: p.id, title: p.title }));

  return {
    workerOnline: i.workerOnline,
    clips: i.clips,
    unposted,
    needNumbers,
    shop: i.shop,
    unusedMoments: i.unusedMoments,
    followersAgeDays: i.followersDay ? Math.floor((i.now - Date.parse(`${i.followersDay}T00:00:00Z`)) / 864e5) : null,
  };
}
