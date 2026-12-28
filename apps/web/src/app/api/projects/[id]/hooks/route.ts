import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Ask Claude for 3 hook texts (a job on the AI lane; the result has `hooks`). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(s.jobs.enqueue('hooks', { projectId: id }), { status: 201 });
}
