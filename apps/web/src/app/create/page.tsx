import { Page, PageHeader } from '@/components/ui';
import { IdeaForm } from '@/components/IdeaForm';
import { checkHealth } from '@/lib/health';
import { getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Idea to video' };

export default async function CreatePage() {
  const { t } = await getT();
  const clips = store()
    .assets.list()
    .filter((a) => a.status === 'ready' && a.origin === 'import' && (a.kind === 'video' || a.kind === 'image'));
  return (
    <Page>
      <PageHeader title={t('idea.title')} subtitle={t('idea.subtitle')} />
      <IdeaForm clips={clips} claudeReady={checkHealth().claude} />
    </Page>
  );
}
