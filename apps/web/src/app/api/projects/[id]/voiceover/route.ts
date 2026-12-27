import { z } from 'zod';
import { findVoice } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  text: z.string().trim().min(1).max(5000),
  voiceId: z.string(),
  lang: z.enum(['vi', 'en']),
  speed: z.number().min(0.7).max(1.5).default(1),
  duck: z.boolean().default(true),
});

/** Make a voice-over (runs as a job; the result holds the edited timeline). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'text, voiceId and lang are required' }, { status: 400 });
  const s = store();
  const custom = body.data.voiceId.startsWith('custom:') ? s.voices.get(body.data.voiceId.slice('custom:'.length)) : null;
  if (!findVoice(body.data.voiceId) && custom?.status !== 'ready') return Response.json({ error: 'unknown voice' }, { status: 400 });
  if (!s.projects.get(id)) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(s.jobs.enqueue('voiceover', { projectId: id, ...body.data }), { status: 201 });
}
