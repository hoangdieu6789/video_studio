import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, type Store } from '@vs/core';
import { createProject, PRODUCT_CTA_TRACK } from '@vs/timeline';
import { sellVideo } from './handlers/sell.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-sell-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const tunnel = { name: 'Hầm chui cho mèo', url: 'https://vt.tiktok.com/ZSabc/', priceVnd: 159_000, commissionPct: 12, category: 'pet' as const, notes: 'Mèo rất thích' };

describe('sellVideo', () => {
  it('makes a video about the product, adds the cart line, links the product and queues the export', async () => {
    const product = store.shop.products.create(tunnel);
    let idea = '';
    const r = await sellVideo(
      {
        store,
        makeVideo: async (req) => {
          idea = req.idea;
          const row = store.projects.create('Mèo và hầm', (id) => createProject({ id, name: 'Mèo và hầm', assets: [{ id: 'v', kind: 'video', durationMs: 20_000 }] }));
          return { projectId: row.id, title: row.name };
        },
      },
      { productId: product.id, lang: 'vi', seconds: 20, voiceId: 'vieneu:x', style: 'funny', autoExport: true },
    );
    expect(idea).toContain('Hầm chui cho mèo');
    const t = store.projects.get(r.projectId)!.timeline;
    expect(t.tracks.find((x) => x.id === PRODUCT_CTA_TRACK)?.items[0]).toMatchObject({ text: '🛒 Link ở giỏ hàng' });
    expect(store.shop.productOfProject(r.projectId)?.id).toBe(product.id);
    expect(store.jobs.list({ limit: 5 }).map((j) => [j.type, j.payload])).toContainEqual(['render', { projectId: r.projectId }]);
    expect(r).toMatchObject({ title: 'Mèo và hầm', exportJobId: expect.any(String) });
  });

  it('does not export when auto export is off, and fails clearly for an unknown product', async () => {
    const product = store.shop.products.create(tunnel);
    const make = async () => ({ projectId: store.projects.create('x', (id) => createProject({ id, name: 'x', assets: [{ id: 'v', kind: 'video', durationMs: 9000 }] })).id, title: 'x' });
    const r = await sellVideo({ store, makeVideo: make }, { productId: product.id, lang: 'en', seconds: 20, voiceId: 'kokoro:a', style: 'funny', autoExport: false });
    expect(r.exportJobId).toBeNull();
    expect(store.jobs.list({ limit: 5 }).some((j) => j.type === "render")).toBe(false);
    await expect(sellVideo({ store, makeVideo: make }, { productId: 'nope', lang: 'en', seconds: 20, voiceId: 'k', style: 'funny', autoExport: false })).rejects.toThrow(/product/);
  });
});
