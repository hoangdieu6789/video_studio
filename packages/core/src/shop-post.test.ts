import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, type Store } from './store.ts';
import { attachProduct, attachProjectProduct } from './shop-post.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-shoppost-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const newPost = (platform: 'tiktok' | 'youtube') =>
  store.posts.create({ renderId: 'r', projectId: 'p', platform, accountId: null, lang: 'vi', title: 'Mèo', description: 'Bố và mèo', hashtags: ['#meo'], privacy: 'public', aiLabel: false, scheduledAt: null });
const tunnel = { name: 'Hầm cho mèo', url: 'https://vt.tiktok.com/ZSabc/', priceVnd: 159_000, commissionPct: 12, category: 'pet' as const, notes: '' };

describe('attachProduct', () => {
  it('links the product and adds the cart line, ad disclosure and #tiktokshop to the post', () => {
    store.audience.record('tiktok', 1200);
    const post = newPost('tiktok');
    const prod = store.shop.products.create(tunnel);
    const r = attachProduct(store, post.id, prod.id, Date.now());
    expect(r).toEqual({ ok: true });
    const p = store.posts.get(post.id)!;
    expect(p.description).toContain('🛒 Hầm cho mèo: bấm giỏ hàng dưới video.');
    expect(p.hashtags).toEqual(['#meo', '#tiktokshop']);
    expect(store.shop.productOf(post.id)?.id).toBe(prod.id);
  });

  it('only for TikTok posts, and not over the weekly limit or without cart access', () => {
    const prod = store.shop.products.create(tunnel);
    expect(attachProduct(store, newPost('youtube').id, prod.id, Date.now())).toEqual({ ok: false, reason: 'notTiktok' });
    store.audience.record('tiktok', 150);
    expect(attachProduct(store, newPost('tiktok').id, prod.id, Date.now())).toEqual({ ok: false, reason: 'noAccess' });
    store.audience.record('tiktok', 300);
    for (let i = 0; i < 7; i++) expect(attachProduct(store, newPost('tiktok').id, prod.id, Date.now()).ok).toBe(true);
    expect(attachProduct(store, newPost('tiktok').id, prod.id, Date.now())).toEqual({ ok: false, reason: 'weeklyLimit' });
  });

  it('allows it when the follower count was never entered (the user knows), and clears with null', () => {
    const prod = store.shop.products.create(tunnel);
    const post = newPost('tiktok');
    expect(attachProduct(store, post.id, prod.id, Date.now()).ok).toBe(true);
    expect(attachProduct(store, post.id, null, Date.now())).toEqual({ ok: true });
    expect(store.shop.productOf(post.id)).toBeNull();
  });
});

describe('attachProjectProduct', () => {
  it('puts the project product on a new TikTok post; does nothing for YouTube or projects without one', () => {
    store.audience.record('tiktok', 1200);
    const prod = store.shop.products.create(tunnel);
    store.shop.setProjectProduct('p', prod.id);
    const tt = newPost('tiktok');
    expect(attachProjectProduct(store, tt.id, Date.now())).toEqual({ ok: true });
    expect(store.shop.productOf(tt.id)?.id).toBe(prod.id);
    expect(store.posts.get(tt.id)!.description).toContain('Hầm cho mèo');
    expect(attachProjectProduct(store, newPost('youtube').id, Date.now())).toBeNull();
    store.shop.setProjectProduct('p', null);
    expect(attachProjectProduct(store, newPost('tiktok').id, Date.now())).toBeNull();
  });
});
