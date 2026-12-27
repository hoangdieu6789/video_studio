export type Theme = 'dark' | 'light';
export const THEME_COOKIE = 'vs_theme';

/** Theme from the cookie value; the tool UI is dark-first. */
export function themeFrom(value: string | undefined): Theme {
  return value === 'light' ? 'light' : 'dark';
}
