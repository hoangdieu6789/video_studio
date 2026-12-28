import { z } from 'zod';

/**
 * TikTok Shop affiliate (Vietnam). TikTok has no API for small creators to tag products, so the
 * app keeps the product list, writes the ad disclosure, watches the weekly limit and records
 * commission; the product is added to the video in the TikTok app.
 *
 * Rules (TikTok Shop Academy VN): full affiliate needs 1,000 followers, 18+, and a chip ID card
 * (CCCD). 200-999 followers: Creator Adjustment Program, up to 7 shoppable videos a week.
 * Under 200: affiliate links can only be shared outside videos.
 */

export const ProductSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /** Product or affiliate link from TikTok Shop. */
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(u), 'use a TikTok Shop link'),
  priceVnd: z.number().int().min(0).max(1_000_000_000),
  commissionPct: z.number().min(0).max(80),
  category: z.enum(['pet', 'kids', 'home', 'food', 'other']).default('pet'),
  notes: z.string().max(500).default(''),
});
export type ProductInput = z.infer<typeof ProductSchema>;

export interface Product extends ProductInput {
  id: string;
  createdAt: string;
}

export type ShopLevel = 'unknown' | 'linkOnly' | 'cap' | 'full';

export function shopAccess(followers: number | null): { level: ShopLevel; weeklyVideos: number | null; next: number | null } {
  if (followers === null) return { level: 'unknown', weeklyVideos: null, next: null };
  if (followers >= 1000) return { level: 'full', weeklyVideos: null, next: null };
  if (followers >= 200) return { level: 'cap', weeklyVideos: 7, next: 1000 };
  return { level: 'linkOnly', weeklyVideos: 0, next: 200 };
}

/** Shoppable videos left this week (rolling 7 days); null = no limit. */
export function shoppableLeft(access: ReturnType<typeof shopAccess>, shoppablePostTimes: string[], now: number): number | null {
  if (access.weeklyVideos === null) return null;
  const since = now - 7 * 864e5;
  const used = shoppablePostTimes.filter((t) => Date.parse(t) > since).length;
  return Math.max(0, access.weeklyVideos - used);
}

const TEXT = {
  vi: { cta: (n: string) => `🛒 ${n}: bấm giỏ hàng dưới video.`, ad: 'Video có gắn sản phẩm tiếp thị liên kết (mình nhận hoa hồng).' },
  en: { cta: (n: string) => `🛒 ${n}: tap the cart below the video.`, ad: 'This video has an affiliate product (I earn a commission).' },
} as const;

/** Post text with the product line and a plain ad disclosure (Vietnamese ad law + TikTok policy). */
export function productPostText<T extends { title: string; description: string; hashtags: string[] }>(text: T, product: Pick<Product, 'name'>, lang: 'vi' | 'en'): T {
  const tx = TEXT[lang];
  if (text.description.includes(tx.ad)) return text;
  const block = `${tx.cta(product.name)}\n${tx.ad}`;
  return {
    ...text,
    description: text.description.trim() ? `${text.description.trim()}\n\n${block}` : block,
    hashtags: text.hashtags.includes('#tiktokshop') ? text.hashtags : [...text.hashtags, '#tiktokshop'],
  };
}

export function commissionVnd(priceVnd: number, commissionPct: number, units: number): number {
  return Math.round((priceVnd * commissionPct * units) / 100);
}
