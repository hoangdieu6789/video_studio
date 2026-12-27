import type { ChannelSnapshot, Metric, Post } from './publishing.ts';

/** US withholding on US-viewer earnings for a Vietnam-based creator (no tax treaty). */
export const US_TAX_RATE = 0.3;

export interface Group {
  key: string;
  posts: number;
  avgViews: number;
}

export interface SummaryInput {
  now: number;
  periodDays: number;
  posts: Post[];
  latestMetrics: Metric[];
  styleOf: (p: Post) => string;
  money: { revenue: number; cost: number };
  /** Share of revenue from US viewers (0..1), for the tax estimate. */
  usShare: number;
  channels: ChannelSnapshot[];
}

function groupBy(rows: { post: Post; views: number }[], key: (p: Post) => string): Group[] {
  const m = new Map<string, { posts: number; views: number }>();
  for (const r of rows) {
    const k = key(r.post);
    const g = m.get(k) ?? { posts: 0, views: 0 };
    g.posts++;
    g.views += r.views;
    m.set(k, g);
  }
  return [...m.entries()].map(([k, g]) => ({ key: k, posts: g.posts, avgViews: Math.round(g.views / g.posts) })).sort((a, b) => b.avgViews - a.avgViews);
}

/** Numbers for the dashboard: KPIs for the period, top posts, comparisons, channel pace, alerts. */
export function summarize(i: SummaryInput) {
  const since = i.now - i.periodDays * 864e5;
  const views = new Map(i.latestMetrics.map((m) => [m.postId, m]));
  const inPeriod = i.posts.filter((p) => p.status === 'published' && p.publishedAt && Date.parse(p.publishedAt) >= since);
  const rows = inPeriod.map((p) => ({ post: p, views: views.get(p.id)?.views ?? 0, likes: views.get(p.id)?.likes ?? 0 }));

  const snaps = [...i.channels].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  const last = snaps.at(-1) ?? null;
  const startSnap = snaps.find((s) => Date.parse(s.capturedAt) >= since) ?? snaps[0] ?? null;
  const spanDays = last && startSnap ? Math.max(1, (Date.parse(last.capturedAt) - Date.parse(startSnap.capturedAt)) / 864e5) : 1;
  const tax = i.money.revenue * i.usShare * US_TAX_RATE;

  return {
    kpis: {
      views: rows.reduce((n, r) => n + r.views, 0),
      likes: rows.reduce((n, r) => n + r.likes, 0),
      posts: rows.length,
      newFollowers: last && startSnap ? last.subscribers - startSnap.subscribers : 0,
      revenue: i.money.revenue,
      cost: i.money.cost,
      tax,
      profit: i.money.revenue - i.money.cost - tax,
    },
    top: [...rows].sort((a, b) => b.views - a.views).slice(0, 5),
    byStyle: groupBy(rows, i.styleOf),
    byLang: groupBy(rows, (p) => p.lang),
    byPlatform: groupBy(rows, (p) => p.platform),
    channel: last
      ? {
          subscribers: last.subscribers,
          shortsViews90d: last.shortsViews90d,
          watchHours12m: last.watchHours12m,
          subscribersPerDay: startSnap && last !== startSnap ? (last.subscribers - startSnap.subscribers) / spanDays : 0,
          shortsViewsPerDay: startSnap && last !== startSnap ? Math.max(0, (last.shortsViews90d - startSnap.shortsViews90d) / spanDays) : 0,
        }
      : null,
    attention: i.posts.filter((p) => p.status === 'failed' || p.status === 'manual_required'),
  };
}

export type Summary = ReturnType<typeof summarize>;
