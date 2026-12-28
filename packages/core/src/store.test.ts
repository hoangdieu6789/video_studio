import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, type Store } from './store.ts';
import { createProject } from '@vs/timeline';

let dir: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-store-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('assets', () => {
  it('creates, updates and lists assets (newest first)', () => {
    const a = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/x/a.mov' });
    const b = store.assets.create({ name: 'b.jpg', kind: 'image', originalPath: '/x/b.jpg' });
    expect(a.status).toBe('importing');
    store.assets.update(a.id, { status: 'ready', durationMs: 2000, width: 1080, height: 1920, proxyPath: '/p.mp4' });
    expect(store.assets.get(a.id)).toMatchObject({ status: 'ready', durationMs: 2000, proxyPath: '/p.mp4' });
    expect(store.assets.list().map((x) => x.id)).toEqual([b.id, a.id]);
  });
  it('returns null for an unknown asset', () => {
    expect(store.assets.get('nope')).toBeNull();
  });
});

describe('projects', () => {
  it('saves versions so changes can be undone later', () => {
    const p = store.projects.create('My video', (id) => createProject({ id, name: 'My video', assets: [] }));
    expect(store.projects.get(p.id)?.timeline.name).toBe('My video');
    const changed = { ...p.timeline, name: 'Renamed' };
    store.projects.save(p.id, changed, 'rename');
    expect(store.projects.get(p.id)?.timeline.name).toBe('Renamed');
    expect(store.projects.get(p.id)?.name).toBe('Renamed');
    const versions = store.projects.versions(p.id);
    expect(versions.map((v) => v.note)).toEqual(['rename', 'created']);
  });
  it('rejects an invalid timeline', () => {
    const p = store.projects.create('x', (id) => createProject({ id, name: 'x', assets: [] }));
    expect(() => store.projects.save(p.id, { ...p.timeline, fps: -1 } as any, 'bad')).toThrow();
  });
});

describe('jobs', () => {
  it('claims queued jobs per lane in order, once', () => {
    const j1 = store.jobs.enqueue('ingest', { assetId: 'a' });
    store.jobs.enqueue('render', { projectId: 'p' });
    const j3 = store.jobs.enqueue('ingest', { assetId: 'b' });
    expect(store.jobs.claimNext(['ingest'])?.id).toBe(j1.id);
    expect(store.jobs.claimNext(['ingest'])?.id).toBe(j3.id);
    expect(store.jobs.claimNext(['ingest'])).toBeNull();
    expect(store.jobs.get(j1.id)?.status).toBe('running');
  });

  it('records progress, results and failures', () => {
    const j = store.jobs.enqueue('render', { projectId: 'p' });
    store.jobs.claimNext(['render']);
    store.jobs.progress(j.id, 0.5);
    expect(store.jobs.get(j.id)?.progress).toBe(0.5);
    store.jobs.finish(j.id, { path: '/out.mp4' });
    expect(store.jobs.get(j.id)).toMatchObject({ status: 'done', progress: 1, result: { path: '/out.mp4' } });
    const k = store.jobs.enqueue('render', {});
    store.jobs.claimNext(['render']);
    store.jobs.fail(k.id, 'boom');
    expect(store.jobs.get(k.id)).toMatchObject({ status: 'failed', error: 'boom' });
  });

  it('puts jobs left running by a crash back in the queue', () => {
    const j = store.jobs.enqueue('ingest', {});
    store.jobs.claimNext(['ingest']);
    expect(store.jobs.requeueRunning()).toBe(1);
    expect(store.jobs.get(j.id)?.status).toBe('queued');
  });

  it('lists recent jobs and finds jobs by a payload key', () => {
    store.jobs.enqueue('render', { projectId: 'p1' });
    store.jobs.enqueue('render', { projectId: 'p2' });
    expect(store.jobs.list({ limit: 10 }).length).toBe(2);
    expect(store.jobs.list({ type: 'render', payloadKey: ['projectId', 'p2'] }).length).toBe(1);
  });
});

describe('renders', () => {
  it('stores finished renders per project', () => {
    store.renders.add({ projectId: 'p', path: '/r.mp4', durationMs: 3000, sizeBytes: 10, style: 'funny' });
    expect(store.renders.list('p')[0]).toMatchObject({ path: '/r.mp4', style: 'funny' });
  });
});

describe('transcripts', () => {
  it('saves one transcript per asset and replaces it on re-run', () => {
    store.transcripts.save({ assetId: 'a', lang: 'vi', model: 'turbo', words: [{ text: 'Bố', startMs: 0, endMs: 200 }] });
    store.transcripts.save({ assetId: 'a', lang: 'vi', model: 'turbo', words: [{ text: 'Bố ơi', startMs: 0, endMs: 400 }] });
    expect(store.transcripts.get('a')).toMatchObject({ lang: 'vi', model: 'turbo', words: [{ text: 'Bố ơi' }] });
    expect(store.transcripts.get('nope')).toBeNull();
  });

  it('returns transcripts for many assets at once', () => {
    store.transcripts.save({ assetId: 'a', lang: 'en', model: 'm', words: [] });
    store.transcripts.save({ assetId: 'b', lang: 'vi', model: 'm', words: [] });
    expect(Object.keys(store.transcripts.many(['a', 'b', 'c'])).sort()).toEqual(['a', 'b']);
  });
});

describe('transcripts.remove', () => {
  it('deletes the transcript of an asset', () => {
    store.transcripts.save({ assetId: 'a', lang: 'vi', model: 'm', words: [] });
    store.transcripts.remove('a');
    expect(store.transcripts.get('a')).toBeNull();
  });
});

describe('variants', () => {
  it('links variant projects to their parent and lists them', () => {
    const parent = store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [] }));
    const v1 = store.projects.create('Dad · funny', (id) => createProject({ id, name: 'Dad · funny', assets: [] }), { variantOf: parent.id });
    store.projects.create('Other', (id) => createProject({ id, name: 'Other', assets: [] }));
    expect(store.projects.get(v1.id)?.variantOf).toBe(parent.id);
    expect(store.projects.variants(parent.id).map((p) => p.id)).toEqual([v1.id]);
    expect(store.projects.get(parent.id)?.variantOf).toBeNull();
  });

  it('keeps one project of a family and archives the others (never deletes), and can bring one back', () => {
    const parent = store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [] }));
    const v1 = store.projects.create('Dad · funny', (id) => createProject({ id, name: 'Dad · funny', assets: [] }), { variantOf: parent.id });
    const v2 = store.projects.create('Dad · story', (id) => createProject({ id, name: 'Dad · story', assets: [] }), { variantOf: parent.id });
    const other = store.projects.create('Other', (id) => createProject({ id, name: 'Other', assets: [] }));
    expect(store.projects.keepOnly(v1.id)).toBe(2);
    const byId = new Map(store.projects.list().map((p) => [p.id, p.archived]));
    expect([byId.get(parent.id), byId.get(v1.id), byId.get(v2.id), byId.get(other.id)]).toEqual([true, false, true, false]);
    expect(store.projects.get(parent.id)).not.toBeNull();
    store.projects.setArchived(parent.id, false);
    expect(store.projects.list().find((p) => p.id === parent.id)?.archived).toBe(false);
  });
});

describe('chat', () => {
  it('stores messages per project in order', () => {
    store.chat.add('p', 'user', 'make captions bigger');
    store.chat.add('p', 'assistant', 'Done: captions are larger now.');
    store.chat.add('q', 'user', 'other');
    expect(store.chat.list('p').map((m) => [m.role, m.text])).toEqual([
      ['user', 'make captions bigger'],
      ['assistant', 'Done: captions are larger now.'],
    ]);
  });
});

describe('assets.create with a path from the id', () => {
  it('lets the caller build the file path from the new id', () => {
    const a = store.assets.create({ name: 'voice', kind: 'audio', originalPath: (id) => `/data/voice/${id}.wav` });
    expect(a.originalPath).toBe(`/data/voice/${a.id}.wav`);
  });
});

describe('asset origin', () => {
  it('marks files the app made (voice-overs) so the library can hide them', () => {
    const imported = store.assets.create({ name: 'a.mov', kind: 'video', originalPath: '/a.mov' });
    const voice = store.assets.create({ name: 'v', kind: 'audio', originalPath: '/v.wav', origin: 'voice' });
    expect(imported.origin).toBe('import');
    expect(store.assets.get(voice.id)?.origin).toBe('voice');
  });
});

describe('custom voices', () => {
  it('creates a cloned voice as processing, then marks it ready with a preview', () => {
    const v = store.voices.create({ name: 'Giọng của tôi', gender: 'male', refPath: (id) => `/data/voice/refs/${id}.webm` });
    expect(v).toMatchObject({ name: 'Giọng của tôi', gender: 'male', status: 'processing', previewPath: null });
    expect(v.refPath).toBe(`/data/voice/refs/${v.id}.webm`);
    store.voices.update(v.id, { status: 'ready', refPath: '/data/voice/refs/x.wav', previewPath: '/p.wav', error: null });
    expect(store.voices.get(v.id)).toMatchObject({ status: 'ready', refPath: '/data/voice/refs/x.wav', previewPath: '/p.wav' });
    expect(store.voices.list().map((x) => x.id)).toEqual([v.id]);
    store.voices.remove(v.id);
    expect(store.voices.get(v.id)).toBeNull();
  });
});

describe('audience (hand-entered follower counts)', () => {
  it('keeps one count per platform per day and gives the latest plus the daily pace', () => {
    expect(store.audience.latest('tiktok')).toBeNull();
    store.audience.record('tiktok', 100, '2027-01-01');
    store.audience.record('tiktok', 120, '2027-01-01');
    store.audience.record('tiktok', 400, '2027-01-11');
    expect(store.audience.latest('tiktok')).toEqual({ followers: 400, day: '2027-01-11', perDay: 28 });
  });
});

describe('workTime (active editing seconds)', () => {
  it('adds seconds per project per day and sums them since a day', () => {
    store.workTime.add('p1', 30, '2027-01-01');
    store.workTime.add('p1', 30, '2027-01-01');
    store.workTime.add('p1', 60, '2027-01-05');
    store.workTime.add('p2', 90, '2027-01-05');
    expect(store.workTime.byProject()).toEqual({ p1: 120, p2: 90 });
    expect(store.workTime.byProject('2027-01-03')).toEqual({ p1: 60, p2: 90 });
  });
  it('ignores bad values (a tick is at most 5 minutes)', () => {
    store.workTime.add('p1', -5, '2027-01-01');
    store.workTime.add('p1', 10_000, '2027-01-01');
    expect(store.workTime.byProject()).toEqual({});
  });
});

describe('moments', () => {
  it('replaces the moments of a clip on rescan, lists best first, and marks used ones', () => {
    store.moments.replaceForAsset('a1', [
      { startMs: 0, endMs: 4000, score: 40, reasons: ['laugh'], label: 'funny', title: 'Laugh', hookScore: 6, thumbPath: '/t/1.jpg' },
      { startMs: 9000, endMs: 15000, score: 90, reasons: ['loud', 'motion'], label: 'action', title: 'Jump', hookScore: 8, thumbPath: '/t/2.jpg' },
    ]);
    store.moments.replaceForAsset('a2', [{ startMs: 0, endMs: 3000, score: 10, reasons: [], label: 'moment', title: 'x', hookScore: 2, thumbPath: null }]);
    const all = store.moments.list();
    expect(all.map((m) => m.title)).toEqual(['Jump', 'Laugh', 'x']);
    expect(store.moments.scannedAssets()).toEqual(new Set(['a1', 'a2']));
    store.moments.markUsed(all[0]!.id, 'proj1');
    expect(store.moments.get(all[0]!.id)?.projectId).toBe('proj1');
    expect(store.moments.list({ unused: true }).map((m) => m.title)).toEqual(['Laugh', 'x']);
    // a rescan keeps used moments
    store.moments.replaceForAsset('a1', []);
    expect(store.moments.list().map((m) => m.title)).toEqual(['Jump', 'x']);
  });
  it('remembers a clip with no moments as scanned', () => {
    store.moments.replaceForAsset('a3', []);
    expect(store.moments.scannedAssets().has('a3')).toBe(true);
  });
});
