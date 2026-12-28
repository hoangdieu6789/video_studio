import fs from 'node:fs';
import path from 'node:path';
import { customVoice, findVoice, voiceJoinArgs, type dataPaths, type Store, type Voice, type VoiceEngine } from '@vs/core';
import { applyVoiceover, scriptWords, splitScript, type CaptionWord, type Project } from '@vs/timeline';

export interface VoiceContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  ffmpeg: (args: string[]) => Promise<unknown>;
  /** Length of an audio file in ms. */
  durationMs: (file: string) => Promise<number>;
  /** Word timings of the generated voice (whisper), used for captions. */
  transcribe: (wav: string, lang: 'vi' | 'en') => Promise<CaptionWord[]>;
  /** Text -> WAV file, per engine. */
  engines: Record<VoiceEngine, (text: string, voice: Voice, out: string) => Promise<void>>;
}

export interface VoiceRequest {
  projectId: string;
  text: string;
  voiceId: string;
  lang: 'vi' | 'en';
  speed: number;
  /** Lower the clips' own sound under the voice. */
  duck: boolean;
  /** Repeat the clips when the voice is longer than them (idea -> video). */
  extendVideo?: boolean;
}

/** A cloned voice that finished processing, as a Voice. */
function clonedVoice(store: Store, voiceId: string): Voice | null {
  if (!voiceId.startsWith('custom:')) return null;
  const row = store.voices.get(voiceId.slice('custom:'.length));
  return row?.status === 'ready' ? customVoice(row) : null;
}

const LANG_NAME = { vi: 'Vietnamese', en: 'English' } as const;
const DUCK_VOLUME = 0.2;

/**
 * Text -> a ready audio asset (WAV) in the chosen voice, with word timings for captions
 * (whisper timings, script spelling).
 */
export async function synthVoice(
  ctx: Omit<VoiceContext, 'store'> & { store: Store },
  req: { text: string; voiceId: string; lang: 'vi' | 'en'; speed: number; name: string },
): Promise<{ assetId: string; durationMs: number; words: CaptionWord[] }> {
  const voice = findVoice(req.voiceId) ?? clonedVoice(ctx.store, req.voiceId);
  if (!voice) throw new Error(`unknown voice ${req.voiceId}`);
  if (!voice.langs.includes(req.lang)) throw new Error(`${voice.name} does not speak ${LANG_NAME[req.lang]}`);
  const chunks = splitScript(req.text, 220);
  if (!chunks.length) throw new Error('the script is empty');

  const asset = ctx.store.assets.create({ name: `Voice · ${voice.name} · ${req.name}`.slice(0, 120), kind: 'audio', origin: 'voice', originalPath: (id) => path.join(ctx.paths.voice, `${id}.wav`) });
  const out = asset.originalPath;
  const parts: string[] = [];
  fs.mkdirSync(ctx.paths.voice, { recursive: true });
  try {
    for (const [i, text] of chunks.entries()) {
      const part = path.join(ctx.paths.voice, `${asset.id}.part${i}.wav`);
      try {
        await ctx.engines[voice.engine](text, voice, part);
      } catch (e) {
        if (voice.engine === 'vieneu' && (e as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new Error('VieNeu-TTS is not installed. Run `scripts/setup-voices.sh` once, then try again.');
        }
        throw e;
      }
      parts.push(part);
    }
    await ctx.ffmpeg(voiceJoinArgs(parts, out, { speed: req.speed, gapMs: 150 }));
  } catch (e) {
    ctx.store.assets.remove(asset.id);
    fs.rmSync(out, { force: true });
    throw e;
  } finally {
    for (const p of parts) fs.rmSync(p, { force: true });
  }

  const durationMs = await ctx.durationMs(out);
  ctx.store.assets.update(asset.id, { status: 'ready', durationMs, hasAudio: true, error: null });
  const words = scriptWords(await ctx.transcribe(out, req.lang), req.text);
  ctx.store.transcripts.save({ assetId: asset.id, lang: req.lang, model: 'voice', words });
  return { assetId: asset.id, durationMs, words };
}

/**
 * Read a script aloud with a built-in voice and put it on the project timeline.
 * Returns the edited timeline (the editor commits it, so it can be undone); the saved project is
 * not changed here.
 */
export async function makeVoiceover(ctx: VoiceContext, req: VoiceRequest): Promise<{ assetId: string; durationMs: number; timeline: Project }> {
  const row = ctx.store.projects.get(req.projectId);
  if (!row) throw new Error(`no project ${req.projectId}`);
  const { assetId, durationMs, words } = await synthVoice(ctx, { text: req.text, voiceId: req.voiceId, lang: req.lang, speed: req.speed, name: row.name });
  const timeline = applyVoiceover(row.timeline, { assetId, durationMs, words, lang: req.lang, duckVideo: req.duck ? DUCK_VOLUME : null, extendVideo: req.extendVideo });
  return { assetId, durationMs, timeline };
}
