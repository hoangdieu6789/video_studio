/**
 * Retention: how long people watch each published video, why a video lost viewers, and short
 * lessons from past videos that go into Claude prompts. Data from YouTube Analytics
 * (averageViewPercentage, audienceWatchRatio) plus a "viewed vs swiped away" % typed in from Studio.
 */

type Rows = { columnHeaders?: { name: string }[]; rows?: unknown[][] };

export interface VideoAnalytics {
  views: number;
  avgViewSeconds: number;
  avgViewPct: number;
  subsGained: number;
  shares: number;
}

/** Report with dimensions=video and metrics views,averageViewDuration,averageViewPercentage,subscribersGained,shares. */
export function parseVideoAnalytics(j: Rows): Record<string, VideoAnalytics> {
  const names = j.columnHeaders?.map((c) => c.name) ?? ['video', 'views', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'shares'];
  const col = (r: unknown[], n: string) => Number(r[names.indexOf(n)] ?? 0);
  const out: Record<string, VideoAnalytics> = {};
  for (const r of j.rows ?? []) {
    out[String(r[names.indexOf('video')])] = {
      views: col(r, 'views'),
      avgViewSeconds: col(r, 'averageViewDuration'),
      avgViewPct: col(r, 'averageViewPercentage'),
      subsGained: col(r, 'subscribersGained'),
      shares: col(r, 'shares'),
    };
  }
  return out;
}

/** Report with dimensions=elapsedVideoTimeRatio, metrics=audienceWatchRatio, filters=video==ID. */
export function parseRetentionCurve(j: Rows): [number, number][] {
  return (j.rows ?? []).map((r) => [Number(r[0]), Number(r[1])] as [number, number]).sort((a, b) => a[0] - b[0]);
}

/** Watch ratio at `atS` seconds (linear between points). */
export function retentionAt(curve: [number, number][], durationS: number, atS: number): number {
  if (!curve.length) return NaN;
  const x = durationS > 0 ? Math.min(1, Math.max(0, atS / durationS)) : 0;
  if (x <= curve[0]![0]) return curve[0]![1];
  for (let i = 1; i < curve.length; i++) {
    const [x0, y0] = curve[i - 1]!;
    const [x1, y1] = curve[i]!;
    if (x <= x1) return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return curve.at(-1)![1];
}

export type RetentionIssue = 'hook' | 'middle' | 'payoff' | 'good' | 'unknown';

/**
 * Why a video lost viewers. Rules (simple on purpose, tune with real data):
 * hook: under 60% "viewed" (vs swiped away) or under 70% still watching after ~3 s;
 * middle: a drop of 0.2+ between two curve points before 80% of the video;
 * payoff: fewer than half of the early viewers reach the end; otherwise good.
 */
export function diagnose(v: { durationS: number; curve: [number, number][]; swipePct: number | null }): { issue: RetentionIssue; dropAtS: number | null } {
  if (!v.curve.length && v.swipePct === null) return { issue: 'unknown', dropAtS: null };
  if (v.swipePct !== null && v.swipePct < 60) return { issue: 'hook', dropAtS: 0 };
  if (!v.curve.length) return { issue: 'good', dropAtS: null };
  const early = retentionAt(v.curve, v.durationS, Math.min(3, v.durationS * 0.15));
  if (early < 0.7) return { issue: 'hook', dropAtS: 0 };
  let worst = { drop: 0, at: 0 };
  for (let i = 1; i < v.curve.length; i++) {
    const mid = (v.curve[i - 1]![0] + v.curve[i]![0]) / 2;
    const drop = v.curve[i - 1]![1] - v.curve[i]![1];
    if (mid > 0.15 && mid < 0.8 && drop > worst.drop) worst = { drop, at: mid };
  }
  if (worst.drop >= 0.2) return { issue: 'middle', dropAtS: Math.round(worst.at * v.durationS * 10) / 10 };
  if (v.curve.at(-1)![1] < early * 0.5) return { issue: 'payoff', dropAtS: null };
  return { issue: 'good', dropAtS: null };
}

export interface AnalysedVideo {
  title: string;
  style: string;
  lang: string;
  durationS: number;
  avgViewPct: number;
  hook: string;
  views: number;
}

const pct = (n: number) => `${Math.round(n)}%`;
const avg = (xs: AnalysedVideo[]) => xs.reduce((n, x) => n + x.avgViewPct, 0) / xs.length;

/** Up to 6 short lessons from the creator's own videos (needs 3+ analysed videos). */
export function lessons(videos: AnalysedVideo[]): string[] {
  if (videos.length < 3) return [];
  const out: string[] = [];
  const byStyle = new Map<string, AnalysedVideo[]>();
  for (const v of videos) byStyle.set(v.style, [...(byStyle.get(v.style) ?? []), v]);
  if (byStyle.size >= 2) {
    const ranked = [...byStyle].map(([s, xs]) => ({ s, a: avg(xs) })).sort((a, b) => b.a - a.a);
    out.push(`Style ${ranked[0]!.s} kept ${pct(ranked[0]!.a)} average view vs ${ranked.at(-1)!.s} ${pct(ranked.at(-1)!.a)}. Prefer ${ranked[0]!.s}.`);
  }
  const short = videos.filter((v) => v.durationS < 20);
  const long = videos.filter((v) => v.durationS >= 20);
  if (short.length && long.length) {
    const better = avg(short) >= avg(long);
    out.push(`Videos under 20 s kept ${pct(avg(short))} vs ${pct(avg(long))} for longer ones. ${better ? 'Keep it short.' : 'Longer stories work for this audience.'}`);
  }
  const sorted = [...videos].sort((a, b) => b.avgViewPct - a.avgViewPct);
  for (const v of sorted.slice(0, 2)) out.push(`Strong: "${v.title}" (${pct(v.avgViewPct)} viewed, hook "${v.hook}"). Make more like it.`);
  const worst = sorted.at(-1)!;
  out.push(`Weak: "${worst.title}" (${pct(worst.avgViewPct)} viewed, hook "${worst.hook}"). Avoid openings like it.`);
  return out.slice(0, 6);
}
