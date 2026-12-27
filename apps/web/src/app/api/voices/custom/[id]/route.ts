import fs from 'node:fs';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const v = store().voices.get(id);
  return v ? Response.json(v) : Response.json({ error: 'not found' }, { status: 404 });
}

/** Delete a cloned voice and its recording. Voice-overs already made keep their audio. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const s = store();
  const v = s.voices.get(id);
  if (v) for (const f of [v.refPath, v.previewPath]) if (f) fs.rmSync(f, { force: true });
  s.voices.remove(id);
  return new Response(null, { status: 204 });
}
