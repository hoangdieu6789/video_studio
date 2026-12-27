'use client';

import { useEffect, useMemo, useState } from 'react';
import { Captions as CaptionsIcon, Loader2, RotateCcw, X } from 'lucide-react';
import type { Job } from '@vs/core';
import { CAPTION_STYLES, editCaptionPage, paginateWords, type CaptionWord, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';
import { formatDuration } from '@/lib/format';

type Lang = 'auto' | 'vi' | 'en';

interface Props {
  project: Project;
  change: (next: Project, why: string) => void;
  jobs: Job[];
  onError: (msg: string) => void;
}

/** Pages with the index of their first word, for the transcript editor. */
function pagesWithIndex(words: CaptionWord[], maxWords: number) {
  let i = 0;
  return paginateWords(words, { maxWords: Math.max(maxWords, 6) }).map((p) => {
    const start = i;
    i += p.words.length;
    return { ...p, start };
  });
}

export function CaptionsPanel({ project, change, jobs, onError }: Props) {
  const t = useT();
  const [lang, setLang] = useState<Lang>('auto');
  const [waiting, setWaiting] = useState<string[] | null>(null);
  const captions = project.captions;

  async function request(force: boolean) {
    const res = await fetch(`/api/projects/${project.id}/captions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang, force }),
    });
    const data = await res.json();
    if (res.status === 202) setWaiting(data.jobIds);
    else if (res.ok) {
      setWaiting(null);
      change(data.timeline, 'captions');
    } else {
      setWaiting(null);
      onError(data.error);
    }
  }

  // When every transcribe job we wait for has finished, ask again to get the captions.
  const watched = waiting ? jobs.filter((j) => waiting.includes(j.id)) : [];
  const allDone = waiting !== null && watched.length === waiting.length && watched.every((j) => j.status === 'done' || j.status === 'failed');
  const failed = watched.find((j) => j.status === 'failed');
  useEffect(() => {
    if (!allDone || failed) return;
    const id = setTimeout(() => void request(false), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone, failed]);

  const pages = useMemo(() => (captions ? pagesWithIndex(captions.words, captions.maxWordsPerPage) : []), [captions]);
  const setCaptions = (patch: Partial<NonNullable<Project['captions']>>, why: string) => captions && change({ ...project, captions: { ...captions, ...patch } }, why);

  if (waiting && failed && allDone) {
    return (
      <div className="space-y-2" role="alert">
        <p className="line-clamp-3 text-sm text-danger">{t('common.error', { msg: failed.error ?? 'whisper failed' })}</p>
        <button type="button" className="btn-ghost" onClick={() => setWaiting(null)}>
          {t('common.cancel')}
        </button>
      </div>
    );
  }

  if (waiting) {
    const left = waiting.length - watched.filter((j) => j.status === 'done').length;
    return (
      <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
        <Loader2 size={16} className="animate-spin text-primary" aria-hidden />
        {t('captions.working', { n: Math.max(1, left) })}
      </p>
    );
  }

  if (!captions) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">{t('editor.captions.none')}</p>
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="cap-lang">
            {t('captions.lang')}
          </label>
          <select
            id="cap-lang"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            className="min-h-10 rounded-lg border border-line bg-card px-2 text-sm"
          >
            {(['auto', 'vi', 'en'] as const).map((l) => (
              <option key={l} value={l}>
                {t(`captions.lang.${l}`)}
              </option>
            ))}
          </select>
          <button type="button" className="btn-primary flex-1" onClick={() => void request(false)}>
            <CaptionsIcon size={16} aria-hidden /> {t('captions.generate')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {CAPTION_STYLES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={captions.styleId === c}
            onClick={() => setCaptions({ styleId: c }, `captions: ${c}`)}
            className={`min-h-9 cursor-pointer rounded-full border px-3 text-sm ${
              captions.styleId === c ? 'border-primary bg-primary/15 text-primary' : 'border-line bg-card hover:bg-card-hover'
            }`}
          >
            {t(`caption.${c}`)}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-muted">
          {t('captions.position')}
          <input
            type="range"
            min={10}
            max={90}
            value={captions.y}
            onChange={(e) => setCaptions({ y: Number(e.target.value) }, 'caption position')}
            className="mt-1 w-full accent-[var(--color-primary)]"
          />
        </label>
        <label className="text-xs text-muted">
          {t('captions.perPage')}
          <select
            value={captions.maxWordsPerPage}
            onChange={(e) => setCaptions({ maxWordsPerPage: Number(e.target.value) }, 'words per page')}
            className="mt-1 block min-h-9 w-full rounded-lg border border-line bg-card px-2 text-sm text-fg"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs text-muted">
            {t('captions.transcript')} · {t(`captions.lang.${captions.lang}`)} · {t('captions.words', { n: captions.words.length })}
          </span>
          <span className="flex gap-1">
            <button type="button" className="cursor-pointer rounded p-1.5 text-muted hover:text-fg" onClick={() => void request(true)} title={t('captions.regenerate')} aria-label={t('captions.regenerate')}>
              <RotateCcw size={14} aria-hidden />
            </button>
            <button type="button" className="cursor-pointer rounded p-1.5 text-muted hover:text-danger" onClick={() => change({ ...project, captions: undefined }, 'remove captions')} title={t('captions.remove')} aria-label={t('captions.remove')}>
              <X size={14} aria-hidden />
            </button>
          </span>
        </div>
        {pages.length === 0 ? (
          <p className="text-sm text-muted">{t('captions.empty')}</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-muted">{t('captions.transcript.hint')}</p>
            <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {pages.map((p) => {
                const text = p.words.map((w) => w.text).join(' ');
                return (
                  <li key={`${p.start}-${text}`} className="flex items-start gap-2">
                    <span className="w-10 shrink-0 pt-2 text-right text-[11px] text-muted tabular-nums">{formatDuration(p.startMs)}</span>
                    <input
                      defaultValue={text}
                      aria-label={`${t('captions.transcript')} ${formatDuration(p.startMs)}`}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                      onBlur={(e) => {
                        if (e.target.value.trim() === text) return;
                        setCaptions({ words: editCaptionPage(captions.words, p.start, p.words.length, e.target.value) }, 'edit transcript');
                      }}
                      className="min-h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-card px-2 text-sm outline-none focus:border-primary"
                    />
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
