import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { kindFromName } from '@vs/core';
import { paths, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(store().assets.list());
}

/** Upload one file as the raw request body: POST /api/assets?name=IMG_1.MOV (streams to disk). */
export async function POST(req: Request) {
  const name = new URL(req.url).searchParams.get('name')?.trim();
  if (!name || name.includes('/') || name.includes('\\')) return Response.json({ error: 'missing or bad ?name=' }, { status: 400 });
  const kind = kindFromName(name);
  if (!kind) return Response.json({ error: `unsupported file type: ${name}` }, { status: 415 });
  if (!req.body) return Response.json({ error: 'empty body' }, { status: 400 });
  const dest = path.join(paths.originals, `${randomUUID()}${path.extname(name).toLowerCase()}`);
  fs.mkdirSync(paths.originals, { recursive: true });
  try {
    await pipeline(Readable.fromWeb(req.body as never), fs.createWriteStream(dest));
  } catch (e) {
    fs.rmSync(dest, { force: true });
    return Response.json({ error: `upload failed: ${(e as Error).message}` }, { status: 500 });
  }
  const s = store();
  const asset = s.assets.create({ name, kind, originalPath: dest });
  s.jobs.enqueue('ingest', { assetId: asset.id });
  return Response.json(asset, { status: 201 });
}
