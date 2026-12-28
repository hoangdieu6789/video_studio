import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, type Store } from './store.ts';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-shop-'));
  store = openStore(path.join(dir, 'studio.db'));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const tunnel = { name: 'Cat tunnel', url: 'https://vt.tiktok.com/ZSabc/', priceVnd: 159_000, commissionPct: 12, category: 'pet' as const, notes: '' };

describe('shop.products', () => {
  it('adds, lists newest first, updates and removes products', () => {
    const a = store.shop.products.create(tunnel);
    const b = store.shop.products.create({ ...tunnel, name: 'Laser toy' });
    expect(store.shop.products.list().map((p) => p.name)).toEqual(['Laser toy', 'Cat tunnel']);
    store.shop.products.update(a.id, { commissionPct: 15 });
    expect(store.shop.products.get(a.id)).toMatchObject({ name: 'Cat tunnel', commissionPct: 15, priceVnd: 159_000 });
    store.shop.products.remove(b.id);
    expect(store.shop.products.list()).toHaveLength(1);
  });
});

describe('shop.attach', () => {
  it('links one product to a post, can clear it, and lists shoppable post times', () => {
    const p = store.shop.products.create(tunnel);
    store.shop.attach('post1', p.id, '2027-01-08T10:00:00Z');
    store.shop.attach('post2', p.id, '2027-01-09T10:00:00Z');
    expect(store.shop.productOf('post1')?.id).toBe(p.id);
    store.shop.attach('post2', null);
    expect(store.shop.productOf('post2')).toBeNull();
    expect(store.shop.attachedTimes()).toEqual(['2027-01-08T10:00:00Z']);
  });
});

describe('shop.sales', () => {
  it('records commission in VND, adds it as USD revenue, and sums it per product', () => {
    const p = store.shop.products.create(tunnel);
    store.shop.recordSale({ productId: p.id, units: 10, commissionVnd: 190_800, date: '2027-01-10' }, 26_000);
    store.shop.recordSale({ productId: p.id, units: 2, commissionVnd: 38_160, date: '2027-01-11' }, 26_000);
    expect(store.shop.totals()).toEqual([{ productId: p.id, units: 12, commissionVnd: 228_960 }]);
    const m = store.money.list({});
    expect(m.map((e) => [e.source, e.kind, e.amountUsd])).toEqual([
      ['tiktok_shop', 'revenue', 1.47],
      ['tiktok_shop', 'revenue', 7.34],
    ]);
  });
  it('rejects a bad exchange rate', () => {
    const p = store.shop.products.create(tunnel);
    expect(() => store.shop.recordSale({ productId: p.id, units: 1, commissionVnd: 1000, date: '2027-01-10' }, 0)).toThrow(/rate/);
  });
});

describe('shop.byPost', () => {
  it('sums units and commission per post (sales without a post are left out) in VND and USD', () => {
    const p = store.shop.products.create(tunnel);
    store.shop.recordSale({ productId: p.id, postId: 'post1', units: 3, commissionVnd: 57_240, date: '2027-01-10' }, 26_000);
    store.shop.recordSale({ productId: p.id, postId: 'post1', units: 1, commissionVnd: 19_080, date: '2027-01-11' }, 26_000);
    store.shop.recordSale({ productId: p.id, postId: 'post2', units: 2, commissionVnd: 38_160, date: '2027-01-11' }, 26_000);
    store.shop.recordSale({ productId: p.id, units: 5, commissionVnd: 95_400, date: '2027-01-11' }, 26_000);
    expect(store.shop.byPost(26_000)).toEqual({
      post1: { units: 4, commissionVnd: 76_320, usd: 2.94 },
      post2: { units: 2, commissionVnd: 38_160, usd: 1.47 },
    });
  });
});

describe('shop project product', () => {
  it('remembers the product a project was made to sell, and forgets it when the product is removed', () => {
    const p = store.shop.products.create(tunnel);
    store.shop.setProjectProduct('proj1', p.id);
    expect(store.shop.productOfProject('proj1')?.id).toBe(p.id);
    expect(store.shop.productOfProject('proj2')).toBeNull();
    store.shop.products.remove(p.id);
    expect(store.shop.productOfProject('proj1')).toBeNull();
  });
});
