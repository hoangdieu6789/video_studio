import { z } from 'zod';
import { cutSilences, withCaptions } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({ minGapMs: z.number().int().min(200).max(5000).default(700), padMs: z.number().int().min(0).max(1000).default(150) });

/** Cut pauses out of clips using their transcripts. Returns { timeline } for the editor to commit. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  const project = s.projects.get(id);
  if (!project) return Response.json({ error: 'not found' }, { status: 404 });
  const assetIds = [...new Set(project.timeline.tracks.flatMap((t) => t.items.flatMap((i) => (i.type === 'video' ? [i.assetId] : []))))];
  const have = s.transcripts.many(assetIds);
  if (!Object.keys(have).length) return Response.json({ error: 'needs captions first' }, { status: 409 });
  const words = Object.fromEntries(Object.entries(have).map(([k, v]) => [k, v.words]));
  let timeline = cutSilences(project.timeline, words, body.data);
  if (timeline.captions) timeline = withCaptions(timeline, words, timeline.captions.lang);
  return Response.json({ timeline });
}
