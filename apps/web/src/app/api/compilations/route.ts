import { z } from 'zod';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({ projectIds: z.array(z.string()).min(2).max(60), lang: z.enum(['vi', 'en']).default('vi'), voiceId: z.string().max(200).optional() });

/** Build a long video (compilation) from finished shorts. A job; the result has `projectId`. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'pick at least 2 videos' }, { status: 400 });
  return Response.json(store().jobs.enqueue('compile', body.data), { status: 201 });
}
