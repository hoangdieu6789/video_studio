'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Download, ExternalLink, Loader2, Plus, RotateCcw, Send, ShieldAlert, ShoppingBag, Trash2, X } from 'lucide-react';
import type { Account, Post, RenderRow, Retention, RetentionIssue } from '@vs/core';
import { useLocale, useT } from '@/lib/i18n/client';
import { formatCompact, formatDuration } from '@/lib/format';
import { RetentionPanel } from './RetentionPanel';

type Platform = Post['platform'];
type RenderItem = RenderRow & { projectName: string; lang: 'en' | 'vi' };
type ProductItem = { id: string; name: string };
type PostItem = Post & { productId: string | null; sales: { units: number; commissionVnd: number } | null; views: number | null; projectName: string; retention: Retention | null; diagnosis: { issue: RetentionIssue; dropAtS: number | null } | null };

const UPLOAD_PAGES: Record<Platform, string> = {
  youtube: 'https://studio.youtube.com',
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/reels/create',
};

const STATUS_STYLE: Record<Post['status'], string> = {
  queued: 'bg-card text-muted',
  uploading: 'bg-accent/15 text-accent',
  published: 'bg-ok/15 text-ok',
  manual_required: 'bg-warn/15 text-warn',
  failed: 'bg-danger/15 text-danger',
};

function PostForm({ render, accounts, onClose }: { render: RenderItem; accounts: Account[]; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const yt = accounts.filter((a) => a.platform === 'youtube');
  const [platform, setPlatform] = useState<Platform>(yt.length ? 'youtube' : 'tiktok');
  const [lang, setLang] = useState<'en' | 'vi'>(render.lang);
  const [accountId, setAccountId] = useState(yt[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hashtags, setHashtags] = useState('');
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

  // Fill suggestions when the platform or language changes (the user can edit them).
  useEffect(() => {
    let live = true;
    fetch(`/api/posts/suggest?renderId=${render.id}&platform=${platform}&lang=${lang}`)
      .then((r) => r.json())
      .then((s) => {
        if (!live) return;
        setTitle(s.title ?? '');
        setDescription(s.description ?? '');
        setHashtags((s.hashtags ?? []).join(' '));
        setAiLabel(Boolean(s.aiLabel));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [render.id, platform, lang]);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        renderId: render.id,
        platform,
        accountId: platform === 'youtube' ? accountId || null : null,
        lang,
        title,
        description,
        hashtags: hashtags.split(/\s+/).filter(Boolean).map((h) => (h.startsWith('#') ? h : `#${h}`)),
        privacy,
        aiLabel,
        scheduledAt: later && when ? new Date(when).toISOString() : null,
      }),
    });
    setBusy(false);
    if (!res.ok) return setError((await res.json()).error);
    onClose();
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
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            {t('pub.platform')}
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} className={field}>
              <option value="youtube">YouTube Shorts</option>
              <option value="tiktok">TikTok</option>
              <option value="instagram">Instagram Reels</option>
              <option value="facebook">Facebook Reels</option>
            </select>
          </label>
          <label className="text-sm">
            {t('pub.lang')}
            <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'vi')} className={field}>
              <option value="en">English</option>
              <option value="vi">Tiếng Việt</option>
            </select>
          </label>
        </div>
        {platform === 'youtube' ? (
          yt.length ? (
            <label className="block text-sm">
              {t('pub.channel')}
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field}>
                {yt.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.handle}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">{t('pub.noChannel')}</p>
          )
        ) : null}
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
        </label>
        <div className="grid grid-cols-2 gap-3">
          {platform === 'youtube' ? (
            <label className="text-sm">
              {t('pub.privacy')}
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
        {error ? <p className="text-sm text-danger">{t('common.error', { msg: error })}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn-primary" disabled={busy || (platform === 'youtube' && !yt.length)}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />} {t('pub.save')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Units sold by this video (typed in from TikTok Shop); commission is estimated from the product. */
function SalesInput({ postId, sales }: { postId: string; sales: PostItem['sales'] }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [units, setUnits] = useState('');
  const vnd = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
  return (
    <span className="flex items-center gap-2">
      {sales ? <span className="tabular-nums">{t('shop.postSold', { n: sales.units, vnd: vnd(sales.commissionVnd) })}</span> : null}
      <input
        type="number"
        min={1}
        value={units}
        onChange={(e) => setUnits(e.target.value)}
        placeholder={t('shop.units')}
        aria-label={t('shop.units')}
        className="w-24 rounded-lg border border-line bg-card px-2 py-1 text-xs outline-none focus:border-primary"
      />
      <button
        type="button"
        className="btn-ghost min-h-8 px-2 text-xs"
        disabled={!Number(units)}
        onClick={async () => {
          await fetch('/api/shop/sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId, units: Number(units) }) });
          setUnits('');
          router.refresh();
        }}
      >
        {t('shop.record')}
      </button>
    </span>
  );
}

function PostRow({ p, products }: { p: PostItem; products: ProductItem[] }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const caption = [p.title, p.description, p.hashtags.join(' ')].filter(Boolean).join('\n\n');
  const [shopError, setShopError] = useState<string | null>(null);
  const act = async (body: object) => {
    const res = await fetch(`/api/posts/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok && 'productId' in body) setShopError(((await res.json()) as { error: string }).error);
    else setShopError(null);
    router.refresh();
  };
  return (
    <li className="panel flex flex-wrap items-center gap-4 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/renders/${p.renderId}/file?variant=thumb`} alt="" className="h-20 w-12 shrink-0 rounded bg-black object-cover" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{p.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-full bg-card px-2 py-0.5 capitalize">{p.platform}</span>
          <span>{p.lang.toUpperCase()}</span>
          <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLE[p.status]}`}>{t(`pub.status.${p.status}`)}</span>
          {p.scheduledAt && p.status === 'queued' ? <span>{t('pub.scheduled', { when: new Date(p.scheduledAt).toLocaleString(locale) })}</span> : null}
          {p.views !== null ? <span>{t('pub.views', { n: formatCompact(p.views, locale) })}</span> : null}
          {p.aiLabel ? <ShieldAlert size={12} className="text-warn" aria-label={t('pub.aiLabel')} /> : null}
        </div>
        {p.status === 'failed' && p.error ? <p className="mt-1 line-clamp-2 text-xs text-danger">{p.error}</p> : null}
        {p.platform === 'tiktok' && products.length && p.status !== 'failed' ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-2">
              <ShoppingBag size={12} aria-hidden /> {t('shop.onPost')}
              <select
                value={p.productId ?? ''}
                onChange={(e) => void act({ action: 'product', productId: e.target.value || null })}
                className="rounded-lg border border-line bg-card px-2 py-1 text-xs outline-none focus:border-primary"
              >
                <option value="">{t('shop.none')}</option>
                {products.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.name}
                  </option>
                ))}
              </select>
            </label>
            {p.productId && p.status === 'manual_required' ? <span className="text-warn">{t('shop.postSteps')}</span> : null}
            {p.productId && p.status === 'published' ? <SalesInput postId={p.id} sales={p.sales} /> : null}
            {shopError ? <span role="alert" className="text-danger">{t(`shop.err.${shopError}` as never)}</span> : null}
          </div>
        ) : null}
        {p.status === 'published' ? <RetentionPanel postId={p.id} retention={p.retention} diagnosis={p.diagnosis} /> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {p.status === 'manual_required' ? (
          <>
            <a className="btn-ghost min-h-9 px-3 text-xs" href={`/api/renders/${p.renderId}/file?download`}>
              <Download size={14} aria-hidden /> {t('pub.download')}
            </a>
            <button
              type="button"
              className="btn-ghost min-h-9 px-3 text-xs"
              onClick={() => {
                void navigator.clipboard.writeText(caption);
                setCopied(true);
              }}
            >
              {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? t('pub.copied') : t('pub.copy')}
            </button>
            <a className="btn-ghost min-h-9 px-3 text-xs" href={UPLOAD_PAGES[p.platform]} target="_blank" rel="noreferrer">
              <ExternalLink size={14} aria-hidden /> {t('pub.openUpload')}
            </a>
            <button type="button" className="btn-primary min-h-9 px-3 text-xs" onClick={() => void act({ action: 'markPosted', remoteUrl: '' })}>
              <Check size={14} aria-hidden /> {t('pub.markPosted')}
            </button>
          </>
        ) : null}
        {p.status === 'failed' ? (
          <button type="button" className="btn-ghost min-h-9 px-3 text-xs" onClick={() => void act({ action: 'retry' })}>
            <RotateCcw size={14} aria-hidden /> {t('pub.retry')}
          </button>
        ) : null}
        {p.remoteUrl ? (
          <a className="btn-ghost min-h-9 px-3 text-xs" href={p.remoteUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={14} aria-hidden /> {t('pub.view')}
          </a>
        ) : null}
        <button
          type="button"
          className="cursor-pointer rounded p-2 text-muted hover:text-danger"
          aria-label={t('common.delete')}
          onClick={async () => {
            await fetch(`/api/posts/${p.id}`, { method: 'DELETE' });
            router.refresh();
          }}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </div>
    </li>
  );
}

export function PublishClient({ renders, posts, accounts, products }: { renders: RenderItem[]; posts: PostItem[]; accounts: Account[]; products: ProductItem[] }) {
  const t = useT();
  const [form, setForm] = useState<RenderItem | null>(null);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
      <section aria-labelledby="ready-h">
        <h2 id="ready-h" className="label mb-3">
          {t('pub.ready')}
        </h2>
        {renders.length === 0 ? (
          <p className="panel p-6 text-sm text-muted">{t('pub.ready.empty')}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            {renders.map((r) => (
              <li key={r.id} className="panel overflow-hidden">
                {/* A video element shows the first frame when an older export has no cover image. */}
                <video src={`/api/renders/${r.id}/file#t=0.5`} poster={`/api/renders/${r.id}/file?variant=thumb`} preload="metadata" muted className="aspect-[9/16] w-full bg-black object-cover" />
                <div className="space-y-2 p-3">
                  <div className="truncate text-sm font-medium">{r.projectName}</div>
                  <div className="text-xs text-muted">
                    {t(`style.${r.style}` as never)} · {formatDuration(r.durationMs)}
                  </div>
                  <button type="button" className="btn-primary min-h-9 w-full whitespace-nowrap px-2 text-xs" onClick={() => setForm(r)}>
                    <Plus size={14} aria-hidden /> {t('pub.new')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="posts-h">
        <h2 id="posts-h" className="label mb-3">
          {t('pub.posts')}
        </h2>
        {posts.length === 0 ? <p className="panel p-6 text-sm text-muted">{t('pub.posts.empty')}</p> : <ul className="space-y-3">{posts.map((p) => <PostRow key={p.id} p={p} products={products} />)}</ul>}
      </section>
      {form ? <PostForm render={form} accounts={accounts} onClose={() => setForm(null)} /> : null}
    </div>
  );
}
