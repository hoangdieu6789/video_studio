import { z } from 'zod';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Moments found in the library, best first. */
export async function GET() {
  return Response.json(store().moments.list());
}

const Body = z.object({ rescan: z.boolean().default(false), lang: z.enum(['vi', 'en']).default('vi'), assetIds: z.array(z.string()).max(200).default([]) });

/** Scan the library for moments (a job on the AI lane). */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: 'bad body' }, { status: 400 });
  return Response.json(store().jobs.enqueue('moments', body.data), { status: 201 });
}
