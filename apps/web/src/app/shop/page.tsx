import { shopAccess, shoppableLeft } from '@vs/core';
import { Page, PageHeader } from '@/components/ui';
import { ShopClient } from '@/components/ShopClient';
import { config, getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'TikTok Shop' };

const requestTime = () => Date.now();

export default async function ShopPage() {
  const { t, locale } = await getT();
  const s = store();
  const followers = s.audience.latest('tiktok')?.followers ?? null;
  const access = shopAccess(followers);
  const totals = new Map(s.shop.totals().map((x) => [x.productId, x]));
  const products = s.shop.products.list().map((p) => ({ ...p, units: totals.get(p.id)?.units ?? 0, earnedVnd: totals.get(p.id)?.commissionVnd ?? 0 }));
  return (
    <Page>
      <PageHeader title={t('shop.title')} subtitle={t('shop.subtitle')} />
      <ShopClient
        access={{ ...access, followers, left: shoppableLeft(access, s.shop.attachedTimes(), requestTime()) }}
        products={products}
        usdVnd={config.usdVnd}
        lang={locale === 'vi' ? 'vi' : 'en'}
      />
    </Page>
  );
}
