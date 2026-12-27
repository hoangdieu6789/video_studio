import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Queue an export. Returns the existing job if one is already waiting or running. */
export async function POST(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  const active = s.jobs.list({ type: 'render', payloadKey: ['projectId', id], limit: 5 }).find((j) => j.status === 'queued' || j.status === 'running');
  if (active) return Response.json(active);
  return Response.json(s.jobs.enqueue('render', { projectId: id }), { status: 201 });
}

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const s = store();
  return Response.json({ jobs: s.jobs.list({ type: 'render', payloadKey: ['projectId', id], limit: 5 }), renders: s.renders.list(id) });
}
