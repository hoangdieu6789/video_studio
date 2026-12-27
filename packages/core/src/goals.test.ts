import { describe, expect, it } from 'vitest';
import { yppRequirements, goalProgress, moneyMilestones, shortsPoolOk } from './goals.ts';

describe('yppRequirements', () => {
  it('uses the current thresholds before 2027-02-01', () => {
    expect(yppRequirements(new Date('2026-12-27'))).toEqual({ subscribers: 1000, shortsViews90d: 10_000_000, watchHours12m: 4000 });
  });
  it('uses the higher thresholds from 2027-02-01', () => {
    expect(yppRequirements(new Date('2027-02-01T00:00:00Z'))).toEqual({ subscribers: 1000, shortsViews90d: 20_000_000, watchHours12m: 8000 });
  });
});

describe('goalProgress', () => {
  it('reports progress, the best path, and an ETA at the current pace', () => {
    const g = goalProgress(
      { subscribers: 500, shortsViews90d: 2_500_000, watchHours12m: 100, shortsViewsPerDay: 50_000, subscribersPerDay: 10 },
      new Date('2026-12-27'),
    );
    expect(g.subscribers.ratio).toBe(0.5);
    expect(g.shortsViews.ratio).toBe(0.25);
    expect(g.watchHours.ratio).toBeCloseTo(0.025);
    expect(g.bestPath).toBe('shorts');
    // 7.5M views left at 50k/day = 150 days; 500 subs at 10/day = 50 days -> 150 days
    expect(g.etaDays).toBe(150);
    expect(g.eligible).toBe(false);
  });

  it('is eligible when subs and one path are met', () => {
    const g = goalProgress({ subscribers: 1200, shortsViews90d: 11_000_000, watchHours12m: 0 }, new Date('2026-12-27'));
    expect(g.eligible).toBe(true);
    expect(g.etaDays).toBe(0);
  });

  it('has no ETA without a pace', () => {
    expect(goalProgress({ subscribers: 0, shortsViews90d: 0, watchHours12m: 0 }, new Date('2026-12-27')).etaDays).toBeNull();
  });
});

describe('moneyMilestones', () => {
  const at = new Date('2027-03-01');
  it('lists the programs a Vietnam-based creator can reach, nearest first in a fixed order', () => {
    const m = moneyMilestones({ subscribers: 120, shortsViews90d: 400_000, watchHours12m: 10, subscribersPerDay: 4, shortsViewsPerDay: 5000, tiktokFollowers: 150, tiktokFollowersPerDay: 10 }, at);
    expect(m.map((x) => x.id)).toEqual(['tiktok_cap', 'tiktok_shop', 'yt_lower', 'ypp', 'brand']);
    expect(m[0]).toMatchObject({ ratio: 0.75, etaDays: 5, done: false });
    expect(m[1]).toMatchObject({ etaDays: 85 });
    // lower tier: 380 subs at 4/day = 95 days; 2.6M views at 5k/day = 520 days; slowest of the pair
    expect(m[2]!.etaDays).toBe(520);
    expect(m[2]!.ratio).toBeCloseTo(400_000 / 3_000_000);
    expect(m[3]!.ratio).toBeCloseTo(400_000 / 20_000_000);
  });

  it('says the TikTok count is unknown when it was never entered', () => {
    const m = moneyMilestones({ subscribers: 0, shortsViews90d: 0, watchHours12m: 0 }, at);
    expect(m[0]).toMatchObject({ id: 'tiktok_cap', known: false, etaDays: null });
  });

  it('marks brand-deal tier from the biggest audience on any platform', () => {
    const m = moneyMilestones({ subscribers: 12_000, shortsViews90d: 0, watchHours12m: 0, tiktokFollowers: 3000 }, at);
    expect(m.find((x) => x.id === 'brand')).toMatchObject({ done: true, ratio: 1 });
    expect(m.find((x) => x.id === 'tiktok_shop')).toMatchObject({ done: true });
  });

  it('tells when a YPP channel misses the 10M/90 days Shorts pool', () => {
    expect(shortsPoolOk(9_000_000)).toBe(false);
    expect(shortsPoolOk(10_000_000)).toBe(true);
  });
});
