import { z } from 'zod';
import { framesToMs, projectDurationFrames } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  brief: z.string().max(1000).default(''),
  count: z.number().int().min(1).max(5).default(4),
  lang: z.enum(['vi', 'en']).default('vi'),
});

/** Ask for N variants (Claude when logged in, local rules otherwise). Returns the job. */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(s.jobs.enqueue('plan', { projectId: id, ...body.data }), { status: 201 });
}

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const s = store();
  const variants = s.projects.variants(id).map((v) => ({
    id: v.id,
    name: v.name,
    style: v.timeline.style,
    synthetic: v.timeline.disclosure.syntheticScenes,
    durationMs: framesToMs(projectDurationFrames(v.timeline), v.timeline.fps),
    createdAt: v.createdAt,
  }));
  const jobs = s.jobs.list({ type: 'plan', payloadKey: ['projectId', id], limit: 5 });
  return Response.json({ variants, jobs });
}
