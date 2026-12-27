import { cookies } from 'next/headers';
import { fetchTokens, myChannel, tokenRequestBody } from '@vs/core';
import { config, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const back = (q: string) => new Response(null, { status: 302, headers: { Location: `${config.publicUrl}/settings?${q}`, 'Set-Cookie': 'vs_oauth_state=; Path=/; Max-Age=0' } });

/** Google redirects here with ?code=...; save the channel and its tokens (tokens stay on this Mac). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = (await cookies()).get('vs_oauth_state')?.value;
  if (url.searchParams.get('error')) return back(`error=${encodeURIComponent(url.searchParams.get('error')!)}`);
  if (!state || state !== url.searchParams.get('state')) return back('error=state');
  if (!config.googleClientId || !config.googleClientSecret) return back('error=config');
  try {
    const tokens = await fetchTokens(
      fetch,
      tokenRequestBody({ clientId: config.googleClientId, clientSecret: config.googleClientSecret, code: url.searchParams.get('code') ?? '', redirectUri: `${config.publicUrl}/api/oauth/youtube/callback` }),
    );
    const ch = await myChannel(fetch, tokens.access_token!);
    store().accounts.upsert({ platform: 'youtube', remoteId: ch.id, handle: ch.title, tokens: tokens as Record<string, unknown> });
    store().jobs.enqueue('stats', {});
    return back('connected=youtube');
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message.slice(0, 200))}`);
  }
}
