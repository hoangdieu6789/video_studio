import { z } from 'zod';
import { parseProductMeta } from '@vs/core';

export const dynamic = 'force-dynamic';

const Body = z.object({ url: z.string().url() });

/**
 * Best effort: open the product link and read name, image and price from the page. TikTok may
 * not show these to a plain request; then the fields are null and the user types the name.
 */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'bad link' }, { status: 400 });
  const empty = { name: null, image: null, priceVnd: null, url: body.data.url };
  if (!/^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(body.data.url)) return Response.json({ ...empty, error: 'use a TikTok Shop link' }, { status: 400 });
  try {
    const res = await fetch(body.data.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept-Language': 'vi,en;q=0.8' },
    });
    const html = (await res.text()).slice(0, 500_000);
    return Response.json({ ...parseProductMeta(html), url: body.data.url });
  } catch {
    return Response.json(empty);
  }
}
