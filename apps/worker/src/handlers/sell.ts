import { buildSellIdea, ctaText, type Store } from '@vs/core';
import { addProductCta, type StyleId } from '@vs/timeline';
import type { IdeaRequest } from './idea.ts';

export interface SellContext {
  store: Store;
  /** Idea → video (the real one is ideaToVideo: Claude script + clips + voice-over). */
  makeVideo: (req: IdeaRequest) => Promise<{ projectId: string; title: string }>;
}

export interface SellRequest {
  productId: string;
  lang: 'vi' | 'en';
  seconds: number;
  voiceId: string;
  style: StyleId;
  /** Queue the export right away, so the video is ready to post. */
  autoExport: boolean;
}

/**
 * Product → ready sales video: idea → video about the product, the "🛒 link in the cart" line at
 * the end, the product linked to the project (put on its TikTok posts), and the export queued.
 * The result is a normal project: everything can be changed in the editor and exported again.
 */
export async function sellVideo(ctx: SellContext, req: SellRequest): Promise<{ projectId: string; title: string; exportJobId: string | null }> {
  const product = ctx.store.shop.products.get(req.productId);
  if (!product) throw new Error('unknown product: add it on the TikTok Shop page first');

  const made = await ctx.makeVideo({ idea: buildSellIdea(product, req.lang), lang: req.lang, seconds: req.seconds, style: req.style, voiceId: req.voiceId, assetIds: [] });
  const row = ctx.store.projects.get(made.projectId);
  if (!row) throw new Error('the video was not saved');
  ctx.store.projects.save(row.id, addProductCta(row.timeline, ctaText(req.lang)), 'sales video: cart line');
  ctx.store.shop.setProjectProduct(row.id, product.id);
  const job = req.autoExport ? ctx.store.jobs.enqueue('render', { projectId: row.id }) : null;
  return { projectId: row.id, title: made.title, exportJobId: job?.id ?? null };
}
