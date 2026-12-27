'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Mic, ShieldAlert, Trash2, TriangleAlert, UserRound } from 'lucide-react';
import type { Job, Voice } from '@vs/core';
import { getVoiceover, removeVoiceover, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';
import { CloneVoiceDialog } from './CloneVoiceDialog';

interface VoiceList {
  vi: Voice[];
  en: Voice[];
  vieneuReady: boolean;
}

/** Roughly how long a script takes to read (Vietnamese and English both ~15 chars/s). */
const secondsFor = (text: string, speed: number) => Math.round(text.length / 15 / speed);

export function VoicePanel({ project, change, jobs, beforeSend }: { project: Project; change: (p: Project, why: string) => void; jobs: Job[]; beforeSend: () => Promise<void> }) {
  const t = useT();
  const [list, setList] = useState<VoiceList | null>(null);
  const [lang, setLang] = useState<'vi' | 'en'>(project.captions?.lang ?? 'vi');
  const [voiceId, setVoiceId] = useState('');
  const [text, setText] = useState('');
  const [speed, setSpeed] = useState(1);
  const [duck, setDuck] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    fetch('/api/voices')
      .then((r) => r.json())
      .then(setList)
      .catch(() => {});
  }, [reload]);

  const voices = useMemo(() => list?.[lang] ?? [], [list, lang]);
  const chosen = voices.find((v) => v.id === voiceId) ?? voices[0];
  const needsSetup = Boolean(list && chosen?.engine === 'vieneu' && !list.vieneuReady);
  const current = getVoiceover(project);

  const job = jobId ? jobs.find((j) => j.id === jobId) : undefined;
  const status = job?.status;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') return setError(full.error ?? 'failed');
      change((full.result as { timeline: Project }).timeline, 'voice-over');
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status, change]);

  async function generate() {
    if (!chosen || !text.trim()) return;
    setError(null);
    await beforeSend();
    const res = await fetch(`/api/projects/${project.id}/voiceover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceId: chosen.id, lang, speed, duck }),
    });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }

  async function deleteCustom(id: string) {
    await fetch(`/api/voices/custom/${id.slice('custom:'.length)}`, { method: 'DELETE' });
    setVoiceId('');
    setReload((n) => n + 1);
  }

  const label = (v: Voice) =>
    v.custom
      ? `${v.name} · ${t('voice.gender.' + v.gender as 'voice.gender.male')}`
      : [v.name, t(`voice.gender.${v.gender}`), v.engine === 'vieneu' ? t(`voice.accent.${v.accent as 'north'}`) : v.accent, t(`voice.style.${v.style}`)].join(' · ');
  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-2 py-2 text-sm outline-none focus:border-primary';

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t('voice.hint')}</p>
      {current ? (
        <div className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm">
          <Mic size={14} className="text-primary" aria-hidden />
          <span className="flex-1">{t('voice.current')}</span>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-danger"
            onClick={() => change(removeVoiceover(project), 'remove voice-over')}
          >
            <Trash2 size={12} aria-hidden /> {t('voice.remove')}
          </button>
        </div>
      ) : null}
      <label className="block text-sm">
        <span className="flex items-center justify-between">
          {t('voice.script')}
          {project.captions?.words.length ? (
            <button type="button" className="cursor-pointer text-xs text-primary hover:underline" onClick={() => setText(project.captions!.words.map((w) => w.text).join(' '))}>
              {t('voice.useCaptions')}
            </button>
          ) : null}
        </span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={5000} placeholder={t('voice.script.placeholder')} className={`${field} resize-y`} />
        {text.trim() ? <span className="text-xs text-muted">{t('voice.chars', { n: text.length, s: secondsFor(text, speed) })}</span> : null}
      </label>
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <label className="text-sm">
          {t('voice.lang')}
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
        <label className="min-w-0 text-sm">
          {t('voice.voice')}
          <select value={chosen?.id ?? ''} onChange={(e) => setVoiceId(e.target.value)} className={field}>
            {voices.some((v) => v.custom) ? (
              <optgroup label={t('clone.yours')}>
                {voices.filter((v) => v.custom).map((v) => (
                  <option key={v.id} value={v.id}>
                    {label(v)}
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label={t('voice.recommended')}>
              {voices.filter((v) => v.recommended).map((v) => (
                <option key={v.id} value={v.id}>
                  {label(v)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('voice.more')}>
              {voices.filter((v) => !v.recommended).map((v) => (
                <option key={v.id} value={v.id}>
                  {label(v)}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-xs text-primary hover:underline" onClick={() => setCloning(true)}>
          <UserRound size={12} aria-hidden /> {t('clone.button')}
        </button>
        {chosen?.custom ? (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-danger" onClick={() => void deleteCustom(chosen.id)}>
            <Trash2 size={12} aria-hidden /> {t('clone.delete')}
          </button>
        ) : null}
      </div>
      {cloning ? (
        <CloneVoiceDialog
          lang={lang}
          jobs={jobs}
          onClose={() => setCloning(false)}
          onReady={(id) => {
            setCloning(false);
            setVoiceId(id);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
      <label className="block text-sm">
        {t('voice.speed', { n: speed.toFixed(2) })}
        <input type="range" min={0.8} max={1.3} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-primary)]" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={duck} onChange={(e) => setDuck(e.target.checked)} /> {t('voice.duck')}
      </label>
      {needsSetup ? (
        <p className="flex gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {t('voice.setupVi')}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {t('common.error', { msg: error })}
        </p>
      ) : null}
      <button type="button" className="btn-primary w-full" disabled={Boolean(jobId) || !text.trim() || !chosen || needsSetup} onClick={() => void generate()}>
        {jobId ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Mic size={16} aria-hidden />}
        {jobId ? t('voice.working') : t('voice.generate')}
      </button>
      <p className="flex items-center gap-1 text-[11px] text-muted">
        <ShieldAlert size={11} aria-hidden /> {t('voice.label')}
      </p>
    </div>
  );
}
