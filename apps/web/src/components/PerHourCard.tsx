import { Clock } from 'lucide-react';
import type { HourGroup, PerHour } from '@vs/core/per-hour';
import type { MessageKey } from '@/lib/i18n/translate';
import { formatCompact } from '@/lib/format';
import { ProgressBar } from './ui';

type T = (k: MessageKey, v?: Record<string, string | number>) => string;

/** Money and views per hour of editing, and which kind of video pays back the time best. */
export function PerHourCard({
  data,
  t,
  locale,
  labelFor,
  titleOf,
}: {
  data: PerHour;
  t: T;
  locale: string;
  labelFor: (kind: 'style' | 'lang' | 'platform', key: string) => string;
  titleOf: (postId: string) => string;
}) {
  const money = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
  const hours = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
  const groups: { kind: 'style' | 'lang' | 'platform'; title: string; rows: HourGroup[] }[] = [
    { kind: 'style', title: t('dash.compare.style'), rows: data.byStyle },
    { kind: 'platform', title: t('dash.compare.platform'), rows: data.byPlatform },
    { kind: 'lang', title: t('dash.compare.lang'), rows: data.byLang },
  ];
  return (
    <section className="panel mb-6 p-5" aria-labelledby="perhour-h">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="perhour-h" className="flex items-center gap-2 font-semibold">
            <Clock size={16} aria-hidden /> {t('perhour.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-muted">{t('perhour.subtitle')}</p>
        </div>
        <dl className="flex gap-6 text-right">
          <div>
            <dt className="text-xs text-muted">{t('perhour.hours')}</dt>
            <dd className="text-2xl font-bold tabular-nums">{hours(data.hours)} h</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('perhour.profit')}</dt>
            <dd className={`text-2xl font-bold tabular-nums ${data.profitPerHour !== null && data.profitPerHour < 0 ? 'text-danger' : ''}`}>{data.profitPerHour === null ? '—' : money(data.profitPerHour)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('perhour.views')}</dt>
            <dd className="text-2xl font-bold tabular-nums">{data.viewsPerHour === null ? '—' : formatCompact(data.viewsPerHour, locale)}</dd>
          </div>
        </dl>
      </div>
      {data.hours === 0 ? (
        <p className="text-sm text-muted">{t('perhour.empty')}</p>
      ) : !data.enough ? (
        <p className="text-sm text-muted">{t('perhour.notEnough', { m: Math.round(data.hours * 60) })}</p>
      ) : (
        <>
          {data.bestStyle ? <p className="mb-4 text-sm">{t('perhour.best', { style: labelFor('style', data.bestStyle), n: formatCompact(data.byStyle[0]!.viewsPerHour, locale) })}</p> : null}
          <div className="grid gap-5 sm:grid-cols-3">
            {groups.map((g) => {
              const max = Math.max(1, ...g.rows.map((r) => r.viewsPerHour));
              return (
                <div key={g.kind}>
                  <h3 className="label mb-2">{g.title}</h3>
                  {g.rows.length === 0 ? (
                    <p className="text-xs text-muted">—</p>
                  ) : (
                    <ul className="space-y-2">
                      {g.rows.map((r) => (
                        <li key={r.key} className="text-sm">
                          <div className="mb-1 flex justify-between gap-2">
                            <span className="truncate">{labelFor(g.kind, r.key)}</span>
                            <span className="shrink-0 text-xs tabular-nums text-muted">
                              {t('perhour.row', { n: formatCompact(r.viewsPerHour, locale), h: hours(r.hours) })}
                              {r.earnedPerHour > 0 ? <span className="ml-1 text-ok">· {money(r.earnedPerHour)}/h</span> : null}
                            </span>
                          </div>
                          <ProgressBar value={r.viewsPerHour / max} label={labelFor(g.kind, r.key)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
          {data.topEarners.length ? (
            <div className="mt-5">
              <h3 className="label mb-2">{t('perhour.topEarners')}</h3>
              <ul className="space-y-1 text-sm">
                {data.topEarners.map((e) => (
                  <li key={e.postId} className="flex justify-between gap-3">
                    <span className="truncate">{titleOf(e.postId)}</span>
                    <span className="shrink-0 tabular-nums text-muted">{t('perhour.earnerRow', { usd: money(e.earnedUsd), h: hours(e.hours), rate: money(e.perHour) })}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {data.unpostedHours > 0 ? <p className="mt-4 text-xs text-warn">{t('perhour.unposted', { h: hours(data.unpostedHours) })}</p> : null}
        </>
      )}
    </section>
  );
}
