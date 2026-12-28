import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_RATE,
  audioRawArgs,
  buildMomentsPrompt,
  buildHooksPrompt,
  channelLessons,
  HookIdeasSchema,
  findMoments,
  localLabel,
  MomentLabelsSchema,
  motionPerWindow,
  motionRawArgs,
  rmsPerWindow,
  WINDOW_MS,
  type dataPaths,
  type FoundMoment,
  type MomentLabel,
  type NewMoment,
  type Store,
} from '@vs/core';
import { getHook } from '@vs/timeline';

export interface MomentsContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  ffmpeg: (args: string[]) => Promise<string>;
  /** Ask Claude: prompt + folder with the frame images -> structured output. */
  claude: (prompt: string, cwd: string) => Promise<unknown>;
}

export interface MomentsRequest {
  /** Clips to scan; empty = every ready video in the library. */
  assetIds: string[];
  /** Scan clips again even if they were scanned before. */
  rescan: boolean;
  lang: 'vi' | 'en';
}

const PER_CLIP = 6;
/** Claude labels at most this many moments per run (frames cost time and usage). */
const MAX_LABELLED = 30;

const sec = (ms: number) => (ms / 1000).toFixed(2);

/**
 * Moment finder: for each clip, decode audio and tiny frames, score windows (loud, motion, laughs,
 * exclamations), pick the best 3-12 s moments, grab two frames each, and let Claude label them.
 */
export async function findMomentsInLibrary(ctx: MomentsContext, req: MomentsRequest) {
  const scanned = req.rescan ? new Set<string>() : ctx.store.moments.scannedAssets();
  const pool = ctx.store.assets
    .list()
    .filter((a) => a.status === 'ready' && a.origin === 'import' && a.kind === 'video' && (a.durationMs ?? 0) > 0)
    .filter((a) => !req.assetIds.length || req.assetIds.includes(a.id))
    .filter((a) => !scanned.has(a.id));
  const dir = path.join(ctx.paths.ai, 'moments');
  fs.mkdirSync(dir, { recursive: true });

  const found: { assetId: string; clipName: string; m: FoundMoment; frames: string[]; speech: string }[] = [];
  for (const a of pool) {
    const input = a.proxyPath ?? a.originalPath;
    const durationMs = a.durationMs!;
    const tmp = path.join(dir, `${a.id}.raw`);
    let loud: number[] = [];
    try {
      await ctx.ffmpeg(audioRawArgs(input, tmp));
      const buf = fs.readFileSync(tmp);
      loud = rmsPerWindow(new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2)), AUDIO_RATE, WINDOW_MS);
    } catch {
      loud = []; // no audio track
    }
    await ctx.ffmpeg(motionRawArgs(input, tmp));
    const motion = motionPerWindow(new Uint8Array(fs.readFileSync(tmp)));
    fs.rmSync(tmp, { force: true });
    const words = ctx.store.transcripts.get(a.id)?.words ?? [];
    const moments = findMoments({ loud, motion, words, windowMs: WINDOW_MS, durationMs, max: PER_CLIP });
    for (const m of moments) {
      const frames: string[] = [];
      for (const at of [Math.min(m.startMs + 500, m.endMs), (m.startMs + m.endMs) / 2]) {
        const file = path.join(dir, `${a.id}-${Math.round(at)}.jpg`);
        await ctx.ffmpeg(['-v', 'error', '-y', '-ss', sec(at), '-i', input, '-frames:v', '1', '-vf', 'scale=360:-2', file]);
        frames.push(file);
      }
      const speech = words
        .filter((w) => w.endMs > m.startMs && w.startMs < m.endMs)
        .map((w) => w.text)
        .join(' ');
      found.push({ assetId: a.id, clipName: a.name, m, frames, speech });
    }
  }

  // Label the best ones with Claude; fall back to the detector's reasons.
  const labels = new Map<number, { label: MomentLabel; title: string; hookScore: number }>();
  let labelledBy: 'claude' | 'local' = 'local';
  let warning: string | null = null;
  const toLabel = [...found.keys()].sort((x, y) => found[y]!.m.score - found[x]!.m.score).slice(0, MAX_LABELLED);
  if (toLabel.length) {
    try {
      const prompt = buildMomentsPrompt({
        lang: req.lang,
        moments: toLabel.map((i) => ({ index: i, clipName: found[i]!.clipName, startMs: found[i]!.m.startMs, endMs: found[i]!.m.endMs, reasons: found[i]!.m.reasons, frames: found[i]!.frames.map((f) => path.relative(dir, f)), speech: found[i]!.speech })),
      });
      const out = MomentLabelsSchema.parse(await ctx.claude(prompt, dir));
      for (const l of out.moments) labels.set(l.index, l);
      labelledBy = 'claude';
    } catch (e) {
      warning = (e as Error).message.slice(0, 300);
    }
  }

  const byAsset = new Map<string, NewMoment[]>(pool.map((a) => [a.id, []]));
  found.forEach((f, i) => {
    const l = labels.get(i);
    byAsset.get(f.assetId)!.push({
      startMs: f.m.startMs,
      endMs: f.m.endMs,
      score: f.m.score,
      reasons: f.m.reasons,
      label: l?.label ?? localLabel(f.m.reasons),
      title: l?.title ?? `${f.clipName} ${(f.m.startMs / 1000).toFixed(0)}s`,
      hookScore: l?.hookScore ?? Math.round(f.m.score / 10),
      thumbPath: f.frames[0] ?? null,
    });
  });
  for (const [assetId, items] of byAsset) ctx.store.moments.replaceForAsset(assetId, items);
  return { clips: pool.length, moments: found.length, labelledBy, warning };
}

/** Three hook texts from Claude for a project (the user picks one in the editor). */
export async function suggestHooks(ctx: { store: Store; claude: (prompt: string) => Promise<unknown> }, req: { projectId: string }) {
  const row = ctx.store.projects.get(req.projectId);
  if (!row) throw new Error('project not found');
  const t = row.timeline;
  const prompt = buildHooksPrompt({
    title: t.name,
    speech: (t.captions?.words ?? []).map((w) => w.text).join(' '),
    style: t.style,
    lang: t.captions?.lang ?? 'en',
    current: getHook(t),
    lessons: channelLessons(ctx.store),
  });
  return HookIdeasSchema.parse(await ctx.claude(prompt));
}
