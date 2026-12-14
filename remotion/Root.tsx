import React from 'react';
import { Composition } from 'remotion';
import { Host, type HostProps } from './Host';

const defaults: HostProps = { code: '', width: 1920, height: 1080, durationInFrames: 300 };

export const Root: React.FC = () => (
  <Composition
    id="Stock"
    component={Host}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={300}
    defaultProps={defaults}
    calculateMetadata={({ props }) => ({ width: props.width, height: props.height, durationInFrames: props.durationInFrames })}
  />
);
