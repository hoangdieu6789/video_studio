'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clapperboard, Gem, Loader2, RefreshCw, ScanSearch, TriangleAlert } from 'lucide-react';
import type { Job, MomentRow } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/translate';
import { useLive } from '@/lib/live';
import { formatDuration } from '@/lib/format';

/** Below this many unused moments (one post a day), the backlog is running low. */
const BACKLOG_DAYS = 14;

/** Text colour per label; the chip sits on a dark backing so it reads on any thumbnail. */
const LABEL_STYLE: Record<string, string> = {
  funny: 'text-primary',
  reaction: 'text-accent',
  action: 'text-warn',
  wholesome: 'text-ok',
  moment: 'text-white',
};

export function MomentsClient({ moments, names, videos, unscanned, lang }: { moments: MomentRow[]; names: Record<string, string>; videos: number; unscanned: number; lang: 'vi' | 'en' }) {
  const t = useT();
  const router = useRouter();
  const live = useLive();
  const [jobId, setJobId] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [showUsed, setShowUsed] = useState(false);

  const status = jobId ? live.jobs.find((j) => j.id === jobId)?.status : undefined;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') return setError(full.error ?? 'failed');
      const r = full.result as { clips: number; moments: number; labelledBy: string };
      setResult(t(r.labelledBy === 'claude' ? 'moments.doneClaude' : 'moments.doneLocal', { clips: r.clips, n: r.moments }));
      router.refresh();
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status, router, t]);

  async function scan(rescan: boolean) {
    setError(null);
    setResult(null);
    const res = await fetch('/api/moments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rescan, lang }) });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }

  async function open(id: string) {
    setOpening(id);
    const res = await fetch(`/api/moments/${id}/project`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) router.push(`/projects/${data.id}`);
    else {
      setOpening(null);
      setError(data.error);
    }
  }

  const unused = moments.filter((m) => !m.projectId);
  const shown = showUsed ? moments : unused;
  const busy = Boolean(jobId);

  return (
    <div className="space-y-6">
      <section className="panel flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">
            <Gem size={18} className="text-primary" aria-hidden /> {t('moments.backlog', { n: unused.length })}
          </div>
          <p className="mt-1 text-sm text-muted">{unscanned ? t('moments.unscanned', { n: unscanned, total: videos }) : t('moments.allScanned', { total: videos })}</p>
          {unused.length < BACKLOG_DAYS ? (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-warn">
              <TriangleAlert size={14} aria-hidden /> {t('moments.low', { days: BACKLOG_DAYS })}
            </p>
          ) : null}
        </div>
        <button type="button" className="btn-primary" disabled={busy || videos === 0} onClick={() => void scan(false)}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ScanSearch size={16} aria-hidden />}
          {busy ? t('moments.scanning') : t('moments.scan')}
        </button>
        <button type="button" className="btn-ghost" disabled={busy || videos === 0} onClick={() => void scan(true)} title={t('moments.rescanHint')}>
          <RefreshCw size={16} aria-hidden /> {t('moments.rescan')}
        </button>
      </section>

      {result ? (
        <p role="status" className="rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">
          {result}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {t('common.error', { msg: error })}
        </p>
      ) : null}

      <div className="flex items-center justify-between">
        <h2 className="label">{t('moments.list')}</h2>
        {moments.length !== unused.length ? (
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={showUsed} onChange={(e) => setShowUsed(e.target.checked)} /> {t('moments.showUsed')}
          </label>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className="panel p-6 text-sm text-muted">{t('moments.empty')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {shown.map((m) => (
            <li key={m.id} className="panel overflow-hidden">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/moments/${m.id}/thumb`} alt="" className="aspect-[9/16] w-full bg-black object-cover" />
                <span className={`absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-semibold ${LABEL_STYLE[m.label] ?? LABEL_STYLE.moment}`}>{t(`moments.label.${m.label}` as MessageKey)}</span>
                <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white" title={t('moments.hookScore')}>
                  {m.hookScore.toFixed(0)}/10
                </span>
                <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] tabular-nums text-white">{formatDuration(m.endMs - m.startMs)}</span>
              </div>
              <div className="space-y-2 p-3">
                <div className="line-clamp-2 text-sm font-medium">{m.title}</div>
                <div className="truncate text-xs text-muted">
                  {names[m.assetId] ?? '—'} · {formatDuration(m.startMs)}
                </div>
                {m.projectId ? (
                  <a href={`/projects/${m.projectId}`} className="btn-ghost min-h-9 w-full text-xs">
                    {t('moments.openProject')}
                  </a>
                ) : (
                  <button type="button" className="btn-primary min-h-9 w-full text-xs" disabled={opening !== null} onClick={() => void open(m.id)}>
                    {opening === m.id ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Clapperboard size={14} aria-hidden />} {t('moments.make')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
