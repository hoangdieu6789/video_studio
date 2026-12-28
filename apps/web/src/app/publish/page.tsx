import { diagnose, readyToPost, type Platform } from '@vs/core';
import { projectDurationFrames } from '@vs/timeline';
import { Page, PageHeader } from '@/components/ui';
import { PublishClient } from '@/components/PublishClient';
import { config, getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Publish' };

export default async function PublishPage({ searchParams }: { searchParams: Promise<{ render?: string }> }) {
  const { render: openRender } = await searchParams;
  const { t } = await getT();
  const s = store();
  const projectRows = s.projects.list();
  const names = new Map(projectRows.map((p) => [p.id, p.name]));
  const accounts = s.accounts.list();
  const allPosts = s.posts.list({ limit: 5000 });
  const withInfo = s.renders.list().map((r) => ({
    ...r,
    projectName: names.get(r.projectId) ?? '—',
    lang: s.projects.get(r.projectId)?.timeline.captions?.lang ?? 'en',
  }));
  // Newest export per project that still needs posting; older or fully posted ones under "More exports".
  const targets: Platform[] = accounts.some((a) => a.platform === 'youtube') ? ['tiktok', 'youtube'] : ['tiktok'];
  const { ready, more } = readyToPost({ renders: withInfo, posts: allPosts, targets, archived: new Set(projectRows.filter((p) => p.archived).map((p) => p.id)) });
  const latest = new Map(s.metrics.latest().map((m) => [m.postId, m.views]));
  const ret = s.retention.all();
  const sales = s.shop.byPost(config.usdVnd);
  const posts = s.posts.list().map((p) => {
    const r = ret[p.id] ?? null;
    const tl = s.projects.get(p.projectId)?.timeline;
    const durationS = tl ? projectDurationFrames(tl) / tl.fps : 0;
    const diagnosis = r ? diagnose({ durationS, curve: r.curve ?? [], swipePct: r.swipePct ?? null }) : null;
    return { ...p, productId: s.shop.productOf(p.id)?.id ?? null, sales: sales[p.id] ?? null, views: latest.get(p.id) ?? null, projectName: names.get(p.projectId) ?? '—', retention: r, diagnosis };
  });
  return (
    <Page>
      <PageHeader title={t('pub.title')} subtitle={t('pub.subtitle')} />
      <PublishClient
        openRender={openRender}
        renders={ready}
        more={more}
        posts={posts}
        accounts={accounts}
        products={s.shop.products.list().map((x) => ({ id: x.id, name: x.name }))}
      />
    </Page>
  );
}
