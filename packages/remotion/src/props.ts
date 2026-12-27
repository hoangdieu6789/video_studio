import { projectDurationFrames, type Project } from '@vs/timeline';

export interface AssetSource {
  url: string;
  kind: 'video' | 'image' | 'audio';
}

/** Input props of the Main composition (must be JSON-serialisable). */
export interface RenderProps {
  project: Project;
  assets: Record<string, AssetSource>;
  durationInFrames: number;
  [key: string]: unknown;
}

export function buildRenderProps(project: Project, assets: Record<string, AssetSource>): RenderProps {
  for (const t of project.tracks)
    for (const i of t.items)
      if ('assetId' in i && !assets[i.assetId]) throw new Error(`missing asset ${i.assetId} for item ${i.id}`);
  return { project, assets, durationInFrames: projectDurationFrames(project) };
}

export function assetUrl(base: string, assetId: string, variant: 'original' | 'proxy' | 'thumb'): string {
  return `${base.replace(/\/$/, '')}/api/assets/${encodeURIComponent(assetId)}/file?variant=${variant}`;
}
