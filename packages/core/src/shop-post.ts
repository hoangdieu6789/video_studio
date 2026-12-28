import { productPostText, shopAccess, shoppableLeft } from './shop.ts';
import type { Store } from './store.ts';

export type AttachResult = { ok: true } | { ok: false; reason: 'notFound' | 'notTiktok' | 'noAccess' | 'weeklyLimit' };

/** When a TikTok post is made from a project that sells a product, put that product on it. Null = nothing to do. */
export function attachProjectProduct(store: Store, postId: string, now: number): AttachResult | null {
  const post = store.posts.get(postId);
  if (!post || post.platform !== 'tiktok') return null;
  const product = store.shop.productOfProject(post.projectId);
  return product ? attachProduct(store, postId, product.id, now) : null;
}

/**
 * Put a TikTok Shop product on a post: remember it, add the cart line + ad disclosure to the post
 * text, and keep within what the account may do (no cart under 200 followers, 7 a week under 1,000).
 * When the follower count was never entered, it is allowed (the user knows their account).
 */
export function attachProduct(store: Store, postId: string, productId: string | null, now: number): AttachResult {
  const post = store.posts.get(postId);
  if (!post) return { ok: false, reason: 'notFound' };
  if (!productId) {
    store.shop.attach(postId, null);
    return { ok: true };
  }
  const product = store.shop.products.get(productId);
  if (!product) return { ok: false, reason: 'notFound' };
  if (post.platform !== 'tiktok') return { ok: false, reason: 'notTiktok' };
  const access = shopAccess(store.audience.latest('tiktok')?.followers ?? null);
  if (access.level === 'linkOnly') return { ok: false, reason: 'noAccess' };
  const already = store.shop.productOf(postId) !== null;
  if (!already && shoppableLeft(access, store.shop.attachedTimes(), now) === 0) return { ok: false, reason: 'weeklyLimit' };

  store.shop.attach(postId, productId, new Date(now).toISOString());
  const text = productPostText(post, product, post.lang);
  store.posts.update(postId, { description: text.description, hashtags: text.hashtags });
  return { ok: true };
}
