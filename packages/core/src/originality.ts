import { getHook, type Project } from '@vs/timeline';

/**
 * Originality check: how close a new video is to videos already posted. Platforms (YouTube
 * "reused content", TikTok "unoriginal content") can demonetize channels that post near copies,
 * so the app warns before posting.
 */
export interface Footprint {
  /** Source time ranges used, per asset: [startMs, endMs]. */
  ranges: Record<string, [number, number][]>;
  /** Lower-case words of the captions and hook. */
  words: Set<string>;
}

export function footprint(project: Project): Footprint {
  const ranges: Record<string, [number, number][]> = {};
  for (const t of project.tracks) {
    if (t.kind !== 'video') continue;
    for (const i of t.items) {
      if (i.type !== 'video') continue;
      const start = (i.trimInFrame / project.fps) * 1000;
      const end = start + (i.durationFrames / project.fps) * 1000 * i.speed;
      (ranges[i.assetId] ??= []).push([Math.round(start), Math.round(end)]);
    }
  }
  const text = [...(project.captions?.words.map((w) => w.text) ?? []), getHook(project)].join(' ');
  const words = new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  );
  return { ranges, words };
}

const total = (r: [number, number][]) => r.reduce((n, [a, b]) => n + Math.max(0, b - a), 0);

function overlapMs(a: [number, number][], b: [number, number][]): number {
  let n = 0;
  for (const [a0, a1] of a) for (const [b0, b1] of b) n += Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  return n;
}

/** 0..1 similarity: 60% same footage (share of the new video's footage), 40% same words (Jaccard). */
export function similarity(a: Footprint, b: Footprint): number {
  const aTotal = Object.values(a.ranges).reduce((n, r) => n + total(r), 0);
  let shared = 0;
  for (const [asset, r] of Object.entries(a.ranges)) if (b.ranges[asset]) shared += overlapMs(r, b.ranges[asset]!);
  const footage = aTotal ? Math.min(1, shared / aTotal) : 0;
  const union = new Set([...a.words, ...b.words]).size;
  let common = 0;
  for (const w of a.words) if (b.words.has(w)) common++;
  const words = union ? common / union : 0;
  return 0.6 * footage + 0.4 * words;
}

export interface PostedFootprint {
  id: string;
  title: string;
  platform: string;
  footprint: Footprint;
}

export function originality(candidate: Footprint, posted: PostedFootprint[]) {
  let closest: { id: string; title: string; platform: string; score: number } | null = null;
  for (const p of posted) {
    const score = similarity(candidate, p.footprint);
    if (!closest || score > closest.score) closest = { id: p.id, title: p.title, platform: p.platform, score };
  }
  const s = closest?.score ?? 0;
  const level: 'ok' | 'medium' | 'high' = s >= 0.8 ? 'high' : s >= 0.5 ? 'medium' : 'ok';
  return { level, closest };
}
