import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_STACK, PillSpec, TOKENS } from '../config/storyboard';

interface GlassPillProps {
  spec: PillSpec;
  durationInFrames: number;
}

export const GlassPill: React.FC<GlassPillProps> = ({ spec, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const delay = spec.delayFrames ?? 8;
  const f = Math.max(0, frame - delay);

  const enter = spring({
    frame: f,
    fps,
    config: { damping: 18, stiffness: 150, mass: 0.85 },
  });

  const exitStart = durationInFrames - 18;
  const exitOpacity =
    frame >= exitStart
      ? interpolate(frame, [exitStart, durationInFrames], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;

  const opacity = Math.min(1, enter * 1.15) * exitOpacity;
  const translateY = interpolate(enter, [0, 1], [18, 0]);
  const scale = interpolate(enter, [0, 1], [0.95, 1]);

  // Specular light sweep shortly after entrance
  const sheenX = interpolate(frame - delay, [16, 54], [-140, 260], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const posStyle: React.CSSProperties = {
    position: 'absolute',
    zIndex: 20,
    ...(spec.corner.includes('top') ? { top: spec.topOffset ?? 28 } : { bottom: 28 }),
    ...(spec.corner.includes('left') ? { left: 36 } : { right: 36 }),
  };

  const accent = spec.accentColor ?? TOKENS.accentPurple;

  return (
    <div
      style={{
        ...posStyle,
        opacity,
        transform: `translateY(${translateY}px) scale(${scale})`,
        transformOrigin: spec.corner.replace('-', ' '),
        fontFamily: FONT_STACK,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: '12px 20px 13px 18px',
          borderRadius: 18,
          backgroundColor: TOKENS.glassBg,
          backdropFilter: 'blur(28px) saturate(165%)',
          WebkitBackdropFilter: 'blur(28px) saturate(165%)',
          border: `1px solid ${TOKENS.glassBorder}`,
          boxShadow: TOKENS.glassShadow,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          maxWidth: 460,
        }}
      >
        {/* Top glass sheen */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 48%)',
            pointerEvents: 'none',
          }}
        />
        {/* Animated specular light sweep */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${sheenX}%`,
            width: '46%',
            background:
              'linear-gradient(105deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)',
            transform: 'skewX(-18deg)',
            pointerEvents: 'none',
          }}
        />

        {/* Eyebrow */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: accent,
              boxShadow: `0 0 12px ${accent}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: accent,
            }}
          >
            {spec.eyebrow}
          </span>
        </div>

        {/* Headline */}
        <div
          style={{
            position: 'relative',
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.18,
            color: TOKENS.text,
          }}
        >
          {spec.headline}
        </div>

        {/* Optional subline */}
        {spec.subline ? (
          <div
            style={{
              position: 'relative',
              fontSize: 14,
              fontWeight: 500,
              lineHeight: 1.3,
              color: TOKENS.textMuted,
              marginTop: 1,
            }}
          >
            {spec.subline}
          </div>
        ) : null}
      </div>
    </div>
  );
};
