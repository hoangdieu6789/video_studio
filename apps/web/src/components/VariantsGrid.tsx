'use client';

import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Player } from '@remotion/player';
import { Bot, Loader2, ShieldAlert, Wand2 } from 'lucide-react';
import type { Asset, Job } from '@vs/core';
import { projectDurationFrames, type Project } from '@vs/timeline';
import { Main, type RenderProps } from '@vs/remotion';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';
import { formatDuration } from '@/lib/format';

export interface VariantCard {
  id: string;
  name: string;
  timeline: Project;
  durationMs: number;
}

function Preview({ project, assets }: { project: Project; assets: Asset[] }) {
  const inputProps: RenderProps = useMemo(() => {
    const map: RenderProps['assets'] = {};
    for (const a of assets) map[a.id] = { url: `/api/assets/${a.id}/file?variant=proxy`, kind: a.kind };
    return { project, assets: map, durationInFrames: projectDurationFrames(project) };
  }, [project, assets]);
  return (
    <Player
      component={Main}
      inputProps={inputProps}
      durationInFrames={Math.max(1, inputProps.durationInFrames)}
      fps={project.fps}
      compositionWidth={project.width}
      compositionHeight={project.height}
      style={{ width: '100%', height: '100%' }}
      controls
      acknowledgeRemotionLicense
    />
  );
}

export function VariantsGrid({ cards, assets, waitJobId, lastPlan }: { cards: VariantCard[]; assets: Asset[]; waitJobId: string | null; lastPlan: Job | null }) {
  const t = useT();
  const router = useRouter();
  const live = useLive();
  const job = waitJobId ? (live.jobs.find((j) => j.id === waitJobId) ?? (lastPlan?.id === waitJobId ? lastPlan : undefined)) : undefined;
  const waiting = Boolean(waitJobId) && (!job || job.status === 'queued' || job.status === 'running');
  const status = job?.status;

  // Reload the server data once the plan job finishes.
  useEffect(() => {
    if (waitJobId && (status === 'done' || status === 'failed')) router.replace(`?`, { scroll: false });
  }, [status, waitJobId, router]);

  const result = (lastPlan?.result ?? null) as { planner?: string; warning?: string | null } | null;
  const warning = result?.warning ?? null;

  return (
    <div className="space-y-5">
      {waiting ? (
        <p className="panel flex items-center gap-3 p-4 text-sm" aria-live="polite">
          <Loader2 size={18} className="animate-spin text-primary" aria-hidden /> {t('variants.working')}
        </p>
      ) : null}
      {!waiting && lastPlan?.status === 'failed' ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
          {t('common.error', { msg: lastPlan.error ?? '' })}
        </p>
      ) : null}
      {!waiting && result?.planner ? (
        <div className={`flex items-start gap-2 rounded-lg px-4 py-3 text-sm ${result.planner === 'claude' ? 'bg-primary/10 text-primary' : 'bg-warn/10 text-warn'}`}>
          {result.planner === 'claude' ? <Bot size={16} className="mt-0.5 shrink-0" aria-hidden /> : <Wand2 size={16} className="mt-0.5 shrink-0" aria-hidden />}
          <div>
            <div className="font-semibold">{result.planner === 'claude' ? t('variants.byClaude') : t('variants.byLocal')}</div>
            {warning === 'claude_login' ? <div className="text-xs opacity-90">{t('variants.loginHint')}</div> : null}
            {warning && warning !== 'claude_login' ? <div className="text-xs opacity-90">{t('variants.failedHint', { msg: warning.replace(/^claude_failed: /, '') })}</div> : null}
          </div>
        </div>
      ) : null}

      {cards.length === 0 && !waiting ? <p className="panel px-6 py-12 text-center text-muted">{t('variants.empty')}</p> : null}
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {cards.map((c) => (
          <li key={c.id} className="panel overflow-hidden">
            <div className="aspect-[9/16] bg-black">
              <Preview project={c.timeline} assets={assets} />
            </div>
            <div className="space-y-2 p-4">
              <div className="font-semibold leading-snug">{c.name}</div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-card px-2 py-1">{t(`style.${c.timeline.style}`)}</span>
                <span className="text-muted tabular-nums">{formatDuration(c.durationMs)}</span>
                {c.timeline.disclosure.syntheticScenes ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 py-1 text-warn">
                    <ShieldAlert size={12} aria-hidden /> {t('variants.label')}
                  </span>
                ) : null}
              </div>
              <Link href={`/projects/${c.id}`} className="btn-primary w-full">
                {t('variants.open')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
