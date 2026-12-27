import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseClaudeAuth } from '@vs/core';
import { config, HEARTBEAT_FILE } from './server.ts';
import type { Health } from './health-types.ts';

export type { Health };

function onPath(bin: string): boolean {
  if (bin.includes('/')) return fs.existsSync(bin);
  try {
    execFileSync('/usr/bin/which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}


// `claude auth status` takes ~0.5 s; the status panel polls, so cache it for a minute.
let claudeCache: { at: number; ok: boolean } | null = null;
function claudeLoggedIn(): boolean {
  if (claudeCache && Date.now() - claudeCache.at < 60_000) return claudeCache.ok;
  let ok = false;
  try {
    ok = parseClaudeAuth(execFileSync(config.claudeCli, ['auth', 'status'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    ok = false;
  }
  claudeCache = { at: Date.now(), ok };
  return ok;
}

export function checkHealth(): Health {
  let worker = false;
  try {
    worker = Date.now() - fs.statSync(path.join(config.dataDir, HEARTBEAT_FILE)).mtimeMs < 15_000;
  } catch {
    /* no heartbeat yet */
  }
  return {
    worker,
    // The worker falls back to Remotion's bundled ffmpeg, so a live worker means ffmpeg works.
    ffmpeg: worker || onPath(config.ffmpegPath ?? 'ffmpeg'),
    whisper: fs.existsSync(config.whisperModel) && onPath(config.whisperCli),
    claudeInstalled: onPath(config.claudeCli),
    claude: onPath(config.claudeCli) && claudeLoggedIn(),
    gemini: Boolean(config.geminiApiKey),
    voicesVi: fs.existsSync(config.vieneuPython),
  };
}
