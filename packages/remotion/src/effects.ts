import type { StyleId, Transition, VisualItem } from '@vs/timeline';

/** Pure math for effects so it can be unit-tested without rendering. */

export interface Transform {
  scale: number;
  x: number; // % of frame width
  y: number; // % of frame height
  rotate: number; // degrees
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

/** Cheap deterministic noise in [-1, 1] (renders must be repeatable frame by frame). */
function noise(n: number): number {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** Transform of a visual item at `f` frames after the item starts. */
export function visualTransform(item: VisualItem, f: number): Transform {
  const out: Transform = { scale: 1, x: 0, y: 0, rotate: 0 };
  const last = Math.max(1, item.durationFrames - 1);
  for (const e of item.effects) {
    switch (e.type) {
      case 'kenburns': {
        const t = easeInOut(clamp01(f / last));
        out.scale *= e.fromScale + (e.toScale - e.fromScale) * t;
        out.x += e.panX * t;
        out.y += e.panY * t;
        break;
      }
      case 'zoomPunch': {
        if (f < e.atFrame) break;
        const t = clamp01((f - e.atFrame) / e.durationFrames);
        out.scale *= 1 + (e.scale - 1) * easeOutBack(t);
        break;
      }
      case 'shake': {
        const amp = 1.5 * e.intensity; // % of the frame
        out.x += noise(f) * amp;
        out.y += noise(f + 1000) * amp;
        out.rotate += noise(f + 2000) * 0.6 * e.intensity;
        out.scale *= 1 + amp / 25; // overscale so edges never show
        break;
      }
      case 'slowmo':
        break; // handled as playback rate
    }
  }
  return out;
}

/** Playback rate for a video item (speed x slowmo effects). */
export function playbackRate(item: VisualItem): number {
  if (item.type !== 'video') return 1;
  return item.effects.reduce((r, e) => (e.type === 'slowmo' ? r * e.rate : r), item.speed);
}

export interface TransitionFrame {
  opacity: number;
  translateX: number; // px
  blur: number; // px
  flash: number; // 0..1 white overlay
}

export function transitionStyle(t: Transition | undefined, f: number, width: number): TransitionFrame {
  const none: TransitionFrame = { opacity: 1, translateX: 0, blur: 0, flash: 0 };
  if (!t) return none;
  const p = clamp01(f / t.durationFrames);
  switch (t.type) {
    case 'fade':
      return { ...none, opacity: p };
    case 'slide':
      return { ...none, translateX: Math.round((1 - easeInOut(p)) * width) };
    case 'whip':
      return { ...none, translateX: Math.round((1 - easeInOut(p)) * width), blur: (1 - p) * 30 };
    case 'flash':
      return { ...none, flash: 1 - p };
  }
}

export interface Grade {
  filter: string;
  overlay: 'security' | 'vignette' | null;
}

export function gradeFor(style: StyleId): Grade {
  switch (style) {
    case 'clean':
      return { filter: 'none', overlay: null };
    case 'funny':
      return { filter: 'saturate(1.25) contrast(1.05)', overlay: null };
    case 'dramatic':
      return { filter: 'contrast(1.25) saturate(0.8) brightness(0.9)', overlay: 'vignette' };
    case 'security_cam':
      return { filter: 'grayscale(1) contrast(1.3) brightness(1.1) blur(0.4px)', overlay: 'security' };
    case 'story':
      return { filter: 'sepia(0.15) saturate(1.1)', overlay: 'vignette' };
  }
}

export function coverObjectPosition(focusX: number): string {
  return `${Math.round(focusX * 100)}% 50%`;
}
