import fs from 'node:fs';
import path from 'node:path';
import { buildPlanPrompt, channelLessons, ClaudeLoginError, thumbArgs, type dataPaths, type PromptAsset, type Store } from '@vs/core';
import { applyPlan, localPlans, PlanListSchema, type EditPlan, type PlanAsset } from '@vs/timeline';

export interface PlanContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  ffmpeg: (args: string[]) => Promise<unknown>;
  /** Ask Claude: prompt + where the frame files are -> parsed structured output. */
  claude: (prompt: string, cwd: string) => Promise<unknown>;
}

export interface PlanRequest {
  projectId: string;
  brief: string;
  count: number;
  lang: 'vi' | 'en';
}

const FRAME_EVERY_MS = 4000;
const MAX_FRAMES = 10;

/** A few small frames per clip so Claude can see the footage (Read tool on JPEG files). */
export async function extractFrames(ctx: Pick<PlanContext, 'ffmpeg'>, dir: string, assetId: string, input: string, durationMs: number) {
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  const times: number[] = [];
  for (let t = 0; t < Math.max(1, durationMs) && times.length < MAX_FRAMES; t += Math.max(FRAME_EVERY_MS, durationMs / MAX_FRAMES)) times.push(Math.round(t));
  const frames: { file: string; atMs: number }[] = [];
  for (const atMs of times) {
    const file = `frames/${assetId}-${atMs}.jpg`;
    await ctx.ffmpeg(thumbArgs(input, path.join(dir, file), atMs / 1000));
    frames.push({ file, atMs });
  }
  return frames;
}

/**
 * Make N variant projects from a project's clips. Claude plans them when it is logged in;
 * otherwise (or when it fails) the local rules make them, and `warning` says why.
 */
export async function planVariants(ctx: PlanContext, req: PlanRequest) {
  const parent = ctx.store.projects.get(req.projectId);
  if (!parent) throw new Error(`no project ${req.projectId}`);
  const order = [...new Set(parent.timeline.tracks.flatMap((t) => t.items.flatMap((i) => (i.type === 'video' || i.type === 'image' ? [i.assetId] : []))))];
  if (!order.length) throw new Error('the project has no clips');
  const assets: Record<string, PlanAsset> = {};
  const promptAssets: PromptAsset[] = [];
  const dir = path.join(ctx.paths.ai, req.projectId);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const id of order) {
    const a = ctx.store.assets.get(id);
    if (!a || a.status !== 'ready') continue;
    assets[id] = { kind: a.kind, durationMs: a.durationMs };
    const frames = await extractFrames(ctx, dir, id, a.thumbPath && a.kind === 'image' ? a.thumbPath : (a.proxyPath ?? a.originalPath), a.kind === 'video' ? (a.durationMs ?? 0) : 0);
    promptAssets.push({ id, name: a.name, kind: a.kind, durationMs: a.durationMs ?? 0, frames });
  }
  const rows = ctx.store.transcripts.many(order);
  const transcripts = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.words]));

  let plans: EditPlan[] = [];
  let planner: 'claude' | 'local' = 'claude';
  let warning: string | null = null;
  try {
    const out = await ctx.claude(buildPlanPrompt({ brief: req.brief, lang: req.lang, count: req.count, assets: promptAssets, transcripts, lessons: channelLessons(ctx.store) }), dir);
    plans = PlanListSchema.parse(out).plans;
  } catch (e) {
    planner = 'local';
    warning = e instanceof ClaudeLoginError ? 'claude_login' : `claude_failed: ${(e as Error).message.slice(0, 300)}`;
    plans = localPlans({ assets, order, count: req.count, transcripts, lang: req.lang, title: parent.name });
  }

  const variantIds: string[] = [];
  const skipped: string[] = [];
  for (const plan of plans.slice(0, req.count)) {
    const r = applyPlan(parent.timeline, plan, assets, Object.keys(transcripts).length ? transcripts : undefined, req.lang);
    if (!r.ok) {
      skipped.push(r.error);
      continue;
    }
    const v = ctx.store.projects.create(r.project.name, (id) => ({ ...r.project, id }), { variantOf: parent.id });
    variantIds.push(v.id);
  }
  if (!variantIds.length) throw new Error(`no usable plan: ${skipped.join('; ')}`);
  return { planner, warning, variantIds, skipped };
}
