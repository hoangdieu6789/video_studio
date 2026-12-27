import Link from 'next/link';
import { FolderOpen } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui';
import { getT, store } from '@/lib/server';
import { formatDuration } from '@/lib/format';
import { framesToMs, projectDurationFrames } from '@vs/timeline';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Projects' };

export default async function ProjectsPage() {
  const { t, locale } = await getT();
  const s = store();
  const rows = s.projects.list().map((p) => {
    const full = s.projects.get(p.id)!;
    const first = full.timeline.tracks.flatMap((tr) => tr.items).find((i) => 'assetId' in i && i.type !== 'audio');
    const thumbId = first && 'assetId' in first ? first.assetId : null;
    return { ...p, style: full.timeline.style, durationMs: framesToMs(projectDurationFrames(full.timeline), full.timeline.fps), thumbId };
  });
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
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
        <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className="group block">
                <div className="aspect-[9/16] overflow-hidden rounded-xl border border-line bg-black">
                  {p.thumbId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/assets/${p.thumbId}/file?variant=thumb`} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  ) : null}
                </div>
                <div className="mt-2 truncate font-medium group-hover:text-primary">{p.name}</div>
                <div className="text-xs text-muted">
                  {t(`style.${p.style}`)} · {formatDuration(p.durationMs)} · {t('projects.updated', { when: fmt.format(new Date(p.updatedAt)) })}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
