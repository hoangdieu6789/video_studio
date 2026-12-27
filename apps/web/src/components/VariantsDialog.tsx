'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Sparkles, X } from 'lucide-react';
import { useT } from '@/lib/i18n/client';

export function VariantsDialog({ projectId, defaultLang, onClose }: { projectId: string; defaultLang: 'vi' | 'en'; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const [brief, setBrief] = useState('');
  const [count, setCount] = useState(4);
  const [lang, setLang] = useState<'vi' | 'en'>(defaultLang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    const res = await fetch(`/api/projects/${projectId}/variants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brief, count, lang }),
    });
    const job = await res.json();
    if (!res.ok) {
      setError(job.error);
      setBusy(false);
      return;
    }
    router.push(`/projects/${projectId}/variants?job=${job.id}`);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="vd-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form
        className="panel w-full max-w-lg space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="vd-title" className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles size={18} className="text-primary" aria-hidden /> {t('variants.button')}
          </h2>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-muted hover:text-fg" aria-label={t('common.cancel')}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <label className="block text-sm">
          {t('variants.brief')}
          <textarea
            autoFocus
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={t('variants.brief.placeholder')}
            className="mt-1 w-full rounded-lg border border-line bg-card p-3 text-sm outline-none focus:border-primary"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            {t('variants.count')}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="mt-1 block min-h-10 w-full rounded-lg border border-line bg-card px-2">
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('variants.lang')}
            <select value={lang} onChange={(e) => setLang(e.target.value as 'vi' | 'en')} className="mt-1 block min-h-10 w-full rounded-lg border border-line bg-card px-2">
              <option value="vi">{t('captions.lang.vi')}</option>
              <option value="en">{t('captions.lang.en')}</option>
            </select>
          </label>
        </div>
        {error ? <p className="text-sm text-danger">{t('common.error', { msg: error })}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}
            {t('variants.make', { n: count })}
          </button>
        </div>
      </form>
    </div>
  );
}
