import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@vs/timeline', '@vs/remotion', '@vs/core'],
  // `next dev` would write an AGENTS.md here; the repo keeps its notes in docs/.
  agentRules: false,
};

export default config;
