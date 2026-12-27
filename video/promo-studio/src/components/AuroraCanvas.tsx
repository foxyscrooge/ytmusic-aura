import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { TOKENS } from '../config/storyboard';

interface AuroraCanvasProps {
  intensity?: number;
  centered?: boolean;
  colors?: [string, string, string];
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(192,132,252,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const AuroraCanvas: React.FC<AuroraCanvasProps> = ({
  intensity = 1,
  centered = false,
  colors = [TOKENS.accentPurple, TOKENS.accentPink, TOKENS.accentSky],
}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;

  const [c1, c2, c3] = colors;

  const orb1X = Math.sin(t * 0.45) * 6.5;
  const orb1Y = Math.cos(t * 0.38) * 5;
  const orb2X = Math.cos(t * 0.42) * 7;
  const orb2Y = Math.sin(t * 0.36) * 6;
  const orb3X = Math.sin(t * 0.31 + 1.2) * 6;
  const orb3Y = Math.cos(t * 0.4 + 0.6) * 5;
  const pulse = 1 + Math.sin(t * 2.2) * 0.048;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: TOKENS.bg,
        overflow: 'hidden',
      }}
    >
      {/* Subtle deep vignette base */}
      <AbsoluteFill
        style={{
          background: centered
            ? `radial-gradient(circle at 50% 48%, ${hexToRgba(c1, 0.18)} 0%, rgba(8,8,15,0.92) 68%, #06060b 100%)`
            : `radial-gradient(circle at 50% 50%, ${hexToRgba(c1, 0.16)} 0%, rgba(8,8,15,0.94) 76%, #05050a 100%)`,
        }}
      />

      {/* Orb 1 */}
      <div
        style={{
          position: 'absolute',
          width: 1240,
          height: 1240,
          left: centered ? 340 : -180,
          top: centered ? -190 : -300,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${hexToRgba(c1, 0.48)} 0%, ${hexToRgba(c1, 0.18)} 38%, ${hexToRgba(c1, 0)} 70%)`,
          opacity: 0.72 * intensity,
          transform: `translate(${orb1X}%, ${orb1Y}%) scale(${pulse})`,
        }}
      />

      {/* Orb 2 */}
      <div
        style={{
          position: 'absolute',
          width: 1120,
          height: 1120,
          right: centered ? 200 : -190,
          bottom: centered ? -240 : -350,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${hexToRgba(c2, 0.44)} 0%, ${hexToRgba(c2, 0.16)} 38%, ${hexToRgba(c2, 0)} 70%)`,
          opacity: 0.66 * intensity,
          transform: `translate(${orb2X}%, ${orb2Y}%) scale(${2 - pulse})`,
        }}
      />

      {/* Orb 3 */}
      <div
        style={{
          position: 'absolute',
          width: 1020,
          height: 1020,
          left: centered ? 240 : 500,
          top: centered ? 160 : 100,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${hexToRgba(c3, 0.36)} 0%, ${hexToRgba(c3, 0.12)} 42%, ${hexToRgba(c3, 0)} 70%)`,
          opacity: 0.58 * intensity,
          transform: `translate(${orb3X}%, ${orb3Y}%)`,
        }}
      />

      {/* Subtle anti-banding film grain */}
      <AbsoluteFill
        style={{
          opacity: 0.045,
          backgroundImage:
            'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.82\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E")',
          backgroundSize: '200px 200px',
        }}
      />
    </AbsoluteFill>
  );
};
