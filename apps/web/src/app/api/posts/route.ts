import { z } from 'zod';
import { attachProjectProduct } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET() {
  const s = store();
  const latest = new Map(s.metrics.latest().map((m) => [m.postId, m]));
  return Response.json(s.posts.list().map((p) => ({ ...p, views: latest.get(p.id)?.views ?? null })));
}

const Body = z.object({
  renderId: z.string(),
  platform: z.enum(['youtube', 'tiktok', 'instagram', 'facebook']),
  accountId: z.string().nullable().default(null),
  lang: z.enum(['en', 'vi']),
  title: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(''),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
  privacy: z.enum(['public', 'unlisted', 'private']).default('public'),
  aiLabel: z.boolean().default(false),
  scheduledAt: z.string().datetime().nullable().default(null),
});

/** Create a post. The worker's scheduler picks it up at `scheduledAt` (or right away). */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 400 });
  const s = store();
  const render = s.renders.get(body.data.renderId);
  if (!render) return Response.json({ error: 'export not found' }, { status: 404 });
  if (body.data.platform === 'youtube' && !body.data.accountId) return Response.json({ error: 'choose a YouTube channel (connect one in Settings)' }, { status: 400 });
  const post = s.posts.create({ ...body.data, projectId: render.projectId });
  // A sales video's product goes on its TikTok post (cart line + ad disclosure in the text).
  const shop = attachProjectProduct(s, post.id, Date.now());
  return Response.json({ ...s.posts.get(post.id), shop: shop && !shop.ok ? shop.reason : null }, { status: 201 });
}
