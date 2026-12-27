import fs from 'node:fs';
import { customVoice, voicesFor } from '@vs/core';
import { config, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Built-in and cloned voices per language, and whether the Vietnamese engine is installed. */
export function GET() {
  // Cloned voices come first; they speak both languages. The reference path stays on the server.
  const custom = store().voices.list().filter((v) => v.status === 'ready').map((v) => ({ ...customVoice(v), refAudio: undefined }));
  return Response.json({ vi: [...custom, ...voicesFor('vi')], en: [...custom, ...voicesFor('en')], vieneuReady: fs.existsSync(config.vieneuPython) });
}
