import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';
import type { NextStep } from '@vs/core';
import type { MessageKey } from '@/lib/i18n/translate';
import { StartWorkerButton } from './StartWorkerButton';

type T = (k: MessageKey, v?: Record<string, string | number>) => string;

/** The 1-3 things to do today, each with a reason and one button. */
export function NextStepCard({ steps, t }: { steps: NextStep[]; t: T }) {
  return (
    <section className="panel mb-6 border-primary/40 p-5" aria-labelledby="next-h">
      <h2 id="next-h" className="mb-3 flex items-center gap-2 font-semibold">
        <Compass size={16} aria-hidden /> {t('next.title')}
      </h2>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${i === 0 ? 'bg-primary text-on-primary' : 'bg-card text-muted'}`}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{t(`next.${s.id}` as MessageKey, s.params)}</div>
              <div className="text-xs text-muted">{t(`next.${s.id}.why` as MessageKey, s.params)}</div>
            </div>
            {s.action === 'startWorker' ? (
              <StartWorkerButton />
            ) : s.href ? (
              <Link href={s.href} className={i === 0 ? 'btn-primary' : 'btn-ghost'}>
                {t(`next.${s.id}.go` as MessageKey)} <ArrowRight size={16} aria-hidden />
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
