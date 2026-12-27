'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { useT } from '@/lib/i18n/client';

/** Type today's TikTok follower count (TikTok has no API for this app). */
export function AudienceInput({ current }: { current: number | null }) {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState(current === null ? '' : String(current));
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function save() {
    const followers = Number(value);
    if (!Number.isFinite(followers) || followers < 0) return;
    setState('saving');
    const res = await fetch('/api/audience', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'tiktok', followers: Math.round(followers) }) });
    setState(res.ok ? 'saved' : 'idle');
    if (res.ok) router.refresh();
  }

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="text-xs text-muted">
        {t('money.tiktokInput')}
        <input
          type="number"
          min={0}
          inputMode="numeric"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setState('idle');
          }}
          className="mt-1 block w-32 rounded-lg border border-line bg-card px-2 py-1.5 text-sm text-fg tabular-nums outline-none focus:border-primary"
        />
      </label>
      <button type="submit" className="btn-ghost min-h-9 px-3 text-sm" disabled={value === '' || state === 'saving'}>
        {state === 'saving' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : state === 'saved' ? <Check size={14} className="text-ok" aria-hidden /> : null}
        {t('money.save')}
      </button>
    </form>
  );
}
