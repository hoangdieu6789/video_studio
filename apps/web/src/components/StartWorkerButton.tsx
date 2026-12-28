'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Power } from 'lucide-react';
import { useT } from '@/lib/i18n/client';

/** Start the worker from the app; then wait for it to report in and refresh the page. */
export function StartWorkerButton({ small = false }: { small?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'starting' | 'failed'>('idle');

  async function start() {
    setState('starting');
    const r = (await fetch('/api/worker/start', { method: 'POST' }).then((x) => x.json())) as { started: boolean; reason?: string };
    if (!r.started && r.reason === 'notFound') return setState('failed');
    // The worker writes its first heartbeat within a few seconds.
    for (let i = 0; i < 15; i++) {
      await new Promise((ok) => setTimeout(ok, 1000));
      const h = (await fetch('/api/health').then((x) => x.json())) as { worker: boolean };
      if (h.worker) {
        setState('idle');
        return router.refresh();
      }
    }
    setState('failed');
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={small ? 'btn-ghost min-h-8 px-2 text-xs' : 'btn-primary'} disabled={state === 'starting'} onClick={() => void start()}>
        {state === 'starting' ? <Loader2 size={small ? 12 : 16} className="animate-spin" aria-hidden /> : <Power size={small ? 12 : 16} aria-hidden />}{' '}
        {state === 'starting' ? t('worker.starting') : t('worker.start')}
      </button>
      {state === 'failed' ? (
        <span role="alert" className="text-xs text-danger">
          {t('worker.failed')}
        </span>
      ) : null}
    </span>
  );
}
