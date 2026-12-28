import type { Platform } from '@vs/core';

export interface PostDraft {
  renderId: string;
  lang: 'en' | 'vi';
  title: string;
  description: string;
  /** As typed: "#a b #c". */
  hashtags: string;
  privacy: 'public' | 'unlisted' | 'private';
  aiLabel: boolean;
  scheduledAt: string | null;
  youtubeAccountId: string | null;
  /** False for long videos (compilations): never tag them #Shorts. */
  shorts: boolean;
}

/** One create-post body per ticked platform, from one shared draft. */
export function planPosts(d: PostDraft, platforms: Platform[]) {
  const tags = [...new Set(d.hashtags.split(/\s+/).filter(Boolean).map((h) => (h.startsWith('#') ? h : `#${h}`)))].filter((h) => h.toLowerCase() !== '#shorts');
  return platforms.map((platform) => {
    const yt = platform === 'youtube';
    return {
      renderId: d.renderId,
      platform,
      accountId: yt ? d.youtubeAccountId : null,
      lang: d.lang,
      title: d.title,
      description: d.description,
      // #Shorts helps YouTube file it as a Short; it means nothing elsewhere.
      hashtags: yt && d.shorts ? ['#Shorts', ...tags] : tags,
      privacy: yt ? d.privacy : ('public' as const),
      aiLabel: d.aiLabel,
      scheduledAt: d.scheduledAt,
    };
  });
}
