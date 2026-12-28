import type { Post } from './publishing.ts';

/**
 * Money and views per hour of work. Work time is measured in the editor: only while the page is
 * visible and the user did something in the last 2 minutes, so a forgotten tab does not count.
 */
export const IDLE_MS = 2 * 60_000;
/** The editor reports work time in ticks of this size. */
export const WORK_TICK_SECONDS = 30;
/** Below this, per-hour rates are noise (3 minutes of work would show "$200/hour"). */
export const MIN_HOURS = 0.5;

export function countsAsWork(s: { now: number; lastActivity: number; visible: boolean }): boolean {
  return s.visible && s.now - s.lastActivity < IDLE_MS;
}

export interface HourGroup {
  key: string;
  hours: number;
  views: number;
  viewsPerHour: number;
  /** Money earned by these posts (shop commission) per hour of work, USD. */
  earnedPerHour: number;
}

export interface PerHourInput {
  posts: Post[];
  /** Latest views per post id. */
  views: Record<string, number>;
  /** Work seconds per project id. */
  workSeconds: Record<string, number>;
  styleOf: (p: Post) => string;
  /** Profit for the same period (revenue - cost - tax). */
  profit: number;
  /** Money earned per post id (TikTok Shop commission), USD. */
  earnedUsd?: Record<string, number>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function perHour(i: PerHourInput) {
  const totalSeconds = Object.values(i.workSeconds).reduce((n, s) => n + s, 0);
  const hours = totalSeconds / 3600;
  const earned = i.earnedUsd ?? {};
  const published = i.posts.filter((p) => p.status === 'published');
  const postsPerProject = new Map<string, number>();
  for (const p of published) postsPerProject.set(p.projectId, (postsPerProject.get(p.projectId) ?? 0) + 1);

  // A project's work time is shared equally by its posts (one edit → EN + VI, YouTube + TikTok).
  const rows = published.map((p) => ({
    post: p,
    hours: (i.workSeconds[p.projectId] ?? 0) / 3600 / postsPerProject.get(p.projectId)!,
    views: i.views[p.id] ?? 0,
    earned: earned[p.id] ?? 0,
  }));
  const group = (key: (p: Post) => string): HourGroup[] => {
    const m = new Map<string, { hours: number; views: number; earned: number }>();
    for (const r of rows) {
      const g = m.get(key(r.post)) ?? { hours: 0, views: 0, earned: 0 };
      g.hours += r.hours;
      g.views += r.views;
      g.earned += r.earned;
      m.set(key(r.post), g);
    }
    return [...m.entries()]
      .filter(([, g]) => g.hours > 0)
      .map(([k, g]) => ({ key: k, hours: round2(g.hours), views: g.views, viewsPerHour: Math.round(g.views / g.hours), earnedPerHour: round2(g.earned / g.hours) }))
      .sort((a, b) => b.viewsPerHour - a.viewsPerHour);
  };
  const views = rows.reduce((n, r) => n + r.views, 0);
  const unpostedSeconds = Object.entries(i.workSeconds)
    .filter(([id]) => !postsPerProject.has(id))
    .reduce((n, [, s]) => n + s, 0);

  const byStyle = group(i.styleOf);
  const enough = hours >= MIN_HOURS;
  // Videos that sold something, best money per hour of work first.
  const topEarners = rows
    .filter((r) => r.earned > 0 && r.hours > 0)
    .map((r) => ({ postId: r.post.id, earnedUsd: r.earned, hours: round2(r.hours), perHour: round2(r.earned / r.hours) }))
    .sort((a, b) => b.perHour - a.perHour)
    .slice(0, 5);

  return {
    hours,
    /** Rates only mean something after some work time. */
    enough,
    profitPerHour: enough ? i.profit / hours : null,
    viewsPerHour: enough ? views / hours : null,
    unpostedHours: unpostedSeconds / 3600,
    bestStyle: byStyle.length >= 2 && byStyle[0]!.viewsPerHour > 0 ? byStyle[0]!.key : null,
    byPlatform: group((p) => p.platform),
    byStyle,
    byLang: group((p) => p.lang),
    topEarners,
  };
}

export type PerHour = ReturnType<typeof perHour>;
