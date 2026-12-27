import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { FONT_STACK, TOKENS } from '../config/storyboard';

export const ThumbnailCard: React.FC = () => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#07070e',
        overflow: 'hidden',
        fontFamily: FONT_STACK,
      }}
    >
      {/* Rich high-contrast Aurora backdrop */}
      <div
        style={{
          position: 'absolute',
          width: 1300,
          height: 1300,
          left: -260,
          top: -320,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(168,85,247,0.58) 0%, rgba(168,85,247,0.18) 42%, rgba(168,85,247,0) 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 1200,
          height: 1200,
          right: -180,
          bottom: -260,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(56,189,248,0.52) 0%, rgba(56,189,248,0.14) 44%, rgba(56,189,248,0) 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 960,
          height: 960,
          left: 480,
          top: 320,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(236,72,153,0.40) 0%, rgba(236,72,153,0.10) 45%, rgba(236,72,153,0) 70%)',
        }}
      />

      {/* Subtle dot grid texture */}
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          opacity: 0.3,
        }}
      />

      {/* Right Column: 3D tilted hero player frame + floating PiP card */}
      <div
        style={{
          position: 'absolute',
          right: -90,
          top: 118,
          width: 1080,
          height: 680,
          perspective: '1800px',
          zIndex: 5,
        }}
      >
        <div
          style={{
            width: 1080,
            height: 630,
            borderRadius: 28,
            overflow: 'hidden',
            transform: 'rotateY(-11deg) rotateX(4deg) rotateZ(1.5deg)',
            border: '2px solid rgba(255,255,255,0.34)',
            boxShadow:
              '0 48px 110px rgba(0,0,0,0.75), 0 0 90px rgba(192,132,252,0.35), inset 0 1px 0 rgba(255,255,255,0.5)',
            backgroundColor: '#090910',
          }}
        >
          <Img
            src={staticFile('thumb-player.jpg')}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 42%', display: 'block' }}
          />
        </div>

        {/* Overlapping Floating PiP Mini-Player */}
        <div
          style={{
            position: 'absolute',
            left: 56,
            bottom: -58,
            width: 470,
            height: 298,
            borderRadius: 22,
            overflow: 'hidden',
            transform: 'rotateZ(-2.2deg)',
            border: '2px solid rgba(255,255,255,0.42)',
            boxShadow:
              '0 34px 80px rgba(0,0,0,0.82), 0 0 56px rgba(56,189,248,0.38)',
            backgroundColor: '#121218',
          }}
        >
          <Img
            src={staticFile('pip/pip-compact.png')}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      </div>

      {/* Left Column: High-Impact Title & Pills */}
      <div
        style={{
          position: 'absolute',
          left: 78,
          top: 0,
          bottom: 0,
          width: 720,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 26,
          zIndex: 20,
        }}
      >
        {/* Glowing Liquid Glass Icon */}
        <div
          style={{
            padding: 12,
            borderRadius: 30,
            backgroundColor: 'rgba(255,255,255,0.1)',
            border: '1.5px solid rgba(255,255,255,0.34)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.5), 0 0 70px rgba(192,132,252,0.5), 0 22px 48px rgba(0,0,0,0.5)',
          }}
        >
          <Img
            src={staticFile('icon128.png')}
            style={{ width: 96, height: 96, borderRadius: 18, display: 'block' }}
          />
        </div>

        {/* Massive Crisp Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div
            style={{
              fontSize: 104,
              fontWeight: 900,
              letterSpacing: '-0.04em',
              lineHeight: 0.96,
              color: '#ffffff',
              textShadow: '0 16px 40px rgba(0,0,0,0.55)',
            }}
          >
            YT Music
          </div>
          <div
            style={{
              fontSize: 112,
              fontWeight: 900,
              letterSpacing: '-0.045em',
              lineHeight: 0.95,
              background: `linear-gradient(115deg, ${TOKENS.accentPurple} 0%, ${TOKENS.accentPink} 52%, ${TOKENS.accentSky} 100%)`,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              filter: 'drop-shadow(0 0 36px rgba(192,132,252,0.48))',
            }}
          >
            Aura
          </div>
        </div>

        {/* Gradient Subtitle */}
        <div
          style={{
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
            color: 'rgba(255,255,255,0.92)',
            textShadow: '0 8px 24px rgba(0,0,0,0.48)',
          }}
        >
          Liquid Glass for YouTube Music
        </div>

        {/* 3 High-Contrast Feature Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10, maxWidth: 680 }}>
          {[
            { text: 'Karaoke + Translate', bg: 'rgba(192,132,252,0.22)', border: 'rgba(192,132,252,0.62)', color: '#f5f3ff' },
            { text: 'Adaptive PiP', bg: 'rgba(56,189,248,0.20)', border: 'rgba(56,189,248,0.62)', color: '#e0f2fe' },
            { text: 'Free & Open Source', bg: 'rgba(52,211,153,0.18)', border: 'rgba(52,211,153,0.58)', color: '#d1fae5' },
          ].map((p) => (
            <div
              key={p.text}
              style={{
                padding: '12px 24px',
                borderRadius: 999,
                backgroundColor: p.bg,
                border: `1.5px solid ${p.border}`,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 14px 30px rgba(0,0,0,0.4)',
                fontSize: 22,
                fontWeight: 750,
                letterSpacing: '-0.01em',
                color: p.color,
              }}
            >
              {p.text}
            </div>
          ))}
        </div>
      </div>

      {/* Subtle corner badge */}
      <div
        style={{
          position: 'absolute',
          right: 44,
          bottom: 36,
          padding: '10px 22px',
          borderRadius: 999,
          backgroundColor: 'rgba(12,13,22,0.74)',
          border: '1px solid rgba(255,255,255,0.26)',
          fontSize: 20,
          fontWeight: 650,
          color: 'rgba(255,255,255,0.88)',
        }}
      >
        Chrome • Edge • Brave • PWA
      </div>
    </AbsoluteFill>
  );
};
