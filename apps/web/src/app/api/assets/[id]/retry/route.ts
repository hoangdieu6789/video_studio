import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Import a failed file again. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = store();
  const a = s.assets.get(id);
  if (!a) return Response.json({ error: 'not found' }, { status: 404 });
  s.assets.update(id, { status: 'importing', error: null });
  return Response.json(s.jobs.enqueue('ingest', { assetId: id }), { status: 201 });
}
