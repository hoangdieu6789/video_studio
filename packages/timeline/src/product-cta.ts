import { projectDurationFrames } from './project.ts';
import type { Project, TextItem } from './schema.ts';

/** The "🛒 link in the cart" line at the end of a video that sells a product. */
export const PRODUCT_CTA_TRACK = 'shop-cta';
const CTA_SECONDS = 3;

/** Show `text` for the last 3 s (at the top, so it does not cover captions). Replaces an older line. */
export function addProductCta(project: Project, text: string): Project {
  const rest = removeProductCta(project);
  const total = projectDurationFrames(rest);
  const frames = Math.min(total, Math.round(project.fps * CTA_SECONDS));
  if (frames <= 0) return rest;
  const item: TextItem = { id: 'shop-cta', type: 'text', text: text.slice(0, 200), startFrame: total - frames, durationFrames: frames, position: 'top', variant: 'label' };
  return { ...rest, tracks: [...rest.tracks, { id: PRODUCT_CTA_TRACK, kind: 'overlay', items: [item] }] };
}

export function removeProductCta(project: Project): Project {
  return { ...project, tracks: project.tracks.filter((t) => t.id !== PRODUCT_CTA_TRACK) };
}
