import { footprint, originality, type PostedFootprint } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** How close this project is to videos already posted (or waiting to be posted). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = store();
  const row = s.projects.get(id);
  if (!row) return Response.json({ error: 'not found' }, { status: 404 });
  const posted: PostedFootprint[] = [];
  const seen = new Set<string>();
  for (const p of s.posts.list({ limit: 500 })) {
    if (p.projectId === id || p.status === 'failed' || seen.has(`${p.projectId}:${p.platform}`)) continue;
    seen.add(`${p.projectId}:${p.platform}`);
    const other = s.projects.get(p.projectId);
    if (other) posted.push({ id: p.id, title: p.title, platform: p.platform, footprint: footprint(other.timeline) });
  }
  return Response.json(originality(footprint(row.timeline), posted));
}
