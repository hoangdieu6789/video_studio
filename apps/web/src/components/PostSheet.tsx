'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Send, ShieldAlert, X } from 'lucide-react';
import type { Account, Platform } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import { planPosts } from '@/lib/post-plan';

export type SheetRender = { id: string; projectId: string; projectName: string; lang: 'en' | 'vi' };

const PLATFORMS: { id: Platform; name: string }[] = [
  { id: 'tiktok', name: 'TikTok' },
  { id: 'youtube', name: 'YouTube Shorts' },
  { id: 'instagram', name: 'Instagram Reels' },
  { id: 'facebook', name: 'Facebook Reels' },
];

/**
 * Post one export to several platforms at once: one shared title / description / hashtags,
 * one post per ticked platform. TikTok and YouTube (when connected) are ticked by default.
 */
export function PostSheet({ render, accounts, onClose }: { render: SheetRender; accounts: Account[]; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const yt = accounts.filter((a) => a.platform === 'youtube');
  const [platforms, setPlatforms] = useState<Platform[]>(yt.length ? ['tiktok', 'youtube'] : ['tiktok']);
  const [lang, setLang] = useState<'en' | 'vi'>(render.lang);
  const [accountId, setAccountId] = useState(yt[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [shorts, setShorts] = useState(true);
  const [privacy, setPrivacy] = useState<'public' | 'unlisted' | 'private'>('public');
  const [aiLabel, setAiLabel] = useState(false);
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [orig, setOrig] = useState<{ level: 'ok' | 'medium' | 'high'; closest: { title: string; platform: string; score: number } | null } | null>(null);
  useEffect(() => {
    fetch(`/api/projects/${render.projectId}/originality`)
      .then((r) => r.json())
      .then(setOrig)
      .catch(() => {});
  }, [render.projectId]);

  // Suggestions for the language (TikTok text; YouTube gets #Shorts added on save).
  useEffect(() => {
    let live = true;
    fetch(`/api/posts/suggest?renderId=${render.id}&platform=tiktok&lang=${lang}`)
      .then((r) => r.json())
      .then((s) => {
        if (!live) return;
        setTitle(s.title ?? '');
        setDescription(s.description ?? '');
        setHashtags((s.hashtags ?? []).join(' '));
        setAiLabel(Boolean(s.aiLabel));
        setShorts(s.isShort !== false);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [render.id, lang]);

  const toggle = (p: Platform) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const ytBlocked = platforms.includes('youtube') && !yt.length;

  async function save() {
    setBusy(true);
    setError(null);
    const bodies = planPosts(
      { renderId: render.id, lang, title, description, hashtags, privacy, aiLabel, scheduledAt: later && when ? new Date(when).toISOString() : null, youtubeAccountId: accountId || null, shorts },
      platforms,
    );
    for (const body of bodies) {
      const res = await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) {
        setBusy(false);
        setError(`${PLATFORMS.find((p) => p.id === body.platform)?.name}: ${(await res.json()).error}`);
        return router.refresh();
      }
    }
    setBusy(false);
    onClose();
    router.push('/publish');
    router.refresh();
  }

  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="pf-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form
        className="panel w-full max-w-xl space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="pf-title" className="text-lg font-semibold">
            {t('pub.new')} · <span className="text-muted">{render.projectName}</span>
          </h2>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-muted hover:text-fg" aria-label={t('common.cancel')}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <fieldset className="text-sm">
          <legend>{t('pub.platforms')}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <label key={p.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 ${platforms.includes(p.id) ? 'border-primary bg-primary/10' : 'border-line'}`}>
                <input type="checkbox" checked={platforms.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}
              </label>
            ))}
          </div>
          {platforms.length > 1 ? <p className="mt-1 text-xs text-muted">{t('pub.multiHint', { n: platforms.length })}</p> : null}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            {t('pub.lang')}
            <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'vi')} className={field}>
              <option value="en">English</option>
              <option value="vi">Tiếng Việt</option>
            </select>
          </label>
          {platforms.includes('youtube') && yt.length ? (
            <label className="text-sm">
              {t('pub.channel')}
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field}>
                {yt.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.handle}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {ytBlocked ? <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">{t('pub.noChannel')}</p> : null}
        {orig && orig.level !== 'ok' && orig.closest ? (
          <p role="status" className={`flex gap-2 rounded-lg px-3 py-2 text-sm ${orig.level === 'high' ? 'bg-danger/10 text-danger' : 'bg-warn/10 text-warn'}`}>
            <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
            {t(orig.level === 'high' ? 'orig.high' : 'orig.medium', { title: orig.closest.title, platform: orig.closest.platform, n: Math.round(orig.closest.score * 100) })}
          </p>
        ) : null}
        <label className="block text-sm">
          {t('pub.titleField')} <span className="text-xs text-muted">({title.length}/100)</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required className={field} />
        </label>
        <label className="block text-sm">
          {t('pub.description')}
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={5000} className={field} />
        </label>
        <label className="block text-sm">
          {t('pub.hashtags')}
          <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} className={field} />
          {platforms.includes('youtube') && shorts ? <span className="mt-1 block text-xs text-muted">{t('pub.shortsTag')}</span> : null}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {platforms.includes('youtube') ? (
            <label className="text-sm">
              {t('pub.privacy')} <span className="text-xs text-muted">(YouTube)</span>
              <select value={privacy} onChange={(e) => setPrivacy(e.target.value as typeof privacy)} className={field}>
                {(['public', 'unlisted', 'private'] as const).map((p) => (
                  <option key={p} value={p}>
                    {t(`pub.privacy.${p}`)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div />
          )}
          <fieldset className="text-sm">
            <legend>{t('pub.when')}</legend>
            <div className="mt-1 flex gap-3">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={!later} onChange={() => setLater(false)} /> {t('pub.now')}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={later} onChange={() => setLater(true)} /> {t('pub.later')}
              </label>
            </div>
            {later ? <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required className={field} /> : null}
          </fieldset>
        </div>
        <label className="flex items-start gap-2 rounded-lg bg-card p-3 text-sm">
          <input type="checkbox" checked={aiLabel} onChange={(e) => setAiLabel(e.target.checked)} className="mt-1" />
          <span>
            <span className="flex items-center gap-1 font-medium">
              <ShieldAlert size={14} className="text-warn" aria-hidden /> {t('pub.aiLabel')}
            </span>
            <span className="text-xs text-muted">{t('pub.aiLabel.hint')}</span>
          </span>
        </label>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {t('common.error', { msg: error })}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn-primary" disabled={busy || platforms.length === 0 || ytBlocked}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />} {platforms.length > 1 ? t('pub.saveMany', { n: platforms.length }) : t('pub.save')}
          </button>
        </div>
      </form>
    </div>
  );
}
