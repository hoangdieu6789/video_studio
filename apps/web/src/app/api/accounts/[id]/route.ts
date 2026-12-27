import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  store().accounts.remove(id);
  return new Response(null, { status: 204 });
}
