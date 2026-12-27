export const FPS = 60;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const TRANSITION_FRAMES = 18; // 0.30s smooth crossfade

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Roboto, sans-serif';

export const TOKENS = {
  bg: '#08080f',
  accentPurple: '#c084fc',
  accentPink: '#ec4899',
  accentSky: '#38bdf8',
  accentTeal: '#2dd4bf',
  accentEmerald: '#34d399',
  accentCrimson: '#fb7185',
  accentRose: '#f472b6',
  accentViolet: '#a78bfa',
  accentAmber: '#fbbf24',
  text: '#f7f7fb',
  textMuted: 'rgba(255, 255, 255, 0.74)',
  glassBg: 'rgba(13, 14, 24, 0.62)',
  glassBorder: 'rgba(255, 255, 255, 0.24)',
  glassShadow:
    'inset 0 1px 0 rgba(255, 255, 255, 0.36), inset 1px 0 0 rgba(255, 255, 255, 0.14), inset -1px 0 0 rgba(255, 255, 255, 0.06), inset 0 -1px 0 rgba(0, 0, 0, 0.38), 0 24px 60px rgba(0, 0, 0, 0.54)',
};

export type PillCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface PillSpec {
  eyebrow: string;
  headline: string;
  subline?: string;
  corner: PillCorner;
  accentColor?: string;
  delayFrames?: number;
  topOffset?: number;
  bottomOffset?: number;
}

export interface CameraSpec {
  startScale: number;
  endScale: number;
  originX?: string;
  originY?: string;
  startY?: number;
  endY?: number;
}

export const PALETTE_FADE_FRAMES = 21; // 0.35s smooth cross-dissolve
export const PALETTE_CLIP_DURATION = 102; // 1.70s per palette

export const PALETTE_CLIPS: {
  file: string;
  duration: number;
  playbackRate: number;
  label: string;
  track: string;
  accent: string;
  orbs: [string, string, string];
}[] = [
  {
    file: 'clips/v2/v2-04-pal-suzume.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Teal',
    track: 'Suzume',
    accent: '#2dd4bf',
    orbs: ['#0ea5e9', '#14b8a6', '#1e3a8a'],
  },
  {
    file: 'clips/v2/v2-04-pal-totmusica.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Violet',
    track: 'Tot Musica',
    accent: '#e879f9',
    orbs: ['#a855f7', '#ec4899', '#6366f1'],
  },
  {
    file: 'clips/v2/v2-04-pal-crimson.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Crimson',
    track: 'Sweet Disposition',
    accent: '#fb7185',
    orbs: ['#e11d48', '#f97316', '#9f1239'],
  },
  {
    file: 'clips/v2/v2-04-pal-emerald.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Emerald',
    track: 'tulip',
    accent: '#34d399',
    orbs: ['#10b981', '#06b6d4', '#166534'],
  },
  {
    file: 'clips/v2/v2-04-pal-rose.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Rose',
    track: 'Pure As A Lamb',
    accent: '#f472b6',
    orbs: ['#f472b6', '#c084fc', '#fb7185'],
  },
  {
    file: 'clips/v2/v2-04-pal-noir.mp4',
    duration: PALETTE_CLIP_DURATION,
    playbackRate: 1.0,
    label: 'Noir',
    track: 'Easy',
    accent: '#cbd5e1',
    orbs: ['#64748b', '#94a3b8', '#334155'],
  },
];

// 6 * 102 - 5 * 21 = 612 - 105 = 507 frames = 8.45s
export const PALETTE_TOTAL_FRAMES =
  PALETTE_CLIPS.length * PALETTE_CLIP_DURATION -
  (PALETTE_CLIPS.length - 1) * PALETTE_FADE_FRAMES;

export const EDGE_INTERNAL_FADE = 15;
export const EDGE_SEGMENTS = {
  discover: 174, // 2.90s (clip 3.2s)
  home: 183,     // 3.05s (clip 3.4s)
  queues: 183,   // 3.05s (clip 3.4s)
};
export const EDGE_TOTAL_FRAMES =
  EDGE_SEGMENTS.discover + EDGE_SEGMENTS.home + EDGE_SEGMENTS.queues - 2 * EDGE_INTERNAL_FADE; // 510f = 8.50s

export const DURATIONS = {
  beforeAfter: 252,         // 4.20s (wipe at 96..132)
  title1: 120,              // 2.00s
  zenSparks: 252,           // 4.20s (exact 1:1 with act1b-sparks-continuous.wav)
  palettes: PALETTE_TOTAL_FRAMES, // 507f = 8.45s (6 tracks)
  title2: 114,              // 1.90s
  overdoseToggle: 234,      // 3.90s (exact 1:1 with act2a-overdose-toggle.wav)
  overdoseChorus: 270,      // 4.50s (exact 1:1 with act2b-overdose-chorus.wav)
  glassSliders: 294,        // 4.90s (act2b continues cleanly)
  manualSearch: 366,        // 6.10s (exact 1:1 with act3a-luzroja-manual.wav)
  title3: 120,              // 2.00s
  edgeNavigation: EDGE_TOTAL_FRAMES, // 510f = 8.50s
  momentsAb: 372,           // 6.20s (exact 1:1 with act4a-moments-ab.wav)
  pipShowcase: 336,         // 5.60s (act4b-finale.wav)
  outro: 348,               // 5.80s (act4b-finale.wav fades out)
};

export const SCENE_ORDER = [
  'beforeAfter',
  'title1',
  'zenSparks',
  'palettes',
  'title2',
  'overdoseToggle',
  'overdoseChorus',
  'glassSliders',
  'manualSearch',
  'title3',
  'edgeNavigation',
  'momentsAb',
  'pipShowcase',
  'outro',
] as const;

export type SceneKey = (typeof SCENE_ORDER)[number];

export const SCENE_STARTS: Record<SceneKey, number> = (() => {
  const starts = {} as Record<SceneKey, number>;
  let cursor = 0;
  for (let i = 0; i < SCENE_ORDER.length; i++) {
    const key = SCENE_ORDER[i];
    starts[key] = cursor;
    cursor += DURATIONS[key] - (i < SCENE_ORDER.length - 1 ? TRANSITION_FRAMES : 0);
  }
  return starts;
})();

const GROSS_FRAMES = Object.values(DURATIONS).reduce((a, b) => a + b, 0);
const TRANSITION_COUNT = SCENE_ORDER.length - 1;
export const TOTAL_FRAMES = GROSS_FRAMES - TRANSITION_COUNT * TRANSITION_FRAMES;
// Gross: 3895, Transitions: 13 * 18 = 234 -> Net: 3661 frames = 61.02s
