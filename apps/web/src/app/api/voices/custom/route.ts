import fs from 'node:fs';
import path from 'node:path';
import { paths, store } from '@/lib/server';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 20 * 1024 * 1024;
const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg' };

export function GET() {
  return Response.json(store().voices.list());
}

/**
 * Clone a voice from a recording (multipart: file, name, gender, consent).
 * The worker cleans the clip and makes a preview; the voice is usable when status is "ready".
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const name = String(form?.get('name') ?? '').trim().slice(0, 60);
  const gender = form?.get('gender') === 'female' ? 'female' : 'male';
  if (form?.get('consent') !== 'true') return Response.json({ error: 'consent is required: only clone your own voice or a voice you have permission to use' }, { status: 400 });
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: 'a recording is required' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'the recording is too big (max 20 MB)' }, { status: 413 });
  const type = file.type.split(';')[0]!.trim();
  const ext = EXT[type] ?? path.extname(file.name).slice(1).toLowerCase();
  if (!['webm', 'm4a', 'mp3', 'wav', 'ogg', 'mp4', 'mov', 'aac', 'flac'].includes(ext)) return Response.json({ error: `unsupported file type ${type || ext}` }, { status: 415 });
  const dir = path.join(paths.voice, 'refs');
  fs.mkdirSync(dir, { recursive: true });
  const s = store();
  const voice = s.voices.create({ name: name || 'My voice', gender, refPath: (id) => path.join(dir, `${id}.upload.${ext}`) });
  fs.writeFileSync(voice.refPath, Buffer.from(await file.arrayBuffer()));
  s.jobs.enqueue('voiceclone', { voiceId: voice.id });
  return Response.json(voice, { status: 201 });
}
