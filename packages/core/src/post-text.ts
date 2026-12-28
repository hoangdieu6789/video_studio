import type { Project } from '@vs/timeline';
import { chapterList, getHook } from '@vs/timeline';
import type { Platform } from './publishing.ts';

const TAGS: Record<'en' | 'vi', string[]> = {
  en: ['#funny', '#cat', '#family', '#dailylife'],
  vi: ['#xuhuong', '#meo', '#giadinh', '#hai'],
};

/** Every music credit in the project (a compilation can have several). */
function credits(project: Project): string[] {
  const out = new Set<string>();
  for (const t of project.tracks) for (const i of t.items) if (i.type === 'audio' && i.credit.trim()) out.add(i.credit.trim());
  return [...out];
}

/** A starting title, description and hashtags for a post. The user edits them before posting. */
export function suggestPostText(project: Project, platform: Platform, lang: 'en' | 'vi') {
  const compilation = project.kind === 'compilation';
  const hook = getHook(project).trim();
  // A compilation's hook is on-screen text; its name is the better video title.
  const title = (compilation ? project.name : hook || project.name).slice(0, 100);
  const speech = project.captions?.words.map((w) => w.text).join(' ') ?? '';
  const parts = [compilation || !speech ? project.name : speech.slice(0, 400) + (speech.length > 400 ? '…' : '')];
  const chapters = compilation ? chapterList(project) : '';
  if (chapters) parts.push(chapters);
  // CC BY music must be credited; keep it in the description.
  const music = credits(project);
  if (music.length) parts.push(`${lang === 'vi' ? 'Nhạc' : 'Music'}: ${music.join('; ')}`);
  const hashtags = [...(platform === 'youtube' && !compilation ? ['#Shorts'] : []), ...TAGS[lang]];
  return { title, description: parts.join('\n\n'), hashtags };
}

/** Public link of an uploaded YouTube video. */
export function videoUrl(videoId: string, kind: Project['kind']): string {
  return kind === 'compilation' ? `https://www.youtube.com/watch?v=${videoId}` : `https://youtube.com/shorts/${videoId}`;
}
