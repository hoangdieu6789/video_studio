import fs from 'node:fs';
import path from 'node:path';
import { proxyArgs, thumbArgs, type dataPaths, type MediaInfo, type Store } from '@vs/core';

export interface IngestContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  ffmpeg: (args: string[]) => Promise<unknown>;
  probe: (file: string) => Promise<MediaInfo>;
}

/** Read media info, then make a proxy (video) and a thumbnail (video/photo). */
export async function ingestAsset(ctx: IngestContext, assetId: string): Promise<Record<string, unknown>> {
  const asset = ctx.store.assets.get(assetId);
  if (!asset) throw new Error(`no asset ${assetId}`);
  try {
    const info = await ctx.probe(asset.originalPath);
    ctx.store.assets.update(assetId, {
      kind: info.kind,
      durationMs: info.durationMs,
      width: info.width,
      height: info.height,
      fps: info.fps,
      hasAudio: info.hasAudio,
      hdr: info.hdr,
    });
    fs.mkdirSync(ctx.paths.proxies, { recursive: true });
    fs.mkdirSync(ctx.paths.thumbs, { recursive: true });
    let proxyPath: string | null = null;
    let thumbPath: string | null = null;
    if (info.kind === 'video') {
      proxyPath = path.join(ctx.paths.proxies, `${assetId}.mp4`);
      await ctx.ffmpeg(proxyArgs(asset.originalPath, proxyPath, { hdr: info.hdr }));
    }
    if (info.kind !== 'audio') {
      thumbPath = path.join(ctx.paths.thumbs, `${assetId}.jpg`);
      const at = info.kind === 'video' ? Math.min(1, info.durationMs / 2000) : 0;
      await ctx.ffmpeg(thumbArgs(asset.originalPath, thumbPath, at, { hdr: info.hdr }));
    }
    ctx.store.assets.update(assetId, { status: 'ready', proxyPath, thumbPath, error: null });
    return { kind: info.kind, durationMs: info.durationMs };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    ctx.store.assets.update(assetId, { status: 'failed', error: msg });
    throw e;
  }
}
