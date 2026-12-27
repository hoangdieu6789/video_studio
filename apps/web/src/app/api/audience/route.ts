import { z } from 'zod';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({ platform: z.enum(['tiktok', 'facebook', 'instagram']), followers: z.number().int().min(0).max(1e9) });

/** Save a follower count typed in by hand (platforms the app cannot read). One count per day. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'platform and followers are required' }, { status: 400 });
  store().audience.record(body.data.platform, body.data.followers);
  return Response.json(store().audience.latest(body.data.platform));
}
