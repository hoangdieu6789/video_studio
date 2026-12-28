'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, Check } from 'lucide-react';
import type { Retention, RetentionIssue } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/translate';

const ISSUE_STYLE: Record<RetentionIssue, string> = {
  hook: 'bg-danger/15 text-danger',
  middle: 'bg-warn/15 text-warn',
  payoff: 'bg-warn/15 text-warn',
  good: 'bg-ok/15 text-ok',
  unknown: 'bg-card text-muted',
};

/** Small retention curve (watch ratio over the video). 1.0 = everyone who started is still watching. */
function Sparkline({ curve }: { curve: [number, number][] }) {
  const max = Math.max(1.2, ...curve.map((c) => c[1]));
  const pts = curve.map(([x, y]) => `${(x * 100).toFixed(1)},${(30 - (y / max) * 30).toFixed(1)}`).join(' ');
  const one = 30 - 30 / max;
  return (
    <svg viewBox="0 0 100 30" className="h-8 w-28 text-primary" preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2="100" y1={one} y2={one} className="stroke-line" strokeDasharray="2 2" strokeWidth="0.6" />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Retention numbers for a published post, the diagnosis, and fields for numbers typed in from Studio. */
export function RetentionPanel({ postId, retention, diagnosis }: { postId: string; retention: Retention | null; diagnosis: { issue: RetentionIssue; dropAtS: number | null } | null }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [swipe, setSwipe] = useState(retention?.swipePct?.toString() ?? '');
  const [avg, setAvg] = useState(retention?.avgViewPct?.toString() ?? '');
  const [saved, setSaved] = useState(false);

  async function save() {
    const body: Record<string, unknown> = { action: 'retention' };
    if (swipe !== '') body.swipePct = Number(swipe);
    if (avg !== '') body.avgViewPct = Number(avg);
    const res = await fetch(`/api/posts/${postId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) {
      setSaved(true);
      router.refresh();
    }
  }

  const field = 'mt-1 block w-20 rounded-lg border border-line bg-card px-2 py-1 text-sm tabular-nums outline-none focus:border-primary';
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
      {retention?.curve?.length ? <Sparkline curve={retention.curve} /> : null}
      {retention?.swipePct != null ? <span>{t('ret.viewed', { n: Math.round(retention.swipePct) })}</span> : null}
      {retention?.avgViewPct != null ? <span>{t('ret.avg', { n: Math.round(retention.avgViewPct) })}</span> : null}
      {retention?.subsGained ? <span>{t('ret.subs', { n: retention.subsGained })}</span> : null}
      {diagnosis && diagnosis.issue !== 'unknown' ? (
        <span className={`rounded-full px-2 py-0.5 ${ISSUE_STYLE[diagnosis.issue]}`} title={t(`ret.fix.${diagnosis.issue}` as MessageKey)}>
          {t(`ret.issue.${diagnosis.issue}` as MessageKey, { s: diagnosis.dropAtS ?? 0 })}
        </span>
      ) : null}
      {diagnosis && diagnosis.issue !== 'unknown' && diagnosis.issue !== 'good' ? <span className="text-muted">{t(`ret.fix.${diagnosis.issue}` as MessageKey)}</span> : null}
      <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex cursor-pointer items-center gap-1 text-muted hover:text-fg">
        <Activity size={12} aria-hidden /> {t('ret.enter')}
      </button>
      {open ? (
        <form
          className="flex w-full flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            {t('ret.swipeField')}
            <input type="number" min={0} max={100} step="0.1" value={swipe} onChange={(e) => setSwipe(e.target.value)} className={field} />
          </label>
          <label>
            {t('ret.avgField')}
            <input type="number" min={0} max={1000} step="0.1" value={avg} onChange={(e) => setAvg(e.target.value)} className={field} />
          </label>
          <button type="submit" className="btn-ghost min-h-8 px-3 text-xs">
            {saved ? <Check size={12} className="text-ok" aria-hidden /> : null} {t('money.save')}
          </button>
          <span className="basis-full text-muted">{t('ret.where')}</span>
        </form>
      ) : null}
    </div>
  );
}
