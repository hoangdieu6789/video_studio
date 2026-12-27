import { randomBytes } from 'node:crypto';
import { youtubeAuthUrl } from '@vs/core';
import { config } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Start "Connect YouTube": redirect to Google's consent screen. */
export function GET(req: Request) {
  // Google only allows http redirects to localhost, so the whole flow runs on VS_PUBLIC_URL
  // (the state cookie must be set on the same host the callback comes back to).
  const host = req.headers.get('host');
  if (host && new URL(config.publicUrl).host !== host) return Response.redirect(`${config.publicUrl}/api/oauth/youtube/start`, 302);
  if (!config.googleClientId) return Response.json({ error: 'GOOGLE_CLIENT_ID is not set (see .env.example)' }, { status: 400 });
  const state = randomBytes(16).toString('hex');
  const url = youtubeAuthUrl({ clientId: config.googleClientId, redirectUri: `${config.publicUrl}/api/oauth/youtube/callback`, state });
  return new Response(null, { status: 302, headers: { Location: url, 'Set-Cookie': `vs_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600` } });
}
