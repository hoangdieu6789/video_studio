import Link from 'next/link';
import { CircleDollarSign, Clock, Eye, Plus, TrendingUp, Upload, UserPlus, Wallet } from 'lucide-react';
import { goalProgress } from '@vs/core';
import { Page, PageHeader, ProgressBar } from '@/components/ui';
import { StatusPanel } from '@/components/StatusPanel';
import { checkHealth } from '@/lib/health';
import { getT, store } from '@/lib/server';
import { formatCompact, formatDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const { t, locale } = await getT();
  const s = store();
  const renders = s.renders.list().slice(0, 6);
  const projects = new Map(s.projects.list().map((p) => [p.id, p.name]));
  // Channel stats arrive with the publishing milestone (M4); until then the tracker starts at zero.
  const goal = goalProgress({ subscribers: 0, shortsViews90d: 0, watchHours12m: 0 }, new Date());

  const kpis = [
    { key: 'dash.views', icon: Eye },
    { key: 'dash.followers', icon: UserPlus },
    { key: 'dash.watch', icon: Clock },
    { key: 'dash.revenue', icon: CircleDollarSign },
    { key: 'dash.cost', icon: Wallet },
    { key: 'dash.profit', icon: TrendingUp },
  ] as const;

  return (
    <Page>
      <PageHeader
        title={t('dash.title')}
        subtitle={t('dash.subtitle')}
        actions={
          <>
            <Link href="/library" className="btn-ghost">
              <Upload size={16} aria-hidden /> {t('dash.quick.import')}
            </Link>
            <Link href="/library" className="btn-primary">
              <Plus size={16} aria-hidden /> {t('dash.quick.new')}
            </Link>
          </>
        }
      />

      <section aria-label="KPIs" className="mb-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {kpis.map(({ key, icon: Icon }) => (
            <div key={key} className="panel p-4">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium">{t(key)}</span>
                <Icon size={16} aria-hidden />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">—</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">{t('dash.noChannels')}</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="panel p-5 lg:col-span-2" aria-labelledby="goal">
          <h2 id="goal" className="mb-4 font-semibold">
            {t('dash.goal.title')}
          </h2>
          <div className="space-y-4">
            {[
              { label: t('dash.goal.subs'), p: goal.subscribers },
              { label: t('dash.goal.shorts'), p: goal.shortsViews },
              { label: t('dash.goal.hours'), p: goal.watchHours },
            ].map(({ label, p }) => (
              <div key={label}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span>{label}</span>
                  <span className="tabular-nums text-muted">
                    {formatCompact(p.current, locale)} / {formatCompact(p.target, locale)}
                  </span>
                </div>
                <ProgressBar value={p.ratio} label={label} />
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">{goal.etaDays === null ? t('dash.goal.noEta') : t('dash.goal.eta', { n: goal.etaDays })}</p>
          <p className="mt-1 text-xs text-warn">{t('dash.goal.change')}</p>
        </section>

        <StatusPanel initialHealth={checkHealth()} initialJobs={s.jobs.list({ limit: 8 })} />

        <section className="panel p-5 lg:col-span-3" aria-labelledby="recent">
          <h2 id="recent" className="mb-4 font-semibold">
            {t('dash.recent.title')}
          </h2>
          {renders.length === 0 ? (
            <p className="text-sm text-muted">{t('dash.recent.empty')}</p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {renders.map((r) => (
                <li key={r.id}>
                  <Link href={`/projects/${r.projectId}`} className="group block">
                    <video src={`/api/renders/${r.id}/file`} poster={`/api/renders/${r.id}/file?variant=thumb`} preload="none" muted className="aspect-[9/16] w-full rounded-xl bg-black object-cover" />
                    <div className="mt-2 truncate text-sm font-medium group-hover:text-primary">{projects.get(r.projectId) ?? '—'}</div>
                    <div className="text-xs text-muted">
                      {t(`style.${r.style}` as never)} · {formatDuration(r.durationMs)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
