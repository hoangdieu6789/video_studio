import { describe, expect, it } from 'vitest';
import { commissionVnd, productPostText, ProductSchema, shopAccess, shoppableLeft } from './shop.ts';

describe('shopAccess (TikTok Shop Vietnam)', () => {
  it('link sharing only under 200 followers, limited cart 200-999, full affiliate from 1,000', () => {
    expect(shopAccess(null)).toMatchObject({ level: 'unknown', weeklyVideos: null });
    expect(shopAccess(150)).toMatchObject({ level: 'linkOnly', weeklyVideos: 0, next: 200 });
    expect(shopAccess(200)).toMatchObject({ level: 'cap', weeklyVideos: 7, next: 1000 });
    expect(shopAccess(999)).toMatchObject({ level: 'cap', weeklyVideos: 7 });
    expect(shopAccess(1000)).toMatchObject({ level: 'full', weeklyVideos: null, next: null });
  });
});

describe('shoppableLeft', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');
  const at = (daysAgo: number) => new Date(now - daysAgo * 864e5).toISOString();
  it('counts shoppable TikTok posts of the last 7 days against the weekly limit', () => {
    const used = [at(1), at(3), at(6.9), at(8)];
    expect(shoppableLeft(shopAccess(500), used, now)).toBe(4);
    expect(shoppableLeft(shopAccess(500), [...used, at(0), at(0), at(0), at(0)], now)).toBe(0);
    expect(shoppableLeft(shopAccess(1500), used, now)).toBeNull();
    expect(shoppableLeft(shopAccess(10), [], now)).toBe(0);
  });
});

describe('ProductSchema', () => {
  it('needs a name and a TikTok link; commission 0-80 %', () => {
    const ok = ProductSchema.safeParse({ name: 'Cat tunnel', url: 'https://vt.tiktok.com/ZSabc/', priceVnd: 159_000, commissionPct: 12 });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.category).toBe('pet');
    expect(ProductSchema.safeParse({ name: 'x', url: 'https://shopee.vn/x', priceVnd: 1, commissionPct: 10 }).success).toBe(false);
    expect(ProductSchema.safeParse({ name: 'x', url: 'https://www.tiktok.com/view/product/1', priceVnd: 1, commissionPct: 95 }).success).toBe(false);
  });
});

describe('productPostText', () => {
  const product = ProductSchema.parse({ name: 'Cat tunnel', url: 'https://vt.tiktok.com/ZSabc/', priceVnd: 159_000, commissionPct: 12 });
  it('adds a plain ad disclosure and points to the cart, once', () => {
    const vi = productPostText({ title: 'Mèo chui hầm', description: 'Bố và mèo', hashtags: ['#meo'] }, product, 'vi');
    expect(vi.description).toBe('Bố và mèo\n\n🛒 Cat tunnel: bấm giỏ hàng dưới video.\nVideo có gắn sản phẩm tiếp thị liên kết (mình nhận hoa hồng).');
    expect(vi.hashtags).toEqual(['#meo', '#tiktokshop']);
    expect(productPostText(vi, product, 'vi')).toEqual(vi);
    const en = productPostText({ title: 't', description: '', hashtags: [] }, product, 'en');
    expect(en.description).toBe('🛒 Cat tunnel: tap the cart below the video.\nThis video has an affiliate product (I earn a commission).');
  });
});

describe('commissionVnd', () => {
  it('estimates commission from price, rate and units', () => {
    expect(commissionVnd(159_000, 12, 10)).toBe(190_800);
    expect(commissionVnd(159_000, 12, 0)).toBe(0);
  });
});
