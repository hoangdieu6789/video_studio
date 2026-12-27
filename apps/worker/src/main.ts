import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chatJsonSchema, claudeArgs, dataPaths, findBinary, loadConfig, loadWorkspaceEnv, openStore, parseClaudeOutput, planJsonSchema, probe, run, runClaude } from '@vs/core';
import { ingestAsset } from './handlers/ingest.ts';
import { renderProject } from './handlers/render.ts';
import { transcribeAsset } from './handlers/transcribe.ts';
import { planVariants } from './handlers/plan.ts';
import { chatEdit } from './handlers/chat.ts';
import { createRemotionRenderer } from './remotion-renderer.ts';
import { startLane } from './runner.ts';

loadWorkspaceEnv();
const config = loadConfig();
const paths = dataPaths(config.dataDir);
const store = openStore(paths.db);
/** Remotion ships ffmpeg + ffprobe; use them when the Mac has none on PATH. */
function remotionBinDir(): string[] {
  try {
    const fromRenderer = createRequire(createRequire(import.meta.url).resolve('@remotion/renderer'));
    return [path.dirname(fromRenderer.resolve(`@remotion/compositor-${process.platform}-${process.arch}/package.json`))];
  } catch {
    return [];
  }
}
const ffmpegBin = findBinary('ffmpeg', config.ffmpegPath, remotionBinDir());
const ffprobeBin = findBinary('ffprobe', config.ffprobePath, remotionBinDir());
const renderer = createRemotionRenderer({ concurrency: config.renderConcurrency });

const requeued = store.jobs.requeueRunning();
console.log(`[worker] data: ${config.dataDir}`);
console.log(`[worker] ffmpeg: ${ffmpegBin}`);
console.log(`[worker] render concurrency: ${config.renderConcurrency}${requeued ? `, requeued ${requeued} job(s)` : ''}`);

/** Ask the user's own logged-in Claude Code CLI for JSON matching `schema`. */
async function askClaude(prompt: string, schema: Record<string, unknown>, cwd: string, maxTurns: number) {
  fs.mkdirSync(cwd, { recursive: true });
  const out = await runClaude(config.claudeCli, claudeArgs({ schema, maxTurns }), prompt, cwd);
  return parseClaudeOutput(out).data;
}

const handlers = {
  plan: async (job: { payload: Record<string, unknown> }) =>
    planVariants(
      { store, paths, ffmpeg: (args) => run(ffmpegBin, args), claude: (prompt, cwd) => askClaude(prompt, planJsonSchema(), cwd, 12) },
      {
        projectId: String(job.payload.projectId),
        brief: String(job.payload.brief ?? ''),
        count: Number(job.payload.count ?? 4),
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
      },
    ),
  chat: async (job: { payload: Record<string, unknown> }) =>
    chatEdit(
      { store, claude: (prompt) => askClaude(prompt, chatJsonSchema(), path.join(paths.ai, String(job.payload.projectId)), 4) },
      { projectId: String(job.payload.projectId), message: String(job.payload.message ?? '') },
    ),
  ingest: async (job: { payload: Record<string, unknown> }) =>
    ingestAsset({ store, paths, ffmpeg: (args) => run(ffmpegBin, args), probe: (f) => probe(ffprobeBin, f) }, String(job.payload.assetId)),
  transcribe: async (job: { payload: Record<string, unknown> }) =>
    transcribeAsset(
      {
        store,
        paths,
        ffmpeg: (args) => run(ffmpegBin, args),
        whisper: (args) => run(config.whisperCli, args),
        model: config.whisperModel,
        vadModel: fs.existsSync(config.whisperVadModel) ? config.whisperVadModel : null,
      },
      String(job.payload.assetId),
      (job.payload.lang as 'auto' | 'vi' | 'en') ?? 'auto',
    ),
  render: async (job: { payload: Record<string, unknown> }, progress: (p: number) => void) =>
    renderProject({ store, paths, renderer, baseUrl: config.internalUrl, ffmpeg: (args) => run(ffmpegBin, args) }, String(job.payload.projectId), progress),
};

const ac = new AbortController();
startLane(store, 'media', ['ingest'], handlers, { signal: ac.signal });
startLane(store, 'cpu', ['render'], handlers, { signal: ac.signal });
startLane(store, 'gpu', ['transcribe'], handlers, { signal: ac.signal });
startLane(store, 'ai', ['plan', 'chat'], handlers, { signal: ac.signal });

// The web app shows "worker running" while this file is fresh.
const heartbeat = path.join(config.dataDir, 'worker.heartbeat');
const beat = () => fs.writeFileSync(heartbeat, new Date().toISOString());
beat();
setInterval(beat, 5000).unref();

for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    ac.abort();
    store.close();
    process.exit(0);
  });
