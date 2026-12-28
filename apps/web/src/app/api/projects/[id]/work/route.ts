import { WORK_TICK_SECONDS } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** One tick of active editing time from the editor (only sent while the user is working). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = store();
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  s.workTime.add(id, WORK_TICK_SECONDS);
  return new Response(null, { status: 204 });
}
