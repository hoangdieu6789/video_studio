import { Page, PageHeader } from '@/components/ui';
import { LibraryClient } from '@/components/LibraryClient';
import { getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Library' };

export default async function LibraryPage() {
  const { t } = await getT();
  return (
    <Page>
      <PageHeader title={t('library.title')} subtitle={t('library.subtitle')} />
      <LibraryClient initialAssets={store().assets.list()} />
    </Page>
  );
}
