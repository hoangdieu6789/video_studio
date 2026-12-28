import { projectFromMoment } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Make a project from a moment (trimmed to it) and return its id. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const row = projectFromMoment(store(), id);
    return Response.json({ id: row.id }, { status: 201 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 404 });
  }
}
