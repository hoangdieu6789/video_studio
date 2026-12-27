import { en, type MessageKey } from './en.ts';
import { vi } from './vi.ts';

export type Locale = 'en' | 'vi';
export const LOCALES: Locale[] = ['en', 'vi'];
export const LOCALE_COOKIE = 'vs_locale';

const dictionaries = { en, vi } as const;

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const dict = dictionaries[locale] as Record<string, string>;
  const singular = vars?.n === 1 ? (dict[`${key}_one`] ?? (en as Record<string, string>)[`${key}_one`]) : undefined;
  const msg: string | undefined = singular ?? dict[key] ?? en[key];
  if (msg === undefined) return key;
  return vars ? msg.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : msg;
}

export function isLocale(v: unknown): v is Locale {
  return v === 'en' || v === 'vi';
}

export type { MessageKey };
