'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Film, ImageIcon, Loader2, Sparkles, TriangleAlert } from 'lucide-react';
import type { Asset, Job, Voice } from '@vs/core';
import { STYLE_IDS, type StyleId } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';

const LENGTHS = [15, 30, 45, 60] as const;
const AUTO_CLIPS = 12;
const EXAMPLES = {
  vi: ['Con mèo kể với bố mọi chuyện ở nhà, như một buổi phỏng vấn trên TV', 'Một ngày của boss mèo, giọng kể hài hước', '3 điều bố không biết khi đi làm'],
  en: ['The cat tells dad everything that happened at home, like a TV interview', 'A day in the life of the boss cat, told like a nature documentary', '3 things dad never knew happened while he was at work'],
};

export function IdeaForm({ clips, claudeReady }: { clips: Asset[]; claudeReady: boolean }) {
  const t = useT();
  const router = useRouter();
  const live = useLive();
  const [idea, setIdea] = useState('');
  const [lang, setLang] = useState<'vi' | 'en'>('vi');
  const [seconds, setSeconds] = useState<number>(30);
  const [style, setStyle] = useState<StyleId>('funny');
  const [voices, setVoices] = useState<{ vi: Voice[]; en: Voice[] } | null>(null);
  const [voiceId, setVoiceId] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/voices')
      .then((r) => r.json())
      .then(setVoices)
      .catch(() => {});
  }, []);
  const list = useMemo(() => voices?.[lang] ?? [], [voices, lang]);
  const voice = list.find((v) => v.id === voiceId) ?? list[0];

  const job = jobId ? live.jobs.find((j) => j.id === jobId) : undefined;
  const status = job?.status;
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

  async function submit() {
    if (!voice) return;
    setError(null);
    const res = await fetch('/api/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea, lang, seconds, style, voiceId: voice.id, assetIds: picked }),
    });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';
  const busy = Boolean(jobId);

  return (
    <form
      className="grid gap-6 lg:grid-cols-[1.2fr_1fr]"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <section className="panel space-y-4 p-5">
        {!claudeReady ? (
          <p className="flex gap-2 rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {t('idea.needsClaude')}
          </p>
        ) : null}
        <label className="block text-sm">
          {t('idea.idea')}
          <textarea value={idea} onChange={(e) => setIdea(e.target.value)} rows={5} maxLength={2000} required minLength={5} placeholder={t('idea.placeholder')} className={`${field} resize-y text-base`} autoFocus />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">{t('idea.examples')}:</span>
          {EXAMPLES[lang].map((ex) => (
            <button key={ex} type="button" onClick={() => setIdea(ex)} className="cursor-pointer rounded-full bg-card px-3 py-1 hover:bg-primary/15 hover:text-primary">
              {ex}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-sm">
            {t('idea.lang')}
            <select
              value={lang}
              onChange={(e) => {
                setLang(e.target.value as 'vi' | 'en');
                setVoiceId('');
              }}
              className={field}
            >
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="text-sm">
            {t('idea.seconds')}
            <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className={field}>
              {LENGTHS.map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('idea.style')}
            <select value={style} onChange={(e) => setStyle(e.target.value as StyleId)} className={field}>
              {STYLE_IDS.map((s) => (
                <option key={s} value={s}>
                  {t(`style.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('idea.voice')}
            <select value={voice?.id ?? ''} onChange={(e) => setVoiceId(e.target.value)} className={field}>
              {list.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {t('idea.failed', { msg: error })}
          </p>
        ) : null}
        <button type="submit" className="btn-primary w-full text-base" disabled={busy || !claudeReady || idea.trim().length < 5 || !voice || !clips.length}>
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Sparkles size={18} aria-hidden />}
          {busy ? t('idea.working') : t('idea.make')}
        </button>
      </section>

      <section className="panel p-5" aria-labelledby="clips-h">
        <h2 id="clips-h" className="label mb-1">
          {t('idea.clips')}
        </h2>
        <p className="mb-3 text-xs text-muted">{picked.length ? `${picked.length} ✓` : t('idea.clips.auto', { n: Math.min(AUTO_CLIPS, clips.length) })}</p>
        {clips.length === 0 ? (
          <p className="text-sm text-muted">{t('idea.clips.none')}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {clips.map((a) => {
              const on = picked.includes(a.id);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => toggle(a.id)}
                    aria-pressed={on}
                    title={a.name}
                    className={`relative block w-full cursor-pointer overflow-hidden rounded-lg border-2 ${on ? 'border-primary' : 'border-transparent'}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/assets/${a.id}/file?variant=thumb`} alt="" className="aspect-[9/16] w-full bg-black object-cover" />
                    <span className="absolute bottom-1 left-1 rounded bg-black/60 p-0.5 text-white">
                      {a.kind === 'video' ? <Film size={12} aria-hidden /> : <ImageIcon size={12} aria-hidden />}
                    </span>
                    {on ? (
                      <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-white">
                        <Check size={12} aria-hidden />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </form>
  );
}
