import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import { createProject, projectDurationFrames } from '@vs/timeline';
import { Main } from './Main.tsx';
import type { RenderProps } from './props.ts';

import { COMPOSITION_ID } from './constants.ts';

export { COMPOSITION_ID };

const demo = createProject({ id: 'demo', name: 'Demo', assets: [] });
const defaultProps: RenderProps = { project: demo, assets: {}, durationInFrames: projectDurationFrames(demo) };

const calculateMetadata: CalculateMetadataFunction<RenderProps> = ({ props }) => ({
  durationInFrames: projectDurationFrames(props.project),
  fps: props.project.fps,
  width: props.project.width,
  height: props.project.height,
});

export function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={Main}
      defaultProps={defaultProps}
      calculateMetadata={calculateMetadata}
      durationInFrames={defaultProps.durationInFrames}
      fps={30}
      width={1080}
      height={1920}
    />
  );
}
