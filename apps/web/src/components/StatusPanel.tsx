'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Loader2 } from 'lucide-react';
import type { Job } from '@vs/core';
import type { Health } from '@/lib/health-types';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';
import { ProgressBar } from './ui';
import { StartWorkerButton } from './StartWorkerButton';

export function StatusPanel({ initialHealth, initialJobs }: { initialHealth: Health; initialJobs: Job[] }) {
  const t = useT();
  const live = useLive({ jobs: initialJobs });
  const [health, setHealth] = useState(initialHealth);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      fetch('/api/health')
        .then((r) => r.json())
        .then(setHealth)
        .catch(() => {});
    }, 10_000);
    return () => clearInterval(id);
  }, []);
  // Show running/waiting jobs, plus failures from the last 30 minutes.
  const recent = now - 30 * 60_000;
  const jobs = live.jobs.filter((j) => j.status === 'queued' || j.status === 'running' || (j.status === 'failed' && Date.parse(j.updatedAt) > recent)).slice(0, 5);
  const checks: { key: 'health.worker' | 'health.ffmpeg' | 'health.whisper' | 'health.claude' | 'health.gemini' | 'health.voicesVi'; ok: boolean; optional?: boolean; hint?: string }[] = [
    { key: 'health.worker', ok: health.worker, hint: health.worker ? undefined : t('health.workerHint') },
    { key: 'health.ffmpeg', ok: health.ffmpeg },
    { key: 'health.whisper', ok: health.whisper },
    { key: 'health.claude', ok: health.claude, hint: health.claude ? undefined : health.claudeInstalled ? t('health.claudeLogin') : t('health.claudeInstall') },
    { key: 'health.voicesVi', ok: health.voicesVi, optional: true, hint: health.voicesVi ? undefined : 'scripts/setup-voices.sh' },
    { key: 'health.gemini', ok: health.gemini, optional: true },
  ];
  return (
    <section className="panel p-5" aria-labelledby="status">
      <h2 id="status" className="mb-4 font-semibold">
        {t('dash.status.title')}
      </h2>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted">{t('dash.status.empty')}</p>
      ) : (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.id} className="text-sm">
              <div className="mb-1 flex justify-between">
                <span>{t(`job.${j.type}`)}</span>
                <span className={j.status === 'failed' ? 'text-danger' : 'text-muted'}>{t(`job.${j.status}`)}</span>
              </div>
              {j.status === 'failed' ? <p className="line-clamp-2 text-xs text-danger">{j.error}</p> : <ProgressBar value={j.progress} />}
            </li>
          ))}
        </ul>
      )}
      <h3 className="label mt-6 mb-2">{t('dash.status.health')}</h3>
      <ul className="space-y-1.5 text-sm">
        {checks.map((c) => (
          <li key={c.key} className="flex items-center gap-2">
            {c.ok ? (
              <CheckCircle2 size={16} className="text-ok" aria-hidden />
            ) : c.key === 'health.worker' ? (
              <Loader2 size={16} className="text-warn" aria-hidden />
            ) : (
              <CircleAlert size={16} className={c.optional ? 'text-muted' : 'text-warn'} aria-hidden />
            )}
            <span>{t(c.key)}</span>
            {c.key === 'health.worker' && !c.ok ? (
              <span className="ml-auto">
                <StartWorkerButton small />
              </span>
            ) : (
              <span className="ml-auto text-xs text-muted">
                {c.ok ? t('health.ok') : c.optional ? t('health.optional') : (c.hint ?? t('health.missing'))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
