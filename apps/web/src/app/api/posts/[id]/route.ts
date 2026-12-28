import { z } from 'zod';
import { attachProduct } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const Patch = z.discriminatedUnion('action', [
  z.object({ action: z.literal('markPosted'), remoteUrl: z.string().url().or(z.literal('')).default('') }),
  z.object({ action: z.literal('retry') }),
  // Numbers typed in from YouTube Studio / TikTok Studio (not in the API).
  z.object({ action: z.literal('retention'), swipePct: z.number().min(0).max(100).optional(), avgViewPct: z.number().min(0).max(1000).optional() }),
  // TikTok Shop product on a TikTok post (null removes it).
  z.object({ action: z.literal('product'), productId: z.string().nullable() }),
]);

/** markPosted: you uploaded it by hand (TikTok). retry: queue a failed post again. retention: hand-typed numbers. */
export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = Patch.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  if (!s.posts.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  if (body.data.action === 'product') {
    const r = attachProduct(s, id, body.data.productId, Date.now());
    return r.ok ? Response.json(s.posts.get(id)) : Response.json({ error: r.reason }, { status: 409 });
  }
  if (body.data.action === 'retention') {
    const { swipePct, avgViewPct } = body.data;
    s.retention.set(id, { ...(swipePct !== undefined ? { swipePct } : {}), ...(avgViewPct !== undefined ? { avgViewPct } : {}) });
    return Response.json(s.retention.get(id));
  }
  if (body.data.action === 'markPosted') s.posts.update(id, { status: 'published', remoteUrl: body.data.remoteUrl || null, publishedAt: new Date().toISOString(), error: null });
  else s.posts.update(id, { status: 'queued', error: null });
  return Response.json(s.posts.get(id));
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  store().posts.remove(id);
  return new Response(null, { status: 204 });
}
