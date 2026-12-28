import { z } from 'zod';
import { commissionVnd } from '@vs/core';
import { config, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z
  .object({
    /** The product; optional when postId is given (the post's product is used). */
    productId: z.string().optional(),
    /** The video that sold it, to see which videos earn. */
    postId: z.string().optional(),
    units: z.number().int().min(0).max(100_000),
    /** Commission from TikTok Shop; empty = estimate from price × rate × units. */
    commissionVnd: z.number().int().min(0).max(10_000_000_000).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .refine((b) => b.productId || b.postId, 'productId or postId');

/** Record commission earned (typed in from TikTok Shop). Also added to revenue in USD. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  const { postId } = body.data;
  if (postId && !s.posts.get(postId)) return Response.json({ error: 'post not found' }, { status: 404 });
  const product = body.data.productId ? s.shop.products.get(body.data.productId) : s.shop.productOf(postId!);
  if (!product) return Response.json({ error: 'not found' }, { status: 404 });
  const amount = body.data.commissionVnd ?? commissionVnd(product.priceVnd, product.commissionPct, body.data.units);
  s.shop.recordSale({ productId: product.id, postId: postId ?? null, units: body.data.units, commissionVnd: amount, date: body.data.date ?? new Date().toISOString().slice(0, 10) }, config.usdVnd);
  return Response.json({ commissionVnd: amount, post: postId ? (s.shop.byPost(config.usdVnd)[postId] ?? null) : null }, { status: 201 });
}
