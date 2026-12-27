import { describe, expect, it } from 'vitest';
import { buildRenderProps, assetUrl } from './props.ts';
import { createProject } from '@vs/timeline';

describe('buildRenderProps', () => {
  const project = createProject({ id: 'p', name: 'x', assets: [{ id: 'a1', kind: 'video', durationMs: 2000 }] });

  it('maps asset ids to URLs and computes duration', () => {
    const props = buildRenderProps(project, { a1: { url: 'http://x/a1.mp4', kind: 'video' } });
    expect(props.assets.a1!.url).toBe('http://x/a1.mp4');
    expect(props.durationInFrames).toBe(60);
    expect(props.project.id).toBe('p');
  });

  it('throws when an asset used by the timeline is missing', () => {
    expect(() => buildRenderProps(project, {})).toThrow(/a1/);
  });
});

describe('assetUrl', () => {
  it('builds the API media URL for preview or render', () => {
    expect(assetUrl('http://localhost:4700', 'a b', 'proxy')).toBe('http://localhost:4700/api/assets/a%20b/file?variant=proxy');
  });
});
