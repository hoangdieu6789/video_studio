import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@vs/timeline', '@vs/remotion', '@vs/core'],
  // `next dev` would write an AGENTS.md here; the repo keeps its notes in docs/.
  agentRules: false,
  // Opened through david_studio's Caddy at http://video.localhost as well as localhost.
  allowedDevOrigins: ['video.localhost'],
};

export default config;
