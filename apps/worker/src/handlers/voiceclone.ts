import fs from 'node:fs';
import path from 'node:path';
import { cloneRefArgs, CLONE_PROMPTS, customVoice } from '@vs/core';
import type { VoiceContext } from './voiceover.ts';

const MIN_MS = 3000;

/**
 * Turn an uploaded recording into a cloned voice: clean it into a short WAV, check the length,
 * and make a preview with the new voice (which also proves VieNeu can use it).
 */
export async function cloneVoice(ctx: Pick<VoiceContext, 'store' | 'paths' | 'ffmpeg' | 'durationMs' | 'engines'>, voiceId: string) {
  const row = ctx.store.voices.get(voiceId);
  if (!row) throw new Error(`no voice ${voiceId}`);
  const dir = path.join(ctx.paths.voice, 'refs');
  const wav = path.join(dir, `${voiceId}.wav`);
  const preview = path.join(dir, `${voiceId}.preview.wav`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    await ctx.ffmpeg(cloneRefArgs(row.refPath, wav));
    const ms = await ctx.durationMs(wav);
    if (ms < MIN_MS) throw new Error(`the recording is too short after removing silence (${(ms / 1000).toFixed(1)} s, need 3 s or more)`);
    if (row.refPath !== wav) fs.rmSync(row.refPath, { force: true });
    ctx.store.voices.update(voiceId, { refPath: wav });
    const voice = customVoice({ ...row, refPath: wav });
    await ctx.engines.vieneu(CLONE_PROMPTS.vi.split('. ')[0]! + '.', voice, preview);
    ctx.store.voices.update(voiceId, { status: 'ready', previewPath: preview, error: null });
    return { durationMs: ms };
  } catch (e) {
    const msg = (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'VieNeu-TTS is not installed. Run `scripts/setup-voices.sh` once, then try again.' : (e as Error).message;
    ctx.store.voices.update(voiceId, { status: 'failed', error: msg.slice(0, 500) });
    throw new Error(msg);
  }
}
