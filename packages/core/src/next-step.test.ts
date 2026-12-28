import { describe, expect, it } from 'vitest';
import { canLaunchWorker, nextSteps, type NextState } from './next-step.ts';

const base: NextState = {
  workerOnline: true,
  clips: 3,
  unposted: [],
  needNumbers: [],
  shop: { level: 'full', left: null, products: 1 },
  unusedMoments: 0,
  followersAgeDays: 1,
};

const ids = (s: Partial<NextState>) => nextSteps({ ...base, ...s }).map((x) => x.id);

describe('nextSteps', () => {
  it('starts the worker first when it is off', () => {
    expect(nextSteps({ ...base, workerOnline: false })[0]).toMatchObject({ id: 'startWorker', action: 'startWorker' });
  });

  it('asks to import clips when the library is empty, and nothing else about videos', () => {
    expect(ids({ clips: 0, unusedMoments: 0 })).toEqual(['import']);
  });

  it('posts the newest unposted video, naming the missing platforms', () => {
    const steps = nextSteps({ ...base, unposted: [{ renderId: 'r2', title: 'Mèo chui hầm', missing: ['tiktok', 'youtube'] }, { renderId: 'r1', title: 'Old', missing: ['tiktok'] }] });
    expect(steps[0]).toMatchObject({ id: 'post', params: { title: 'Mèo chui hầm', platforms: 'TikTok + YouTube' }, href: '/publish?render=r2' });
  });

  it('suggests a product for the next TikTok post when cart slots are left', () => {
    expect(ids({ unposted: [{ renderId: 'r', title: 't', missing: ['tiktok'] }], shop: { level: 'cap', left: 3, products: 2 } })).toEqual(['post', 'shopProduct', 'film']);
    // no slots, no products, or only YouTube missing: no product step
    expect(ids({ unposted: [{ renderId: 'r', title: 't', missing: ['tiktok'] }], shop: { level: 'cap', left: 0, products: 2 } })).not.toContain('shopProduct');
    expect(ids({ unposted: [{ renderId: 'r', title: 't', missing: ['youtube'] }], shop: { level: 'full', left: null, products: 2 } })).not.toContain('shopProduct');
  });

  it('asks for numbers of posts older than 2 days, and for followers when stale or never entered', () => {
    expect(ids({ needNumbers: [{ postId: 'p', title: 'Cam' }] })[0]).toBe('numbers');
    expect(ids({ followersAgeDays: null })).toContain('followers');
    expect(ids({ followersAgeDays: 8 })).toContain('followers');
    expect(ids({ followersAgeDays: 3 })).not.toContain('followers');
  });

  it('makes a video from a moment when there are unused moments, else asks to film', () => {
    expect(ids({ unusedMoments: 4 })).toEqual(['fromMoment']);
    expect(ids({ unusedMoments: 0 })).toEqual(['film']);
  });

  it('returns at most 3 steps in priority order', () => {
    const all = nextSteps({
      ...base,
      workerOnline: false,
      unposted: [{ renderId: 'r', title: 't', missing: ['tiktok'] }],
      needNumbers: [{ postId: 'p', title: 'x' }],
      followersAgeDays: null,
      shop: { level: 'full', left: null, products: 1 },
    });
    expect(all.map((s) => s.id)).toEqual(['startWorker', 'post', 'shopProduct']);
  });
});

describe('canLaunchWorker', () => {
  const now = 1_000_000;
  it('not when it is running or was just started (it needs a few seconds to say hello)', () => {
    expect(canLaunchWorker({ online: true, lastLaunchAt: null, now })).toBe(false);
    expect(canLaunchWorker({ online: false, lastLaunchAt: now - 5_000, now })).toBe(false);
    expect(canLaunchWorker({ online: false, lastLaunchAt: now - 31_000, now })).toBe(true);
    expect(canLaunchWorker({ online: false, lastLaunchAt: null, now })).toBe(true);
  });
});
