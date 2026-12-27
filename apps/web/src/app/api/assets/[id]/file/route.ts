import { serveFile } from '@/lib/files';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const a = store().assets.get(id);
  if (!a) return new Response('not found', { status: 404 });
  const variant = new URL(req.url).searchParams.get('variant') ?? 'original';
  // Fall back to the original while the proxy is still being made.
  const file = variant === 'proxy' ? (a.proxyPath ?? a.originalPath) : variant === 'thumb' ? a.thumbPath : a.originalPath;
  if (!file) return new Response('not ready', { status: 404 });
  return serveFile(req, file);
}
