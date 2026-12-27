import React from 'react';
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { CameraSpec, PillSpec } from '../config/storyboard';
import { GlassPill } from './GlassPill';

interface FeatureClipProps {
  clipFile: string;
  durationInFrames: number;
  playbackRate?: number;
  camera?: CameraSpec;
  pill?: PillSpec;
}

export const FeatureClip: React.FC<FeatureClipProps> = ({
  clipFile,
  durationInFrames,
  playbackRate = 1,
  camera = { startScale: 1.038, endScale: 1.06, originX: '50%', originY: '100%' },
  pill,
}) => {
  const frame = useCurrentFrame();

  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const scale = interpolate(progress, [0, 1], [camera.startScale, camera.endScale]);
  const shiftY = interpolate(progress, [0, 1], [camera.startY ?? 0, camera.endY ?? 0]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#07070c', overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          transform: shiftY !== 0 ? `scale(${scale}) translateY(${shiftY}%)` : `scale(${scale})`,
          transformOrigin: `${camera.originX ?? '50%'} ${camera.originY ?? '100%'}`,
        }}
      >
        <OffthreadVideo
          src={staticFile(clipFile)}
          muted
          playbackRate={playbackRate}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>

      {/* Soft cinematic edge vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(0,0,0,0.34) 100%)',
          pointerEvents: 'none',
        }}
      />

      {pill ? <GlassPill spec={pill} durationInFrames={durationInFrames} /> : null}
    </AbsoluteFill>
  );
};
