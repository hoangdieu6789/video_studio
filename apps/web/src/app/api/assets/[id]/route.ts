import fs from 'node:fs';
import path from 'node:path';
import { config, paths, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = store();
  const a = s.assets.get(id);
  if (!a) return Response.json({ error: 'not found' }, { status: 404 });
  const used = s.projects.list().filter((p) => JSON.stringify(s.projects.get(p.id)?.timeline ?? {}).includes(`"assetId":"${id}"`));
  if (used.length) return Response.json({ error: `used in: ${used.map((p) => p.name).join(', ')}` }, { status: 409 });
  const wav = path.join(paths.audio, `${id}.wav`);
  for (const f of [a.originalPath, a.proxyPath, a.thumbPath, wav]) if (f && f.startsWith(config.dataDir + path.sep)) fs.rmSync(f, { force: true });
  s.transcripts.remove(id);
  s.assets.remove(id);
  return new Response(null, { status: 204 });
}
