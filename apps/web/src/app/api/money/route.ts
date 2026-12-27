import { z } from 'zod';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(store().money.list().slice(0, 200));
}

const Body = z.object({
  kind: z.enum(['revenue', 'cost']),
  source: z.string().trim().min(1).max(40),
  amountUsd: z.number().min(0).max(1_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(200).default(''),
});

/** Manual income or cost (TikTok Shop, brand deals, Gemini bills...). */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'kind, source, amountUsd and date (YYYY-MM-DD) are required' }, { status: 400 });
  return Response.json(store().money.add(body.data), { status: 201 });
}
