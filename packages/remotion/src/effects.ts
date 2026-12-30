import type { AudioItem, StyleId, TextItem, Transition, VisualItem } from '@vs/timeline';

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

const DUCK_LEVEL = 0.25;
const DUCK_RAMP = 8; // frames

/**
 * Volume of an audio item at `f` frames after it starts: fade in/out, and a dip to 25% while
 * someone speaks (`speech`: [start, end) timeline frames) when the item ducks under speech.
 */
export function audioVolume(item: AudioItem, f: number, speech: [number, number][]): number {
  let v = item.volume;
  if (item.fadeInFrames > 0) v *= clamp01(f / item.fadeInFrames);
  if (item.fadeOutFrames > 0) v *= clamp01((item.durationFrames - 1 - f) / item.fadeOutFrames);
  if (item.duckUnderSpeech && speech.length) v *= duckFactor(item.startFrame + f, speech);
  return v;
}

/** Volume factor at timeline frame `t`: 0.25 inside a range, 1 away from it, ramps in between. */
export function duckFactor(t: number, ranges: [number, number][]): number {
  let near = 0;
  for (const [a, b] of ranges) {
    const d = t < a ? a - t : t >= b ? t - b + 1 : 0;
    near = Math.max(near, clamp01(1 - d / DUCK_RAMP));
  }
  return 1 - (1 - DUCK_LEVEL) * near;
}

/**
 * Pieces to play a looping audio item: the file back to back. Each piece plays from the file start;
 * `offset` is its position inside the item, so fades and ducking use item time (Remotion's own
 * `loop` restarts the volume callback's frame on every repeat).
 */
export function loopSegments(item: AudioItem): { from: number; durationFrames: number; offset: number }[] {
  if (!item.loop || item.sourceFrames <= 0) return [{ from: 0, durationFrames: item.durationFrames, offset: 0 }];
  const out: { from: number; durationFrames: number; offset: number }[] = [];
  for (let at = 0; at < item.durationFrames; at += item.sourceFrames) {
    out.push({ from: at, durationFrames: Math.min(item.sourceFrames, item.durationFrames - at), offset: at });
  }
  return out;
}

/**
 * Where a text sits on the frame. Presets keep the old places (top edge at 12 / 45 / 80%); a text
 * dragged on the picture (x / y) is centred on its point. The editor's drag handles use the same rule.
 */
export function textBox(item: Pick<TextItem, 'position' | 'x' | 'y'>): { left: string; top: string; shiftY: string } {
  if (item.x !== undefined && item.y !== undefined) return { left: `${item.x}%`, top: `${item.y}%`, shiftY: '-50%' };
  const top = item.position === 'top' ? '12%' : item.position === 'center' ? '45%' : '80%';
  return { left: '50%', top, shiftY: '0%' };
}
