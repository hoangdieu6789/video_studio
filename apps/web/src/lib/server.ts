import 'server-only';
import fs from 'node:fs';
import { cookies } from 'next/headers';
import { dataPaths, loadConfig, loadWorkspaceEnv, openStore, type Store } from '@vs/core';
import { THEME_COOKIE, themeFrom, type Theme } from './theme.ts';
import { isLocale, LOCALE_COOKIE, translate, type Locale, type MessageKey } from './i18n/translate.ts';

const g = globalThis as unknown as { __vsStore?: Store; __vsStoreFn?: typeof openStore };

loadWorkspaceEnv();
export const config = loadConfig();
export const paths = dataPaths(config.dataDir);

/** One SQLite connection per server process (survives dev hot reloads). */
export function store(): Store {
  // In `next dev` the store survives hot reloads; reopen it when the store code changed
  // (new tables/methods), otherwise pages call methods the old object does not have.
  if (!g.__vsStore || g.__vsStoreFn !== openStore) {
    g.__vsStore?.close();
    for (const dir of Object.values(paths)) if (!dir.endsWith('.db')) fs.mkdirSync(dir, { recursive: true });
    g.__vsStore = openStore(paths.db);
    g.__vsStoreFn = openStore;
  }
  return g.__vsStore;
}

export async function getTheme(): Promise<Theme> {
  return themeFrom((await cookies()).get(THEME_COOKIE)?.value);
}

export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(c) ? c : config.defaultLocale;
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars) };
}

export const HEARTBEAT_FILE = 'worker.heartbeat';
