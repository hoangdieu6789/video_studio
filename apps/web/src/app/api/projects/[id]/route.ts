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

/** { action: 'archive' | 'unarchive' } hides / shows a project; 'keep' archives the rest of its family. */
export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { action?: string } | null;
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  if (body?.action === 'keep') return Response.json({ archived: s.projects.keepOnly(id) });
  if (body?.action === 'product') {
    const productId = (body as { productId?: string | null }).productId ?? null;
    if (productId && !s.shop.products.get(productId)) return Response.json({ error: 'product not found' }, { status: 404 });
    s.shop.setProjectProduct(id, productId);
    return new Response(null, { status: 204 });
  }
  if (body?.action === 'archive' || body?.action === 'unarchive') {
    s.projects.setArchived(id, body.action === 'archive');
    return new Response(null, { status: 204 });
  }
  return Response.json({ error: 'bad action' }, { status: 400 });
}
