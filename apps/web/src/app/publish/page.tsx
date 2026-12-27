import { Page, PageHeader } from '@/components/ui';
import { PublishClient } from '@/components/PublishClient';
import { getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Publish' };

export default async function PublishPage() {
  const { t } = await getT();
  const s = store();
  const names = new Map(s.projects.list().map((p) => [p.id, p.name]));
  const renders = s.renders.list().map((r) => ({
    ...r,
    projectName: names.get(r.projectId) ?? '—',
    lang: s.projects.get(r.projectId)?.timeline.captions?.lang ?? 'en',
  }));
  const latest = new Map(s.metrics.latest().map((m) => [m.postId, m.views]));
  const posts = s.posts.list().map((p) => ({ ...p, views: latest.get(p.id) ?? null, projectName: names.get(p.projectId) ?? '—' }));
  return (
    <Page>
      <PageHeader title={t('pub.title')} subtitle={t('pub.subtitle')} />
      <PublishClient renders={renders} posts={posts} accounts={s.accounts.list()} />
    </Page>
  );
}
