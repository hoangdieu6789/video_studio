import { z } from 'zod';
import { commissionVnd } from '@vs/core';
import { config, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  productId: z.string(),
  units: z.number().int().min(0).max(100_000),
  /** Commission from TikTok Shop; empty = estimate from price × rate × units. */
  commissionVnd: z.number().int().min(0).max(10_000_000_000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Record commission earned (typed in from TikTok Shop). Also added to revenue in USD. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  const product = s.shop.products.get(body.data.productId);
  if (!product) return Response.json({ error: 'not found' }, { status: 404 });
  const amount = body.data.commissionVnd ?? commissionVnd(product.priceVnd, product.commissionPct, body.data.units);
  s.shop.recordSale({ productId: product.id, units: body.data.units, commissionVnd: amount, date: body.data.date ?? new Date().toISOString().slice(0, 10) }, config.usdVnd);
  return Response.json({ commissionVnd: amount, totals: s.shop.totals() }, { status: 201 });
}
