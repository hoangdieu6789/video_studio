import { z } from 'zod';
import { withCaptions } from '@vs/timeline';
import { store } from '@/lib/server';
import { pickCaptionLang } from '@/lib/captions';

export const dynamic = 'force-dynamic';

const Body = z.object({ lang: z.enum(['auto', 'vi', 'en']).default('auto'), force: z.boolean().default(false) });

/**
 * Make captions for a project. Clips without a transcript get a transcribe job first
 * ({ pending }); call again when the jobs are done to get { timeline } with captions.
 * The timeline is not saved here: the editor commits it so the change can be undone.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  const project = s.projects.get(id);
  if (!project) return Response.json({ error: 'not found' }, { status: 404 });

  const assetIds = [...new Set(project.timeline.tracks.flatMap((t) => t.items.flatMap((i) => (i.type === 'video' ? [i.assetId] : []))))];
  if (!assetIds.length) return Response.json({ error: 'no video clips' }, { status: 400 });
  const have = s.transcripts.many(assetIds);
  const active = s.jobs.list({ type: 'transcribe', limit: 100 }).filter((j) => j.status === 'queued' || j.status === 'running');
  const pending: string[] = [];
  for (const assetId of assetIds) {
    const running = active.find((j) => j.payload.assetId === assetId);
    if (running) pending.push(running.id);
    else if (!have[assetId] || body.data.force) pending.push(s.jobs.enqueue('transcribe', { assetId, lang: body.data.lang }).id);
  }
  if (pending.length) return Response.json({ pending: pending.length, jobIds: pending }, { status: 202 });

  const lang = pickCaptionLang(body.data.lang, Object.values(have).map((t) => t.lang));
  const words = Object.fromEntries(Object.entries(have).map(([k, v]) => [k, v.words]));
  return Response.json({ timeline: withCaptions(project.timeline, words, lang) });
}
