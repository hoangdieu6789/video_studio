import { z } from 'zod';
import { STYLE_IDS, formatZodError, type CaptionWord, type Effect, type Item, type Project, type StyleId } from './schema.ts';
import { STYLE_PRESETS, applyStylePreset } from './presets.ts';
import { relayout, setHook } from './editing.ts';
import { speechRanges, withCaptions, type Transcripts } from './transcript.ts';

/**
 * An edit plan is what a planner (Claude, Gemini or the local rules) returns: which parts of which
 * clips to use, in what order, with what look. It is small on purpose so AI output is easy to check.
 */
export const PLAN_EFFECTS = ['none', 'kenburns', 'zoomPunch', 'shake', 'slowmo'] as const;

export const PlanSegmentSchema = z
  .object({
    assetId: z.string().min(1),
    startMs: z.number().int().nonnegative(),
    endMs: z.number().int().positive(),
    effect: z.enum(PLAN_EFFECTS).default('none'),
  })
  .refine((s) => s.endMs > s.startMs, { message: 'endMs must be > startMs' });

export const EditPlanSchema = z.object({
  title: z.string().min(1).max(120),
  hook: z.string().max(120).default(''),
  style: z.enum(STYLE_IDS),
  segments: z.array(PlanSegmentSchema).min(1).max(60),
  /** True when the result shows a realistic scene that did not happen (needs an AI label). */
  syntheticScene: z.boolean().default(false),
});
export type EditPlan = z.infer<typeof EditPlanSchema>;

export const PlanListSchema = z.object({ plans: z.array(EditPlanSchema).min(1).max(8) });

export interface PlanAsset {
  kind: 'video' | 'image' | 'audio';
  durationMs?: number | null;
}

export type PlanResult = { ok: true; project: Project } | { ok: false; error: string };

const IMAGE_MAX_MS = 8000;

function effectFor(effect: EditPlan['segments'][number]['effect'], durationFrames: number): Effect[] {
  switch (effect) {
    case 'kenburns':
      return [{ type: 'kenburns', source: 'user', fromScale: 1, toScale: 1.15, panX: 0, panY: 0 }];
    case 'zoomPunch':
      return [{ type: 'zoomPunch', source: 'user', atFrame: Math.floor(durationFrames * 0.5), scale: 1.3, durationFrames: 8 }];
    case 'shake':
      return [{ type: 'shake', source: 'user', intensity: 0.5 }];
    case 'slowmo':
      return [{ type: 'slowmo', source: 'user', rate: 0.5 }];
    case 'none':
      return [];
  }
}

/** Turn a plan into a timeline: new main track, hook, style preset, captions (if transcripts are given). */
export function applyPlan(
  project: Project,
  planInput: unknown,
  assets: Record<string, PlanAsset>,
  transcripts?: Transcripts,
  lang: 'en' | 'vi' = 'en',
): PlanResult {
  const parsed = EditPlanSchema.safeParse(planInput);
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };
  const plan = parsed.data;
  const fps = project.fps;
  const items: Item[] = [];
  for (const [i, seg] of plan.segments.entries()) {
    const a = assets[seg.assetId];
    if (!a || a.kind === 'audio') return { ok: false, error: `segment ${i + 1}: unknown clip ${seg.assetId}` };
    const id = `plan-${i + 1}`;
    if (a.kind === 'image') {
      const d = Math.max(1, Math.round((Math.min(IMAGE_MAX_MS, seg.endMs - seg.startMs) / 1000) * fps));
      items.push({ id, type: 'image', assetId: seg.assetId, startFrame: 0, durationFrames: d, fit: 'cover', focusX: 0.5, effects: effectFor(seg.effect, d) });
      continue;
    }
    const end = Math.min(seg.endMs, a.durationMs ?? seg.endMs);
    if (end <= seg.startMs) return { ok: false, error: `segment ${i + 1}: starts after the clip ends` };
    const d = Math.max(1, Math.round(((end - seg.startMs) / 1000) * fps));
    items.push({
      id,
      type: 'video',
      assetId: seg.assetId,
      startFrame: 0,
      durationFrames: d,
      trimInFrame: Math.round((seg.startMs / 1000) * fps),
      speed: 1,
      volume: 1,
      fit: 'cover',
      focusX: 0.5,
      effects: effectFor(seg.effect, d),
    });
  }
  let next: Project = structuredClone(project);
  next.name = plan.title;
  next.tracks = [{ id: 'video', kind: 'video', items }, ...next.tracks.filter((t) => t.kind !== 'video' && t.id !== 'hook')];
  next = relayout(next);
  next = applyStylePreset(next, plan.style);
  next = setHook(next, plan.hook);
  next.disclosure = { ...next.disclosure, syntheticScenes: plan.syntheticScene || STYLE_PRESETS[plan.style].syntheticScenes };
  if (transcripts) next = withCaptions(next, transcripts, lang);
  return { ok: true, project: next };
}

const HOOKS: Record<StyleId, { en: string; vi: string }> = {
  funny: { en: 'Wait for the end 😹', vi: 'Xem đến cuối nhé 😹' },
  dramatic: { en: 'Nobody expected this…', vi: 'Không ai ngờ được…' },
  story: { en: 'A small story from home', vi: 'Chuyện nhỏ ở nhà' },
  security_cam: { en: 'Caught on camera 👀', vi: 'Camera đã ghi lại 👀' },
  clean: { en: '', vi: '' },
};

const VARIANT_ORDER: StyleId[] = ['funny', 'dramatic', 'story', 'security_cam', 'clean'];

/** First sentence of the speech, used as a quote hook for the story style. */
function firstSentence(words: CaptionWord[]): string {
  const out: string[] = [];
  for (const w of words) {
    out.push(w.text);
    // Stop at the first phrase end (comma too) once there are 2+ words, max 6 words.
    if ((/[.!?…,;]$/.test(w.text) && out.length >= 2) || out.length >= 6) break;
  }
  return out.join(' ').replace(/[,;]$/, '');
}

/**
 * Rule-based variants that work without any AI: one per style, speech parts only when a transcript
 * exists. Claude replaces these with smarter plans when it is available.
 */
export function localPlans(input: {
  assets: Record<string, PlanAsset>;
  order: string[];
  count: number;
  transcripts: Transcripts;
  lang?: 'en' | 'vi';
  title?: string;
}): EditPlan[] {
  const lang = input.lang ?? 'en';
  const segments: EditPlan['segments'] = [];
  for (const id of input.order) {
    const a = input.assets[id];
    if (!a || a.kind === 'audio') continue;
    if (a.kind === 'image') {
      segments.push({ assetId: id, startMs: 0, endMs: 3000, effect: 'kenburns' });
      continue;
    }
    const dur = a.durationMs ?? 0;
    const words = input.transcripts[id];
    if (words?.length) {
      for (const r of speechRanges(words, { minGapMs: 700, padMs: 150 })) {
        const end = Math.min(r.endMs, dur || r.endMs);
        if (end > r.startMs) segments.push({ assetId: id, startMs: Math.round(r.startMs), endMs: Math.round(end), effect: 'none' });
      }
    } else if (dur > 0) segments.push({ assetId: id, startMs: 0, endMs: Math.min(dur, 60_000), effect: 'none' });
  }
  const allWords = input.order.flatMap((id) => input.transcripts[id] ?? []);
  const quote = firstSentence(allWords);
  return VARIANT_ORDER.slice(0, Math.max(1, Math.min(input.count, VARIANT_ORDER.length))).map((style) => {
    const hook = style === 'story' && quote ? `“${quote}”` : HOOKS[style][lang];
    const segs = segments.map((s, i) => ({
      ...s,
      effect: style === 'funny' && i === segments.length - 1 ? ('zoomPunch' as const) : style === 'dramatic' && i === 0 ? ('kenburns' as const) : s.effect,
    }));
    return EditPlanSchema.parse({
      title: `${input.title ?? 'Video'} · ${style.replace('_', ' ')}`,
      hook,
      style,
      segments: segs,
      syntheticScene: style === 'security_cam',
    });
  });
}

/** What "idea -> video" asks the planner for: an edit plan plus the voice-over script. */
export const IdeaPlanSchema = EditPlanSchema.extend({
  /** What the voice says, in the video language. */
  script: z.string().trim().min(1).max(3000),
});
export type IdeaPlan = z.infer<typeof IdeaPlanSchema>;

/**
 * Make the main video track at least `frames` long by repeating its clips in order (the voice-over
 * may be longer than the chosen footage). The last repeated piece is cut to fit.
 */
export function fillToFrames(project: Project, frames: number): Project {
  const track = project.tracks.find((t) => t.kind === 'video');
  if (!track || !track.items.length) return project;
  const end = (items: Item[]) => items.reduce((n, i) => Math.max(n, i.startFrame + i.durationFrames), 0);
  if (end(track.items) >= frames) return project;
  const items: Item[] = [...track.items];
  const source = track.items;
  for (let n = 0; end(items) < frames; n++) {
    const src = source[n % source.length]!;
    const start = end(items);
    items.push({ ...structuredClone(src), id: `${src.id}-r${Math.floor(n / source.length) + 1}`, startFrame: start, durationFrames: Math.min(src.durationFrames, frames - start) });
  }
  return { ...project, tracks: project.tracks.map((t) => (t === track ? { ...t, items } : t)) };
}
