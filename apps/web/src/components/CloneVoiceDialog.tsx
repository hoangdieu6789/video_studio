'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Mic, Square, Upload, X } from 'lucide-react';
import type { CustomVoiceRow, Job } from '@vs/core';
import { CLONE_PROMPTS } from '@vs/core/voices'; // browser-safe subpath (no Node APIs)
import { useT } from '@/lib/i18n/client';

const MAX_S = 15;
const MIN_S = 5;

/** Record (or upload) a short clip and clone it with VieNeu-TTS. Calls onReady with the new voice id. */
export function CloneVoiceDialog({ lang, jobs, onClose, onReady }: { lang: 'vi' | 'en'; jobs: Job[]; onClose: () => void; onReady: (voiceId: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [consent, setConsent] = useState(false);
  const [clip, setClip] = useState<Blob | null>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [voice, setVoice] = useState<CustomVoiceRow | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((tr) => tr.stop());
    },
    [],
  );
  useEffect(() => {
    if (!clip) return;
    const url = URL.createObjectURL(clip);
    const id = setTimeout(() => setClipUrl(url), 0);
    return () => {
      clearTimeout(id);
      URL.revokeObjectURL(url);
    };
  }, [clip]);

  // Follow the clone job; fetch the voice when it finishes.
  const job = voice ? jobs.find((j) => j.type === 'voiceclone' && j.payload.voiceId === voice.id) : undefined;
  const status = job?.status;
  const voiceId = voice?.id;
  useEffect(() => {
    if (!voiceId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => setVoice(await fetch(`/api/voices/custom/${voiceId}`).then((r) => r.json())), 0);
    return () => clearTimeout(id);
  }, [voiceId, status]);

  function stop() {
    recorder.current?.stop();
    if (timer.current) clearInterval(timer.current);
    setRecording(false);
  }

  async function record() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, channelCount: 1 } });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setClip(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
      setSeconds(0);
      const started = Date.now();
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        setSeconds(s);
        if (s >= MAX_S) stop();
      }, 250);
    } catch (e) {
      setError(t('clone.micError', { msg: (e as Error).message }));
    }
  }

  async function save() {
    if (!clip) return;
    if (recorder.current && seconds < MIN_S && !(clip instanceof File)) return setError(t('clone.short'));
    setError(null);
    const form = new FormData();
    const ext = clip.type.includes('mp4') ? 'm4a' : clip.type.includes('ogg') ? 'ogg' : 'webm';
    form.set('file', clip instanceof File ? clip : new File([clip], `voice.${ext}`, { type: clip.type }));
    form.set('name', name.trim() || t('clone.title'));
    form.set('gender', gender);
    form.set('consent', String(consent));
    const res = await fetch('/api/voices/custom', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setVoice(data);
  }

  const busy = voice?.status === 'processing';
  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="clone-title" onKeyDown={(e) => e.key === 'Escape' && !recording && onClose()}>
      <div className="panel w-full max-w-lg space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 id="clone-title" className="flex items-center gap-2 text-lg font-semibold">
            <Mic size={18} className="text-primary" aria-hidden /> {t('clone.title')}
          </h2>
          <button type="button" onClick={onClose} disabled={recording} className="cursor-pointer rounded p-1 text-muted hover:text-fg" aria-label={t('common.cancel')}>
            <X size={18} aria-hidden />
          </button>
        </div>

        {voice?.status === 'ready' ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-ok">
              <CheckCircle2 size={16} aria-hidden /> {t('clone.ready')}
            </p>
            <audio controls src={`/api/voices/custom/${voice.id}/preview`} className="w-full" />
            <button type="button" className="btn-primary w-full" onClick={() => onReady(`custom:${voice.id}`)}>
              {t('clone.done')}
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted">{t('clone.intro')}</p>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <label className="text-sm">
                {t('clone.name')}
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t('clone.name.placeholder')} className={field} />
              </label>
              <label className="text-sm">
                {t('clone.gender')}
                <select value={gender} onChange={(e) => setGender(e.target.value as 'male' | 'female')} className={field}>
                  <option value="male">{t('voice.gender.male')}</option>
                  <option value="female">{t('voice.gender.female')}</option>
                </select>
              </label>
            </div>
            <figure className="rounded-lg bg-card p-4">
              <figcaption className="label mb-2">{t('clone.read')}</figcaption>
              <blockquote className="text-base leading-relaxed">{CLONE_PROMPTS[lang]}</blockquote>
            </figure>
            <div className="flex flex-wrap items-center gap-3">
              {recording ? (
                <button type="button" className="btn-primary bg-danger" onClick={stop}>
                  <Square size={14} aria-hidden /> {t('clone.stop', { s: seconds })}
                </button>
              ) : (
                <button type="button" className="btn-primary" onClick={() => void record()} disabled={busy}>
                  <Mic size={16} aria-hidden /> {clip ? t('clone.again') : t('clone.record')}
                </button>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1 text-sm text-muted hover:text-fg">
                <Upload size={14} aria-hidden /> {t('clone.upload')}
                <input
                  type="file"
                  accept="audio/*,video/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      recorder.current = null;
                      setClip(f);
                    }
                  }}
                />
              </label>
            </div>
            {recording ? (
              <div className="h-1.5 overflow-hidden rounded-full bg-card" aria-hidden>
                <div className="h-full bg-danger transition-all" style={{ width: `${(seconds / MAX_S) * 100}%` }} />
              </div>
            ) : null}
            {clip && clipUrl && !recording ? <audio controls src={clipUrl} className="w-full" /> : null}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
              <span>{t('clone.consent')}</span>
            </label>
            {voice?.status === 'failed' ? <p className="text-sm text-danger">{t('clone.failed', { msg: voice.error ?? '' })}</p> : null}
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <button type="button" className="btn-primary w-full" disabled={!clip || !consent || recording || busy} onClick={() => void save()}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}
              {busy ? t('clone.processing') : t('clone.save')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
