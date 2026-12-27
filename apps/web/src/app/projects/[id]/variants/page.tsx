import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui';
import { VariantsGrid, type VariantCard } from '@/components/VariantsGrid';
import { getT, store } from '@/lib/server';
import { framesToMs, projectDurationFrames } from '@vs/timeline';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Variants' };

export default async function VariantsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ job?: string }> }) {
  const { id } = await params;
  const { job } = await searchParams;
  const { t } = await getT();
  const s = store();
  const parent = s.projects.get(id);
  if (!parent) notFound();
  const variants = s.projects.variants(id);
  const used = new Set(variants.flatMap((v) => v.timeline.tracks.flatMap((tr) => tr.items.flatMap((i) => ('assetId' in i ? [i.assetId] : [])))));
  const assets = s.assets.list().filter((a) => used.has(a.id));
  const cards: VariantCard[] = variants.map((v) => ({
    id: v.id,
    name: v.name,
    timeline: v.timeline,
    durationMs: framesToMs(projectDurationFrames(v.timeline), v.timeline.fps),
  }));
  const lastPlan = s.jobs.list({ type: 'plan', payloadKey: ['projectId', id], limit: 1 })[0] ?? null;
  return (
    <Page>
      <Link href={`/projects/${id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft size={14} aria-hidden /> {t('variants.back')}
      </Link>
      <PageHeader title={t('variants.title')} subtitle={t('variants.subtitle', { name: parent.name })} />
      <VariantsGrid cards={cards} assets={assets} waitJobId={job ?? null} lastPlan={lastPlan} />
    </Page>
  );
}
