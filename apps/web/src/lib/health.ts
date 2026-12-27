import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
    claude: onPath(config.claudeCli),
    gemini: Boolean(config.geminiApiKey),
    voicesVi: fs.existsSync(config.vieneuPython),
  };
}
