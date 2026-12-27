import 'server-only';
import fs from 'node:fs';
import { cookies } from 'next/headers';
import { dataPaths, loadConfig, loadWorkspaceEnv, openStore, type Store } from '@vs/core';
import { isLocale, LOCALE_COOKIE, translate, type Locale, type MessageKey } from './i18n/translate.ts';

const g = globalThis as unknown as { __vsStore?: Store };

loadWorkspaceEnv();
export const config = loadConfig();
export const paths = dataPaths(config.dataDir);

/** One SQLite connection per server process (survives dev hot reloads). */
export function store(): Store {
  if (!g.__vsStore) {
    for (const dir of Object.values(paths)) if (!dir.endsWith('.db')) fs.mkdirSync(dir, { recursive: true });
    g.__vsStore = openStore(paths.db);
  }
  return g.__vsStore;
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
