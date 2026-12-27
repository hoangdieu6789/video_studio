'use client';

import { useState } from 'react';
import { Loader2, Music, Trash2, Upload } from 'lucide-react';
import type { Asset } from '@vs/core';
import { getMusic, removeMusic, setMusic, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';

/** Pick (or add) a music file, set volume, ducking and credit. Pure timeline edit, so it can be undone. */
export function MusicPanel({ project, change, assets }: { project: Project; change: (p: Project, why: string) => void; assets: Asset[] }) {
  const t = useT();
  const current = getMusic(project);
  const tracks = assets.filter((a) => a.kind === 'audio' && a.origin !== 'voice');
  const [assetId, setAssetId] = useState(current?.assetId ?? '');
  const [volume, setVolume] = useState(current?.volume ?? 0.25);
  const [duck, setDuck] = useState(current?.duckUnderSpeech ?? true);
  const [credit, setCredit] = useState(current?.credit ?? '');
  const [aiMade, setAiMade] = useState(project.disclosure.aiMusic);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = tracks.find((a) => a.id === assetId);
  const ready = chosen?.status === 'ready';
  const pending = uploading || (chosen && chosen.status === 'importing');

  async function upload(file: File) {
    setError(null);
    setUploading(true);
    const res = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) return setError(data.error);
    setAssetId(data.id);
  }

  function apply() {
    if (!chosen || !ready) return;
    change(setMusic(project, { assetId: chosen.id, durationMs: chosen.durationMs ?? 0, volume, duck, credit, aiMade }), 'music');
  }

  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-2 py-2 text-sm outline-none focus:border-primary';
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t('music.hint')}</p>
      {current ? (
        <div className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm">
          <Music size={14} className="text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{t('music.current', { name: assets.find((a) => a.id === current.assetId)?.name ?? '—' })}</span>
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-danger" onClick={() => change(removeMusic(project), 'remove music')}>
            <Trash2 size={12} aria-hidden /> {t('music.remove')}
          </button>
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">
          {t('music.choose')}
          <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className={field}>
            <option value="">{t('music.none')}</option>
            {tracks.map((a) => (
              <option key={a.id} value={a.id} disabled={a.status !== 'ready' && a.id !== assetId}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="btn-ghost min-h-10 cursor-pointer px-3" title={t('music.upload')}>
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Upload size={16} aria-hidden />}
          <span className="sr-only">{t('music.upload')}</span>
          <input type="file" accept="audio/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </label>
      </div>
      {chosen && chosen.status !== 'ready' ? <p className="text-xs text-muted">{t('music.uploading')}</p> : null}
      {chosen ? (
        <>
          {ready ? <audio controls src={`/api/assets/${chosen.id}/file`} className="h-9 w-full" /> : null}
          <label className="block text-sm">
            {t('music.volume', { n: Math.round(volume * 100) })}
            <input type="range" min={0.05} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-primary)]" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={duck} onChange={(e) => setDuck(e.target.checked)} /> {t('music.duck')}
          </label>
          <label className="block text-sm">
            {t('music.credit')}
            <input value={credit} onChange={(e) => setCredit(e.target.value)} maxLength={200} placeholder={t('music.credit.placeholder')} className={field} />
            <span className="text-xs text-muted">{t('music.creditHint')}</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={aiMade} onChange={(e) => setAiMade(e.target.checked)} /> {t('music.ai')}
          </label>
          <button type="button" className="btn-primary w-full" disabled={!ready} onClick={apply}>
            <Music size={16} aria-hidden /> {t('music.apply')}
          </button>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {t('common.error', { msg: error })}
        </p>
      ) : null}
    </div>
  );
}
