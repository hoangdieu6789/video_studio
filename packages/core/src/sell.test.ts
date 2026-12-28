import { describe, expect, it } from 'vitest';
import { buildSellIdea, ctaText, parseProductMeta } from './sell.ts';

describe('parseProductMeta', () => {
  it('reads name, image and price from the page meta tags', () => {
    const html = `<html><head>
      <meta property="og:title" content="Hầm chui cho mèo 3 cửa | TikTok Shop" />
      <meta property="og:image" content="https://p16.tiktokcdn.com/img.jpg">
      <meta property="product:price:amount" content="159000.00">
      <meta property="product:price:currency" content="VND">
    </head></html>`;
    expect(parseProductMeta(html)).toEqual({ name: 'Hầm chui cho mèo 3 cửa', image: 'https://p16.tiktokcdn.com/img.jpg', priceVnd: 159_000 });
  });
  it('falls back to <title>, decodes entities, and leaves unknown fields null', () => {
    expect(parseProductMeta('<title>Đồ chơi &amp; cần câu mèo - TikTok</title>')).toEqual({ name: 'Đồ chơi & cần câu mèo', image: null, priceVnd: null });
    expect(parseProductMeta('<html></html>')).toEqual({ name: null, image: null, priceVnd: null });
  });
  it('ignores a price in another currency', () => {
    expect(parseProductMeta('<meta property="product:price:amount" content="9.99"><meta property="product:price:currency" content="USD">').priceVnd).toBeNull();
  });
});

describe('buildSellIdea', () => {
  it('asks for a natural, honest product moment inside a family/pet story, not an ad', () => {
    const idea = buildSellIdea({ name: 'Hầm chui cho mèo', category: 'pet', notes: 'Mèo rất thích chui' }, 'vi');
    expect(idea).toContain('Hầm chui cho mèo');
    expect(idea).toContain('Mèo rất thích chui');
    expect(idea).toMatch(/do not invent|không bịa/i);
    expect(idea).toMatch(/cart|giỏ hàng/i);
  });
});

describe('ctaText', () => {
  it('is short and in the video language', () => {
    expect(ctaText('vi')).toBe('🛒 Link ở giỏ hàng');
    expect(ctaText('en')).toBe('🛒 Link in the cart below');
  });
});
