import fs from 'node:fs';
import path from 'node:path';
import { buildIdeaPrompt, channelLessons, ClaudeLoginError, type PromptAsset } from '@vs/core';
import { applyPlan, createProject, IdeaPlanSchema, type PlanAsset, type StyleId } from '@vs/timeline';
import { extractFrames } from './plan.ts';
import { makeVoiceover, type VoiceContext } from './voiceover.ts';

export interface IdeaContext extends VoiceContext {
  /** Ask Claude: prompt + folder with the frame images -> structured output. */
  claude: (prompt: string, cwd: string) => Promise<unknown>;
}

export interface IdeaRequest {
  idea: string;
  lang: 'vi' | 'en';
  seconds: number;
  style: StyleId;
  voiceId: string;
  /** Clips to use; empty = the newest clips in the library. */
  assetIds: string[];
}

const MAX_CLIPS = 12;

/**
 * Idea -> video: Claude writes the voice-over and picks matching footage from the user's clips;
 * we build a new project from that plan and add the voice-over (captions follow the voice).
 */
export async function ideaToVideo(ctx: IdeaContext, req: IdeaRequest): Promise<{ projectId: string; title: string }> {
  const pool = ctx.store.assets
    .list()
    .filter((a) => a.status === 'ready' && a.origin === 'import' && (a.kind === 'video' || a.kind === 'image'))
    .filter((a) => !req.assetIds.length || req.assetIds.includes(a.id))
    .slice(0, MAX_CLIPS);
  if (!pool.length) throw new Error('no clips to use: import some videos or photos first');

  const dir = path.join(ctx.paths.ai, `idea-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  const promptAssets: PromptAsset[] = [];
  const planAssets: Record<string, PlanAsset> = {};
  for (const a of pool) {
    const input = a.kind === 'image' ? (a.thumbPath ?? a.originalPath) : (a.proxyPath ?? a.originalPath);
    const frames = await extractFrames(ctx, dir, a.id, input, a.kind === 'video' ? (a.durationMs ?? 0) : 0);
    promptAssets.push({ id: a.id, name: a.name, kind: a.kind, durationMs: a.durationMs ?? 0, frames });
    planAssets[a.id] = { kind: a.kind, durationMs: a.durationMs };
  }
  const transcripts = Object.fromEntries(Object.entries(ctx.store.transcripts.many(pool.map((a) => a.id))).map(([k, v]) => [k, v.words]));

  let plan;
  try {
    plan = IdeaPlanSchema.parse(await ctx.claude(buildIdeaPrompt({ ...req, assets: promptAssets, transcripts, lessons: channelLessons(ctx.store) }), dir));
  } catch (e) {
    if (e instanceof ClaudeLoginError) throw new Error('Claude Code is not logged in (run `claude auth login`). Idea -> video needs Claude to write the script.');
    throw e;
  }

  const used = [...new Set(plan.segments.map((s) => s.assetId))].filter((id) => planAssets[id]);
  const row = ctx.store.projects.create(plan.title, (id) => {
    const base = createProject({ id, name: plan.title, assets: used.map((u) => ({ id: u, kind: planAssets[u]!.kind as 'video' | 'image', durationMs: planAssets[u]!.durationMs ?? undefined })) });
    const r = applyPlan(base, plan, planAssets);
    if (!r.ok) throw new Error(`Claude's plan did not fit the clips: ${r.error}`);
    return r.project;
  });
  const vo = await makeVoiceover(ctx, { projectId: row.id, text: plan.script, voiceId: req.voiceId, lang: req.lang, speed: 1, duck: true, extendVideo: true });
  ctx.store.projects.save(row.id, vo.timeline, 'idea -> video');
  return { projectId: row.id, title: plan.title };
}
