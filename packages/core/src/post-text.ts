import type { Project } from '@vs/timeline';
import { getHook } from '@vs/timeline';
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
  const description = speech ? speech.slice(0, 400) + (speech.length > 400 ? '…' : '') : project.name;
  const hashtags = [...(platform === 'youtube' ? ['#Shorts'] : []), ...TAGS[lang]];
  return { title, description, hashtags };
}
