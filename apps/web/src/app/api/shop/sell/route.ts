import { z } from 'zod';
import { STYLE_IDS } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  productId: z.string(),
  lang: z.enum(['vi', 'en']).default('vi'),
  voiceId: z.string().min(1).max(200),
  seconds: z.number().int().min(10).max(60).default(20),
  style: z.enum(STYLE_IDS).default('funny'),
  autoExport: z.boolean().default(true),
});

/** Make a sales video for a product (a job; the result has projectId and the export job). */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  const s = store();
  if (!s.shop.products.get(body.data.productId)) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(s.jobs.enqueue('sell', body.data), { status: 201 });
}
