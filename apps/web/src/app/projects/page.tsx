import Link from 'next/link';
import { FolderOpen } from 'lucide-react';
import { groupFamilies, projectStatus } from '@vs/core';
import { Page, PageHeader } from '@/components/ui';
import { ProjectsClient } from '@/components/ProjectsClient';
import { getT, store } from '@/lib/server';
import { framesToMs, projectDurationFrames } from '@vs/timeline';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Projects' };

export default async function ProjectsPage() {
  const { t } = await getT();
  const s = store();
  const renders = s.renders.list();
  const posts = s.posts.list({ limit: 5000 });
  const rows = s.projects.list().map((p) => {
    const full = s.projects.get(p.id)!;
    const first = full.timeline.tracks.flatMap((tr) => tr.items).find((i) => 'assetId' in i && i.type !== 'audio');
    const status = projectStatus(p.id, renders, posts);
    return {
      ...p,
      style: full.timeline.style,
      kind: full.timeline.kind,
      durationMs: framesToMs(projectDurationFrames(full.timeline), full.timeline.fps),
      // The newest export's cover is what gets posted; else the first clip.
      thumb: status.newestRenderId ? `/api/renders/${status.newestRenderId}/file?variant=thumb` : first && 'assetId' in first ? `/api/assets/${first.assetId}/file?variant=thumb` : null,
      status,
    };
  });
  return (
    <Page>
      <PageHeader
        title={t('projects.title')}
        actions={
          <Link href="/library" className="btn-primary">
            {t('projects.new')}
          </Link>
        }
      />
      {rows.length === 0 ? (
        <div className="panel flex flex-col items-center gap-3 px-6 py-16 text-center text-muted">
          <FolderOpen size={32} aria-hidden />
          <p>{t('projects.empty')}</p>
        </div>
      ) : (
        <ProjectsClient families={groupFamilies(rows)} />
      )}
    </Page>
  );
}
