/**
 * Moment finder: score short windows of a clip by loudness, motion and speech (laughs,
 * exclamations), then pick the best 3-12 s moments. ffmpeg only decodes (raw PCM, tiny gray
 * frames); the math runs here, so it works with the ffmpeg bundled with Remotion (no fps/format filters).
 */

export const MOTION_W = 32;
export const MOTION_H = 56;
export const AUDIO_RATE = 8000;
export const WINDOW_MS = 500;

export function audioRawArgs(input: string, out: string): string[] {
  return ['-v', 'error', '-y', '-i', input, '-vn', '-ac', '1', '-ar', String(AUDIO_RATE), '-f', 's16le', out];
}

/** 2 frames per second (= one per 500 ms window), 32x56 gray. */
export function motionRawArgs(input: string, out: string): string[] {
  return ['-v', 'error', '-y', '-i', input, '-an', '-vf', `scale=${MOTION_W}:${MOTION_H}`, '-r', '2', '-pix_fmt', 'gray', '-f', 'rawvideo', out];
}

/** Loudness (dBFS) per window. */
export function rmsPerWindow(pcm: Int16Array, sampleRate: number, windowMs: number): number[] {
  const size = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
  const out: number[] = [];
  for (let at = 0; at < pcm.length; at += size) {
    let sum = 0;
    const end = Math.min(pcm.length, at + size);
    for (let i = at; i < end; i++) sum += (pcm[i]! / 32768) ** 2;
    const rms = Math.sqrt(sum / (end - at));
    out.push(rms > 0 ? 20 * Math.log10(rms) : -120);
  }
  return out;
}

/** Mean absolute pixel change from the previous frame, per frame (first = 0). */
export function motionPerWindow(frames: Uint8Array, w = MOTION_W, h = MOTION_H): number[] {
  const size = w * h;
  const n = Math.floor(frames.length / size);
  const out: number[] = [];
  for (let f = 0; f < n; f++) {
    if (f === 0) {
      out.push(0);
      continue;
    }
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(frames[f * size + i]! - frames[(f - 1) * size + i]!);
    out.push(sum / size);
  }
  return out;
}

export type MomentReason = 'loud' | 'motion' | 'laugh' | 'speech';

export interface FoundMoment {
  startMs: number;
  endMs: number;
  /** 0..100 */
  score: number;
  reasons: MomentReason[];
}

interface Word {
  text: string;
  startMs: number;
  endMs: number;
}

const LAUGH = /^(ha){2,}|^(he){2,}|^(hi){2,}|^(kk)+|^h[aeiou]h[aeiou]|\[?(cười|laughs?|laughter)\]?/i;
const EXCLAIM = /!$|^(wow|omg|oh|whoa|nooo*|yes+|trời|ôi|ối|ơ|úi|chết|hả)\b/i;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Robust z-score (median / MAD) with a floor so a flat series does not blow up. */
function robustZ(xs: number[], floor: number): number[] {
  if (!xs.length) return [];
  const med = median(xs);
  const mad = median(xs.map((x) => Math.abs(x - med))) * 1.4826;
  const scale = Math.max(mad, floor);
  return xs.map((x) => (x - med) / scale);
}

/** Shorts under ~5 s rarely work, so moments are at least 5 s (or the whole clip if shorter). */
const MIN_MS = 5000;
const MAX_MS = 12_000;
const LEAD_MS = 1500;
const PICK = 1.5;

export function findMoments(input: { loud: number[]; motion: number[]; words: Word[]; windowMs: number; durationMs: number; max?: number }): FoundMoment[] {
  const { windowMs, durationMs, words } = input;
  const n = Math.max(input.loud.length, input.motion.length);
  const zl = robustZ(input.loud, 3);
  const zm = robustZ(input.motion, 2);
  const score: number[] = [];
  const reasons: Set<MomentReason>[] = [];
  for (let i = 0; i < n; i++) {
    const r = new Set<MomentReason>();
    const l = zl[i] ?? 0;
    const m = zm[i] ?? 0;
    let s = 0.5 * Math.max(0, l) + 0.4 * Math.max(0, m);
    if (l > 1.5) r.add('loud');
    if (m > 1.5) r.add('motion');
    const a = i * windowMs;
    const b = a + windowMs;
    for (const w of words) {
      if (w.endMs <= a || w.startMs >= b) continue;
      const t = w.text.trim();
      if (LAUGH.test(t)) {
        s += 2;
        r.add('laugh');
      } else if (EXCLAIM.test(t)) {
        s += 0.8;
        r.add('speech');
      }
    }
    score.push(s);
    reasons.push(r);
  }

  const order = score.map((s, i) => [s, i] as const).sort((x, y) => y[0] - x[0]);
  const picked: (FoundMoment & { raw: number })[] = [];
  const minLen = Math.min(MIN_MS, durationMs);
  for (const [s, peak] of order) {
    if (s < PICK) break;
    const peakMs = peak * windowMs;
    if (picked.some((p) => peakMs >= p.startMs && peakMs < p.endMs)) continue;
    let lo = peak;
    let hi = peak;
    while (lo > 0 && score[lo - 1]! >= 0.3 * s) lo--;
    while (hi < n - 1 && score[hi + 1]! >= 0.3 * s) hi++;
    let start = lo * windowMs - LEAD_MS;
    let end = (hi + 1) * windowMs + LEAD_MS;
    if (end - start > MAX_MS) {
      start = Math.max(start, peakMs - MAX_MS / 3);
      end = start + MAX_MS;
    }
    start = Math.max(0, start);
    end = Math.min(durationMs, end);
    // Do not cut a word: start at its beginning, end at its end.
    for (const w of words) {
      if (start > w.startMs && start < w.endMs) start = w.startMs;
      if (end > w.startMs && end < w.endMs && w.endMs - start <= MAX_MS) end = w.endMs;
    }
    // Do not overlap moments already picked.
    for (const p of picked) {
      if (start < p.endMs && end > p.endMs) start = p.endMs;
      if (end > p.startMs && start < p.startMs) end = p.startMs;
    }
    if (end - start < minLen) {
      const grow = minLen - (end - start);
      start = Math.max(0, start - grow / 2);
      end = Math.min(durationMs, start + minLen);
      start = Math.max(0, end - minLen);
      if (picked.some((p) => start < p.endMs && end > p.startMs)) continue;
    }
    const why = new Set<MomentReason>();
    for (let i = Math.floor(start / windowMs); i < Math.min(n, Math.ceil(end / windowMs)); i++) for (const r of reasons[i]!) why.add(r);
    picked.push({ startMs: Math.round(start), endMs: Math.round(end), score: Math.round(100 * (1 - Math.exp(-s / 4))), reasons: [...why], raw: s });
    if (picked.length >= (input.max ?? 8)) break;
  }
  return picked.map(({ raw: _raw, ...m }) => m);
}

export type MomentLabel = 'funny' | 'wholesome' | 'action' | 'reaction' | 'moment';
export const MOMENT_LABELS: MomentLabel[] = ['funny', 'wholesome', 'action', 'reaction', 'moment'];

/** Label from the detector reasons (used when Claude is not available). */
export function localLabel(reasons: MomentReason[]): MomentLabel {
  if (reasons.includes('laugh')) return 'funny';
  if (reasons.includes('loud') && reasons.includes('speech')) return 'reaction';
  if (reasons.includes('motion')) return 'action';
  if (reasons.includes('loud') || reasons.includes('speech')) return 'reaction';
  return 'moment';
}
