/** Caption language: the user's choice, else the most common detected one (tie -> Vietnamese). */
export function pickCaptionLang(choice: 'auto' | 'vi' | 'en', detected: (string | null)[]): 'vi' | 'en' {
  if (choice !== 'auto') return choice;
  const vi = detected.filter((l) => l === 'vi').length;
  const en = detected.filter((l) => l === 'en').length;
  if (!vi && !en) return 'en';
  return vi >= en ? 'vi' : 'en';
}
