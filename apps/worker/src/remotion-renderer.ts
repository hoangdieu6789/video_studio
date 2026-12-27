import path from 'node:path';
import { createRequire } from 'node:module';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { COMPOSITION_ID } from '@vs/remotion/node';
import type { Renderer } from './handlers/render.ts';

/** Real renderer: bundles the Remotion project once, then renders with VideoToolbox on macOS. */
export function createRemotionRenderer(opts: { concurrency: number }): Renderer {
  let serveUrl: Promise<string> | null = null;
  const getServeUrl = () => {
    if (!serveUrl) {
      const require = createRequire(import.meta.url);
      const entryPoint = path.join(path.dirname(require.resolve('@vs/remotion/package.json')), 'src/entry.ts');
      const t = Date.now();
      serveUrl = bundle({ entryPoint }).then((url) => {
        console.log(`[render] bundled in ${((Date.now() - t) / 1000).toFixed(1)}s`);
        return url;
      });
      serveUrl.catch(() => (serveUrl = null));
    }
    return serveUrl;
  };
  return {
    async render({ inputProps, output, onProgress }) {
      const url = await getServeUrl();
      const composition = await selectComposition({ serveUrl: url, id: COMPOSITION_ID, inputProps });
      await renderMedia({
        serveUrl: url,
        composition,
        inputProps,
        codec: 'h264',
        outputLocation: output,
        concurrency: opts.concurrency,
        hardwareAcceleration: 'if-possible',
        videoBitrate: '10M',
        audioBitrate: '192k',
        offthreadVideoCacheSizeInBytes: 2 * 1024 ** 3,
        onProgress: ({ progress }) => onProgress(progress),
      });
    },
  };
}
