/**
 * M0 spike: render a 9:16 video from a real clip and time it.
 * Usage: pnpm --filter @vs/remotion exec tsx scripts/bench-render.ts <video> [concurrency...]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { applyStylePreset, createProject, parseProject } from '@vs/timeline';
import { buildRenderProps } from '../src/props.ts';

const file = process.argv[2];
if (!file) throw new Error('usage: bench-render.ts <video> [concurrency...]');
const concurrencies = process.argv.slice(3).map(Number);
if (!concurrencies.length) concurrencies.push(8);

const server = http.createServer((req, res) => {
  const stat = fs.statSync(file);
  const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : stat.size - 1;
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Content-Type': 'video/mp4' });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(file).pipe(res);
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;

let project = createProject({ id: 'bench', name: 'Bench', assets: [{ id: 'clip', kind: 'video', durationMs: 30_000 }], maxClipSeconds: 30 });
project = applyStylePreset(project, 'funny');
project = parseProject({
  ...project,
  captions: {
    lang: 'vi',
    styleId: 'karaoke',
    words: 'Bố ơi con mèo này đáng yêu quá đi thôi nhìn nó kìa'.split(' ').map((text, i) => ({ text, startMs: 500 + i * 400, endMs: 850 + i * 400 })),
  },
  tracks: [...project.tracks, { id: 'ov', kind: 'overlay', items: [{ id: 'hook', type: 'text', text: 'Wait for it… 😹', startFrame: 0, durationFrames: 75 }] }],
});
const inputProps = buildRenderProps(project, { clip: { url: `http://127.0.0.1:${port}/clip`, kind: 'video' } });

let t = Date.now();
const serveUrl = await bundle({ entryPoint: path.resolve(import.meta.dirname, '../src/entry.ts') });
console.log(`bundle: ${((Date.now() - t) / 1000).toFixed(1)}s`);
const composition = await selectComposition({ serveUrl, id: 'Main', inputProps });
console.log(`composition: ${composition.width}x${composition.height} ${composition.durationInFrames} frames, cpus=${os.cpus().length}`);

for (const concurrency of concurrencies) {
  const out = path.join(os.tmpdir(), `vs-bench-${concurrency}.mp4`);
  t = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    outputLocation: out,
    concurrency,
    hardwareAcceleration: 'if-possible',
    videoBitrate: '8M',
    offthreadVideoCacheSizeInBytes: 2 * 1024 ** 3,
  });
  console.log(`concurrency ${concurrency}: ${((Date.now() - t) / 1000).toFixed(1)}s -> ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
}
server.close();
