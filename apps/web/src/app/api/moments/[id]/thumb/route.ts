import fs from 'node:fs';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Thumbnail (first frame) of a moment. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = store().moments.get(id);
  if (!m?.thumbPath || !fs.existsSync(m.thumbPath)) return new Response(null, { status: 404 });
  return new Response(fs.readFileSync(m.thumbPath), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
}
