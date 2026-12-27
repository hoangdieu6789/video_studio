import { z } from 'zod';
import { createProject } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(store().projects.list());
}

const Body = z.object({ name: z.string().trim().min(1).max(120), assetIds: z.array(z.string()).default([]) });

/** Create a project; the first draft puts the chosen assets one after another. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'name is required' }, { status: 400 });
  const s = store();
  const assets = parsed.data.assetIds.map((id) => s.assets.get(id)).filter((a) => a !== null);
  const p = s.projects.create(parsed.data.name, (id) =>
    createProject({
      id,
      name: parsed.data.name,
      assets: assets.map((a) => ({ id: a.id, kind: a.kind, durationMs: a.durationMs ?? undefined })),
      maxClipSeconds: 60,
    }),
  );
  return Response.json(p, { status: 201 });
}
