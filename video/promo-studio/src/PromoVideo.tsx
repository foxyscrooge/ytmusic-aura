import React from 'react';
import { Audio, AbsoluteFill, Sequence, interpolate, staticFile } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import {
  DURATIONS,
  SCENE_STARTS,
  TOKENS,
  TOTAL_FRAMES,
  TRANSITION_FRAMES,
} from './config/storyboard';
import { BeforeAfterHook } from './components/BeforeAfterHook';
import { TitleCard } from './components/TitleCard';
import { GlassStage } from './components/GlassStage';
import { PaletteMontage } from './components/PaletteMontage';
import { EdgeNavigationTour } from './components/EdgeNavigationTour';
import { PipShowcase } from './components/PipShowcase';
import { OutroCard } from './components/OutroCard';

const timing = linearTiming({ durationInFrames: TRANSITION_FRAMES });

const equalPowerVolume = (
  durationInFrames: number,
  fadeInFrames: number,
  fadeOutFrames: number,
  gain = 1,
) => {
  return (f: number): number => {
    let env = 1;
    if (fadeInFrames > 0 && f < fadeInFrames) {
      const t = Math.max(0, Math.min(1, f / fadeInFrames));
      env *= Math.sin((t * Math.PI) / 2);
    }
    const remaining = durationInFrames - f;
    if (fadeOutFrames > 0 && remaining < fadeOutFrames) {
      const t = Math.max(0, Math.min(1, remaining / fadeOutFrames));
      env *= Math.sin((t * Math.PI) / 2);
    }
    return env * gain;
  };
};

// Gently warms from 0.78 on standard YT Music to 1.0 across the Aura diagonal wipe
const beforeAfterVolume = (durationInFrames: number) => {
  const base = equalPowerVolume(durationInFrames, 12, 24, 1);
  return (f: number): number => {
    const auraLift = interpolate(f, [96, 132], [0.78, 1.0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    return base(f) * auraLift;
  };
};

// Exact continuous audio stem spans aligned to video clip starts:
// act1b-sparks-continuous.wav starts at 52.8s in raw; v2-03-zen-sparks.mp4 starts at 54.6s (1.80s = 108f later)
const ACT1B_START = SCENE_STARTS.zenSparks - 108; // overlaps tail of title1 seamlessly
const ACT1B_DUR = SCENE_STARTS.title2 + TRANSITION_FRAMES - ACT1B_START; // 849f = 14.15s (stem 15.0s)

// act2a-overdose-toggle.wav starts at 468.6s in raw; v2-05a-overdose-toggle.mp4 starts at 470.2s (1.60s = 96f later)
const ACT2A_START = SCENE_STARTS.overdoseToggle - 96; // starts at SCENE_STARTS.title2 exact!
const ACT2A_DUR = SCENE_STARTS.overdoseChorus + TRANSITION_FRAMES - ACT2A_START; // 330f = 5.50s (stem 6.2s)

// act2b-overdose-chorus.wav starts at 484.8s in raw; v2-05b-overdose-chorus.mp4 starts at 484.8s exact!
const ACT2B_START = SCENE_STARTS.overdoseChorus;
const ACT2B_DUR = SCENE_STARTS.manualSearch + TRANSITION_FRAMES - ACT2B_START; // 564f = 9.40s (stem 10.0s)

// act3b-luzroja-drop.wav plays continuously across Title 3 + Discover + Home + Up Next
const ACT3B_START = SCENE_STARTS.title3;
const ACT3B_DUR = SCENE_STARTS.momentsAb + TRANSITION_FRAMES - ACT3B_START; // 630f = 10.50s (stem 11.0s)

// act4b-finale.wav plays continuously across PipShowcase + OutroCard with smooth tail fade-out
const ACT4B_START = SCENE_STARTS.pipShowcase;
const ACT4B_DUR = TOTAL_FRAMES - ACT4B_START; // 666f = 11.10s (stem 11.5s)

export const PromoVideo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: TOKENS.bg }}>
      {/* ====== MUSIC STEMS (Normalized to -14 LUFS, 1:1 vocal/UI sync) ====== */}
      <Sequence from={0} durationInFrames={DURATIONS.beforeAfter}>
        <Audio
          src={staticFile('audio/v2/act1a-hook.wav')}
          volume={beforeAfterVolume(DURATIONS.beforeAfter)}
        />
      </Sequence>

      <Sequence from={ACT1B_START} durationInFrames={ACT1B_DUR}>
        <Audio
          src={staticFile('audio/v2/act1b-sparks-continuous.wav')}
          volume={equalPowerVolume(ACT1B_DUR, 24, 24)}
        />
      </Sequence>

      <Sequence from={ACT2A_START} durationInFrames={ACT2A_DUR}>
        <Audio
          src={staticFile('audio/v2/act2a-overdose-toggle.wav')}
          volume={equalPowerVolume(ACT2A_DUR, 20, 22)}
        />
      </Sequence>

      <Sequence from={ACT2B_START} durationInFrames={ACT2B_DUR}>
        <Audio
          src={staticFile('audio/v2/act2b-overdose-chorus.wav')}
          volume={equalPowerVolume(ACT2B_DUR, 18, 28)}
        />
      </Sequence>

      <Sequence from={SCENE_STARTS.manualSearch} durationInFrames={DURATIONS.manualSearch}>
        <Audio
          src={staticFile('audio/v2/act3a-luzroja-manual.wav')}
          volume={equalPowerVolume(DURATIONS.manualSearch, 24, 24)}
        />
      </Sequence>

      <Sequence from={ACT3B_START} durationInFrames={ACT3B_DUR}>
        <Audio
          src={staticFile('audio/v2/act3b-luzroja-drop.wav')}
          volume={equalPowerVolume(ACT3B_DUR, 24, 28)}
        />
      </Sequence>

      <Sequence from={SCENE_STARTS.momentsAb} durationInFrames={DURATIONS.momentsAb}>
        <Audio
          src={staticFile('audio/v2/act4a-moments-ab.wav')}
          volume={equalPowerVolume(DURATIONS.momentsAb, 20, 24)}
        />
      </Sequence>

      <Sequence from={ACT4B_START} durationInFrames={ACT4B_DUR}>
        <Audio
          src={staticFile('audio/v2/act4b-finale.wav')}
          volume={equalPowerVolume(ACT4B_DUR, 24, 150)}
        />
      </Sequence>

      {/* ====== SUBTLE APPLE-STYLE GLASS SFX ====== */}
      {/* Diagonal wipe glass sweep */}
      <Sequence from={94} durationInFrames={45}>
        <Audio src={staticFile('audio/v2/sfx-glass-wipe.wav')} volume={0.28} />
      </Sequence>

      {/* Warm glass shimmer on Title Cards & Outro */}
      {[
        SCENE_STARTS.title1,
        SCENE_STARTS.title2,
        SCENE_STARTS.title3,
        SCENE_STARTS.outro,
      ].map((start) => (
        <Sequence key={`shim-${start}`} from={start + 4} durationInFrames={54}>
          <Audio src={staticFile('audio/v2/sfx-shimmer.wav')} volume={0.20} />
        </Sequence>
      ))}

      {/* Soft filtered air whooshes on macro zooms & PiP resize morph */}
      {[
        SCENE_STARTS.overdoseToggle + 16,
        SCENE_STARTS.glassSliders + 16,
        SCENE_STARTS.manualSearch + 14,
        SCENE_STARTS.momentsAb + 16,
        SCENE_STARTS.pipShowcase + 96,
        SCENE_STARTS.pipShowcase + 202,
      ].map((start) => (
        <Sequence key={`whoosh-${start}`} from={start} durationInFrames={26}>
          <Audio src={staticFile('audio/v2/sfx-whoosh.wav')} volume={0.22} />
        </Sequence>
      ))}

      {/* ====== VISUAL SCENES (14-scene Apple-style flagship timeline) ====== */}
      <TransitionSeries>
        {/* 1. Before → After Hook (Coldplay – Sparks) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.beforeAfter}>
          <BeforeAfterHook durationInFrames={DURATIONS.beforeAfter} />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 2. Title Card 1 */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.title1}>
          <TitleCard
            eyebrow="Introducing"
            lines={[
              [{ text: 'YouTube' }, { text: 'Music,' }],
              [
                { text: 'reimagined' },
                { text: 'in' },
                { text: 'Liquid', gradient: true },
                { text: 'Glass.', gradient: true },
              ],
            ]}
            durationInFrames={DURATIONS.title1}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 3. Zen Mode & Karaoke Hero (Sparks, 3D floating window) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.zenSparks}>
          <GlassStage
            clipFile="clips/v2/v2-03-zen-sparks.mp4"
            durationInFrames={DURATIONS.zenSparks}
            videoAspect={1920 / 1000}
            mode="floating-3d"
            floatingScale={0.89}
            tiltX={2.2}
            tiltY={-2.6}
            accentColor="#fbbf24"
            auroraColors={['#d97706', '#ea580c', '#7c2d12']}
            pill={{
              eyebrow: 'Zen & Karaoke',
              headline: 'Distraction-free Liquid Glass',
              subline: 'Word-by-word LRC • Spinning vinyl • Bass-reactive glow',
              corner: 'top-left',
              accentColor: '#fbbf24',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 4. Six-Palette Adaptive Montage (3D stage + live outer Aurora morph) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.palettes}>
          <PaletteMontage durationInFrames={DURATIONS.palettes} />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 5. Title Card 2 */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.title2}>
          <TitleCard
            eyebrow="Global Lyrics"
            lines={[
              [{ text: 'Every' }, { text: 'language.' }],
              [
                { text: 'Translated' },
                { text: '&' },
                { text: 'romanized', gradient: true },
                { text: 'live.', gradient: true },
              ],
            ]}
            durationInFrames={DURATIONS.title2}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 6. Live Romanize & Translate Toggle (natori – Overdose, floating-to-macro) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.overdoseToggle}>
          <GlassStage
            clipFile="clips/v2/v2-05a-overdose-toggle.mp4"
            durationInFrames={DURATIONS.overdoseToggle}
            videoAspect={1920 / 1000}
            mode="floating-to-macro"
            floatingScale={0.90}
            macroScale={1.42}
            originX="76%"
            originY="14%"
            tiltX={2.0}
            tiltY={-2.5}
            accentColor="#38bdf8"
            auroraColors={['#0284c7', '#6366f1', '#1d4ed8']}
            pill={{
              eyebrow: 'Live Romanize & Translate',
              headline: '3-mode Romaji & inline translation',
              subline: 'Kanji, Cyrillic, Korean & Arabic — decoded instantly',
              corner: 'bottom-left',
              accentColor: '#38bdf8',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 7. Overdose Chorus Drop (macro-to-floating pull-back) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.overdoseChorus}>
          <GlassStage
            clipFile="clips/v2/v2-05b-overdose-chorus.mp4"
            durationInFrames={DURATIONS.overdoseChorus}
            videoAspect={1920 / 1000}
            mode="macro-to-floating"
            floatingScale={0.90}
            macroScale={1.34}
            originX="66%"
            originY="44%"
            tiltX={2.2}
            tiltY={2.4}
            accentColor="#60a5fa"
            auroraColors={['#0ea5e9', '#6366f1', '#1e40af']}
            pill={{
              eyebrow: '5 Lyrics Engines',
              headline: 'Word-by-word karaoke sync',
              subline: 'LRCLIB • NetEase • Karalyr • LastWave • ±0.5s offset',
              corner: 'top-left',
              accentColor: '#60a5fa',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 8. Live Liquid Glass Sliders & GPU Eco Mode (floating-to-macro right drawer) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.glassSliders}>
          <GlassStage
            clipFile="clips/v2/v2-06-glass-sliders.mp4"
            durationInFrames={DURATIONS.glassSliders}
            videoAspect={1920 / 1000}
            mode="floating-to-macro"
            floatingScale={0.90}
            macroScale={1.34}
            originX="92%"
            originY="48%"
            tiltX={1.8}
            tiltY={-3.2}
            accentColor="#fb7185"
            auroraColors={['#e11d48', '#4f46e5', '#7c2d12']}
            pill={{
              eyebrow: 'Custom Glass Engine',
              headline: 'Tune opacity, blur & specular glow',
              subline: 'Instant live preview • Built-in GPU Eco mode',
              corner: 'top-left',
              accentColor: '#fb7185',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 9. Manual Lyrics Search & Permanent Binding (LUZ ROJA VIP Mix - Slowed) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.manualSearch}>
          <GlassStage
            clipFile="clips/v2/v2-07-manual-luzroja.mp4"
            durationInFrames={DURATIONS.manualSearch}
            videoAspect={1920 / 1000}
            mode="floating-to-macro-to-floating"
            floatingScale={0.90}
            macroScale={1.36}
            originX="74%"
            originY="24%"
            tiltX={2.0}
            tiltY={-2.4}
            accentColor="#818cf8"
            auroraColors={['#4f46e5', '#06b6d4', '#312e81']}
            pill={{
              eyebrow: 'Manual Lyrics Binding',
              headline: 'Synced lyrics for remixes & mashups',
              subline: 'Search any query & bind permanently to the track',
              corner: 'top-left',
              accentColor: '#818cf8',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 10. Title Card 3 */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.title3}>
          <TitleCard
            eyebrow="Player-First"
            lines={[
              [{ text: 'Your' }, { text: 'entire' }, { text: 'library.' }],
              [{ text: 'One' }, { text: 'hover', gradient: true }, { text: 'away.', gradient: true }],
            ]}
            durationInFrames={DURATIONS.title3}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 11. Edge Navigation Tour (Discover -> Home Feed -> Up Next) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.edgeNavigation}>
          <EdgeNavigationTour durationInFrames={DURATIONS.edgeNavigation} />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 12. Track Moments — A–B Loop & Bookmarks (She Likes a Boy, 1920x1048) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.momentsAb}>
          <GlassStage
            clipFile="clips/v2/v2-09-moments-ab.mp4"
            durationInFrames={DURATIONS.momentsAb}
            videoAspect={1920 / 1048}
            mode="floating-to-macro"
            floatingScale={0.90}
            macroScale={1.36}
            originX="88%"
            originY="82%"
            tiltX={2.0}
            tiltY={-2.8}
            accentColor="#a78bfa"
            auroraColors={['#7c3aed', '#d97706', '#312e81']}
            pill={{
              eyebrow: 'Track Moments',
              headline: 'A–B loop, bookmarks & sleep timer',
              subline: 'Precision % seek • 0.5×–2× speed • Mix memory',
              corner: 'top-left',
              accentColor: '#a78bfa',
            }}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 13. Adaptive Floating Mini-Player (Document PiP) */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.pipShowcase}>
          <PipShowcase durationInFrames={DURATIONS.pipShowcase} />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        {/* 14. Evergreen Outro / CTA */}
        <TransitionSeries.Sequence durationInFrames={DURATIONS.outro}>
          <OutroCard durationInFrames={DURATIONS.outro} />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
