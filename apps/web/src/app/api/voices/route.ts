import fs from 'node:fs';
import { voicesFor } from '@vs/core';
import { config } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Built-in voices per language, and whether the Vietnamese engine is installed. */
export function GET() {
  return Response.json({ vi: voicesFor('vi'), en: voicesFor('en'), vieneuReady: fs.existsSync(config.vieneuPython) });
}
