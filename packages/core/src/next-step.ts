import type { Platform } from './publishing.ts';
import type { ShopLevel } from './shop.ts';

/**
 * "Do this next": the few actions that matter today, in order, from the app's state. Posting
 * steadily is what grows the channel, so getting a finished video out comes before anything else.
 */

export interface NextState {
  workerOnline: boolean;
  /** Imported clips in the library. */
  clips: number;
  /** Finished exports not yet posted on some platforms, newest first. */
  unposted: { renderId: string; title: string; missing: Platform[] }[];
  /** Published posts older than 2 days with no numbers yet. */
  needNumbers: { postId: string; title: string }[];
  shop: { level: ShopLevel; left: number | null; products: number };
  /** Moments found but not made into a video. */
  unusedMoments: number;
  /** Days since the TikTok follower count was typed in; null = never. */
  followersAgeDays: number | null;
}

export type NextStepId = 'startWorker' | 'import' | 'post' | 'shopProduct' | 'numbers' | 'followers' | 'fromMoment' | 'film';

export interface NextStep {
  id: NextStepId;
  params: Record<string, string | number>;
  /** Where the button goes, or an action the card runs itself. */
  href?: string;
  action?: 'startWorker';
}

const PLATFORM: Record<Platform, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const MAX_STEPS = 3;
const STALE_FOLLOWER_DAYS = 7;

export function nextSteps(s: NextState): NextStep[] {
  const out: NextStep[] = [];
  if (!s.workerOnline) out.push({ id: 'startWorker', params: {}, action: 'startWorker' });
  if (s.clips === 0) return [...out, { id: 'import', params: {}, href: '/library' }];

  const video = s.unposted[0];
  if (video) out.push({ id: 'post', params: { title: video.title, platforms: video.missing.map((p) => PLATFORM[p]).join(' + ') }, href: `/publish?render=${video.renderId}` });
  const cart = s.shop.level === 'cap' || s.shop.level === 'full';
  if (video?.missing.includes('tiktok') && cart && s.shop.products > 0 && s.shop.left !== 0) out.push({ id: 'shopProduct', params: { title: video.title }, href: '/publish' });

  const numbers = s.needNumbers[0];
  if (numbers) out.push({ id: 'numbers', params: { title: numbers.title, n: s.needNumbers.length }, href: `/publish#post-${numbers.postId}` });
  if (s.followersAgeDays === null || s.followersAgeDays > STALE_FOLLOWER_DAYS) out.push({ id: 'followers', params: {}, href: '/#money-h' });

  out.push(s.unusedMoments > 0 ? { id: 'fromMoment', params: { n: s.unusedMoments }, href: '/moments' } : { id: 'film', params: {}, href: '/library' });
  return out.slice(0, MAX_STEPS);
}

/** Start the worker only if it is off and was not started in the last 30 s (it needs time to report in). */
export function canLaunchWorker(s: { online: boolean; lastLaunchAt: number | null; now: number }): boolean {
  if (s.online) return false;
  return s.lastLaunchAt === null || s.now - s.lastLaunchAt > 30_000;
}
