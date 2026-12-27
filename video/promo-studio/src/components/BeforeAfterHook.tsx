import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT_STACK, TOKENS } from '../config/storyboard';

interface BeforeAfterHookProps {
  durationInFrames: number;
}

export const BeforeAfterHook: React.FC<BeforeAfterHookProps> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Diagonal Liquid Glass wipe from BEFORE (native YT Music) to AFTER (YT Music Aura)
  const wipeStart = 96;
  const wipeEnd = 132;
  const wipeProgress = interpolate(frame, [wipeStart, wipeEnd], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const wipeEased = 1 - Math.pow(1 - wipeProgress, 3);
  const clipPct = wipeEased * 116;

  // Source v2-01/v2-02 are 1920x1048 (no OS chrome). Using scale >= 1.032 with objectFit='cover' guarantees full bleed zero black bars.
  const beforeScale = interpolate(frame, [0, wipeEnd], [1.0, 1.028], {
    extrapolateRight: 'clamp',
  });
  const afterScale = interpolate(frame, [wipeStart, durationInFrames], [1.0, 1.036], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const beforeBadgeOpacity =
    interpolate(frame, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) *
    interpolate(frame, [wipeStart - 6, wipeStart + 10], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

  const afterBadgeEnter = spring({
    frame: Math.max(0, frame - (wipeStart + 18)),
    fps,
    config: { damping: 18, stiffness: 150 },
  });
  const afterBadgeExit = interpolate(
    frame,
    [durationInFrames - 14, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  const barLeftPct = interpolate(wipeEased, [0, 1], [-14, 114]);
  const barOpacity =
    frame >= wipeStart && frame <= wipeEnd
      ? interpolate(wipeProgress, [0, 0.1, 0.9, 1], [0, 1, 1, 0])
      : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#050508', overflow: 'hidden', fontFamily: FONT_STACK }}>
      {/* BEFORE Layer — Native YouTube Music (no chrome) */}
      <AbsoluteFill
        style={{
          transform: `scale(${beforeScale})`,
          transformOrigin: '50% 50%',
          filter: 'saturate(0.84) brightness(0.92)',
        }}
      >
        <OffthreadVideo
          src={staticFile('clips/v2/v2-01-before.mp4')}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>

      {/* AFTER Layer — YT Music Aura (revealed with diagonal wipe, no chrome) */}
      <AbsoluteFill
        style={{
          clipPath: `polygon(0% 0%, ${clipPct}% 0%, ${Math.max(0, clipPct - 14)}% 100%, 0% 100%)`,
          transform: `scale(${afterScale})`,
          transformOrigin: '50% 50%',
        }}
      >
        <OffthreadVideo
          src={staticFile('clips/v2/v2-02-after.mp4')}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>

      {/* Edge vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(0,0,0,0.4) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Outer purple/sky diagonal bloom */}
      <div
        style={{
          position: 'absolute',
          top: '-12%',
          bottom: '-12%',
          left: `${barLeftPct}%`,
          width: 190,
          marginLeft: -95,
          opacity: barOpacity * 0.9,
          transform: 'skewX(-12deg)',
          background:
            'linear-gradient(90deg, rgba(192,132,252,0) 0%, rgba(192,132,252,0.55) 45%, rgba(56,189,248,0.55) 55%, rgba(56,189,248,0) 100%)',
          filter: 'blur(18px)',
          pointerEvents: 'none',
          zIndex: 14,
        }}
      />

      {/* Crisp bright specular glass core beam */}
      <div
        style={{
          position: 'absolute',
          top: '-10%',
          bottom: '-10%',
          left: `${barLeftPct}%`,
          width: 34,
          marginLeft: -17,
          opacity: barOpacity,
          transform: 'skewX(-12deg)',
          background:
            'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.96) 50%, rgba(255,255,255,0) 100%)',
          filter: 'blur(2px)',
          pointerEvents: 'none',
          zIndex: 15,
        }}
      />

      {/* BEFORE Glass Badge */}
      <div
        style={{
          position: 'absolute',
          top: 30,
          left: 36,
          opacity: beforeBadgeOpacity,
          padding: '12px 22px',
          borderRadius: 16,
          backgroundColor: 'rgba(18, 18, 22, 0.78)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.18)',
          boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          zIndex: 20,
        }}
      >
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 8,
            backgroundColor: 'rgba(255,255,255,0.12)',
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.14em',
            color: 'rgba(255,255,255,0.82)',
          }}
        >
          BEFORE
        </span>
        <span
          style={{
            fontSize: 22,
            fontWeight: 650,
            letterSpacing: '-0.01em',
            color: TOKENS.text,
          }}
        >
          Standard YouTube Music
        </span>
      </div>

      {/* AFTER Glass Badge */}
      <div
        style={{
          position: 'absolute',
          top: 30,
          left: 36,
          opacity: Math.min(1, afterBadgeEnter * 1.1) * afterBadgeExit,
          transform: `translateY(${interpolate(afterBadgeEnter, [0, 1], [14, 0])}px) scale(${interpolate(afterBadgeEnter, [0, 1], [0.95, 1])})`,
          padding: '12px 24px',
          borderRadius: 18,
          backgroundColor: TOKENS.glassBg,
          backdropFilter: 'blur(28px) saturate(165%)',
          border: `1px solid ${TOKENS.glassBorder}`,
          boxShadow: TOKENS.glassShadow,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          zIndex: 20,
        }}
      >
        <span
          style={{
            padding: '4px 11px',
            borderRadius: 8,
            background: `linear-gradient(120deg, ${TOKENS.accentPurple}, ${TOKENS.accentPink})`,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.14em',
            color: '#fff',
            boxShadow: '0 0 16px rgba(192,132,252,0.55)',
          }}
        >
          AFTER
        </span>
        <span
          style={{
            fontSize: 24,
            fontWeight: 750,
            letterSpacing: '-0.02em',
            color: TOKENS.text,
          }}
        >
          YT Music Aura
        </span>
      </div>
    </AbsoluteFill>
  );
};
