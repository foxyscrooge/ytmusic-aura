import React from 'react';
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { PillSpec } from '../config/storyboard';
import { AuroraCanvas } from './AuroraCanvas';
import { GlassPill } from './GlassPill';

export type CameraMode =
  | 'floating-3d'
  | 'floating-to-macro'
  | 'macro-to-floating'
  | 'floating-to-macro-to-floating';

export interface GlassStageProps {
  clipFile?: string;
  children?: React.ReactNode;
  durationInFrames: number;
  playbackRate?: number;
  videoAspect?: number; // width / height, e.g. 1920/1000 = 1.92 or 1920/1048 = 1.832
  mode?: CameraMode;
  macroScale?: number;
  floatingScale?: number;
  originX?: string; // e.g. '76%'
  originY?: string; // e.g. '14%'
  tiltX?: number;
  tiltY?: number;
  accentColor?: string;
  auroraColors?: [string, string, string];
  pill?: PillSpec;
  showWindowFrame?: boolean;
  bottomOverlay?: React.ReactNode;
}

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

function hexToGlow(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(192,132,252,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const GlassStage: React.FC<GlassStageProps> = ({
  clipFile,
  children,
  durationInFrames,
  playbackRate = 1.0,
  videoAspect = 1920 / 1000,
  mode = 'floating-3d',
  macroScale = 1.38,
  floatingScale = 0.89,
  originX = '50%',
  originY = '50%',
  tiltX = 2.4,
  tiltY = -3.0,
  accentColor = '#c084fc',
  auroraColors,
  pill,
  showWindowFrame = true,
  bottomOverlay,
}) => {
  const frame = useCurrentFrame();

  let zoomFactor = 0; // 0 = floating 3D window, 1 = zoomed macro
  if (mode === 'floating-3d') {
    zoomFactor = interpolate(frame, [0, durationInFrames], [0, 0.14], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: EASE,
    });
  } else if (mode === 'floating-to-macro') {
    zoomFactor = interpolate(frame, [16, Math.min(durationInFrames - 24, 96)], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: EASE,
    });
  } else if (mode === 'macro-to-floating') {
    zoomFactor = interpolate(frame, [14, Math.min(durationInFrames - 30, 102)], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: EASE,
    });
  } else if (mode === 'floating-to-macro-to-floating') {
    const enterEnd = Math.min(82, Math.floor(durationInFrames * 0.25));
    const exitStart = Math.max(enterEnd + 40, Math.floor(durationInFrames * 0.66));
    const exitEnd = Math.min(durationInFrames - 18, exitStart + 74);
    if (frame <= exitStart) {
      zoomFactor = interpolate(frame, [14, enterEnd], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: EASE,
      });
    } else {
      zoomFactor = interpolate(frame, [exitStart, exitEnd], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: EASE,
      });
    }
  }

  // Gentle organic floating motion when pulled back
  const floatT = frame / 60;
  const driftY = Math.sin(floatT * 0.85) * 6 * (1 - zoomFactor);
  const rotX = interpolate(zoomFactor, [0, 1], [tiltX, 0]) + Math.cos(floatT * 0.6) * 0.6 * (1 - zoomFactor);
  const rotY =
    interpolate(zoomFactor, [0, 1], [tiltY, 0]) +
    interpolate(frame, [0, durationInFrames], [-0.9, 1.3]) * (1 - zoomFactor);

  // Subtle Ken Burns inside floating mode
  const scale =
    mode === 'floating-3d'
      ? interpolate(frame, [0, durationInFrames], [floatingScale, floatingScale + 0.048], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: EASE,
        })
      : interpolate(zoomFactor, [0, 1], [floatingScale, macroScale]);

  const borderRadius = showWindowFrame
    ? interpolate(scale, [0.95, 1.18], [26, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;

  const rimOpacity = showWindowFrame
    ? interpolate(scale, [0.95, 1.18], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;

  // Base window dimensions preserving exact 1:1 pixel aspect ratio (zero distortion!)
  const winWidth = 1920;
  const winHeight = Math.round(1920 / videoAspect);

  // Compute screen-space translation so zooming toward (originX, originY) pulls that hotspot nicely into view
  const ox = parseFloat(originX) / 100;
  const oy = parseFloat(originY) / 100;
  const targetShiftX = (0.5 - ox) * winWidth * 0.42;
  const targetShiftY = (0.5 - oy) * winHeight * 0.42;
  const tx = interpolate(zoomFactor, [0, 1], [0, targetShiftX]);
  const ty = interpolate(zoomFactor, [0, 1], [driftY, targetShiftY]);

  // Specular top sheen sweep
  const sheenX = interpolate(frame, [8, 86], [-120, 220], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const resolvedOrbs: [string, string, string] = auroraColors ?? [
    accentColor,
    '#7c3aed',
    '#0ea5e9',
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: '#06060b', overflow: 'hidden' }}>
      {/* Palette-reactive ambient aurora backdrop */}
      <AuroraCanvas intensity={1.08} colors={resolvedOrbs} />

      {/* 3D Perspective Stage */}
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          perspective: '1800px',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: winWidth,
            height: winHeight,
            borderRadius,
            overflow: 'hidden',
            transform: `translate3d(${tx}px, ${ty}px, 0px) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
            transformOrigin: '50% 50%',
            boxShadow:
              rimOpacity > 0.02
                ? `0 42px 110px rgba(0,0,0,0.68), 0 0 80px ${hexToGlow(accentColor, 0.28 * rimOpacity)}, inset 0 1px 0 rgba(255,255,255,${0.42 * rimOpacity})`
                : undefined,
            border:
              rimOpacity > 0.02
                ? `1.5px solid rgba(255,255,255,${0.26 * rimOpacity})`
                : 'none',
            backgroundColor: '#08080f',
          }}
        >
          {children ? (
            children
          ) : clipFile ? (
            <OffthreadVideo
              src={staticFile(clipFile)}
              muted
              playbackRate={playbackRate}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : null}

          {/* Subtle moving glass specular sheen across the window surface */}
          {rimOpacity > 0.05 ? (
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${sheenX}%`,
                width: '32%',
                background:
                  'linear-gradient(105deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0) 100%)',
                transform: 'skewX(-18deg)',
                pointerEvents: 'none',
                opacity: rimOpacity,
              }}
            />
          ) : null}

          {/* Subtle top specular rim highlight */}
          {rimOpacity > 0.05 ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius,
                boxShadow:
                  'inset 0 1.5px 0 rgba(255,255,255,0.34), inset 0 -1px 0 rgba(255,255,255,0.08)',
                pointerEvents: 'none',
                opacity: rimOpacity,
              }}
            />
          ) : null}
        </div>
      </AbsoluteFill>

      {/* Subtle screen-space vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 64%, rgba(0,0,0,0.32) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Razor-sharp screen-space GlassPill callout */}
      {pill ? <GlassPill spec={pill} durationInFrames={durationInFrames} /> : null}
      {bottomOverlay ?? null}
    </AbsoluteFill>
  );
};
