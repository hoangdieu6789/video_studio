import { serveFile } from '@/lib/files';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const v = store().voices.get(id);
  if (!v?.previewPath) return new Response('not ready', { status: 404 });
  return serveFile(req, v.previewPath);
}
