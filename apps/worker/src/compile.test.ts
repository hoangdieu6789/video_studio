import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClaudeLoginError, dataPaths, openStore, type Store } from '@vs/core';
import { createProject, projectDurationFrames, setHook } from '@vs/timeline';
import { makeCompilation } from './handlers/compile.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-compile-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function short(name: string, seconds: number) {
  return store.projects.create(name, (id) => {
    const p = createProject({ id, name, assets: [{ id: `a-${name}`, kind: 'video', durationMs: seconds * 1000 }] });
    p.tracks.find((t) => t.kind === 'video')!.items[0]!.durationFrames = seconds * 30;
    p.captions = { lang: 'en', styleId: 'pop', maxWordsPerPage: 3, y: 70, words: [{ text: name, startMs: 0, endMs: 400 }] };
    return setHook(p, `Hook ${name}`);
  });
}

describe('makeCompilation', () => {
  it('lets Claude order the videos and name the chapters, then saves a compilation project', async () => {
    const a = short('Fish', 20);
    const b = short('Nap', 30);
    const c = short('Jump', 15);
    let prompt = '';
    const r = await makeCompilation(
      { store, claude: async (p) => ((prompt = p), { title: 'Best of the cat', hook: 'Wait for the end', order: [2, 0, 1], chapters: ['The jump', 'The fish', 'The nap'] }) },
      { projectIds: [a.id, b.id, c.id], lang: 'en' },
    );
    expect(prompt).toContain('"Fish" (20 s)');
    const row = store.projects.get(r.projectId)!;
    expect(row.name).toBe('Best of the cat');
    expect(row.timeline.kind).toBe('compilation');
    expect(row.timeline.chapters.map((c) => c.title)).toEqual(['The jump', 'The fish', 'The nap']);
    expect(projectDurationFrames(row.timeline)).toBe(65 * 30);
    expect(r).toMatchObject({ planned: 'claude', minutes: 1.1 });
  });

  it('keeps the chosen order and names when Claude is logged out or returns a bad order', async () => {
    const a = short('Fish', 20);
    const b = short('Nap', 30);
    const r1 = await makeCompilation({ store, claude: async () => { throw new ClaudeLoginError(); } }, { projectIds: [a.id, b.id], lang: 'en' });
    expect(store.projects.get(r1.projectId)!.timeline.chapters.map((c) => c.title)).toEqual(['Fish', 'Nap']);
    expect(r1.planned).toBe('local');
    const r2 = await makeCompilation({ store, claude: async () => ({ title: 'x', hook: '', order: [0, 0], chapters: ['a', 'b'] }) }, { projectIds: [a.id, b.id], lang: 'en' });
    expect(store.projects.get(r2.projectId)!.timeline.chapters.map((c) => c.title)).toEqual(['Fish', 'Nap']);
  });

  it('needs at least 2 videos', async () => {
    const a = short('Fish', 20);
    await expect(makeCompilation({ store, claude: async () => ({}) }, { projectIds: [a.id], lang: 'en' })).rejects.toThrow(/2/);
  });

  it('adds narration in the chosen voice: intro + first line at the start, one line per chapter', async () => {
    const a = short('Fish', 20);
    const b = short('Nap', 30);
    const spoken: string[] = [];
    const paths = dataPaths(dir);
    const voice = {
      paths,
      ffmpeg: async (args: string[]) => fs.writeFileSync(args.at(-1)!, 'wav'),
      durationMs: async () => 3000,
      transcribe: async () => [{ text: 'hi', startMs: 0, endMs: 300 }],
      engines: {
        kokoro: async (text: string, _v: unknown, out: string) => {
          spoken.push(text);
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, 'wav');
        },
        vieneu: async () => {},
      },
    };
    const r = await makeCompilation(
      { store, ...voice, claude: async () => ({ title: 'Best of', hook: 'Wait', order: [0, 1], chapters: ['Fish', 'Nap'], intro: 'Hi, I am David.', lines: ['First, the fish.', 'Then he naps.'] }) },
      { projectIds: [a.id, b.id], lang: 'en', voiceId: 'kokoro:af_heart' },
    );
    expect(spoken).toEqual(['Hi, I am David. First, the fish.', 'Then he naps.']);
    const t = store.projects.get(r.projectId)!.timeline;
    expect(t.tracks.find((x) => x.id === 'narration')!.items.map((i) => i.startFrame)).toEqual([0, 600]);
    expect(t.disclosure.aiVoice).toBe(true);
    expect(r.narrated).toBe(2);
  });
});
