import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT_STACK, TOKENS } from '../config/storyboard';
import { AuroraCanvas } from './AuroraCanvas';
import { GlassPill } from './GlassPill';

interface PipShowcaseProps {
  durationInFrames: number;
}

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

const PipFrame: React.FC<{
  src: string;
  label: string;
  accent: string;
  width: number;
  height?: number;
  style?: React.CSSProperties;
}> = ({ src, label, accent, width, height, style }) => (
  <div
    style={{
      position: 'relative',
      width,
      height,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: '#121218',
      border: '1.5px solid rgba(255,255,255,0.28)',
      boxShadow: `0 36px 88px rgba(0,0,0,0.68), 0 0 56px ${accent}33, inset 0 1px 0 rgba(255,255,255,0.38)`,
      ...style,
    }}
  >
    <Img
      src={staticFile(src)}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
    />
    <div
      style={{
        position: 'absolute',
        bottom: 14,
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '6px 14px',
        borderRadius: 999,
        backgroundColor: 'rgba(10,12,20,0.78)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.22)',
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: accent,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </div>
  </div>
);

export const PipShowcase: React.FC<PipShowcaseProps> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Phase 1 (0..108f): Compact Karaoke springs in center
  // Phase 2 (108..212f): Morphs smoothly into Expanded Synced Lyrics with resize cursor hint
  // Phase 3 (212..336f): Fans out into a 3D floating triptych showing all 3 adaptive modes!
  const enterSpring = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 16, stiffness: 135, mass: 0.9 },
  });

  const morphProgress = interpolate(frame, [96, 134], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });

  const fanProgress = interpolate(frame, [202, 246], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });

  const floatT = frame / 60;
  const gentleY = Math.sin(floatT * 1.1) * 6;

  // Center card dimensions during Phases 1 -> 2 -> 3
  const heroOpacityPhase12 = 1 - fanProgress;
  const heroW = interpolate(morphProgress, [0, 1], [620, 820]);
  const heroH = interpolate(morphProgress, [0, 1], [392, 608]);
  const compactImgOpacity = 1 - morphProgress;
  const lyricsImgOpacity = morphProgress;

  // Subtle glowing resize badge during morph (frames 90..186)
  const resizeBadgeOpacity =
    interpolate(frame, [88, 102], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) *
    interpolate(frame, [178, 196], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Subtle abstract desktop dock silhouette in the background
  const exitFade = interpolate(
    frame,
    [durationInFrames - 18, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#06060b', overflow: 'hidden', fontFamily: FONT_STACK, opacity: exitFade }}>
      <AuroraCanvas
        intensity={1.15}
        centered
        colors={['#e11d48', '#8b5cf6', '#38bdf8']}
      />

      {/* Subtle frosted dark-grid desk surface cue */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          opacity: 0.35,
          pointerEvents: 'none',
        }}
      />

      {/* Phase 1 & 2: Single Adaptive Hero Window Morphing Compact -> Lyrics */}
      {heroOpacityPhase12 > 0.01 ? (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            perspective: '1800px',
            opacity: heroOpacityPhase12,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: heroW,
              height: heroH,
              marginTop: 32,
              borderRadius: 24,
              overflow: 'hidden',
              transform: `translateY(${interpolate(enterSpring, [0, 1], [48, 0]) + gentleY}px) scale(${interpolate(enterSpring, [0, 1], [0.88, 1])}) rotateX(${interpolate(morphProgress, [0, 1], [4, 1.5])}deg) rotateY(${interpolate(morphProgress, [0, 1], [-4, 2])}deg)`,
              border: '1.5px solid rgba(255,255,255,0.32)',
              backgroundColor: '#121218',
              boxShadow:
                '0 46px 120px rgba(0,0,0,0.72), 0 0 80px rgba(236,72,153,0.28), inset 0 1px 0 rgba(255,255,255,0.42)',
            }}
          >
            {/* Compact Karaoke Image */}
            <Img
              src={staticFile('pip/pip-compact.png')}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: compactImgOpacity,
              }}
            />
            {/* Expanded Lyrics Image */}
            <Img
              src={staticFile('pip/pip-lyrics.png')}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: lyricsImgOpacity,
              }}
            />

            {/* Corner Resize Indicator */}
            <div
              style={{
                position: 'absolute',
                right: 14,
                bottom: 14,
                opacity: resizeBadgeOpacity,
                padding: '6px 14px',
                borderRadius: 999,
                backgroundColor: 'rgba(14,15,24,0.84)',
                backdropFilter: 'blur(18px)',
                border: '1px solid rgba(56,189,248,0.65)',
                boxShadow: '0 0 24px rgba(56,189,248,0.45)',
                fontSize: 13,
                fontWeight: 700,
                color: '#e0f2fe',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>⤢</span>
              <span>Auto-adapts on resize</span>
            </div>
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Phase 3: 3D Floating Triptych Showing All 3 PiP Layouts Side-by-Side */}
      {fanProgress > 0.01 ? (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            perspective: '1800px',
            opacity: fanProgress,
            marginTop: 34,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 36,
              transform: `scale(${interpolate(fanProgress, [0, 1], [0.88, 1])})`,
            }}
          >
            {/* Left: Compact */}
            <PipFrame
              src="pip/pip-compact.png"
              label="Compact Karaoke"
              accent="#fb7185"
              width={480}
              height={304}
              style={{
                transform: `translate3d(${interpolate(fanProgress, [0, 1], [180, 0])}px, ${gentleY * 0.8}px, 0) rotateY(14deg)`,
              }}
            />

            {/* Center: Expanded Lyrics */}
            <PipFrame
              src="pip/pip-lyrics.png"
              label="Synced Lyrics"
              accent="#38bdf8"
              width={620}
              height={460}
              style={{
                transform: `translate3d(0, ${-gentleY * 0.6}px, 40px)`,
                zIndex: 10,
              }}
            />

            {/* Right: Large Cover */}
            <PipFrame
              src="pip/pip-cover.png"
              label="Large Cover"
              accent="#c084fc"
              width={520}
              height={385}
              style={{
                transform: `translate3d(${interpolate(fanProgress, [0, 1], [-180, 0])}px, ${gentleY * 0.7}px, 0) rotateY(-14deg)`,
              }}
            />
          </div>
        </AbsoluteFill>
      ) : null}

      <GlassPill
        spec={{
          eyebrow: 'Document PiP',
          headline: 'Always-on-top adaptive mini-player',
          subline: 'Morphs smoothly between karaoke bar, synced lyrics & large cover',
          corner: 'top-left',
          accentColor: '#38bdf8',
          delayFrames: 4,
        }}
        durationInFrames={durationInFrames}
      />

      {/* Mode legend pill in bottom-right */}
      <div
        style={{
          position: 'absolute',
          bottom: 30,
          right: 36,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 18px',
          borderRadius: 999,
          backgroundColor: TOKENS.glassBg,
          backdropFilter: 'blur(24px) saturate(165%)',
          border: `1px solid ${TOKENS.glassBorder}`,
          boxShadow: TOKENS.glassShadow,
          fontSize: 13,
          fontWeight: 650,
          color: 'rgba(255,255,255,0.88)',
          zIndex: 25,
        }}
      >
        <span>Live Karaoke</span>
        <span style={{ opacity: 0.4 }}>•</span>
        <span>Bass-Reactive</span>
        <span style={{ opacity: 0.4 }}>•</span>
        <span>Chrome &amp; Edge 116+</span>
      </div>
    </AbsoluteFill>
  );
};
