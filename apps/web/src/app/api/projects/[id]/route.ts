import { safeParseProject, formatZodError } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const p = store().projects.get(id);
  return p ? Response.json(p) : Response.json({ error: 'not found' }, { status: 404 });
}

/** Save a new version of the timeline: { timeline, note }. */
export async function PUT(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { timeline?: unknown; note?: string } | null;
  const parsed = safeParseProject(body?.timeline);
  if (!parsed.success) return Response.json({ error: formatZodError(parsed.error) }, { status: 400 });
  if (parsed.data.id !== id) return Response.json({ error: 'timeline id does not match' }, { status: 400 });
  try {
    return Response.json(store().projects.save(id, parsed.data, (body?.note ?? 'edit').slice(0, 80)));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 404 });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  store().projects.remove(id);
  return new Response(null, { status: 204 });
}
