import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClaudeLoginError, dataPaths, MOTION_H, MOTION_W, openStore, type Store } from '@vs/core';
import { projectFromMoment } from '@vs/core';
import { findMomentsInLibrary, suggestHooks } from './handlers/moments.ts';
import { createProject, setHook } from '@vs/timeline';

let dir: string;
let store: Store;
let paths: ReturnType<typeof dataPaths>;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-moments-'));
  paths = dataPaths(dir);
  store = openStore(paths.db);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** 20 s clip: quiet and still, loud + moving between 8 and 10 s. */
function fakeFfmpeg(calls: string[][]) {
  return async (args: string[]) => {
    calls.push(args);
    const out = args.at(-1)!;
    if (args.includes('s16le')) {
      const pcm = new Int16Array(8000 * 20);
      for (let i = 8000 * 8; i < 8000 * 10; i++) pcm[i] = i % 2 ? 12000 : -12000;
      for (let i = 0; i < pcm.length; i += 50) pcm[i] = pcm[i] || 30;
      fs.writeFileSync(out, Buffer.from(pcm.buffer));
    } else if (args.includes('rawvideo')) {
      const size = MOTION_W * MOTION_H;
      const frames = new Uint8Array(size * 40);
      for (let f = 0; f < 40; f++) frames.fill(f >= 16 && f <= 20 ? (f % 2 ? 200 : 20) : 50 + (f % 2), f * size, (f + 1) * size);
      fs.writeFileSync(out, frames);
    } else fs.writeFileSync(out, 'jpg');
    return '';
  };
}

function clip(name = 'cat.mov') {
  const a = store.assets.create({ name, kind: 'video', originalPath: `/src/${name}` });
  store.assets.update(a.id, { status: 'ready', durationMs: 20_000, proxyPath: `/p/${name}.mp4`, hasAudio: true });
  return a;
}

describe('findMomentsInLibrary', () => {
  it('scans clips, asks Claude to label the moments, saves them with thumbnails', async () => {
    const a = clip();
    const calls: string[][] = [];
    let prompt = '';
    const r = await findMomentsInLibrary(
      { store, paths, ffmpeg: fakeFfmpeg(calls), claude: async (p) => ((prompt = p), { moments: [{ index: 0, label: 'action', title: 'Mèo nhảy lên bàn', hookScore: 8 }] }) },
      { assetIds: [], rescan: false, lang: 'vi' },
    );
    expect(r).toMatchObject({ clips: 1, moments: 1, labelledBy: 'claude' });
    expect(prompt).toContain('cat.mov');
    const [m] = store.moments.list();
    expect(m).toMatchObject({ assetId: a.id, label: 'action', title: 'Mèo nhảy lên bàn', hookScore: 8 });
    expect(m!.startMs).toBeLessThanOrEqual(8000);
    expect(m!.endMs).toBeGreaterThanOrEqual(10_000);
    expect(fs.existsSync(m!.thumbPath!)).toBe(true);
    expect(calls[0]).toContain('/p/cat.mov.mp4');
  });

  it('skips clips already scanned unless asked to rescan', async () => {
    clip();
    const calls: string[][] = [];
    const c = { store, paths, ffmpeg: fakeFfmpeg(calls), claude: async () => ({ moments: [] }) };
    await findMomentsInLibrary(c, { assetIds: [], rescan: false, lang: 'en' });
    const n = calls.length;
    expect((await findMomentsInLibrary(c, { assetIds: [], rescan: false, lang: 'en' })).clips).toBe(0);
    expect(calls.length).toBe(n);
    expect((await findMomentsInLibrary(c, { assetIds: [], rescan: true, lang: 'en' })).clips).toBe(1);
  });

  it('labels locally when Claude is logged out', async () => {
    clip();
    const r = await findMomentsInLibrary(
      { store, paths, ffmpeg: fakeFfmpeg([]), claude: async () => { throw new ClaudeLoginError(); } },
      { assetIds: [], rescan: false, lang: 'en' },
    );
    expect(r.labelledBy).toBe('local');
    expect(store.moments.list()[0]).toMatchObject({ label: 'action' });
    expect(store.moments.list()[0]!.title).toMatch(/cat\.mov/);
  });
});

describe('projectFromMoment', () => {
  it('makes a trimmed project from a moment and marks the moment used', async () => {
    clip();
    await findMomentsInLibrary({ store, paths, ffmpeg: fakeFfmpeg([]), claude: async () => ({ moments: [{ index: 0, label: 'funny', title: 'Cat jump', hookScore: 7 }] }) }, { assetIds: [], rescan: false, lang: 'en' });
    const m = store.moments.list()[0]!;
    const p = projectFromMoment(store, m.id);
    const row = store.projects.get(p.id)!;
    expect(row.name).toBe('Cat jump');
    const item = row.timeline.tracks.find((t) => t.kind === 'video')!.items[0]!;
    expect(item).toMatchObject({ assetId: m.assetId, durationFrames: Math.round(((m.endMs - m.startMs) / 1000) * 30) });
    expect(row.timeline.style).toBe('funny');
    expect(store.moments.get(m.id)?.projectId).toBe(p.id);
  });

  it('adds captions from the clip transcript, moved to the moment', async () => {
    const a = clip();
    store.transcripts.save({ assetId: a.id, lang: 'vi', model: 'x', words: [{ text: 'trước', startMs: 2000, endMs: 2300 }, { text: 'Nhìn', startMs: 8200, endMs: 8500 }, { text: 'kìa!', startMs: 8500, endMs: 8900 }] });
    await findMomentsInLibrary({ store, paths, ffmpeg: fakeFfmpeg([]), claude: async () => ({ moments: [{ index: 0, label: 'funny', title: 'Cat jump', hookScore: 7 }] }) }, { assetIds: [], rescan: false, lang: 'vi' });
    const m = store.moments.list()[0]!;
    const captions = store.projects.get(projectFromMoment(store, m.id).id)!.timeline.captions!;
    expect(captions.lang).toBe('vi');
    expect(captions.words.map((w) => w.text)).toEqual(['Nhìn', 'kìa!']);
    expect(captions.words[0]!.startMs).toBe(8200 - m.startMs);
  });
});

describe('suggestHooks', () => {
  it('asks Claude for 3 hooks from the project title, speech and current hook', async () => {
    const row = store.projects.create('Cat steals fish', (id) => {
      const p = createProject({ id, name: 'Cat steals fish', assets: [{ id: 'v', kind: 'video', durationMs: 5000 }] });
      p.captions = { lang: 'vi', styleId: 'pop', maxWordsPerPage: 3, y: 70, words: [{ text: 'Nhìn', startMs: 0, endMs: 300 }, { text: 'kìa!', startMs: 300, endMs: 600 }] };
      return setHook(p, 'Xem nè');
    });
    let prompt = '';
    const r = await suggestHooks({ store, claude: async (p) => ((prompt = p), { hooks: ['Ai lấy cá? 🐟', 'Chờ chút...', 'Mèo trộm chuyên nghiệp'] }) }, { projectId: row.id });
    expect(r.hooks).toHaveLength(3);
    expect(prompt).toContain('Nhìn kìa!');
    expect(prompt).toContain('"Xem nè"');
    expect(prompt).toMatch(/Vietnamese/);
  });
});
