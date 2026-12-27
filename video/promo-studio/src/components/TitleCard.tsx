import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT_STACK, TOKENS } from '../config/storyboard';
import { AuroraCanvas } from './AuroraCanvas';

interface WordSpec {
  text: string;
  gradient?: boolean;
}

interface TitleCardProps {
  lines: WordSpec[][];
  eyebrow?: string;
  durationInFrames: number;
}

export const TitleCard: React.FC<TitleCardProps> = ({
  lines,
  eyebrow,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const exitOpacity = interpolate(
    frame,
    [durationInFrames - 14, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  const subtleScale = interpolate(frame, [0, durationInFrames], [0.985, 1.02]);

  let wordIdx = 0;

  return (
    <AbsoluteFill style={{ opacity: exitOpacity, fontFamily: FONT_STACK }}>
      <AuroraCanvas intensity={1.1} />

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          padding: '0 140px',
          transform: `scale(${subtleScale})`,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            textAlign: 'center',
          }}
        >
          {eyebrow ? (
            <div
              style={{
                opacity: interpolate(frame, [0, 14], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                }),
                transform: `translateY(${interpolate(frame, [0, 14], [12, 0], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                })}px)`,
                padding: '7px 18px',
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.18)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                fontSize: 16,
                fontWeight: 600,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.82)',
                marginBottom: 8,
              }}
            >
              {eyebrow}
            </div>
          ) : null}

          {lines.map((line, li) => (
            <div
              key={li}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                columnGap: 24,
                rowGap: 8,
              }}
            >
              {line.map((word, wi) => {
                const idx = wordIdx++;
                const delay = 4 + idx * 5;
                const progress = spring({
                  frame: Math.max(0, frame - delay),
                  fps,
                  config: { damping: 20, stiffness: 135, mass: 0.9 },
                });
                const opacity = interpolate(progress, [0, 0.7], [0, 1], {
                  extrapolateRight: 'clamp',
                });
                const y = interpolate(progress, [0, 1], [34, 0]);
                const blur = interpolate(progress, [0, 0.85], [10, 0], {
                  extrapolateRight: 'clamp',
                });

                return (
                  <span
                    key={wi}
                    style={{
                      display: 'inline-block',
                      fontSize: 94,
                      fontWeight: 800,
                      letterSpacing: '-0.035em',
                      lineHeight: 1.06,
                      opacity,
                      transform: `translateY(${y}px)`,
                      ...(word.gradient
                        ? {
                            background: `linear-gradient(120deg, ${TOKENS.accentPurple} 0%, ${TOKENS.accentPink} 52%, ${TOKENS.accentSky} 100%)`,
                            WebkitBackgroundClip: 'text',
                            backgroundClip: 'text',
                            color: 'transparent',
                            filter: `${blur > 0.2 ? `blur(${blur}px) ` : ''}drop-shadow(0 0 36px rgba(192,132,252,0.42))`,
                          }
                        : {
                            color: TOKENS.text,
                            filter: blur > 0.2 ? `blur(${blur}px)` : undefined,
                          }),
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
