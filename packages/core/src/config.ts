import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Config {
  dataDir: string;
  port: number;
  /** Where the worker reaches the web app (media URLs for rendering). */
  internalUrl: string;
  renderConcurrency: number;
  ffmpegPath: string | null;
  ffprobePath: string | null;
  whisperCli: string;
  whisperModel: string;
  whisperVadModel: string;
  claudeCli: string;
  /** Python of the VieNeu-TTS sidecar venv (made by scripts/setup-voices.sh). */
  vieneuPython: string;
  geminiApiKey: string | null;
  /** Google OAuth client (Desktop or Web app) for the YouTube API. */
  googleClientId: string | null;
  googleClientSecret: string | null;
  /** Address you open in the browser; used for the OAuth redirect. */
  publicUrl: string;
  defaultLocale: 'en' | 'vi';
  /** VND per USD, to turn TikTok Shop commission into the USD money totals. */
  usdVnd: number;
}

const expandHome = (p: string) => (p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

/** Remotion's Chrome tabs are CPU-heavy: keep a few cores free for the UI and ffmpeg. */
export function autoConcurrency(cpus: number): number {
  if (cpus <= 2) return 1;
  if (cpus <= 4) return 2;
  return Math.min(8, cpus - 2);
}

function int(env: Record<string, string | undefined>, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${key} must be a positive integer, got "${raw}"`);
  return n;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const port = int(env, 'VS_PORT', 4700);
  const models = expandHome(env.VS_WHISPER_MODELS_DIR ?? '~/.cache/whisper-models');
  const dataDir = expandHome(env.VS_DATA_DIR ?? '~/VideoStudio');
  return {
    dataDir,
    port,
    internalUrl: env.VS_INTERNAL_URL ?? `http://127.0.0.1:${port}`,
    renderConcurrency: int(env, 'VS_RENDER_CONCURRENCY', autoConcurrency(os.cpus().length)),
    ffmpegPath: env.FFMPEG_PATH || null,
    ffprobePath: env.FFPROBE_PATH || null,
    whisperCli: env.VS_WHISPER_CLI ?? 'whisper-cli',
    whisperModel: expandHome(env.VS_WHISPER_MODEL ?? path.join(models, 'ggml-large-v3-turbo-q8_0.bin')),
    whisperVadModel: expandHome(env.VS_WHISPER_VAD_MODEL ?? path.join(models, 'ggml-silero-v5.1.2.bin')),
    claudeCli: env.VS_CLAUDE_CLI ?? 'claude',
    vieneuPython: expandHome(env.VS_VIENEU_PYTHON ?? path.join(dataDir, 'tools', 'vieneu', '.venv', 'bin', 'python')),
    geminiApiKey: env.GEMINI_API_KEY || null,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET || null,
    publicUrl: (env.VS_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    defaultLocale: env.VS_LOCALE === 'vi' ? 'vi' : 'en',
    usdVnd: int(env, 'VS_USD_VND', 26_000),
  };
}

/** Folder layout inside dataDir. */
export function dataPaths(dataDir: string) {
  return {
    db: path.join(dataDir, 'studio.db'),
    originals: path.join(dataDir, 'assets'),
    proxies: path.join(dataDir, 'proxies'),
    thumbs: path.join(dataDir, 'thumbs'),
    audio: path.join(dataDir, 'audio'),
    renders: path.join(dataDir, 'renders'),
    /** Generated voice-overs. */
    voice: path.join(dataDir, 'voice'),
    /** Per-project sandbox folders for Claude (frame images). */
    ai: path.join(dataDir, 'ai'),
  };
}

/** The repo's .env (next to pnpm-workspace.yaml), searched upward from `start`. */
export function findWorkspaceEnv(start: string): string | null {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
      const env = path.join(dir, '.env');
      return fs.existsSync(env) ? env : null;
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/** Load the repo .env into process.env (existing variables win). */
export function loadWorkspaceEnv(start = process.cwd()): void {
  const file = findWorkspaceEnv(start);
  if (file) process.loadEnvFile(file);
}
