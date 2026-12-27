import { z } from 'zod';
import { findVoice } from '@vs/core';
import { STYLE_IDS } from '@vs/timeline';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  idea: z.string().trim().min(5).max(2000),
  lang: z.enum(['vi', 'en']),
  seconds: z.number().int().min(10).max(90).default(30),
  style: z.enum(STYLE_IDS).default('funny'),
  voiceId: z.string(),
  assetIds: z.array(z.string()).max(50).default([]),
});

/** Idea -> video (runs as a job; the result has the new project id). */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'idea (5+ characters), lang and voiceId are required' }, { status: 400 });
  const s = store();
  const custom = body.data.voiceId.startsWith('custom:') ? s.voices.get(body.data.voiceId.slice(7)) : null;
  if (!findVoice(body.data.voiceId) && custom?.status !== 'ready') return Response.json({ error: 'unknown voice' }, { status: 400 });
  return Response.json(s.jobs.enqueue('idea', body.data), { status: 201 });
}
