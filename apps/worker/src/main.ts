import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { audioWavArgs, chatJsonSchema, claudeArgs, ideaJsonSchema, momentsJsonSchema, hooksJsonSchema, compilationJsonSchema, dataPaths, findBinary, loadConfig, loadWorkspaceEnv, openStore, parseClaudeOutput, planJsonSchema, probe, run, runClaude, whisperArgs, type Voice } from '@vs/core';
import { parseWhisperJson } from '@vs/timeline';
import { ingestAsset } from './handlers/ingest.ts';
import { renderProject } from './handlers/render.ts';
import { transcribeAsset } from './handlers/transcribe.ts';
import { planVariants } from './handlers/plan.ts';
import { chatEdit } from './handlers/chat.ts';
import { duePublishJobs, publishPost, syncStats } from './handlers/publish.ts';
import { makeVoiceover } from './handlers/voiceover.ts';
import { cloneVoice } from './handlers/voiceclone.ts';
import { ideaToVideo } from './handlers/idea.ts';
import { findMomentsInLibrary, suggestHooks } from './handlers/moments.ts';
import { makeCompilation } from './handlers/compile.ts';
import { sellVideo } from './handlers/sell.ts';
import { KokoroEngine, VieneuSidecar } from './tts.ts';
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

const publishCtx = { store, fetch, google: { clientId: config.googleClientId, clientSecret: config.googleClientSecret }, now: () => Date.now() };

const vieneu = new VieneuSidecar(config.vieneuPython);
const kokoro = new KokoroEngine(path.join(config.dataDir, 'tools', 'models'));

/** Word timings of a generated voice file (whisper, language known). */
async function voiceWords(wav: string, lang: 'vi' | 'en') {
  const tmp = `${wav}.16k.wav`;
  const outBase = `${wav}.whisper`;
  try {
    await run(ffmpegBin, audioWavArgs(wav, tmp));
    await run(config.whisperCli, whisperArgs({ model: config.whisperModel, wav: tmp, outBase, lang, vadModel: null }));
    return parseWhisperJson(JSON.parse(fs.readFileSync(`${outBase}.json`, 'utf8'))).words;
  } finally {
    fs.rmSync(tmp, { force: true });
    fs.rmSync(`${outBase}.json`, { force: true });
  }
}

const voiceEngines = {
  vieneu: (t: string, v: Voice, o: string) => vieneu.synthesize(t, v.engineVoice, o, v.refAudio),
  kokoro: (t: string, v: Voice, o: string) => kokoro.synthesize(t, v.engineVoice, o),
};

const voiceCtx = {
  store,
  paths,
  ffmpeg: (args: string[]) => run(ffmpegBin, args),
  durationMs: async (f: string) => (await probe(ffprobeBin, f)).durationMs ?? 0,
  transcribe: voiceWords,
  engines: voiceEngines,
};

const handlers = {
  sell: async (job: { payload: Record<string, unknown> }) =>
    sellVideo(
      { store, makeVideo: (req) => ideaToVideo({ ...voiceCtx, claude: (prompt, cwd) => askClaude(prompt, ideaJsonSchema(), cwd, 15) }, req) },
      {
        productId: String(job.payload.productId ?? ''),
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
        seconds: Math.min(60, Math.max(10, Number(job.payload.seconds ?? 20))),
        voiceId: String(job.payload.voiceId ?? ''),
        style: (job.payload.style as never) ?? 'funny',
        autoExport: job.payload.autoExport !== false,
      },
    ),
  compile: async (job: { payload: Record<string, unknown> }) =>
    makeCompilation(
      { ...voiceCtx, claude: (prompt) => askClaude(prompt, compilationJsonSchema(), path.join(paths.ai, 'compile'), 3) },
      {
        projectIds: Array.isArray(job.payload.projectIds) ? job.payload.projectIds.map(String) : [],
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
        voiceId: typeof job.payload.voiceId === 'string' ? job.payload.voiceId : undefined,
      },
    ),
  hooks: async (job: { payload: Record<string, unknown> }) =>
    suggestHooks(
      { store, claude: (prompt) => askClaude(prompt, hooksJsonSchema(), path.join(paths.ai, String(job.payload.projectId)), 3) },
      { projectId: String(job.payload.projectId) },
    ),
  moments: async (job: { payload: Record<string, unknown> }) =>
    findMomentsInLibrary(
      { store, paths, ffmpeg: (args) => run(ffmpegBin, args), claude: (prompt, cwd) => askClaude(prompt, momentsJsonSchema(), cwd, 40) },
      {
        assetIds: Array.isArray(job.payload.assetIds) ? job.payload.assetIds.map(String) : [],
        rescan: job.payload.rescan === true,
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
      },
    ),
  idea: async (job: { payload: Record<string, unknown> }) =>
    ideaToVideo(
      { ...voiceCtx, claude: (prompt, cwd) => askClaude(prompt, ideaJsonSchema(), cwd, 15) },
      {
        idea: String(job.payload.idea ?? ''),
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
        seconds: Math.min(90, Math.max(10, Number(job.payload.seconds ?? 30))),
        style: (job.payload.style as never) ?? 'funny',
        voiceId: String(job.payload.voiceId ?? ''),
        assetIds: Array.isArray(job.payload.assetIds) ? job.payload.assetIds.map(String) : [],
      },
    ),
  voiceclone: async (job: { payload: Record<string, unknown> }) =>
    cloneVoice(
      { store, paths, ffmpeg: (args) => run(ffmpegBin, args), durationMs: async (f) => (await probe(ffprobeBin, f)).durationMs ?? 0, engines: voiceEngines },
      String(job.payload.voiceId),
    ),
  voiceover: async (job: { payload: Record<string, unknown> }) =>
    makeVoiceover(
      {
        store,
        paths,
        ffmpeg: (args) => run(ffmpegBin, args),
        durationMs: async (f) => (await probe(ffprobeBin, f)).durationMs ?? 0,
        transcribe: voiceWords,
        engines: voiceEngines,
      },
      {
        projectId: String(job.payload.projectId),
        text: String(job.payload.text ?? ''),
        voiceId: String(job.payload.voiceId ?? ''),
        lang: job.payload.lang === 'en' ? 'en' : 'vi',
        speed: Math.min(1.5, Math.max(0.7, Number(job.payload.speed ?? 1))),
        duck: Boolean(job.payload.duck),
      },
    ),
  publish: async (job: { payload: Record<string, unknown> }) => publishPost(publishCtx, String(job.payload.postId)),
  stats: async () => syncStats(publishCtx),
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
startLane(store, 'gpu', ['transcribe', 'voiceover', 'voiceclone'], handlers, { signal: ac.signal });
startLane(store, 'ai', ['plan', 'chat', 'idea', 'moments', 'hooks', 'compile', 'sell'], handlers, { signal: ac.signal });
startLane(store, 'net', ['publish', 'stats'], handlers, { signal: ac.signal });

// Scheduler: due posts every minute; channel stats every 6 hours (when a channel is connected).
const STATS_EVERY_MS = 6 * 3600_000;
let lastStats = 0;
setInterval(() => {
  duePublishJobs(store, new Date());
  if (Date.now() - lastStats > STATS_EVERY_MS && store.accounts.list().length) {
    lastStats = Date.now();
    store.jobs.enqueue('stats', {});
  }
}, 60_000).unref();

// The web app shows "worker running" while this file is fresh.
const heartbeat = path.join(config.dataDir, 'worker.heartbeat');
const beat = () => fs.writeFileSync(heartbeat, new Date().toISOString());
beat();
setInterval(beat, 5000).unref();

for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    ac.abort();
    vieneu.stop();
    store.close();
    process.exit(0);
  });
