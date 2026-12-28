import { describe, expect, it } from 'vitest';
import { addProductCta, PRODUCT_CTA_TRACK, removeProductCta } from './product-cta.ts';
import { createProject, projectDurationFrames } from './project.ts';
import { parseProject } from './schema.ts';

const base = () => {
  const p = createProject({ id: 'p', name: 'x', assets: [{ id: 'v', kind: 'video', durationMs: 20_000 }] });
  return p;
};

describe('addProductCta', () => {
  it('shows the cart line for the last 3 s, at the top, without making the video longer', () => {
    const p = addProductCta(base(), '🛒 Link ở giỏ hàng');
    expect(() => parseProject(p)).not.toThrow();
    const items = p.tracks.find((t) => t.id === PRODUCT_CTA_TRACK)!.items;
    expect(items).toEqual([expect.objectContaining({ type: 'text', text: '🛒 Link ở giỏ hàng', startFrame: 510, durationFrames: 90, position: 'top', variant: 'label' })]);
    expect(projectDurationFrames(p)).toBe(600);
  });

  it('replaces an older line, and can be removed', () => {
    const p = addProductCta(addProductCta(base(), 'old'), 'new');
    expect(p.tracks.filter((t) => t.id === PRODUCT_CTA_TRACK)).toHaveLength(1);
    expect(p.tracks.find((t) => t.id === PRODUCT_CTA_TRACK)!.items.map((i) => (i.type === 'text' ? i.text : ''))).toEqual(['new']);
    expect(removeProductCta(p).tracks.some((t) => t.id === PRODUCT_CTA_TRACK)).toBe(false);
  });
});
