import { describe, expect, it } from 'vitest';
import { applyStylePreset, STYLE_PRESETS } from './presets.ts';
import { createProject } from './project.ts';

const base = () =>
  createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 4000 }, { id: 'b', kind: 'video', durationMs: 4000 }] });

describe('style presets', () => {
  it('has the five v1 presets', () => {
    expect(Object.keys(STYLE_PRESETS).sort()).toEqual(['clean', 'dramatic', 'funny', 'security_cam', 'story']);
  });

  it('security cam marks the video as a synthetic scene (needs an AI label)', () => {
    const p = applyStylePreset(base(), 'security_cam');
    expect(p.style).toBe('security_cam');
    expect(p.disclosure.syntheticScenes).toBe(true);
  });

  it('funny adds zoom punches and the pop caption style', () => {
    let p = base();
    p = { ...p, captions: { lang: 'en', styleId: 'minimal', maxWordsPerPage: 3, y: 70, words: [] } };
    p = applyStylePreset(p, 'funny');
    const effects = p.tracks[0]!.items.flatMap((i) => ('effects' in i ? i.effects : []));
    expect(effects.some((e) => e.type === 'zoomPunch')).toBe(true);
    expect(p.captions?.styleId).toBe('pop');
  });

  it('is idempotent: applying twice does not stack effects', () => {
    const once = applyStylePreset(base(), 'dramatic');
    const twice = applyStylePreset(once, 'dramatic');
    expect(twice).toEqual(once);
  });

  it('switching preset removes the old preset effects', () => {
    const p = applyStylePreset(applyStylePreset(base(), 'funny'), 'clean');
    const effects = p.tracks[0]!.items.flatMap((i) => ('effects' in i ? i.effects : []));
    expect(effects.filter((e) => e.type === 'zoomPunch')).toEqual([]);
    expect(p.disclosure.syntheticScenes).toBe(false);
  });
});
