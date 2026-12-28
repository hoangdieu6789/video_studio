'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Film, Loader2 } from 'lucide-react';
import type { Job, Voice } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';
import { formatDuration } from '@/lib/format';
import { ProgressBar } from './ui';

const GOAL_MS = 8 * 60_000;
const SHORTS_LIMIT_MS = 3 * 60_000;

type Item = { id: string; name: string; durationMs: number; thumbId: string | null };

/** Pick finished shorts in order; Claude orders them and writes chapters. */
export function CompileClient({ items, lang: initialLang }: { items: Item[]; lang: 'vi' | 'en' }) {
  const t = useT();
  const router = useRouter();
  const live = useLive();
  const [picked, setPicked] = useState<string[]>([]);
  const [lang, setLang] = useState(initialLang);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [narrate, setNarrate] = useState(true);
  const [voices, setVoices] = useState<{ vi: Voice[]; en: Voice[] } | null>(null);
  const [voiceId, setVoiceId] = useState('');

  useEffect(() => {
    fetch('/api/voices')
      .then((r) => r.json())
      .then(setVoices)
      .catch(() => {});
  }, []);
  // Cloned voices come first, so the default is the creator's own voice when there is one.
  const list = voices?.[lang] ?? [];
  const voice = list.find((v) => v.id === voiceId) ?? list[0];

  const status = jobId ? live.jobs.find((j) => j.id === jobId)?.status : undefined;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') return setError(full.error ?? 'failed');
      router.push(`/projects/${(full.result as { projectId: string }).projectId}`);
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status, router]);

  const total = items.filter((i) => picked.includes(i.id)).reduce((n, i) => n + i.durationMs, 0);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function build() {
    setError(null);
    const res = await fetch('/api/compilations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectIds: picked, lang, ...(narrate && voice ? { voiceId: voice.id } : {}) }) });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }

  return (
    <div className="space-y-6">
      <section className="panel space-y-3 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-2xl font-bold tabular-nums">{formatDuration(total)}</div>
            <div className="text-xs text-muted">{t('compile.picked', { n: picked.length })}</div>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-sm">
              {t('idea.lang')}
              <select value={lang} onChange={(e) => setLang(e.target.value as 'vi' | 'en')} className="mt-1 block rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary">
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
              </select>
            </label>
            <button type="button" className="btn-primary" disabled={picked.length < 2 || Boolean(jobId)} onClick={() => void build()}>
              {jobId ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Film size={16} aria-hidden />} {jobId ? t('compile.building') : t('compile.build')}
            </button>
          </div>
        </div>
        <ProgressBar value={Math.min(1, total / GOAL_MS)} label={t('compile.goal')} />
        <p className="text-xs text-muted">{total <= SHORTS_LIMIT_MS ? t('compile.tooShort') : total < GOAL_MS ? t('compile.belowGoal') : t('compile.goalOk')}</p>
        <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={narrate} onChange={(e) => setNarrate(e.target.checked)} /> {t('compile.narrate')}
          </label>
          {narrate ? (
            <label className="text-sm">
              <span className="sr-only">{t('idea.voice')}</span>
              <select value={voice?.id ?? ''} onChange={(e) => setVoiceId(e.target.value)} aria-label={t('idea.voice')} className="block rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary">
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <span className="basis-full text-xs text-muted">{narrate ? t('compile.narrateHint') : t('compile.original')}</span>
        </div>
      </section>
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {t('common.error', { msg: error })}
        </p>
      ) : null}
      {items.length < 2 ? (
        <p className="panel p-6 text-sm text-muted">{t('compile.empty')}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {items.map((it) => {
            const n = picked.indexOf(it.id);
            return (
              <li key={it.id}>
                <button type="button" onClick={() => toggle(it.id)} aria-pressed={n >= 0} className={`group block w-full cursor-pointer overflow-hidden rounded-xl border-2 text-left ${n >= 0 ? 'border-primary' : 'border-transparent'}`}>
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.thumbId ? <img src={`/api/assets/${it.thumbId}/file?variant=thumb`} alt="" className="aspect-[9/16] w-full bg-black object-cover" /> : <div className="aspect-[9/16] w-full bg-card" />}
                    {n >= 0 ? (
                      <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary" aria-label={t('compile.position', { n: n + 1 })}>
                        {n + 1}
                      </span>
                    ) : (
                      <span className="absolute right-2 top-2 hidden size-6 place-items-center rounded-full bg-black/60 text-white group-hover:grid">
                        <Check size={12} aria-hidden />
                      </span>
                    )}
                    <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] tabular-nums text-white">{formatDuration(it.durationMs)}</span>
                  </div>
                  <div className="truncate px-2 py-1.5 text-sm">{it.name}</div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
