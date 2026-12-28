'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Link2, Loader2, Wand2 } from 'lucide-react';
import type { Job, Voice } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';

type SellOpts = { lang: 'vi' | 'en'; seconds: number; autoExport: boolean; voiceId: string };

/** Voices for the language; cloned voices come first, so the default is the creator's own voice. */
function useVoices(lang: 'vi' | 'en') {
  const [voices, setVoices] = useState<{ vi: Voice[]; en: Voice[] } | null>(null);
  useEffect(() => {
    fetch('/api/voices')
      .then((r) => r.json())
      .then(setVoices)
      .catch(() => {});
  }, []);
  return voices?.[lang] ?? [];
}

/** Start a sales-video job and follow it until the project exists. */
function useSellJob() {
  const live = useLive();
  const [jobId, setJobId] = useState<string | null>(null);
  const [result, setResult] = useState<{ projectId: string; title: string; exportJobId: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = jobId ? live.jobs.find((j) => j.id === jobId)?.status : undefined;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') setError(full.error ?? 'failed');
      else setResult(full.result as typeof result);
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status]);

  async function start(productId: string, o: SellOpts) {
    setError(null);
    setResult(null);
    const res = await fetch('/api/shop/sell', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId, ...o }) });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }
  return { start, running: Boolean(jobId), result, error };
}

function SellResult({ result, error }: { result: { projectId: string; title: string; exportJobId: string | null } | null; error: string | null }) {
  const t = useT();
  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        {t('common.error', { msg: error })}
      </p>
    );
  if (!result) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">
      {t(result.exportJobId ? 'sell.doneExport' : 'sell.done', { title: result.title })}
      <Link href={`/projects/${result.projectId}`} className="inline-flex items-center gap-1 font-medium underline">
        {t('sell.open')} <ArrowRight size={14} aria-hidden />
      </Link>
    </p>
  );
}

/**
 * The most automatic path: paste a TikTok Shop link → the app reads what it can, you check the
 * name and commission → it makes the sales video and exports it. Everything stays editable.
 */
export function SellPanel({ defaultLang }: { defaultLang: 'vi' | 'en' }) {
  const t = useT();
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [looking, setLooking] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [pct, setPct] = useState('');
  const [lang, setLang] = useState(defaultLang);
  const [seconds, setSeconds] = useState(20);
  const [autoExport, setAutoExport] = useState(true);
  const [voiceId, setVoiceId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const voices = useVoices(lang);
  const voice = voices.find((v) => v.id === voiceId) ?? voices[0];
  const job = useSellJob();

  async function lookup() {
    if (!url.trim()) return;
    setLooking(true);
    const r = (await fetch('/api/shop/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim() }) })
      .then((x) => x.json())
      .catch(() => ({}))) as { name?: string | null; priceVnd?: number | null; image?: string | null };
    setLooking(false);
    if (r.name && !name) setName(r.name);
    if (r.priceVnd && !price) setPrice(String(r.priceVnd));
    setImage(r.image ?? null);
  }

  async function go() {
    setFormError(null);
    if (!voice) return setFormError(t('sell.noVoice'));
    const res = await fetch('/api/shop/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, url: url.trim(), priceVnd: Number(price), commissionPct: Number(pct), category: 'pet' }),
    });
    const data = await res.json();
    if (!res.ok) return setFormError(data.error);
    await job.start(data.id, { lang, seconds, autoExport, voiceId: voice.id });
    router.refresh();
  }

  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';
  return (
    <section className="panel space-y-3 border-primary/40 p-5" aria-labelledby="sell-h">
      <h2 id="sell-h" className="flex items-center gap-2 font-semibold">
        <Wand2 size={16} aria-hidden /> {t('sell.title')}
      </h2>
      <p className="text-sm text-muted">{t('sell.subtitle')}</p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <label className="block text-sm">
          {t('shop.url')}
          <span className="mt-1 flex gap-2">
            <input value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => void lookup()} type="url" required placeholder="https://vt.tiktok.com/…" className={field.replace('mt-1 ', '')} />
            <button type="button" className="btn-ghost shrink-0" onClick={() => void lookup()} disabled={looking || !url}>
              {looking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Link2 size={16} aria-hidden />} {t('sell.read')}
            </button>
          </span>
        </label>
        <div className="flex gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image ? <img src={image} alt="" className="size-20 shrink-0 rounded-lg bg-card object-cover" /> : null}
          <div className="grid flex-1 gap-3 sm:grid-cols-4">
            <label className="text-sm sm:col-span-2">
              {t('shop.name')}
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className={field} />
            </label>
            <label className="text-sm">
              {t('shop.price')}
              <input value={price} onChange={(e) => setPrice(e.target.value)} type="number" min={0} step={1000} required className={field} />
            </label>
            <label className="text-sm">
              {t('shop.pct')}
              <input value={pct} onChange={(e) => setPct(e.target.value)} type="number" min={0} max={80} step={0.5} required className={field} />
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            {t('idea.lang')}
            <select value={lang} onChange={(e) => setLang(e.target.value as 'vi' | 'en')} className={field}>
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="text-sm">
            {t('idea.voice')}
            <select value={voice?.id ?? ''} onChange={(e) => setVoiceId(e.target.value)} className={field}>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('sell.length')}
            <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className={field}>
              {[15, 20, 30].map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={autoExport} onChange={(e) => setAutoExport(e.target.checked)} /> {t('sell.autoExport')}
          </label>
          <button type="submit" className="btn-primary ml-auto" disabled={job.running}>
            {job.running ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Wand2 size={16} aria-hidden />} {job.running ? t('sell.making') : t('sell.go')}
          </button>
        </div>
        {formError ? (
          <p role="alert" className="text-sm text-danger">
            {t('common.error', { msg: formError })}
          </p>
        ) : null}
      </form>
      <SellResult result={job.result} error={job.error} />
      <p className="text-xs text-muted">{t('sell.steps')}</p>
    </section>
  );
}

/** "Make a sales video" for a product already in the list (same defaults: own voice, 20 s, export). */
export function SellButton({ productId, defaultLang }: { productId: string; defaultLang: 'vi' | 'en' }) {
  const t = useT();
  const voices = useVoices(defaultLang);
  const job = useSellJob();
  return (
    <span className="flex flex-col items-end gap-1">
      <button type="button" className="btn-ghost min-h-9 px-3 text-xs" disabled={job.running || !voices[0]} onClick={() => void job.start(productId, { lang: defaultLang, seconds: 20, autoExport: true, voiceId: voices[0]!.id })}>
        {job.running ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Wand2 size={14} aria-hidden />} {job.running ? t('sell.making') : t('sell.button')}
      </button>
      <SellResult result={job.result} error={job.error} />
    </span>
  );
}
