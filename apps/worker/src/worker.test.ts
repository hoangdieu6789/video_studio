import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataPaths, openStore, type MediaInfo, type Store } from '@vs/core';
import { applyStylePreset, createProject } from '@vs/timeline';
import { ingestAsset } from './handlers/ingest.ts';
import { renderProject, type Renderer } from './handlers/render.ts';
import { tick } from './runner.ts';

let dir: string;
let store: Store;
let paths: ReturnType<typeof dataPaths>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-worker-'));
  paths = dataPaths(dir);
  store = openStore(paths.db);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const videoInfo: MediaInfo = { kind: 'video', durationMs: 4000, width: 1080, height: 1920, fps: 60, hasAudio: true, hdr: true, codec: 'hevc' };

function fakeFfmpeg() {
  const calls: string[][] = [];
  return {
    calls,
    ffmpeg: async (args: string[]) => {
      calls.push(args);
      fs.mkdirSync(path.dirname(args[args.length - 1]!), { recursive: true });
      fs.writeFileSync(args[args.length - 1]!, 'x');
    },
  };
}

describe('ingestAsset', () => {
  it('probes a video, makes a proxy and a thumbnail, then marks it ready', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    const f = fakeFfmpeg();
    await ingestAsset({ store, paths, ffmpeg: f.ffmpeg, probe: async () => videoInfo }, a.id);
    const got = store.assets.get(a.id)!;
    expect(got).toMatchObject({ status: 'ready', durationMs: 4000, width: 1080, height: 1920, hdr: true });
    expect(got.proxyPath).toBe(path.join(paths.proxies, `${a.id}.mp4`));
    expect(got.thumbPath).toBe(path.join(paths.thumbs, `${a.id}.jpg`));
    expect(f.calls.length).toBe(2);
    expect(f.calls[0]).toContain('h264_videotoolbox');
  });

  it('only makes a thumbnail for photos', async () => {
    const a = store.assets.create({ name: 'b.jpg', kind: 'image', originalPath: '/src/b.jpg' });
    const f = fakeFfmpeg();
    await ingestAsset({ store, paths, ffmpeg: f.ffmpeg, probe: async () => ({ ...videoInfo, kind: 'image', durationMs: 0 }) }, a.id);
    expect(store.assets.get(a.id)).toMatchObject({ status: 'ready', proxyPath: null, kind: 'image' });
    expect(f.calls.length).toBe(1);
  });

  it('marks the asset failed when probing fails', async () => {
    const a = store.assets.create({ name: 'c.mov', kind: 'video', originalPath: '/src/c.mov' });
    await expect(
      ingestAsset({ store, paths, ffmpeg: fakeFfmpeg().ffmpeg, probe: async () => { throw new Error('bad file'); } }, a.id),
    ).rejects.toThrow('bad file');
    expect(store.assets.get(a.id)).toMatchObject({ status: 'failed', error: 'bad file' });
  });
});

describe('renderProject', () => {
  it('renders with original media URLs and records the result', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    store.assets.update(a.id, { status: 'ready', durationMs: 2000 });
    const p = store.projects.create('Dad', (id) =>
      applyStylePreset(createProject({ id, name: 'Dad', assets: [{ id: a.id, kind: 'video', durationMs: 2000 }] }), 'funny'),
    );
    const seen: { url?: string; output?: string } = {};
    const renderer: Renderer = {
      async render({ inputProps, output, onProgress }) {
        seen.url = inputProps.assets[a.id]!.url;
        seen.output = output;
        onProgress(0.5);
        fs.mkdirSync(path.dirname(output), { recursive: true });
        fs.writeFileSync(output, 'video');
      },
    };
    const progress: number[] = [];
    const r = await renderProject({ store, paths, renderer, baseUrl: 'http://127.0.0.1:4700' }, p.id, (x) => progress.push(x));
    expect(seen.url).toBe(`http://127.0.0.1:4700/api/assets/${a.id}/file?variant=original`);
    expect(seen.output).toMatch(new RegExp(`^${paths.renders}/Dad-.*\\.mp4$`));
    expect(progress).toEqual([0.5]);
    expect(store.renders.list(p.id)[0]).toMatchObject({ path: seen.output, style: 'funny', durationMs: 2000, sizeBytes: 5 });
    expect(r.path).toBe(seen.output);
  });

  it('makes a cover thumbnail next to the export when ffmpeg is given', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    store.assets.update(a.id, { status: 'ready', durationMs: 2000 });
    const p = store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [{ id: a.id, kind: 'video', durationMs: 2000 }] }));
    const renderer: Renderer = {
      async render({ output }) {
        fs.mkdirSync(path.dirname(output), { recursive: true });
        fs.writeFileSync(output, 'video');
      },
    };
    const f = fakeFfmpeg();
    const r = await renderProject({ store, paths, renderer, baseUrl: 'http://x', ffmpeg: f.ffmpeg }, p.id, () => {});
    expect(f.calls[0]![f.calls[0]!.length - 1]).toBe(r.path.replace(/\.mp4$/, '.jpg'));
  });

  it('refuses to render while a used asset is still importing', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    const p = store.projects.create('x', (id) => createProject({ id, name: 'x', assets: [{ id: a.id, kind: 'video', durationMs: 1000 }] }));
    const renderer: Renderer = { render: async () => {} };
    await expect(renderProject({ store, paths, renderer, baseUrl: 'http://x' }, p.id, () => {})).rejects.toThrow(/not ready/);
  });
});

describe('tick', () => {
  it('runs one job and stores its result', async () => {
    const j = store.jobs.enqueue('ingest', { assetId: 'a' });
    const ran = await tick(store, ['ingest'], { ingest: async (job) => ({ echoed: job.payload.assetId }) });
    expect(ran).toBe(true);
    expect(store.jobs.get(j.id)).toMatchObject({ status: 'done', result: { echoed: 'a' } });
  });

  it('marks a job failed when the handler throws', async () => {
    const j = store.jobs.enqueue('render', {});
    await tick(store, ['render'], { render: async () => { throw new Error('nope'); } });
    expect(store.jobs.get(j.id)).toMatchObject({ status: 'failed', error: 'nope' });
  });

  it('returns false when there is nothing to do', async () => {
    expect(await tick(store, ['render'], {})).toBe(false);
  });
});
