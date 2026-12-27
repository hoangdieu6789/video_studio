import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const job = store().jobs.get(id);
  return job ? Response.json(job) : Response.json({ error: 'not found' }, { status: 404 });
}
