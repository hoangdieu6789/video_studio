import Link from 'next/link';
import { AlertTriangle, CircleDollarSign, Clapperboard, Eye, Landmark, Plus, Sparkles, TrendingUp, Upload, UserPlus, Wallet } from 'lucide-react';
import { goalProgress, moneyMilestones, nextSteps, perHour, shopAccess, shoppableLeft, summarize } from '@vs/core';
import { Page, PageHeader, ProgressBar } from '@/components/ui';
import { MoneyMilestones } from '@/components/MoneyMilestones';
import { PerHourCard } from '@/components/PerHourCard';
import { NextStepCard } from '@/components/NextStepCard';
import { buildNextState } from '@/lib/next-state';
import { StatusPanel } from '@/components/StatusPanel';
import { SetupChecklist } from '@/components/SetupChecklist';
import { setupSteps } from '@/lib/setup';
import { checkHealth } from '@/lib/health';
import { config, getT, store } from '@/lib/server';
import { formatCompact, formatDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 28, 90] as const;
const PLATFORM_NAME: Record<string, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const usd = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Request time (server component, rendered per request). */
const requestTime = () => Date.now();

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { t, locale } = await getT();
  const { period } = await searchParams;
  const periodDays = PERIODS.find((p) => String(p) === period) ?? 28;
  const s = store();
  const now = requestTime();
  const renders = s.renders.list().slice(0, 6);
  const projects = new Map(s.projects.list().map((p) => [p.id, p.name]));
  const styles = new Map(s.renders.list().map((r) => [r.id, r.style]));
  const yt = s.accounts.list().find((a) => a.platform === 'youtube');
  const summary = summarize({
    now,
    periodDays,
    posts: s.posts.list({ limit: 1000 }),
    latestMetrics: s.metrics.latest(),
    styleOf: (p) => styles.get(p.renderId) ?? 'clean',
    money: s.money.totals(isoDay(now - periodDays * 864e5), isoDay(now)),
    // Until the audience split is read from Analytics, assume half of revenue is from US viewers.
    usShare: 0.5,
    channels: yt ? s.channels.history(yt.id) : [],
  });
  const ch = summary.channel;
  const goal = goalProgress(
    {
      subscribers: ch?.subscribers ?? 0,
      shortsViews90d: ch?.shortsViews90d ?? 0,
      watchHours12m: ch?.watchHours12m ?? 0,
      subscribersPerDay: ch?.subscribersPerDay,
      shortsViewsPerDay: ch?.shortsViewsPerDay,
    },
    new Date(),
  );
  const tiktok = s.audience.latest('tiktok');
  const milestones = moneyMilestones(
    {
      subscribers: ch?.subscribers ?? 0,
      shortsViews90d: ch?.shortsViews90d ?? 0,
      watchHours12m: ch?.watchHours12m ?? 0,
      subscribersPerDay: ch?.subscribersPerDay,
      shortsViewsPerDay: ch?.shortsViewsPerDay,
      tiktokFollowers: tiktok?.followers,
      tiktokFollowersPerDay: tiktok?.perDay ?? undefined,
    },
    new Date(),
  );
  const health = checkHealth();
  const setup = setupSteps(health, {
    assets: s.assets.list().filter((a) => a.origin === 'import').length,
    projects: projects.size,
    renders: s.renders.list().length,
    accounts: s.accounts.list().length,
    posts: s.posts.list({ limit: 1 }).length,
  });
  const access = shopAccess(tiktok?.followers ?? null);
  const archived = new Set(s.projects.list().filter((p) => p.archived).map((p) => p.id));
  const steps = nextSteps(
    buildNextState({
      now,
      workerOnline: health.worker,
      clips: s.assets.list().filter((a) => a.origin === 'import').length,
      renders: s.renders.list().filter((r) => !archived.has(r.projectId)),
      posts: s.posts.list({ limit: 1000 }),
      projectNames: projects,
      youtubeConnected: Boolean(yt),
      shop: { level: access.level, left: shoppableLeft(access, s.shop.attachedTimes(), now), products: s.shop.products.list().length },
      unusedMoments: s.moments.list().filter((m) => !m.projectId).length,
      followersDay: tiktok?.day ?? null,
      measured: new Set([...s.metrics.latest().map((m) => m.postId), ...Object.keys(s.retention.all())]),
    }),
  );
  const k = summary.kpis;
  // Work time and posts of the same period; profit is the period's profit after tax.
  const since = now - periodDays * 864e5;
  const work = perHour({
    posts: s.posts.list({ limit: 1000 }).filter((p) => p.publishedAt && Date.parse(p.publishedAt) >= since),
    views: Object.fromEntries(s.metrics.latest().map((m) => [m.postId, m.views])),
    workSeconds: s.workTime.byProject(isoDay(since)),
    styleOf: (p) => styles.get(p.renderId) ?? 'clean',
    profit: k.profit,
    earnedUsd: Object.fromEntries(Object.entries(s.shop.byPost(config.usdVnd)).map(([id, v]) => [id, v.usd])),
  });
  const postTitles = new Map(s.posts.list({ limit: 1000 }).map((p) => [p.id, p.title]));
  const labelFor = (kind: 'style' | 'lang' | 'platform', key: string) =>
    kind === 'style' ? t(`style.${key}` as never) : kind === 'lang' ? (key === 'vi' ? 'Tiếng Việt' : 'English') : (PLATFORM_NAME[key] ?? key);
  const kpis = [
    { key: 'dash.views', icon: Eye, value: formatCompact(k.views, locale) },
    { key: 'dash.followers', icon: UserPlus, value: formatCompact(k.newFollowers, locale) },
    { key: 'dash.posts', icon: Clapperboard, value: String(k.posts) },
    { key: 'dash.revenue', icon: CircleDollarSign, value: usd(k.revenue, locale) },
    { key: 'dash.cost', icon: Wallet, value: usd(k.cost, locale) },
    { key: 'dash.profit', icon: TrendingUp, value: usd(k.profit, locale) },
  ] as const;
  const groups = [
    { title: t('dash.compare.style'), rows: summary.byStyle.map((g) => ({ ...g, label: t(`style.${g.key}` as never) })) },
    { title: t('dash.compare.lang'), rows: summary.byLang.map((g) => ({ ...g, label: g.key === 'vi' ? 'Tiếng Việt' : 'English' })) },
    { title: t('dash.compare.platform'), rows: summary.byPlatform.map((g) => ({ ...g, label: PLATFORM_NAME[g.key] ?? g.key })) },
  ];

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
            <Link href="/library" className="btn-ghost">
              <Plus size={16} aria-hidden /> {t('dash.quick.new')}
            </Link>
            <Link href="/create" className="btn-primary">
              <Sparkles size={16} aria-hidden /> {t('nav.create')}
            </Link>
          </>
        }
      />

      <NextStepCard steps={steps} t={t} />

      <SetupChecklist setup={setup} t={t} />

      <section aria-label="KPIs" className="mb-6">
        <nav className="mb-3 flex gap-1" aria-label="Period">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/?period=${p}`}
              aria-current={p === periodDays ? 'page' : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm ${p === periodDays ? 'bg-primary/15 text-primary' : 'text-muted hover:text-fg'}`}
            >
              {t(`dash.period.${p}d` as never)}
            </Link>
          ))}
        </nav>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {kpis.map((kpi) => (
            <div key={kpi.key} className="panel p-4">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium">{t(kpi.key)}</span>
                <kpi.icon size={16} aria-hidden />
              </div>
              <div className={`mt-2 text-2xl font-bold tabular-nums ${kpi.key === 'dash.profit' && k.profit < 0 ? 'text-danger' : ''}`}>{kpi.value}</div>
              {kpi.key === 'dash.profit' ? (
                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted" title={t('dash.tax')}>
                  <Landmark size={11} aria-hidden /> −{usd(k.tax, locale)}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        {!yt ? (
          <p className="mt-3 text-sm text-muted">
            <Link href="/settings" className="underline hover:text-fg">
              {t('dash.connect')}
            </Link>
          </p>
        ) : null}
      </section>

      <PerHourCard data={work} t={t} locale={locale} labelFor={labelFor} titleOf={(id) => postTitles.get(id) ?? '—'} />

      <MoneyMilestones milestones={milestones} tiktok={tiktok?.followers ?? null} t={t} />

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

        <StatusPanel initialHealth={health} initialJobs={s.jobs.list({ limit: 8 })} />

        <section className="panel p-5 lg:col-span-2" aria-labelledby="compare">
          <h2 id="compare" className="mb-4 font-semibold">
            {t('dash.compare')}
          </h2>
          {k.posts === 0 ? (
            <p className="text-sm text-muted">{t('dash.compare.empty')}</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-3">
              {groups.map((g) => {
                const max = Math.max(1, ...g.rows.map((r) => r.avgViews));
                return (
                  <div key={g.title}>
                    <h3 className="label mb-2">{g.title}</h3>
                    <ul className="space-y-2">
                      {g.rows.map((r) => (
                        <li key={r.key} className="text-sm">
                          <div className="mb-1 flex justify-between gap-2">
                            <span className="truncate">{r.label}</span>
                            <span className="shrink-0 text-xs tabular-nums text-muted">{t('dash.avgViews', { n: formatCompact(r.avgViews, locale) })}</span>
                          </div>
                          <ProgressBar value={r.avgViews / max} label={r.label} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="top">
          <h2 id="top" className="mb-4 font-semibold">
            {t('dash.top')}
          </h2>
          {summary.top.length === 0 ? (
            <p className="text-sm text-muted">{t('dash.compare.empty')}</p>
          ) : (
            <ol className="space-y-3">
              {summary.top.map(({ post, views }, i) => (
                <li key={post.id} className="flex items-center gap-3 text-sm">
                  <span className="w-4 tabular-nums text-muted">{i + 1}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/renders/${post.renderId}/file?variant=thumb`} alt="" className="h-12 w-7 rounded bg-black object-cover" />
                  <a href={post.remoteUrl ?? '/publish'} className="min-w-0 flex-1 truncate hover:text-primary" target={post.remoteUrl ? '_blank' : undefined} rel="noreferrer">
                    {post.title}
                  </a>
                  <span className="tabular-nums text-muted">{formatCompact(views, locale)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {summary.attention.length ? (
          <section className="panel p-5 lg:col-span-3" aria-labelledby="attention">
            <h2 id="attention" className="mb-3 flex items-center gap-2 font-semibold text-warn">
              <AlertTriangle size={16} aria-hidden /> {t('dash.attention')}
            </h2>
            <ul className="space-y-1 text-sm">
              {summary.attention.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <Link href="/publish" className="hover:text-primary">
                    {p.title} · <span className="capitalize text-muted">{p.platform}</span> · {t(`pub.status.${p.status}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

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
