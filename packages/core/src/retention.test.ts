import { describe, expect, it } from 'vitest';
import { diagnose, lessons, parseRetentionCurve, parseVideoAnalytics, retentionAt, type AnalysedVideo } from './retention.ts';
import { analyticsUrl } from './youtube.ts';

describe('YouTube Analytics per video', () => {
  it('builds a filtered query for one video', () => {
    const u = new URL(analyticsUrl({ startDate: '2027-01-01', endDate: '2027-01-08', metrics: ['audienceWatchRatio'], dimensions: ['elapsedVideoTimeRatio'], filters: 'video==abc' }));
    expect(u.searchParams.get('filters')).toBe('video==abc');
  });

  it('reads views, average view duration/percentage, subs gained and shares', () => {
    const j = { columnHeaders: [{ name: 'video' }, { name: 'views' }, { name: 'averageViewDuration' }, { name: 'averageViewPercentage' }, { name: 'subscribersGained' }, { name: 'shares' }], rows: [['abc', 1200, 14, 87.5, 9, 3]] };
    expect(parseVideoAnalytics(j)).toEqual({ abc: { views: 1200, avgViewSeconds: 14, avgViewPct: 87.5, subsGained: 9, shares: 3 } });
  });

  it('reads the retention curve as [position 0..1, watch ratio]', () => {
    expect(parseRetentionCurve({ rows: [[0.01, 1.1], [0.5, 0.6], [1, 0.3]] })).toEqual([[0.01, 1.1], [0.5, 0.6], [1, 0.3]]);
  });
});

describe('retentionAt', () => {
  it('interpolates the curve at a time in seconds', () => {
    const curve: [number, number][] = [[0, 1], [0.5, 0.6], [1, 0.2]];
    expect(retentionAt(curve, 20, 5)).toBeCloseTo(0.8);
    expect(retentionAt(curve, 20, 20)).toBeCloseTo(0.2);
  });
});

describe('diagnose', () => {
  it('blames the hook when many swipe away or the first seconds drop hard', () => {
    expect(diagnose({ durationS: 20, curve: [[0, 1], [0.1, 0.55], [1, 0.4]], swipePct: null }).issue).toBe('hook');
    expect(diagnose({ durationS: 20, curve: [], swipePct: 52 }).issue).toBe('hook');
  });
  it('finds a sag in the middle and says when', () => {
    const d = diagnose({ durationS: 30, curve: [[0, 1], [0.1, 0.92], [0.4, 0.88], [0.5, 0.55], [1, 0.5]], swipePct: 75 });
    expect(d.issue).toBe('middle');
    expect(d.dropAtS).toBeCloseTo(13.5, 0);
  });
  it('calls a weak ending when people leave before the payoff', () => {
    expect(diagnose({ durationS: 20, curve: [[0, 1], [0.1, 0.9], [0.7, 0.8], [1, 0.3]], swipePct: 75 }).issue).toBe('payoff');
  });
  it('is good when it holds (rewatches go above 1)', () => {
    expect(diagnose({ durationS: 15, curve: [[0, 1.2], [0.5, 1.05], [1, 0.95]], swipePct: 80 }).issue).toBe('good');
  });
  it('needs data', () => {
    expect(diagnose({ durationS: 15, curve: [], swipePct: null }).issue).toBe('unknown');
  });
});

describe('lessons', () => {
  const v = (title: string, style: string, durationS: number, avgViewPct: number, hook: string, views = 1000): AnalysedVideo => ({ title, style, durationS, avgViewPct, hook, views, lang: 'en' });
  it('needs a few analysed videos', () => {
    expect(lessons([v('a', 'funny', 15, 90, 'x')])).toEqual([]);
  });
  it('compares styles and lengths, and names the best and worst videos', () => {
    const out = lessons([
      v('Cat steals fish', 'funny', 14, 95, 'He did NOT see this coming'),
      v('Cat vs dad', 'funny', 16, 88, 'Wait for it'),
      v('Morning', 'clean', 35, 45, 'Our morning'),
      v('Evening', 'clean', 40, 50, 'Our evening'),
    ]);
    expect(out.join('\n')).toMatch(/funny.*92%.*clean.*48%/);
    expect(out.join('\n')).toMatch(/under 20 s/);
    expect(out.join('\n')).toContain('He did NOT see this coming');
    expect(out.join('\n')).toContain('Our morning');
    expect(out.length).toBeLessThanOrEqual(6);
  });
});
