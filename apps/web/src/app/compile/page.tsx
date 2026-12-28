import { framesToMs, projectDurationFrames } from '@vs/timeline';
import { Page, PageHeader } from '@/components/ui';
import { CompileClient } from '@/components/CompileClient';
import { getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Long video' };

export default async function CompilePage() {
  const { t, locale } = await getT();
  const s = store();
  const items = s.projects
    .list()
    .map((p) => s.projects.get(p.id)!)
    .filter((p) => p.timeline.kind !== 'compilation' && projectDurationFrames(p.timeline) > 0)
    .map((p) => {
      const first = p.timeline.tracks.flatMap((tr) => tr.items).find((i) => i.type === 'video' || i.type === 'image');
      return { id: p.id, name: p.name, durationMs: framesToMs(projectDurationFrames(p.timeline), p.timeline.fps), thumbId: first && 'assetId' in first ? first.assetId : null };
    });
  return (
    <Page>
      <PageHeader title={t('compile.title')} subtitle={t('compile.subtitle')} />
      <CompileClient items={items} lang={locale === 'vi' ? 'vi' : 'en'} />
    </Page>
  );
}
