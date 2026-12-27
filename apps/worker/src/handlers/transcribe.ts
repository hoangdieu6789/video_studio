import fs from 'node:fs';
import path from 'node:path';
import { audioWavArgs, whisperArgs, type dataPaths, type Store } from '@vs/core';
import { parseWhisperJson } from '@vs/timeline';

export interface TranscribeContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  ffmpeg: (args: string[]) => Promise<unknown>;
  whisper: (args: string[]) => Promise<unknown>;
  model: string;
  vadModel: string | null;
}

/** Speech to word timings with whisper.cpp on the Mac GPU. Saves one transcript per asset. */
export async function transcribeAsset(ctx: TranscribeContext, assetId: string, lang: 'auto' | 'vi' | 'en') {
  const asset = ctx.store.assets.get(assetId);
  if (!asset) throw new Error(`no asset ${assetId}`);
  const model = path.basename(ctx.model);
  if (!asset.hasAudio) {
    ctx.store.transcripts.save({ assetId, lang: null, model, words: [] });
    return { lang: null, words: 0 };
  }
  fs.mkdirSync(ctx.paths.audio, { recursive: true });
  const wav = path.join(ctx.paths.audio, `${assetId}.wav`);
  const outBase = path.join(ctx.paths.audio, `${assetId}.whisper`);
  await ctx.ffmpeg(audioWavArgs(asset.originalPath, wav));
  await ctx.whisper(whisperArgs({ model: ctx.model, wav, outBase, lang, vadModel: ctx.vadModel }));
  const t = parseWhisperJson(JSON.parse(fs.readFileSync(`${outBase}.json`, 'utf8')));
  ctx.store.transcripts.save({ assetId, lang: t.lang ?? (lang === 'auto' ? null : lang), model, words: t.words });
  fs.rmSync(`${outBase}.json`, { force: true });
  return { lang: t.lang, words: t.words.length };
}
