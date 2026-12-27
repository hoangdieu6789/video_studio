import fs from 'node:fs';
import path from 'node:path';
import { thumbArgs, type dataPaths, type Store } from '@vs/core';
import { assetUrl, buildRenderProps, type AssetSource, type RenderProps } from '@vs/remotion/node';
import { framesToMs, projectDurationFrames } from '@vs/timeline';

export interface Renderer {
  render(opts: { inputProps: RenderProps; output: string; onProgress: (p: number) => void }): Promise<void>;
}

export interface RenderContext {
  store: Store;
  paths: ReturnType<typeof dataPaths>;
  renderer: Renderer;
  /** Base URL of the web app, which serves original media to Remotion. */
  baseUrl: string;
  /** When set, a cover image (<export>.jpg) is made from the first frame. */
  ffmpeg?: (args: string[]) => Promise<unknown>;
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'video';

export async function renderProject(ctx: RenderContext, projectId: string, onProgress: (p: number) => void) {
  const row = ctx.store.projects.get(projectId);
  if (!row) throw new Error(`no project ${projectId}`);
  const project = row.timeline;
  const assets: Record<string, AssetSource> = {};
  for (const t of project.tracks)
    for (const i of t.items) {
      if (!('assetId' in i) || assets[i.assetId]) continue;
      const a = ctx.store.assets.get(i.assetId);
      if (!a) throw new Error(`asset ${i.assetId} was deleted`);
      if (a.status !== 'ready') throw new Error(`asset "${a.name}" is not ready (${a.status})`);
      assets[i.assetId] = { url: assetUrl(ctx.baseUrl, a.id, 'original'), kind: a.kind };
    }
  const inputProps = buildRenderProps(project, assets);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const output = path.join(ctx.paths.renders, `${slug(project.name)}-${stamp}.mp4`);
  fs.mkdirSync(ctx.paths.renders, { recursive: true });
  await ctx.renderer.render({ inputProps, output, onProgress });
  if (ctx.ffmpeg) await ctx.ffmpeg(thumbArgs(output, output.replace(/\.mp4$/, '.jpg'), 0)).catch(() => {});
  const sizeBytes = fs.statSync(output).size;
  const durationMs = framesToMs(projectDurationFrames(project), project.fps);
  const render = ctx.store.renders.add({ projectId, path: output, durationMs, sizeBytes, style: project.style });
  return { renderId: render.id, path: output, sizeBytes, durationMs };
}
