import type { Platform } from './publishing.ts';

/**
 * Where each project stands (draft / exported / posted and on which platforms), families of
 * variants, and which exports still need posting. Keeps the lists short and stops double posts.
 */

type RenderLike = { id: string; projectId: string; createdAt: string };
type PostLike = { renderId: string; platform: Platform; status: string };

export interface ProjectStatus {
  stage: 'draft' | 'exported' | 'posted';
  /** Platforms with a post that did not fail (queued, manual or published). */
  postedOn: Platform[];
  newestRenderId: string | null;
}

export function projectStatus(projectId: string, renders: RenderLike[], posts: PostLike[]): ProjectStatus {
  const own = renders.filter((r) => r.projectId === projectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ids = new Set(own.map((r) => r.id));
  const postedOn = [...new Set(posts.filter((p) => ids.has(p.renderId) && p.status !== 'failed').map((p) => p.platform))].sort();
  return { stage: !own.length ? 'draft' : postedOn.length ? 'posted' : 'exported', postedOn, newestRenderId: own[0]?.id ?? null };
}

/** Variants under their parent; newest activity first. A variant whose parent is gone leads its own family. */
export function groupFamilies<T extends { id: string; variantOf: string | null; updatedAt: string }>(projects: T[]): { lead: T; variants: T[] }[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const fams = new Map<string, { lead: T; variants: T[] }>();
  for (const p of projects) if (!p.variantOf || !byId.has(p.variantOf)) fams.set(p.id, { lead: p, variants: [] });
  for (const p of projects) if (p.variantOf && byId.has(p.variantOf)) fams.get(p.variantOf)?.variants.push(p);
  const latest = (f: { lead: T; variants: T[] }) => [f.lead, ...f.variants].reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), '');
  for (const f of fams.values()) f.variants.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...fams.values()].sort((a, b) => latest(b).localeCompare(latest(a)));
}

/** Newest export per (not archived) project that is missing on some target platform; everything else is "more". */
export function readyToPost<R extends RenderLike>(i: { renders: R[]; posts: PostLike[]; targets: Platform[]; archived: Set<string> }) {
  const live = i.posts.filter((p) => p.status !== 'failed');
  const sorted = [...i.renders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const seen = new Set<string>();
  const ready: (R & { missing: Platform[] })[] = [];
  const more: R[] = [];
  for (const r of sorted) {
    if (i.archived.has(r.projectId)) continue;
    const missing = i.targets.filter((pl) => !live.some((p) => p.renderId === r.id && p.platform === pl));
    if (!seen.has(r.projectId) && missing.length) ready.push({ ...r, missing });
    else more.push(r);
    seen.add(r.projectId);
  }
  return { ready, more };
}
