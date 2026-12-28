import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  store().shop.products.remove(id);
  return new Response(null, { status: 204 });
}
