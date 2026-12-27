import React from 'react';
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {
  EDGE_INTERNAL_FADE,
  EDGE_SEGMENTS,
  FONT_STACK,
  TOKENS,
} from '../config/storyboard';
import { AuroraCanvas } from './AuroraCanvas';
import { GlassPill } from './GlassPill';

interface EdgeNavigationTourProps {
  durationInFrames: number;
}

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

const ITEMS = [
  {
    key: 'discover',
    file: 'clips/v2/v2-08a-discover.mp4',
    label: 'Discover',
    sub: 'Similar tracks, albums & radio',
    accent: '#fb923c',
    duration: EDGE_SEGMENTS.discover,
    startScale: 0.90,
    endScale: 1.18,
    txStart: 0,
    txEnd: 0,
    tyStart: 0,
    tyEnd: 120,
    tiltXStart: 2.2,
    tiltYStart: -2.0,
    tiltXEnd: 0.6,
    tiltYEnd: 0.0,
  },
  {
    key: 'home',
    file: 'clips/v2/v2-08b-home.mp4',
    label: 'Home Feed',
    sub: 'Mood chips & mixes inside the player',
    accent: '#c084fc',
    duration: EDGE_SEGMENTS.home,
    startScale: 0.92,
    endScale: 1.24,
    txStart: 0,
    txEnd: -210,
    tyStart: 0,
    tyEnd: 26,
    tiltXStart: 1.8,
    tiltYStart: -2.6,
    tiltXEnd: 0.2,
    tiltYEnd: -0.6,
  },
  {
    key: 'queues',
    file: 'clips/v2/v2-08c-queues.mp4',
    label: 'Edge Queues',
    sub: 'History on the left • Up Next on the right',
    accent: '#fbbf24',
    duration: EDGE_SEGMENTS.queues,
    startScale: 0.92,
    endScale: 1.28,
    txStart: 0,
    txEnd: -250,
    tyStart: 0,
    tyEnd: -20,
    tiltXStart: 1.8,
    tiltYStart: -2.8,
    tiltXEnd: 0.0,
    tiltYEnd: -0.4,
  },
];

export const EdgeNavigationTour: React.FC<EdgeNavigationTourProps> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();

  const starts = [
    0,
    ITEMS[0].duration - EDGE_INTERNAL_FADE,
    ITEMS[0].duration + ITEMS[1].duration - 2 * EDGE_INTERNAL_FADE,
  ];

  let activeIdx = 0;
  for (let i = 1; i < starts.length; i++) {
    if (frame >= starts[i] + EDGE_INTERNAL_FADE / 2) activeIdx = i;
  }
  const activeItem = ITEMS[activeIdx];

  return (
    <AbsoluteFill style={{ backgroundColor: '#06060b', overflow: 'hidden', fontFamily: FONT_STACK }}>
      <AuroraCanvas
        intensity={1.08}
        colors={[activeItem.accent, '#7c3aed', '#0ea5e9']}
      />

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', perspective: '1800px' }}>
        {ITEMS.map((item, idx) => {
          const from = starts[idx];
          const localFrame = frame - from;
          const opacity =
            idx === 0
              ? 1
              : interpolate(localFrame, [0, EDGE_INTERNAL_FADE], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                  easing: Easing.inOut(Easing.cubic),
                });

          const progress = interpolate(localFrame, [0, item.duration], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: EASE,
          });

          const scale = interpolate(progress, [0, 1], [item.startScale, item.endScale]);
          const tx = interpolate(progress, [0, 1], [item.txStart, item.txEnd]);
          const ty = interpolate(progress, [0, 1], [item.tyStart, item.tyEnd]);
          const rotX = interpolate(progress, [0, 1], [item.tiltXStart, item.tiltXEnd]);
          const rotY = interpolate(progress, [0, 1], [item.tiltYStart, item.tiltYEnd]);
          const borderRadius = interpolate(scale, [0.95, 1.15], [26, 12], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });

          return (
            <Sequence key={item.key} from={from} durationInFrames={item.duration}>
              <AbsoluteFill
                style={{
                  justifyContent: 'center',
                  alignItems: 'center',
                  opacity,
                }}
              >
                <div
                  style={{
                    width: 1920,
                    height: 1000,
                    borderRadius,
                    overflow: 'hidden',
                    transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
                    boxShadow: `0 40px 100px rgba(0,0,0,0.68), 0 0 70px ${item.accent}33`,
                    border: '1.5px solid rgba(255,255,255,0.24)',
                    backgroundColor: '#08080f',
                  }}
                >
                  <OffthreadVideo
                    src={staticFile(item.file)}
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              </AbsoluteFill>
            </Sequence>
          );
        })}
      </AbsoluteFill>

      {/* Subtle screen-space vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(0,0,0,0.32) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Screen-space GlassPill callout */}
      <GlassPill
        spec={{
          eyebrow: 'Edge Drawers',
          headline: `${activeItem.label} — ${activeItem.sub}`,
          subline: 'Hover any screen edge without leaving the player',
          corner: 'top-left',
          accentColor: activeItem.accent,
          delayFrames: 4,
        }}
        durationInFrames={durationInFrames}
      />

      {/* Step progress tabs in bottom-left */}
      <div
        style={{
          position: 'absolute',
          bottom: 30,
          left: 36,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          borderRadius: 999,
          backgroundColor: TOKENS.glassBg,
          backdropFilter: 'blur(24px) saturate(165%)',
          border: `1px solid ${TOKENS.glassBorder}`,
          boxShadow: TOKENS.glassShadow,
          zIndex: 25,
        }}
      >
        {ITEMS.map((item, i) => {
          const isActive = i === activeIdx;
          return (
            <div
              key={item.key}
              style={{
                padding: '7px 16px',
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: isActive ? '#0a0a10' : 'rgba(255,255,255,0.72)',
                backgroundColor: isActive ? item.accent : 'transparent',
                boxShadow: isActive ? `0 0 18px ${item.accent}88` : undefined,
              }}
            >
              {item.label}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
