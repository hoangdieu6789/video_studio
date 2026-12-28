import { describe, expect, it } from 'vitest';
import { planPosts } from './post-plan.ts';

const base = {
  renderId: 'r1',
  lang: 'vi' as const,
  title: 'Mèo chui hầm',
  description: 'Bố và mèo',
  hashtags: '#Shorts meo  #giadinh',
  privacy: 'unlisted' as const,
  aiLabel: false,
  scheduledAt: null,
  youtubeAccountId: 'yt1',
  shorts: true,
};

describe('planPosts', () => {
  it('makes one post per ticked platform; #Shorts only on YouTube; channel and privacy only on YouTube', () => {
    const posts = planPosts(base, ['tiktok', 'youtube']);
    expect(posts).toEqual([
      { renderId: 'r1', platform: 'tiktok', accountId: null, lang: 'vi', title: 'Mèo chui hầm', description: 'Bố và mèo', hashtags: ['#meo', '#giadinh'], privacy: 'public', aiLabel: false, scheduledAt: null },
      { renderId: 'r1', platform: 'youtube', accountId: 'yt1', lang: 'vi', title: 'Mèo chui hầm', description: 'Bố và mèo', hashtags: ['#Shorts', '#meo', '#giadinh'], privacy: 'unlisted', aiLabel: false, scheduledAt: null },
    ]);
  });

  it('adds #Shorts for YouTube when missing, and keeps tags unique', () => {
    const [yt] = planPosts({ ...base, hashtags: 'meo #meo' }, ['youtube']);
    expect(yt!.hashtags).toEqual(['#Shorts', '#meo']);
  });

  it('returns nothing when no platform is ticked', () => {
    expect(planPosts(base, [])).toEqual([]);
  });

  it('never adds #Shorts to a long video (compilation)', () => {
    const [yt] = planPosts({ ...base, shorts: false, hashtags: '#Shorts #meo' }, ['youtube']);
    expect(yt!.hashtags).toEqual(['#meo']);
  });
});
