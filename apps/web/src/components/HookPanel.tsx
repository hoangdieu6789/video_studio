'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Scissors, Sparkles, TriangleAlert } from 'lucide-react';
import type { Job } from '@vs/core';
import { applyHookFix, hookCheck, setHook, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/translate';
import { useLive } from '@/lib/live';

/** Hook check with one-click fixes, plus 3 hook ideas from Claude. */
export function HookPanel({ project, change, onHook }: { project: Project; change: (p: Project, why: string) => void; onHook: (text: string) => void }) {
  const t = useT();
  const live = useLive();
  const check = hookCheck(project);
  const [jobId, setJobId] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const status = jobId ? live.jobs.find((j) => j.id === jobId)?.status : undefined;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') return setError(full.error ?? 'failed');
      setIdeas((full.result as { hooks: string[] }).hooks);
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status]);

  async function suggest() {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/hooks`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(data.error);
  }

  const tone = check.score >= 85 ? 'text-ok' : check.score >= 60 ? 'text-warn' : 'text-danger';
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className={`text-2xl font-bold tabular-nums ${tone}`}>{check.score}</span>
        <span className="text-xs text-muted">{t('hookcheck.scoreHint')}</span>
      </div>
      {check.issues.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ok">
          <CheckCircle2 size={14} aria-hidden /> {t('hookcheck.ok')}
        </p>
      ) : (
        <ul className="space-y-2">
          {check.issues.map((i) => (
            <li key={i.id} className="rounded-lg bg-card px-3 py-2 text-sm">
              <div className="flex gap-2">
                <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                <span>{t(`hookcheck.${i.id}` as MessageKey, { s: (i.seconds ?? 0).toFixed(1) })}</span>
              </div>
              {i.fix ? (
                <button type="button" className="btn-ghost mt-2 min-h-8 px-3 text-xs" onClick={() => change(applyHookFix(project, i.fix!), `fix ${i.id}`)}>
                  <Scissors size={12} aria-hidden /> {t(i.fix.kind === 'trimStart' ? 'hookcheck.fixStart' : 'hookcheck.fixEnd', { s: (i.fix.ms / 1000).toFixed(1) })}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn-ghost w-full" disabled={Boolean(jobId)} onClick={() => void suggest()}>
        {jobId ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />} {t('hookcheck.suggest')}
      </button>
      {ideas.length ? (
        <div className="flex flex-wrap gap-2">
          {ideas.map((h) => (
            <button
              key={h}
              type="button"
              className="cursor-pointer rounded-full bg-card px-3 py-1 text-sm hover:bg-primary/15 hover:text-primary"
              onClick={() => {
                change(setHook(project, h), 'hook idea');
                onHook(h);
              }}
            >
              {h}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {t('common.error', { msg: error })}
        </p>
      ) : null}
    </div>
  );
}
