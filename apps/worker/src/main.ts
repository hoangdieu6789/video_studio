import path from 'node:path';
import { createRequire } from 'node:module';
import { dataPaths, findBinary, loadConfig, openStore, probe, run } from '@vs/core';
import { ingestAsset } from './handlers/ingest.ts';
import { renderProject } from './handlers/render.ts';
import { createRemotionRenderer } from './remotion-renderer.ts';
import { startLane } from './runner.ts';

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

const handlers = {
  ingest: async (job: { payload: Record<string, unknown> }) =>
    ingestAsset({ store, paths, ffmpeg: (args) => run(ffmpegBin, args), probe: (f) => probe(ffprobeBin, f) }, String(job.payload.assetId)),
  render: async (job: { payload: Record<string, unknown> }, progress: (p: number) => void) =>
    renderProject({ store, paths, renderer, baseUrl: config.internalUrl }, String(job.payload.projectId), progress),
};

const ac = new AbortController();
startLane(store, 'media', ['ingest'], handlers, { signal: ac.signal });
startLane(store, 'cpu', ['render'], handlers, { signal: ac.signal });

for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    ac.abort();
    store.close();
    process.exit(0);
  });
