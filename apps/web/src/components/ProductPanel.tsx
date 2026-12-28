'use client';

import { useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { addProductCta, PRODUCT_CTA_TRACK, removeProductCta, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';

const CTA = { vi: '🛒 Link ở giỏ hàng', en: '🛒 Link in the cart below' } as const;

/** The product this video sells (put on its TikTok posts) and the cart line at the end. */
export function ProductPanel({
  project,
  products,
  initialProductId,
  onChange,
}: {
  project: Project;
  products: { id: string; name: string }[];
  initialProductId: string | null;
  onChange: (next: Project, why: string) => void;
}) {
  const t = useT();
  const [productId, setProductId] = useState(initialProductId);
  const hasCta = project.tracks.some((tr) => tr.id === PRODUCT_CTA_TRACK);
  if (!products.length) return null;

  async function pick(id: string | null) {
    setProductId(id);
    await fetch(`/api/projects/${project.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'product', productId: id }) });
    // No product: the cart line makes no sense either.
    if (!id && hasCta) onChange(removeProductCta(project), t('product.ctaOff'));
  }

  return (
    <section aria-labelledby="prod-h">
      <h2 id="prod-h" className="label mb-3 flex items-center gap-2">
        <ShoppingBag size={14} aria-hidden /> {t('product.title')}
      </h2>
      <select value={productId ?? ''} onChange={(e) => void pick(e.target.value || null)} className="block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary" aria-label={t('product.title')}>
        <option value="">{t('shop.none')}</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {productId ? (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hasCta}
            onChange={(e) =>
              onChange(e.target.checked ? addProductCta(project, CTA[project.captions?.lang ?? 'vi']) : removeProductCta(project), e.target.checked ? t('product.ctaOn') : t('product.ctaOff'))
            }
          />{' '}
          {t('product.cta')}
        </label>
      ) : null}
      <p className="mt-1 text-xs text-muted">{t('product.hint')}</p>
    </section>
  );
}
