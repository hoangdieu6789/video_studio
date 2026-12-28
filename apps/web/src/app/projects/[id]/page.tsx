import { notFound } from 'next/navigation';
import { Editor } from '@/components/Editor';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = store();
  const project = s.projects.get(id);
  if (!project) notFound();
  const used = new Set(project.timeline.tracks.flatMap((t) => t.items.flatMap((i) => ('assetId' in i ? [i.assetId] : []))));
  const assets = s.assets.list().filter((a) => used.has(a.id));
  return <Editor initial={project.timeline} assets={assets} renders={s.renders.list(id)} accounts={s.accounts.list()}
      products={s.shop.products.list().map((x) => ({ id: x.id, name: x.name }))}
      productId={s.shop.productOfProject(id)?.id ?? null}
      variantCount={s.projects.variants(id).length} parentId={project.variantOf} />;
}
