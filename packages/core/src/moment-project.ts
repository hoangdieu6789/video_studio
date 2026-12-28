import { applyPlan, createProject, withCaptions, type StyleId } from '@vs/timeline';
import type { Store } from './store.ts';

const STYLE_FOR: Record<string, StyleId> = { funny: 'funny', reaction: 'funny', action: 'dramatic', wholesome: 'story', moment: 'clean' };

/** New project with just this moment (trimmed), ready to edit. Marks the moment as used. */
export function projectFromMoment(store: Store, momentId: string) {
  const m = store.moments.get(momentId);
  if (!m) throw new Error('moment not found');
  const asset = store.assets.get(m.assetId);
  if (!asset) throw new Error('the clip of this moment was deleted');
  const row = store.projects.create(m.title, (id) => {
    const base = createProject({ id, name: m.title, assets: [{ id: asset.id, kind: 'video', durationMs: asset.durationMs ?? undefined }] });
    const r = applyPlan(
      base,
      { title: m.title, hook: '', style: STYLE_FOR[m.label] ?? 'clean', segments: [{ assetId: asset.id, startMs: m.startMs, endMs: m.endMs }] },
      { [asset.id]: { kind: 'video', durationMs: asset.durationMs } },
    );
    if (!r.ok) throw new Error(r.error);
    // Captions from the clip's transcript, if it has one.
    const tr = store.transcripts.get(asset.id);
    return tr?.words.length ? withCaptions(r.project, { [asset.id]: tr.words }, tr.lang === 'en' ? 'en' : 'vi') : r.project;
  });
  store.moments.markUsed(m.id, row.id);
  return row;
}
