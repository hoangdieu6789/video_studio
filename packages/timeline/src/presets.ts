import { EffectSchema, type CaptionStyleId, type Effect, type EffectInput, type Project, type StyleId } from './schema.ts';

export interface StylePreset {
  id: StyleId;
  captionStyle: CaptionStyleId;
  /** Marks the output as a realistic synthetic scene (needs an AI label when published). */
  syntheticScenes: boolean;
  /** Effects added to each visual item (computed from the item length). */
  effects: (durationFrames: number) => EffectInput[];
}

export const STYLE_PRESETS: Record<StyleId, StylePreset> = {
  clean: { id: 'clean', captionStyle: 'minimal', syntheticScenes: false, effects: () => [] },
  funny: {
    id: 'funny',
    captionStyle: 'pop',
    syntheticScenes: false,
    effects: (d) => [{ type: 'zoomPunch', atFrame: Math.floor(d * 0.6), scale: 1.3, durationFrames: 8 }],
  },
  dramatic: {
    id: 'dramatic',
    captionStyle: 'karaoke',
    syntheticScenes: false,
    effects: () => [{ type: 'kenburns', fromScale: 1.05, toScale: 1.25, panX: 0, panY: 0 }],
  },
  security_cam: {
    id: 'security_cam',
    captionStyle: 'news',
    syntheticScenes: true,
    effects: () => [{ type: 'shake', intensity: 0.15 }],
  },
  story: {
    id: 'story',
    captionStyle: 'karaoke',
    syntheticScenes: false,
    effects: () => [{ type: 'kenburns', fromScale: 1, toScale: 1.1, panX: 0, panY: 0 }],
  },
};

/**
 * Apply a style preset. Idempotent, and switching presets replaces the old preset's effects
 * while keeping effects the user (or AI) added by hand.
 */
export function applyStylePreset(project: Project, styleId: StyleId): Project {
  const preset = STYLE_PRESETS[styleId];
  const next = structuredClone(project);
  next.style = styleId;
  next.disclosure = { ...next.disclosure, syntheticScenes: preset.syntheticScenes };
  if (next.captions) next.captions = { ...next.captions, styleId: preset.captionStyle };
  for (const track of next.tracks) {
    if (track.kind !== 'video') continue;
    for (const item of track.items) {
      if (item.type !== 'video' && item.type !== 'image') continue;
      const own = item.effects.filter((e) => e.source !== 'preset');
      // Photos keep a Ken Burns move; don't add a second one.
      const added = preset
        .effects(item.durationFrames)
        .filter((e) => !(e.type === 'kenburns' && own.some((o) => o.type === 'kenburns')))
        .map((e): Effect => EffectSchema.parse({ ...e, source: 'preset' }));
      item.effects = [...own, ...added];
    }
  }
  return next;
}
