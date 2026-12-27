import { CheckCircle2 } from 'lucide-react';
import type { Milestone } from '@vs/core';
import type { MessageKey } from '@/lib/i18n/translate';
import { ProgressBar } from './ui';
import { AudienceInput } from './AudienceInput';

type T = (k: MessageKey, v?: Record<string, string | number>) => string;

/** Money milestones a Vietnam-based creator can reach, in order. The next one is highlighted. */
export function MoneyMilestones({ milestones, tiktok, t }: { milestones: Milestone[]; tiktok: number | null; t: T }) {
  const next = milestones.find((m) => !m.done);
  return (
    <section className="panel mb-6 p-5" aria-labelledby="money-h">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="money-h" className="font-semibold">
            {t('money.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-muted">{t('money.subtitle')}</p>
        </div>
        <AudienceInput current={tiktok} />
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {milestones.map((m) => {
          const title = t(`money.${m.id}` as MessageKey);
          const isNext = next?.id === m.id;
          return (
            <li key={m.id} className={`rounded-xl p-3 ${isNext ? 'bg-primary/10 ring-1 ring-primary/40' : 'bg-card'}`}>
              <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                {m.done ? <CheckCircle2 size={14} className="shrink-0 text-ok" aria-hidden /> : null}
                <span>{title}</span>
              </div>
              <p className="mb-2 text-xs text-muted">{t(`money.${m.id}.need` as MessageKey)}</p>
              <ProgressBar value={m.ratio} label={title} />
              <p className="mt-2 text-xs tabular-nums text-muted">
                {m.done ? t('money.done') : !m.known ? t('money.unknown') : m.etaDays === null ? t('money.noEta') : t('money.eta', { n: m.etaDays })}
              </p>
              <p className="mt-1 text-xs">{t(`money.${m.id}.unlocks` as MessageKey)}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-muted">{t('money.notVn')}</p>
    </section>
  );
}
