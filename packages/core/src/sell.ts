import type { Product } from './shop.ts';

/**
 * "Paste a link → sales video": read what we can from the product page, and turn the product into
 * an idea for the idea-to-video job (an honest moment in the family/pet story, not a hard-sell ad).
 */

function attr(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop.replace(/[.:]/g, '\\$&')}["'][^>]*content=["']([^"']*)["']`, 'i');
  const reversed = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop.replace(/[.:]/g, '\\$&')}["']`, 'i');
  return html.match(re)?.[1] ?? html.match(reversed)?.[1] ?? null;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

/** Strip the shop/site suffix: "Name | TikTok Shop" → "Name". */
const cleanName = (s: string) => decode(s).replace(/\s*[|\-–]\s*TikTok.*$/i, '').trim() || null;

/** Product name, image and VND price from the page's meta tags (any may be missing). */
export function parseProductMeta(html: string): { name: string | null; image: string | null; priceVnd: number | null } {
  const title = attr(html, 'og:title') ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? null;
  const amount = attr(html, 'product:price:amount');
  const currency = attr(html, 'product:price:currency');
  const price = amount !== null && (!currency || currency.toUpperCase() === 'VND') ? Math.round(Number(amount)) : null;
  return { name: title ? cleanName(title) : null, image: attr(html, 'og:image'), priceVnd: price !== null && Number.isFinite(price) ? price : null };
}

/** The idea text for idea → video. The footage must really show the moment; nothing is made up. */
export function buildSellIdea(product: Pick<Product, 'name' | 'category' | 'notes'>, lang: 'vi' | 'en'): string {
  const notes = product.notes.trim() ? ` Notes from the creator about it: "${product.notes.trim()}".` : '';
  return `A short, funny family/pet video (dad and the cat) where the product "${product.name}" (${product.category}) appears naturally, like a real moment, not an ad.${notes}
Start with the story or the cat, then show or mention the product in one honest line of the voice-over, and end by saying the link is in the cart (giỏ hàng) below the video.
Only use footage that fits; if no clip shows the product, keep it to a short spoken mention and do not invent what the product does (không bịa công dụng). Language: ${lang === 'vi' ? 'Vietnamese' : 'English'}.`;
}

export function ctaText(lang: 'vi' | 'en'): string {
  return lang === 'vi' ? '🛒 Link ở giỏ hàng' : '🛒 Link in the cart below';
}
