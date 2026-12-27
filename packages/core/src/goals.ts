/**
 * YouTube Partner Program goal tracking. Thresholds from YouTube's help pages (checked 2026-12-27):
 * today 1,000 subs + 4,000 watch hours/12 months or 10M Shorts views/90 days; new applicants
 * from 2027-02-01 need 8,000 hours or 20M Shorts views.
 */
export interface YppRequirements {
  subscribers: number;
  shortsViews90d: number;
  watchHours12m: number;
}

const CHANGE = Date.UTC(2027, 1, 1);

export function yppRequirements(at: Date): YppRequirements {
  return at.getTime() >= CHANGE
    ? { subscribers: 1000, shortsViews90d: 20_000_000, watchHours12m: 8000 }
    : { subscribers: 1000, shortsViews90d: 10_000_000, watchHours12m: 4000 };
}

export interface ChannelStats {
  subscribers: number;
  shortsViews90d: number;
  watchHours12m: number;
  shortsViewsPerDay?: number;
  watchHoursPerDay?: number;
  subscribersPerDay?: number;
}

interface Part {
  current: number;
  target: number;
  ratio: number;
}

const part = (current: number, target: number): Part => ({ current, target, ratio: Math.min(1, target ? current / target : 1) });

function daysTo(current: number, target: number, perDay?: number): number | null {
  if (current >= target) return 0;
  if (!perDay || perDay <= 0) return null;
  return Math.ceil((target - current) / perDay);
}

export function goalProgress(s: ChannelStats, at: Date) {
  const req = yppRequirements(at);
  const subscribers = part(s.subscribers, req.subscribers);
  const shortsViews = part(s.shortsViews90d, req.shortsViews90d);
  const watchHours = part(s.watchHours12m, req.watchHours12m);
  const bestPath: 'shorts' | 'longform' = shortsViews.ratio >= watchHours.ratio ? 'shorts' : 'longform';
  const subsDays = daysTo(s.subscribers, req.subscribers, s.subscribersPerDay);
  const pathDays = [daysTo(s.shortsViews90d, req.shortsViews90d, s.shortsViewsPerDay), daysTo(s.watchHours12m, req.watchHours12m, s.watchHoursPerDay)]
    .filter((d): d is number => d !== null);
  const fastestPath = pathDays.length ? Math.min(...pathDays) : null;
  const etaDays = subsDays === null || fastestPath === null ? null : Math.max(subsDays, fastestPath);
  const eligible = subscribers.ratio >= 1 && (shortsViews.ratio >= 1 || watchHours.ratio >= 1);
  return { requirements: req, subscribers, shortsViews, watchHours, bestPath, etaDays: eligible ? 0 : etaDays, eligible };
}

export type GoalProgress = ReturnType<typeof goalProgress>;

/**
 * Money milestones a Vietnam-based creator can actually reach (checked 2026-12-28):
 * - TikTok Shop VN affiliate: 1,000 followers (200-999 via the Creator Adjustment Program).
 * - YouTube fan funding / Creator Partnerships / Shopping: 500 subs + 3M Shorts views (90 d) or
 *   3,000 watch hours (12 m). Not changed by the 2027 update.
 * - Full YPP (ads): see yppRequirements.
 * - Brand deals: about 10k followers on any platform (pet micro-creator tier).
 * TikTok Creator Rewards and Facebook Content Monetization are not open in Vietnam, so they are not goals.
 */
export interface MilestoneStats extends ChannelStats {
  /** Entered by hand (TikTok has no API here). Undefined = never entered. */
  tiktokFollowers?: number;
  tiktokFollowersPerDay?: number;
}

export type MilestoneId = 'tiktok_cap' | 'tiktok_shop' | 'yt_lower' | 'ypp' | 'brand';

export interface Milestone {
  id: MilestoneId;
  ratio: number;
  done: boolean;
  /** Days at the current pace; null = no pace or unknown numbers. */
  etaDays: number | null;
  /** False when the numbers it needs were never entered. */
  known: boolean;
}

/** Both conditions (subs and a path) must be met: progress is the weaker one, ETA the slower one. */
function pair(subs: [number, number, number?], paths: [number, number, number?][]): Pick<Milestone, 'ratio' | 'done' | 'etaDays'> {
  const s = part(subs[0], subs[1]);
  const best = paths.map(([c, t]) => part(c, t)).reduce((a, b) => (b.ratio > a.ratio ? b : a));
  const sd = daysTo(...subs);
  const pd = paths.map((p) => daysTo(...p)).filter((d): d is number => d !== null);
  const done = s.ratio >= 1 && best.ratio >= 1;
  const eta = done ? 0 : sd === null || !pd.length ? null : Math.max(sd, Math.min(...pd));
  return { ratio: Math.min(s.ratio, best.ratio), done, etaDays: eta };
}

export function moneyMilestones(s: MilestoneStats, at: Date): Milestone[] {
  const tt = s.tiktokFollowers;
  const known = tt !== undefined;
  const single = (id: MilestoneId, current: number, target: number, perDay?: number, isKnown = true): Milestone => {
    const p = part(current, target);
    return { id, ratio: p.ratio, done: p.ratio >= 1, etaDays: isKnown ? daysTo(current, target, perDay) : null, known: isKnown };
  };
  const req = yppRequirements(at);
  const subs = (target: number): [number, number, number?] => [s.subscribers, target, s.subscribersPerDay];
  const biggest = Math.max(s.subscribers, tt ?? 0);
  const fastest = s.subscribers >= (tt ?? 0) ? s.subscribersPerDay : s.tiktokFollowersPerDay;
  return [
    single('tiktok_cap', tt ?? 0, 200, s.tiktokFollowersPerDay, known),
    single('tiktok_shop', tt ?? 0, 1000, s.tiktokFollowersPerDay, known),
    {
      id: 'yt_lower',
      known: true,
      ...pair(subs(500), [
        [s.shortsViews90d, 3_000_000, s.shortsViewsPerDay],
        [s.watchHours12m, 3000, s.watchHoursPerDay],
      ]),
    },
    {
      id: 'ypp',
      known: true,
      ...pair(subs(req.subscribers), [
        [s.shortsViews90d, req.shortsViews90d, s.shortsViewsPerDay],
        [s.watchHours12m, req.watchHours12m, s.watchHoursPerDay],
      ]),
    },
    single('brand', biggest, 10_000, fastest),
  ];
}

/** From 2027-02-01, YPP channels earn from the Shorts pool only with 10M qualified Shorts views in 90 days. */
export function shortsPoolOk(shortsViews90d: number): boolean {
  return shortsViews90d >= 10_000_000;
}
