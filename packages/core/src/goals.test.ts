import { describe, expect, it } from 'vitest';
import { yppRequirements, goalProgress } from './goals.ts';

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
