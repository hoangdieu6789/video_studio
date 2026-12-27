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
