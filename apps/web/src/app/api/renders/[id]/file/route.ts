import path from 'node:path';
import { serveFile } from '@/lib/files';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const r = store().renders.get(id);
  if (!r) return new Response('not found', { status: 404 });
  const params = new URL(req.url).searchParams;
  if (params.get('variant') === 'thumb') return serveFile(req, r.path.replace(/\.mp4$/, '.jpg'));
  const download = params.has('download');
  return serveFile(req, r.path, download ? { 'Content-Disposition': `attachment; filename="${path.basename(r.path)}"` } : {});
}
