'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Plus, RefreshCw, Trash2, MonitorPlay } from 'lucide-react';
import type { Account, MoneyEntry } from '@vs/core';
import { useLocale, useT } from '@/lib/i18n/client';

export function SettingsClient(props: { accounts: Account[]; money: MoneyEntry[]; googleReady: boolean; redirectUri: string; connected: boolean; error: string | null }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [kind, setKind] = useState<'revenue' | 'cost'>('revenue');
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [synced, setSynced] = useState(false);
  const usd = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(n);
  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';

  async function addMoney() {
    const res = await fetch('/api/money', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, source, amountUsd: Number(amount), date, note }) });
    if (res.ok) {
      setSource('');
      setAmount('');
      setNote('');
      router.refresh();
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="panel space-y-4 p-5" aria-labelledby="ch-h">
        <h2 id="ch-h" className="font-semibold">
          {t('set.channels')}
        </h2>
        {props.connected ? (
          <p className="flex items-center gap-2 rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">
            <CheckCircle2 size={16} aria-hidden /> {t('set.connectedOk')}
          </p>
        ) : null}
        {props.error ? (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {t('set.connectError', { msg: props.error })}
          </p>
        ) : null}
        <ul className="space-y-2">
          {props.accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-lg bg-card px-3 py-2 text-sm">
              <MonitorPlay size={18} className="text-danger" aria-hidden />
              <span className="flex-1 font-medium">{a.handle}</span>
              <span className="text-xs text-ok">{t('set.connected')}</span>
              <button
                type="button"
                className="cursor-pointer rounded p-1 text-muted hover:text-danger"
                aria-label={`${t('set.disconnect')} ${a.handle}`}
                onClick={async () => {
                  await fetch(`/api/accounts/${a.id}`, { method: 'DELETE' });
                  router.refresh();
                }}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {props.googleReady ? (
            <a href="/api/oauth/youtube/start" className="btn-primary">
              <MonitorPlay size={16} aria-hidden /> {t('set.connectYoutube')}
            </a>
          ) : (
            <button type="button" className="btn-primary" disabled>
              <MonitorPlay size={16} aria-hidden /> {t('set.connectYoutube')}
            </button>
          )}
          {props.accounts.length ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={async () => {
                await fetch('/api/stats/sync', { method: 'POST' });
                setSynced(true);
              }}
            >
              <RefreshCw size={16} aria-hidden /> {synced ? '✓' : t('set.syncNow')}
            </button>
          ) : null}
        </div>
        {!props.googleReady ? <p className="text-xs leading-relaxed text-muted">{t('set.youtubeSetup', { redirect: props.redirectUri })}</p> : null}
      </section>

      <section className="panel space-y-4 p-5" aria-labelledby="money-h">
        <div>
          <h2 id="money-h" className="font-semibold">
            {t('set.money')}
          </h2>
          <p className="mt-1 text-xs text-muted">{t('set.money.hint')}</p>
        </div>
        <form
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            void addMoney();
          }}
        >
          <label className="text-sm">
            {t('set.money.kind')}
            <select value={kind} onChange={(e) => setKind(e.target.value as 'revenue' | 'cost')} className={field}>
              <option value="revenue">{t('set.money.revenue')}</option>
              <option value="cost">{t('set.money.cost')}</option>
            </select>
          </label>
          <label className="text-sm">
            {t('set.money.source')}
            <input value={source} onChange={(e) => setSource(e.target.value)} required maxLength={40} placeholder="tiktok_shop" className={field} />
          </label>
          <label className="text-sm">
            {t('set.money.amount')}
            <input value={amount} onChange={(e) => setAmount(e.target.value)} required type="number" min="0" step="0.01" className={field} />
          </label>
          <label className="text-sm">
            {t('set.money.date')}
            <input value={date} onChange={(e) => setDate(e.target.value)} required type="date" className={field} />
          </label>
          <label className="col-span-2 text-sm sm:col-span-3">
            {t('set.money.note')}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={field} />
          </label>
          <button type="submit" className="btn-primary self-end">
            <Plus size={16} aria-hidden /> {t('set.money.add')}
          </button>
        </form>
        {props.money.length === 0 ? (
          <p className="text-sm text-muted">{t('set.money.empty')}</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {props.money.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="py-2 tabular-nums text-muted">{m.date}</td>
                  <td className="py-2">
                    {m.source}
                    {m.note ? <span className="text-muted"> · {m.note}</span> : null}
                  </td>
                  <td className={`py-2 text-right tabular-nums ${m.kind === 'cost' ? 'text-danger' : 'text-ok'}`}>
                    {m.kind === 'cost' ? '−' : '+'}
                    {usd(m.amountUsd)}
                  </td>
                  <td className="w-8 py-2 text-right">
                    <button
                      type="button"
                      className="cursor-pointer rounded p-1 text-muted hover:text-danger"
                      aria-label={t('common.delete')}
                      onClick={async () => {
                        await fetch(`/api/money/${m.id}`, { method: 'DELETE' });
                        router.refresh();
                      }}
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
