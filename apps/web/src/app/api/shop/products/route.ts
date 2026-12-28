import { ProductSchema } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(store().shop.products.list());
}

/** Add a TikTok Shop product (copied by hand from the TikTok app). */
export async function POST(req: Request) {
  const body = ProductSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0]?.message ?? 'bad product' }, { status: 400 });
  return Response.json(store().shop.products.create(body.data), { status: 201 });
}
