import { getHook, projectDurationFrames } from '@vs/timeline';
import { lessons, type AnalysedVideo } from './retention.ts';
import type { Store } from './store.ts';

/** Lessons from the creator's own published videos (with retention numbers), for Claude prompts. */
export function channelLessons(store: Store): string[] {
  const ret = store.retention.all();
  const videos: AnalysedVideo[] = [];
  const seen = new Set<string>();
  for (const p of store.posts.list({ limit: 500 })) {
    const r = ret[p.id];
    if (p.status !== 'published' || r?.avgViewPct == null || seen.has(p.projectId)) continue;
    const row = store.projects.get(p.projectId);
    if (!row) continue;
    seen.add(p.projectId);
    const t = row.timeline;
    videos.push({ title: p.title, style: t.style, lang: p.lang, durationS: projectDurationFrames(t) / t.fps, avgViewPct: r.avgViewPct, hook: getHook(t), views: 0 });
  }
  return lessons(videos);
}
