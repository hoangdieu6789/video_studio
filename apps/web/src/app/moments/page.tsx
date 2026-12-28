import { Page, PageHeader } from '@/components/ui';
import { MomentsClient } from '@/components/MomentsClient';
import { getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Moments' };

export default async function MomentsPage() {
  const { t, locale } = await getT();
  const s = store();
  const names = Object.fromEntries(s.assets.list().map((a) => [a.id, a.name]));
  const videos = s.assets.list().filter((a) => a.status === 'ready' && a.origin === 'import' && a.kind === 'video');
  const scanned = s.moments.scannedAssets();
  return (
    <Page>
      <PageHeader title={t('moments.title')} subtitle={t('moments.subtitle')} />
      <MomentsClient moments={s.moments.list()} names={names} videos={videos.length} unscanned={videos.filter((v) => !scanned.has(v.id)).length} lang={locale === 'vi' ? 'vi' : 'en'} />
    </Page>
  );
}
