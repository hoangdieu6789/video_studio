import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClaudeLoginError, dataPaths, openStore, type MediaInfo, type Store } from '@vs/core';
import { applyStylePreset, createProject } from '@vs/timeline';
import { ingestAsset } from './handlers/ingest.ts';
import { renderProject, type Renderer } from './handlers/render.ts';
import { tick } from './runner.ts';
import { transcribeAsset } from './handlers/transcribe.ts';
import { planVariants } from './handlers/plan.ts';
import { chatEdit } from './handlers/chat.ts';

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
    // iPhone HDR footage is tone-mapped for the proxy and thumbnail
    expect(f.calls[0]!.join(' ')).toMatch(/tonemap/);
    expect(f.calls[1]!.join(' ')).toMatch(/tonemap/);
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

describe('transcribeAsset', () => {
  it('extracts 16 kHz audio, runs whisper and stores clean words', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    store.assets.update(a.id, { status: 'ready', hasAudio: true });
    const f = fakeFfmpeg();
    const whisperCalls: string[][] = [];
    const r = await transcribeAsset(
      {
        store,
        paths,
        ffmpeg: f.ffmpeg,
        whisper: async (args) => {
          whisperCalls.push(args);
          const out = args[args.indexOf('-of') + 1]!;
          fs.writeFileSync(`${out}.json`, JSON.stringify({ result: { language: 'vi' }, transcription: [{ text: ' Bố', offsets: { from: 0, to: 300 } }, { text: ' ơi', offsets: { from: 300, to: 500 } }] }));
        },
        model: '/models/turbo.bin',
        vadModel: null,
      },
      a.id,
      'auto',
    );
    expect(f.calls[0]!.join(' ')).toMatch(/-ac 1 -ar 16000/);
    expect(whisperCalls[0]).toContain('auto');
    expect(r).toEqual({ lang: 'vi', words: 2 });
    expect(store.transcripts.get(a.id)).toMatchObject({ lang: 'vi', model: 'turbo.bin', words: [{ text: 'Bố' }, { text: 'ơi' }] });
  });

  it('stores an empty transcript for clips without audio, without running whisper', async () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/src/a.mov' });
    store.assets.update(a.id, { status: 'ready', hasAudio: false });
    let ran = false;
    await transcribeAsset({ store, paths, ffmpeg: fakeFfmpeg().ffmpeg, whisper: async () => { ran = true; }, model: '/m.bin', vadModel: null }, a.id, 'vi');
    expect(ran).toBe(false);
    expect(store.transcripts.get(a.id)?.words).toEqual([]);
  });
});

describe('planVariants', () => {
  function setup() {
    const a = store.assets.create({ name: 'dad.mov', kind: 'video', originalPath: '/src/dad.mov' });
    store.assets.update(a.id, { status: 'ready', durationMs: 20_000, proxyPath: '/p/dad.mp4', hasAudio: true });
    store.transcripts.save({ assetId: a.id, lang: 'vi', model: 'm', words: [{ text: 'Bố', startMs: 1000, endMs: 1300 }, { text: 'ơi!', startMs: 1300, endMs: 1600 }] });
    const p = store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [{ id: a.id, kind: 'video', durationMs: 20_000 }] }));
    return { a, p };
  }

  it('falls back to local rules when Claude is logged out, and says so', async () => {
    const { p } = setup();
    const r = await planVariants(
      { store, paths, ffmpeg: fakeFfmpeg().ffmpeg, claude: async () => { throw new ClaudeLoginError(); } },
      { projectId: p.id, brief: '', count: 3, lang: 'vi' },
    );
    expect(r.planner).toBe('local');
    expect(r.warning).toBe('claude_login');
    expect(r.variantIds.length).toBe(3);
    const v = store.projects.get(r.variantIds[0]!)!;
    expect(v.variantOf).toBe(p.id);
    expect(v.timeline.captions?.lang).toBe('vi');
    expect(store.projects.variants(p.id).length).toBe(3);
  });

  it('uses Claude plans, shows it frames, and skips invalid plans', async () => {
    const { a, p } = setup();
    let prompt = '';
    const f = fakeFfmpeg();
    const r = await planVariants(
      {
        store,
        paths,
        ffmpeg: f.ffmpeg,
        claude: async (pr) => {
          prompt = pr;
          return {
            plans: [
              { title: 'Bố ơi', hook: 'Xem đến cuối', style: 'funny', segments: [{ assetId: a.id, startMs: 500, endMs: 4000, effect: 'zoomPunch' }] },
              { title: 'bad', hook: '', style: 'funny', segments: [{ assetId: 'nope', startMs: 0, endMs: 1000 }] },
            ],
          };
        },
      },
      { projectId: p.id, brief: 'funny', count: 2, lang: 'vi' },
    );
    expect(r.planner).toBe('claude');
    expect(r.variantIds.length).toBe(1);
    expect(store.projects.get(r.variantIds[0]!)!.name).toBe('Bố ơi');
    expect(prompt).toMatch(/frames\//);
    expect(f.calls.length).toBeGreaterThan(0);
  });
});

describe('chatEdit', () => {
  it('applies the ops Claude returns and stores the conversation', async () => {
    const a = store.assets.create({ name: 'dad.mov', kind: 'video', originalPath: '/src/dad.mov' });
    const p = store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [{ id: a.id, kind: 'video', durationMs: 5000 }] }));
    const r = await chatEdit(
      { store, claude: async () => ({ reply: 'Đã đổi sang kịch tính.', ops: [{ op: 'setStyle', style: 'dramatic' }] }) },
      { projectId: p.id, message: 'làm kịch tính hơn' },
    );
    expect(r.reply).toBe('Đã đổi sang kịch tính.');
    expect((r.timeline as { style: string }).style).toBe('dramatic');
    expect(store.chat.list(p.id).map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('fails clearly on bad ops', async () => {
    const p = store.projects.create('x', (id) => createProject({ id, name: 'x', assets: [] }));
    await expect(chatEdit({ store, claude: async () => ({ reply: 'ok', ops: [{ op: 'removeItem', itemId: 'nope' }] }) }, { projectId: p.id, message: 'x' })).rejects.toThrow(/no item/);
    // the failure is kept in the chat so the message is not left without an answer
    expect(store.chat.list(p.id).map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(store.chat.list(p.id)[1]!.text).toMatch(/^⚠️/);
  });
});
