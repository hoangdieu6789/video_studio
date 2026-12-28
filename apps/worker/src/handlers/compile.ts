import { buildCompilationPrompt, CompilationPlanSchema, type Store } from '@vs/core';
import { buildCompilation, compilationStats, projectDurationFrames, type Project } from '@vs/timeline';

export interface CompileContext {
  store: Store;
  claude: (prompt: string) => Promise<unknown>;
}

/**
 * Join finished shorts into one long video with chapters. Claude picks the order and writes the
 * chapter titles, the title and the hook; without Claude the chosen order and project names are used.
 */
export async function makeCompilation(ctx: CompileContext, req: { projectIds: string[]; lang: 'vi' | 'en' }) {
  const sources: Project[] = req.projectIds.map((id) => ctx.store.projects.get(id)?.timeline).filter((p): p is Project => Boolean(p));
  if (sources.length < 2) throw new Error('pick at least 2 videos for a compilation');

  let order = sources.map((_, i) => i);
  let chapters = sources.map((s) => s.name);
  let title = `${sources[0]!.name} + ${sources.length - 1}`;
  let hook = '';
  let planned: 'claude' | 'local' = 'local';
  try {
    const plan = CompilationPlanSchema.parse(
      await ctx.claude(
        buildCompilationPrompt({
          lang: req.lang,
          videos: sources.map((s, i) => ({ index: i, title: s.name, seconds: projectDurationFrames(s) / s.fps, speech: (s.captions?.words ?? []).map((w) => w.text).join(' ') })),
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
      planned = 'claude';
    }
  } catch {
    // logged out or a bad answer: keep the user's order
  }

  const row = ctx.store.projects.create(title, (id) => buildCompilation({ id, name: title, sources: order.map((i) => sources[i]!), chapterTitles: chapters, hook }));
  return { projectId: row.id, title, planned, minutes: compilationStats(row.timeline).minutes };
}
