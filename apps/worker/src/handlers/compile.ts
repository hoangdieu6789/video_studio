import { buildCompilationPrompt, CompilationPlanSchema, type Store } from '@vs/core';
import { addNarration, buildCompilation, compilationStats, NARRATION_TRACK, projectDurationFrames, type NarrationLine, type Project } from '@vs/timeline';
import { synthVoice, type VoiceContext } from './voiceover.ts';

export interface CompileContext extends Partial<Omit<VoiceContext, 'store'>> {
  store: Store;
  claude: (prompt: string) => Promise<unknown>;
}

export interface CompileRequest {
  projectIds: string[];
  lang: 'vi' | 'en';
  /** Narrate the compilation (intro + one line per chapter) in this voice. Empty = no narration. */
  voiceId?: string;
}

/**
 * Join finished shorts into one long video with chapters. Claude picks the order and writes the
 * chapter titles, the title, the hook and (if asked) narration; without Claude the chosen order and
 * project names are used and there is no narration.
 */
export async function makeCompilation(ctx: CompileContext, req: CompileRequest) {
  const sources: Project[] = req.projectIds.map((id) => ctx.store.projects.get(id)?.timeline).filter((p): p is Project => Boolean(p));
  if (sources.length < 2) throw new Error('pick at least 2 videos for a compilation');
  const narrate = Boolean(req.voiceId && ctx.engines && ctx.paths && ctx.ffmpeg && ctx.durationMs && ctx.transcribe);

  let order = sources.map((_, i) => i);
  let chapters = sources.map((s) => s.name);
  let title = `${sources[0]!.name} + ${sources.length - 1}`;
  let hook = '';
  let spoken: string[] = [];
  let planned: 'claude' | 'local' = 'local';
  try {
    const plan = CompilationPlanSchema.parse(
      await ctx.claude(
        buildCompilationPrompt({
          lang: req.lang,
          narrate,
          videos: sources.map((s, i) => ({
            index: i,
            title: s.name,
            seconds: projectDurationFrames(s) / s.fps,
            speech: (s.captions?.words ?? []).map((w) => w.text).join(' '),
            voiced: s.tracks.some((t) => t.kind === 'audio' && t.id.startsWith('voiceover')),
          })),
        }),
      ),
    );
    // Use Claude's order only if it lists every video exactly once.
    const valid = plan.order.length === sources.length && new Set(plan.order).size === sources.length && plan.order.every((i) => i < sources.length);
    if (valid) {
      order = plan.order;
      chapters = plan.order.map((i, k) => plan.chapters[k] ?? sources[i]!.name);
      title = plan.title;
      hook = plan.hook;
      // The intro and the first chapter's line are said together at the start.
      spoken = plan.order.map((_, k) => (k === 0 ? [plan.intro, plan.lines[0] ?? ''].join(' ') : (plan.lines[k] ?? '')).trim());
      planned = 'claude';
    }
  } catch {
    // logged out or a bad answer: keep the user's order
  }

  const row = ctx.store.projects.create(title, (id) => buildCompilation({ id, name: title, sources: order.map((i) => sources[i]!), chapterTitles: chapters, hook }));
  let timeline = row.timeline;
  if (narrate && spoken.some(Boolean)) {
    const voiceCtx = { store: ctx.store, paths: ctx.paths!, ffmpeg: ctx.ffmpeg!, durationMs: ctx.durationMs!, transcribe: ctx.transcribe!, engines: ctx.engines! };
    const lines: NarrationLine[] = [];
    for (const [k, text] of spoken.entries()) {
      if (!text) continue;
      const v = await synthVoice(voiceCtx, { text, voiceId: req.voiceId!, lang: req.lang, speed: 1, name: `${title} · ${k + 1}` });
      lines.push({ atFrame: timeline.chapters[k]!.startFrame, assetId: v.assetId, durationMs: v.durationMs, words: v.words });
    }
    timeline = addNarration(timeline, lines);
    ctx.store.projects.save(row.id, timeline, 'narration');
  }
  const narrated = timeline.tracks.find((t) => t.id === NARRATION_TRACK)?.items.length ?? 0;
  return { projectId: row.id, title, planned, narrated, minutes: compilationStats(timeline).minutes };
}
