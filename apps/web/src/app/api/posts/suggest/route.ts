import { suggestPostText } from '@vs/core';
import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const s = store();
  const render = s.renders.get(q.get('renderId') ?? '');
  if (!render) return Response.json({ error: 'export not found' }, { status: 404 });
  const project = s.projects.get(render.projectId);
  if (!project) return Response.json({ error: 'project not found' }, { status: 404 });
  const platform = (q.get('platform') ?? 'youtube') as 'youtube' | 'tiktok' | 'instagram' | 'facebook';
  const lang = q.get('lang') === 'vi' ? 'vi' : 'en';
  return Response.json({ ...suggestPostText(project.timeline, platform, lang), aiLabel: project.timeline.disclosure.syntheticScenes || project.timeline.disclosure.aiVoice, isShort: project.timeline.kind !== 'compilation' });
}
