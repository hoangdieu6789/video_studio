import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import type { MessageKey } from '@/lib/i18n/translate';
import type { setupSteps } from '@/lib/setup';
import { ProgressBar } from './ui';

type Setup = ReturnType<typeof setupSteps>;

/** First-run checklist on the dashboard (hidden once everything is done). */
export function SetupChecklist({ setup, t }: { setup: Setup; t: (k: MessageKey, v?: Record<string, string | number>) => string }) {
  if (setup.complete) return null;
  return (
    <section className="panel mb-6 p-5" aria-labelledby="setup-h">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id="setup-h" className="font-semibold">
          {t('setup.title')}
        </h2>
        <span className="text-xs tabular-nums text-muted">{t('setup.progress', { done: setup.done, total: setup.steps.length })}</span>
      </div>
      <ProgressBar value={setup.done / setup.steps.length} label={t('setup.title')} />
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {setup.steps.map((s) => {
          const title = t(`setup.${s.id}` as MessageKey);
          const hintKey = `setup.${s.id}.hint` as MessageKey;
          const hint = s.done || s.href ? null : t(hintKey);
          const isNext = setup.next?.id === s.id;
          const body = (
            <>
              {s.done ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden /> : <Circle size={16} className={`mt-0.5 shrink-0 ${isNext ? 'text-primary' : 'text-muted'}`} aria-hidden />}
              <span className="min-w-0">
                <span className={`block ${s.done ? 'text-muted line-through' : ''}`}>{title}</span>
                {hint ? <code className="mt-0.5 block break-words text-[11px] text-muted">{hint}</code> : null}
              </span>
              {!s.done && s.href ? <ArrowRight size={14} className="ml-auto mt-0.5 shrink-0 text-muted" aria-hidden /> : null}
            </>
          );
          const cls = `flex gap-2 rounded-lg px-3 py-2 text-sm ${isNext ? 'bg-primary/10' : 'bg-card'}`;
          return (
            <li key={s.id}>
              {!s.done && s.href ? (
                <Link href={s.href} className={`${cls} hover:bg-primary/15`}>
                  {body}
                </Link>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
