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
  FONT_STACK,
  PALETTE_CLIP_DURATION,
  PALETTE_CLIPS,
  PALETTE_FADE_FRAMES,
  TOKENS,
} from '../config/storyboard';
import { GlassStage } from './GlassStage';

interface PaletteMontageProps {
  durationInFrames: number;
}

const STRIDE = PALETTE_CLIP_DURATION - PALETTE_FADE_FRAMES;

function parseHex(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
  ];
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

const getPaletteWeight = (frame: number, index: number, total: number): number => {
  const start = index * STRIDE;
  const nextStart = (index + 1) * STRIDE;
  const easing = Easing.inOut(Easing.cubic);

  const fadeIn =
    index === 0
      ? 1
      : interpolate(frame, [start, start + PALETTE_FADE_FRAMES], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing,
        });

  const fadeOut =
    index === total - 1
      ? 1
      : interpolate(frame, [nextStart, nextStart + PALETTE_FADE_FRAMES], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing,
        });

  return fadeIn * fadeOut;
};

export const PaletteMontage: React.FC<PaletteMontageProps> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();

  // Compute smoothly blended accent & aurora orb colors across the 6 tracks
  let activeIndex = 0;
  let interpT = 0;
  let prevIndex = 0;
  for (let i = 1; i < PALETTE_CLIPS.length; i++) {
    const start = i * STRIDE;
    const end = start + PALETTE_FADE_FRAMES;
    if (frame >= end) {
      activeIndex = i;
      prevIndex = i;
      interpT = 0;
    } else if (frame >= start && frame < end) {
      prevIndex = i - 1;
      activeIndex = i;
      interpT = Easing.inOut(Easing.cubic)((frame - start) / PALETTE_FADE_FRAMES);
      break;
    }
  }

  const blendedAccent = mixHex(
    PALETTE_CLIPS[prevIndex].accent,
    PALETTE_CLIPS[activeIndex].accent,
    interpT,
  );
  const blendedOrbs: [string, string, string] = [
    mixHex(PALETTE_CLIPS[prevIndex].orbs[0], PALETTE_CLIPS[activeIndex].orbs[0], interpT),
    mixHex(PALETTE_CLIPS[prevIndex].orbs[1], PALETTE_CLIPS[activeIndex].orbs[1], interpT),
    mixHex(PALETTE_CLIPS[prevIndex].orbs[2], PALETTE_CLIPS[activeIndex].orbs[2], interpT),
  ];

  const swatchIndex = interpT > 0.5 ? activeIndex : prevIndex;

  const bottomIndicator = (
    <div
      style={{
        position: 'absolute',
        bottom: 30,
        right: 36,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '10px 18px',
        borderRadius: 999,
        backgroundColor: TOKENS.glassBg,
        backdropFilter: 'blur(24px) saturate(165%)',
        border: `1px solid ${TOKENS.glassBorder}`,
        boxShadow: TOKENS.glassShadow,
        fontFamily: FONT_STACK,
        zIndex: 25,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {PALETTE_CLIPS.map((seg, i) => {
          const weight = getPaletteWeight(frame, i, PALETTE_CLIPS.length);
          const width = 9 + 19 * weight;
          return (
            <div
              key={seg.label}
              style={{
                position: 'relative',
                width,
                height: 9,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.26)',
                overflow: 'hidden',
                boxShadow: weight > 0.08 ? `0 0 ${14 * weight}px ${seg.accent}` : undefined,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 999,
                  backgroundColor: seg.accent,
                  opacity: weight,
                }}
              />
            </div>
          );
        })}
      </div>
      <div
        style={{
          width: 1,
          height: 16,
          backgroundColor: 'rgba(255,255,255,0.22)',
        }}
      />
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: PALETTE_CLIPS[swatchIndex].accent,
          minWidth: 74,
          textAlign: 'center',
        }}
      >
        {PALETTE_CLIPS[swatchIndex].label}
      </div>
    </div>
  );

  return (
    <GlassStage
      durationInFrames={durationInFrames}
      videoAspect={1920 / 1000}
      mode="floating-3d"
      floatingScale={0.89}
      tiltX={2.2}
      tiltY={-2.5}
      accentColor={blendedAccent}
      auroraColors={blendedOrbs}
      pill={{
        eyebrow: 'Adaptive Liquid Glass',
        headline: 'Six moods. Every album cover.',
        subline: 'Dynamic aurora orbs • Spinning vinyl • Bass-reactive glow',
        corner: 'top-left',
        accentColor: blendedAccent,
        delayFrames: 4,
      }}
      bottomOverlay={bottomIndicator}
    >
      <AbsoluteFill style={{ backgroundColor: '#07070c' }}>
        {PALETTE_CLIPS.map((seg, idx) => {
          const from = idx * STRIDE;
          const localFrame = frame - from;
          const opacity =
            idx === 0
              ? 1
              : interpolate(localFrame, [0, PALETTE_FADE_FRAMES], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                  easing: Easing.inOut(Easing.cubic),
                });

          return (
            <Sequence key={seg.file} from={from} durationInFrames={seg.duration}>
              <AbsoluteFill style={{ opacity }}>
                <OffthreadVideo
                  src={staticFile(seg.file)}
                  muted
                  playbackRate={seg.playbackRate}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </AbsoluteFill>
            </Sequence>
          );
        })}
      </AbsoluteFill>
    </GlassStage>
  );
};
