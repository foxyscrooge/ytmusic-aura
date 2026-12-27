import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT_STACK, TOKENS } from '../config/storyboard';
import { AuroraCanvas } from './AuroraCanvas';

interface OutroCardProps {
  durationInFrames: number;
}

const GitHubMark: React.FC = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 0.5C5.65 0.5 0.5 5.65 0.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.69-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.16 1.18a10.9 10.9 0 0 1 2.88-.39c.98 0 1.96.13 2.88.39 2.2-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.73.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35 0.5 12 0.5Z" />
  </svg>
);

export const OutroCard: React.FC<OutroCardProps> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const iconSpring = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 15, stiffness: 130, mass: 0.9 },
  });
  const titleSpring = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 18, stiffness: 135 },
  });
  const subSpring = spring({
    frame: Math.max(0, frame - 24),
    fps,
    config: { damping: 18, stiffness: 135 },
  });
  const badgeSpring = spring({
    frame: Math.max(0, frame - 34),
    fps,
    config: { damping: 18, stiffness: 135 },
  });
  const urlSpring = spring({
    frame: Math.max(0, frame - 44),
    fps,
    config: { damping: 18, stiffness: 130 },
  });

  const sheenX = interpolate(frame, [62, 128], [-120, 220], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const fadeOut = interpolate(
    frame,
    [durationInFrames - 30, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK, opacity: fadeOut }}>
      <AuroraCanvas intensity={1.25} centered />

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        {/* Floating 3D Liquid Glass Icon Frame */}
        <div
          style={{
            opacity: Math.min(1, iconSpring * 1.15),
            transform: `scale(${interpolate(iconSpring, [0, 1], [0.76, 1])}) translateY(${interpolate(iconSpring, [0, 1], [24, 0])}px)`,
            padding: 15,
            borderRadius: 36,
            backgroundColor: 'rgba(255,255,255,0.08)',
            backdropFilter: 'blur(32px) saturate(160%)',
            border: '1.5px solid rgba(255,255,255,0.32)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.48), 0 0 90px rgba(192,132,252,0.42), 0 28px 68px rgba(0,0,0,0.56)',
            marginBottom: 4,
          }}
        >
          <Img
            src={staticFile('icon128.png')}
            style={{
              width: 120,
              height: 120,
              borderRadius: 22,
              display: 'block',
            }}
          />
        </div>

        {/* Title (evergreen — no version number) */}
        <div
          style={{
            opacity: Math.min(1, titleSpring * 1.15),
            transform: `translateY(${interpolate(titleSpring, [0, 1], [22, 0])}px)`,
            fontSize: 92,
            fontWeight: 800,
            letterSpacing: '-0.038em',
            lineHeight: 1.05,
            background: `linear-gradient(120deg, #ffffff 10%, #f3e8ff 52%, ${TOKENS.accentSky} 100%)`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: 'drop-shadow(0 12px 32px rgba(0,0,0,0.42))',
          }}
        >
          YT Music Aura
        </div>

        {/* Tagline */}
        <div
          style={{
            opacity: Math.min(1, subSpring * 1.15),
            transform: `translateY(${interpolate(subSpring, [0, 1], [16, 0])}px)`,
            fontSize: 33,
            fontWeight: 500,
            letterSpacing: '-0.015em',
            color: 'rgba(255,255,255,0.84)',
            marginTop: -6,
          }}
        >
          Liquid Glass for YouTube Music
        </div>

        {/* Evergreen Badges */}
        <div
          style={{
            opacity: Math.min(1, badgeSpring * 1.15),
            transform: `translateY(${interpolate(badgeSpring, [0, 1], [14, 0])}px)`,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            marginTop: 8,
          }}
        >
          <div
            style={{
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: 'rgba(192,132,252,0.18)',
              border: '1px solid rgba(192,132,252,0.48)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              fontSize: 19,
              fontWeight: 650,
              color: '#f3e8ff',
            }}
          >
            Free &amp; Open Source
          </div>
          <div
            style={{
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.09)',
              border: '1px solid rgba(255,255,255,0.22)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              fontSize: 19,
              fontWeight: 600,
              color: 'rgba(255,255,255,0.9)',
            }}
          >
            Chrome • Edge • Brave • PWA
          </div>
          <div
            style={{
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: 'rgba(56,189,248,0.14)',
              border: '1px solid rgba(56,189,248,0.42)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              fontSize: 19,
              fontWeight: 650,
              color: '#e0f2fe',
            }}
          >
            Zero Dependencies
          </div>
        </div>

        {/* Prominent URL Bar */}
        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            opacity: Math.min(1, urlSpring * 1.15),
            transform: `translateY(${interpolate(urlSpring, [0, 1], [18, 0])}px) scale(${interpolate(urlSpring, [0, 1], [0.96, 1])})`,
            marginTop: 18,
            padding: '18px 38px',
            borderRadius: 999,
            backgroundColor: 'rgba(14, 15, 24, 0.74)',
            backdropFilter: 'blur(30px) saturate(165%)',
            border: '1.5px solid rgba(255,255,255,0.3)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.4), 0 20px 52px rgba(0,0,0,0.52), 0 0 42px rgba(56,189,248,0.22)',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            color: '#ffffff',
            fontSize: 28,
            fontWeight: 650,
            letterSpacing: '-0.01em',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${sheenX}%`,
              width: '36%',
              background:
                'linear-gradient(105deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)',
              transform: 'skewX(-18deg)',
              pointerEvents: 'none',
            }}
          />
          <GitHubMark />
          <span>github.com/foxyscrooge/ytmusic-aura</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
