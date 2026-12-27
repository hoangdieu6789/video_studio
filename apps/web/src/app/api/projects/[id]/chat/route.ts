import { z } from 'zod';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return Response.json(store().chat.list(id));
}

const Body = z.object({ message: z.string().trim().min(1).max(1000) });

/** Send a chat edit request to Claude (runs as a job; the result holds the edited timeline). */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'message is required' }, { status: 400 });
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(s.jobs.enqueue('chat', { projectId: id, message: body.data.message }), { status: 201 });
}
