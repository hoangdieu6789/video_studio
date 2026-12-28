import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { MoneyEntry } from './publishing.ts';
import type { Product, ProductInput } from './shop.ts';

/** TikTok Shop tables. Migration is listed in store.ts. */
export const SHOP_MIGRATION = `
  CREATE TABLE products (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL, price_vnd INTEGER NOT NULL, commission_pct REAL NOT NULL,
    category TEXT NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL, seq INTEGER NOT NULL);
  CREATE TABLE post_products (post_id TEXT PRIMARY KEY, product_id TEXT NOT NULL, attached_at TEXT NOT NULL);
  CREATE TABLE shop_sales (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL, post_id TEXT, units INTEGER NOT NULL, commission_vnd INTEGER NOT NULL,
    date TEXT NOT NULL, created_at TEXT NOT NULL);
`;

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();

const toProduct = (r: Row): Product => ({
  id: r.id as string,
  name: r.name as string,
  url: r.url as string,
  priceVnd: r.price_vnd as number,
  commissionPct: r.commission_pct as number,
  category: r.category as Product['category'],
  notes: r.notes as string,
  createdAt: r.created_at as string,
});

export function shopRepo(db: DatabaseSync, money: { add(e: Omit<MoneyEntry, 'id'>): MoneyEntry }) {
  const products = {
    create(p: ProductInput): Product {
      const id = randomUUID();
      const seq = ((db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM products').get() as Row).n as number) ?? 1;
      db.prepare('INSERT INTO products (id, name, url, price_vnd, commission_pct, category, notes, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        id,
        p.name,
        p.url,
        p.priceVnd,
        p.commissionPct,
        p.category,
        p.notes,
        now(),
        seq,
      );
      return products.get(id)!;
    },
    get(id: string): Product | null {
      const r = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Row | undefined;
      return r ? toProduct(r) : null;
    },
    list(): Product[] {
      return (db.prepare('SELECT * FROM products ORDER BY seq DESC').all() as Row[]).map(toProduct);
    },
    update(id: string, patch: Partial<ProductInput>): void {
      const cur = products.get(id);
      if (!cur) return;
      const p = { ...cur, ...patch };
      db.prepare('UPDATE products SET name = ?, url = ?, price_vnd = ?, commission_pct = ?, category = ?, notes = ? WHERE id = ?').run(p.name, p.url, p.priceVnd, p.commissionPct, p.category, p.notes, id);
    },
    remove(id: string): void {
      db.prepare('DELETE FROM products WHERE id = ?').run(id);
      db.prepare('DELETE FROM post_products WHERE product_id = ?').run(id);
      db.prepare('DELETE FROM project_products WHERE product_id = ?').run(id);
    },
  };

  return {
    products,
    /** The product a project was made to sell (null clears it). */
    setProjectProduct(projectId: string, productId: string | null): void {
      if (!productId) db.prepare('DELETE FROM project_products WHERE project_id = ?').run(projectId);
      else db.prepare('INSERT INTO project_products (project_id, product_id) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET product_id = excluded.product_id').run(projectId, productId);
    },
    productOfProject(projectId: string): Product | null {
      const r = db.prepare('SELECT p.* FROM project_products pp JOIN products p ON p.id = pp.product_id WHERE pp.project_id = ?').get(projectId) as Row | undefined;
      return r ? toProduct(r) : null;
    },
    /** Link a product to a post (null clears it). One product per post. */
    attach(postId: string, productId: string | null, at = now()): void {
      if (!productId) db.prepare('DELETE FROM post_products WHERE post_id = ?').run(postId);
      else db.prepare('INSERT INTO post_products (post_id, product_id, attached_at) VALUES (?, ?, ?) ON CONFLICT(post_id) DO UPDATE SET product_id = excluded.product_id').run(postId, productId, at);
    },
    productOf(postId: string): Product | null {
      const r = db.prepare('SELECT p.* FROM post_products pp JOIN products p ON p.id = pp.product_id WHERE pp.post_id = ?').get(postId) as Row | undefined;
      return r ? toProduct(r) : null;
    },
    /** When each shoppable post was set up (for the weekly limit). */
    attachedTimes(): string[] {
      return (db.prepare('SELECT attached_at FROM post_products ORDER BY attached_at').all() as Row[]).map((r) => r.attached_at as string);
    },
    /** Commission paid by TikTok Shop, typed in from the app. Also counted as revenue (USD). */
    recordSale(s: { productId: string; postId?: string | null; units: number; commissionVnd: number; date: string }, usdVnd: number): void {
      if (!(usdVnd > 0)) throw new Error('set a valid USD to VND rate');
      db.prepare('INSERT INTO shop_sales (id, product_id, post_id, units, commission_vnd, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        randomUUID(),
        s.productId,
        s.postId ?? null,
        Math.max(0, Math.round(s.units)),
        Math.max(0, Math.round(s.commissionVnd)),
        s.date,
        now(),
      );
      const name = products.get(s.productId)?.name ?? s.productId;
      money.add({ kind: 'revenue', source: 'tiktok_shop', amountUsd: Math.round((s.commissionVnd / usdVnd) * 100) / 100, date: s.date, note: `${name} × ${s.units}` });
    },
    /** Units and commission per post (sales typed in for a video). */
    byPost(usdVnd: number): Record<string, { units: number; commissionVnd: number; usd: number }> {
      const rows = db.prepare('SELECT post_id, SUM(units) u, SUM(commission_vnd) c FROM shop_sales WHERE post_id IS NOT NULL GROUP BY post_id').all() as Row[];
      return Object.fromEntries(
        rows.map((r) => [r.post_id as string, { units: r.u as number, commissionVnd: r.c as number, usd: Math.round(((r.c as number) / usdVnd) * 100) / 100 }]),
      );
    },
    totals(): { productId: string; units: number; commissionVnd: number }[] {
      return (db.prepare('SELECT product_id, SUM(units) u, SUM(commission_vnd) c FROM shop_sales GROUP BY product_id ORDER BY c DESC').all() as Row[]).map((r) => ({
        productId: r.product_id as string,
        units: r.u as number,
        commissionVnd: r.c as number,
      }));
    },
  };
}
