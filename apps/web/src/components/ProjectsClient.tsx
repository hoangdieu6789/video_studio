'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, Check } from 'lucide-react';
import type { ProjectStatus } from '@vs/core';
import { useLocale, useT } from '@/lib/i18n/client';
import { formatDuration } from '@/lib/format';

type Row = {
  id: string;
  name: string;
  style: string;
  kind: 'short' | 'compilation';
  durationMs: number;
  updatedAt: string;
  archived: boolean;
  variantOf: string | null;
  thumb: string | null;
  status: ProjectStatus;
};
type Family = { lead: Row; variants: Row[] };
type Filter = 'all' | 'notPosted' | 'posted';

const PLATFORM: Record<string, string> = { tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook' };

/** Projects with their status, variants grouped under the original, "keep this one" and archive. */
export function ProjectsClient({ families }: { families: Family[] }) {
  const t = useT();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const [showArchived, setShowArchived] = useState(false);

  const visible = (r: Row) => (showArchived || !r.archived) && (filter === 'all' || (filter === 'posted') === (r.status.stage === 'posted'));
  const shown = families.map((f) => ({ lead: f.lead, members: [f.lead, ...f.variants].filter(visible) })).filter((f) => f.members.length);
  const archivedCount = families.flatMap((f) => [f.lead, ...f.variants]).filter((r) => r.archived).length;

  const act = async (id: string, action: 'keep' | 'archive' | 'unarchive') => {
    await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'notPosted', 'posted'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3 py-1.5 text-sm ${filter === f ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg'}`}
          >
            {t(`projects.filter.${f}`)}
          </button>
        ))}
        {archivedCount ? (
          <label className="ml-auto flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> {t('projects.showArchived', { n: archivedCount })}
          </label>
        ) : null}
      </div>
      {shown.length === 0 ? <p className="panel p-6 text-sm text-muted">{t('projects.filter.empty')}</p> : null}
      <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
        {shown.map((f) =>
          f.members.length > 1 ? (
            <li key={f.lead.id} className="col-span-full">
              <h2 className="label mb-2">{t('projects.family', { name: f.lead.name, n: f.members.length })}</h2>
              <ul className="grid grid-cols-2 gap-5 rounded-xl border border-line p-3 sm:grid-cols-3 lg:grid-cols-5">
                {f.members.map((p) => (
                  <ProjectCard key={p.id} p={p} family onAct={act} />
                ))}
              </ul>
            </li>
          ) : (
            <ProjectCard key={f.lead.id} p={f.members[0]!} family={false} onAct={act} />
          ),
        )}
      </ul>
    </div>
  );
}

function ProjectCard({ p, family, onAct }: { p: Row; family: boolean; onAct: (id: string, a: 'keep' | 'archive' | 'unarchive') => Promise<void> }) {
  const t = useT();
  const locale = useLocale();
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const badge =
    p.status.stage === 'posted'
      ? { dot: 'bg-ok', text: t('projects.status.posted', { where: p.status.postedOn.map((x) => PLATFORM[x] ?? x).join(', ') }) }
      : p.status.stage === 'exported'
        ? { dot: 'bg-warn', text: t('projects.status.exported') }
        : { dot: 'bg-muted', text: t('projects.status.draft') };
  return (
    <li className={p.archived ? 'opacity-50' : ''}>
      <Link href={`/projects/${p.id}`} className="group block">
        <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-line bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.thumb ? <img src={p.thumb} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" /> : null}
          {/* Dark pill so it reads on any thumbnail. */}
          <span className="absolute left-2 top-2 flex max-w-[90%] items-center gap-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white">
            <span className={`size-1.5 shrink-0 rounded-full ${badge.dot}`} aria-hidden />
            <span className="truncate">{badge.text}</span>
          </span>
        </div>
        <div className="mt-2 truncate font-medium group-hover:text-primary">{p.name}</div>
        <div className="text-xs text-muted">
          {p.kind === 'compilation' ? t('projects.long') : t(`style.${p.style}` as never)} · {formatDuration(p.durationMs)} · {fmt.format(new Date(p.updatedAt))}
        </div>
      </Link>
      <div className="mt-1 flex gap-1">
        {p.archived ? (
          <button type="button" className="btn-ghost min-h-8 px-2 text-xs" onClick={() => void onAct(p.id, 'unarchive')}>
            <ArchiveRestore size={12} aria-hidden /> {t('projects.unarchive')}
          </button>
        ) : (
          <>
            {family ? (
              <button type="button" className="btn-ghost min-h-8 px-2 text-xs" onClick={() => void onAct(p.id, 'keep')} title={t('projects.keepHint')}>
                <Check size={12} aria-hidden /> {t('projects.keep')}
              </button>
            ) : null}
            <button type="button" className="btn-ghost min-h-8 px-2 text-xs" onClick={() => void onAct(p.id, 'archive')} aria-label={t('projects.archive')} title={t('projects.archive')}>
              <Archive size={12} aria-hidden />
            </button>
          </>
        )}
      </div>
    </li>
  );
}
