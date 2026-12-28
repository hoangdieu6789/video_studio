import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProject, setHook } from '@vs/timeline';
import { openStore, type Store } from './store.ts';
import { channelLessons } from './learn.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-learn-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function publish(title: string, style: 'funny' | 'clean', seconds: number, hook: string) {
  const proj = store.projects.create(title, (id) => {
    const p = setHook(createProject({ id, name: title, assets: [{ id: 'v', kind: 'video', durationMs: seconds * 1000 }] }), hook);
    return { ...p, style };
  });
  const post = store.posts.create({ renderId: 'r', projectId: proj.id, platform: 'youtube', accountId: null, lang: 'en', title, description: '', hashtags: [], privacy: 'public', aiLabel: false, scheduledAt: null });
  store.posts.update(post.id, { status: 'published', remoteId: `yt-${title}` });
  return post.id;
}

describe('retention store', () => {
  it('merges API numbers and the hand-typed swipe % for a post', () => {
    store.retention.set('p1', { avgViewPct: 80, avgViewSeconds: 12, subsGained: 3, shares: 1, curve: [[0, 1], [1, 0.5]] });
    store.retention.set('p1', { swipePct: 71 });
    expect(store.retention.get('p1')).toMatchObject({ avgViewPct: 80, swipePct: 71, curve: [[0, 1], [1, 0.5]] });
    expect(store.retention.get('nope')).toBeNull();
    expect(Object.keys(store.retention.all())).toEqual(['p1']);
  });
});

describe('channelLessons', () => {
  it('builds lessons from published videos that have retention numbers', () => {
    const a = publish('Cat steals fish', 'funny', 14, 'He did NOT see this coming');
    const b = publish('Cat vs dad', 'funny', 16, 'Wait for it');
    const c = publish('Morning', 'clean', 35, 'Our morning');
    publish('No data yet', 'clean', 30, 'x');
    store.retention.set(a, { avgViewPct: 95 });
    store.retention.set(b, { avgViewPct: 88 });
    store.retention.set(c, { avgViewPct: 45 });
    const out = channelLessons(store).join('\n');
    expect(out).toMatch(/funny/);
    expect(out).toContain('He did NOT see this coming');
    expect(out).not.toContain('No data yet');
  });
  it('is empty with too little data', () => {
    expect(channelLessons(store)).toEqual([]);
  });
});
