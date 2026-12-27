import type { Project } from '@vs/timeline';
import { getHook, getMusic } from '@vs/timeline';
import type { Platform } from './publishing.ts';

const TAGS: Record<'en' | 'vi', string[]> = {
  en: ['#funny', '#cat', '#family', '#dailylife'],
  vi: ['#xuhuong', '#meo', '#giadinh', '#hai'],
};

/** A starting title, description and hashtags for a post. The user edits them before posting. */
export function suggestPostText(project: Project, platform: Platform, lang: 'en' | 'vi') {
  const hook = getHook(project).trim();
  const title = (hook || project.name).slice(0, 100);
  const speech = project.captions?.words.map((w) => w.text).join(' ') ?? '';
  const credit = getMusic(project)?.credit;
  const body = speech ? speech.slice(0, 400) + (speech.length > 400 ? '…' : '') : project.name;
  // CC BY music must be credited; keep it in the description.
  const description = credit ? `${body}\n\n${lang === 'vi' ? 'Nhạc' : 'Music'}: ${credit}` : body;
  const hashtags = [...(platform === 'youtube' ? ['#Shorts'] : []), ...TAGS[lang]];
  return { title, description, hashtags };
}
