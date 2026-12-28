'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { Product, ShopLevel } from '@vs/core';
import { useLocale, useT } from '@/lib/i18n/client';
import { ProgressBar } from './ui';
import { SellButton, SellPanel } from './SellPanel';

type Access = { level: ShopLevel; weeklyVideos: number | null; next: number | null; followers: number | null; left: number | null };
type Item = Product & { units: number; earnedVnd: number };

const CATEGORIES = ['pet', 'kids', 'home', 'food', 'other'] as const;
const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';

/** Products from TikTok Shop, cart access, and commission typed in from the TikTok app. */
export function ShopClient({ access, products, usdVnd, lang }: { access: Access; products: Item[]; usdVnd: number; lang: 'vi' | 'en' }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const vnd = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
  const [error, setError] = useState<string | null>(null);
  const [sale, setSale] = useState<Record<string, string>>({});

  async function addProduct(formEl: HTMLFormElement) {
    setError(null);
    const form = new FormData(formEl);
    const res = await fetch('/api/shop/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.get('name'),
        url: form.get('url'),
        priceVnd: Number(form.get('price')),
        commissionPct: Number(form.get('pct')),
        category: form.get('category'),
      }),
    });
    if (!res.ok) return setError(((await res.json()) as { error: string }).error);
    // Clear only after a success, so a typo does not wipe what was typed.
    formEl.reset();
    router.refresh();
  }

  async function recordSale(productId: string) {
    const units = Number(sale[productId] ?? 0);
    if (!units) return;
    await fetch('/api/shop/sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId, units }) });
    setSale((s) => ({ ...s, [productId]: '' }));
    router.refresh();
  }

  const total = products.reduce((n, p) => n + p.earnedVnd, 0);
  return (
    <div className="space-y-6">
      <SellPanel defaultLang={lang} />
      <section className="panel space-y-3 p-5" aria-labelledby="shop-access">
        <h2 id="shop-access" className="flex items-center gap-2 font-semibold">
          <ShoppingBag size={16} aria-hidden /> {t(`shop.level.${access.level}`)}
        </h2>
        <p className="text-sm text-muted">{t(`shop.level.${access.level}.hint`)}</p>
        {access.followers !== null && access.next ? (
          <div>
            <div className="mb-1.5 flex justify-between text-sm">
              <span>{t('shop.toNext', { n: access.next.toLocaleString(locale) })}</span>
              <span className="tabular-nums text-muted">
                {access.followers.toLocaleString(locale)} / {access.next.toLocaleString(locale)}
              </span>
            </div>
            <ProgressBar value={access.followers / access.next} label={t('shop.toNext', { n: access.next })} />
          </div>
        ) : null}
        {access.left !== null && access.level === 'cap' ? <p className="text-sm">{t('shop.left', { n: access.left, max: access.weeklyVideos ?? 0 })}</p> : null}
        <p className="text-xs text-warn">{t('shop.rules')}</p>
      </section>

      <section className="panel p-5" aria-labelledby="shop-add">
        <h2 id="shop-add" className="mb-3 font-semibold">
          {t('shop.add')}
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addProduct(e.currentTarget);
          }}
          className="grid gap-3 sm:grid-cols-6"
        >
          <label className="text-sm sm:col-span-2">
            {t('shop.name')}
            <input name="name" required maxLength={120} className={field} />
          </label>
          <label className="text-sm sm:col-span-2">
            {t('shop.url')}
            <input name="url" type="url" required placeholder="https://vt.tiktok.com/…" className={field} />
          </label>
          <label className="text-sm">
            {t('shop.price')}
            <input name="price" type="number" min={0} step={1000} required className={field} />
          </label>
          <label className="text-sm">
            {t('shop.pct')}
            <input name="pct" type="number" min={0} max={80} step={0.5} required className={field} />
          </label>
          <label className="text-sm sm:col-span-2">
            {t('shop.category')}
            <select name="category" defaultValue="pet" className={field}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`shop.cat.${c}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end sm:col-span-4">
            <button type="submit" className="btn-primary">
              <Plus size={16} aria-hidden /> {t('shop.addBtn')}
            </button>
          </div>
        </form>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {t('common.error', { msg: error })}
          </p>
        ) : null}
      </section>

      <section className="panel p-5" aria-labelledby="shop-list">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 id="shop-list" className="font-semibold">
            {t('shop.products')}
          </h2>
          <span className="text-sm tabular-nums text-muted">{t('shop.total', { vnd: vnd(total), usd: (total / usdVnd).toFixed(2) })}</span>
        </div>
        {products.length === 0 ? (
          <p className="text-sm text-muted">{t('shop.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="truncate">{p.name}</span>
                    <a href={p.url} target="_blank" rel="noreferrer" className="text-muted hover:text-fg" aria-label={t('shop.open')}>
                      <ExternalLink size={14} aria-hidden />
                    </a>
                  </div>
                  <div className="text-xs text-muted">
                    {vnd(p.priceVnd)} · {p.commissionPct}% · {t('shop.perSale', { vnd: vnd(Math.round((p.priceVnd * p.commissionPct) / 100)) })} · {t(`shop.cat.${p.category}`)}
                  </div>
                </div>
                <div className="text-right text-sm tabular-nums">
                  <div>{vnd(p.earnedVnd)}</div>
                  <div className="text-xs text-muted">{t('shop.sold', { n: p.units })}</div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <span className="sr-only">{t('shop.units')}</span>
                  <input
                    type="number"
                    min={1}
                    value={sale[p.id] ?? ''}
                    onChange={(e) => setSale((s) => ({ ...s, [p.id]: e.target.value }))}
                    placeholder={t('shop.units')}
                    className="w-24 rounded-lg border border-line bg-card px-2 py-1.5 text-sm outline-none focus:border-primary"
                  />
                </label>
                <SellButton productId={p.id} defaultLang={lang} />
                <button type="button" className="btn-ghost min-h-9 px-3 text-xs" disabled={!Number(sale[p.id])} onClick={() => void recordSale(p.id)}>
                  {t('shop.record')}
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded p-2 text-muted hover:text-danger"
                  aria-label={t('common.delete')}
                  onClick={async () => {
                    await fetch(`/api/shop/products/${p.id}`, { method: 'DELETE' });
                    router.refresh();
                  }}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">{t('shop.recordHint')}</p>
      </section>
    </div>
  );
}
