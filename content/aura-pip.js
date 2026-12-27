(() => {
  'use strict';

  if (window.__AuraPiP) return;

  const Covers = window.__AuraCovers || null;
  const Lyrics = window.__AuraLyrics || null;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const COVER_GRACE_MS = 80;
  const RAPID_SKIP_MS = 250;
  const TALL_HEIGHT_PX = 300;

  let pipWin = null;
  let pipDoc = null;
  let callbacks = {};
  let lyricsEnabled = true;
  let showLyricsOverride = null;
  let lastState = {
    accent: {
      c1: '#c084fc',
      c2: '#ec4899',
      c3: '#38bdf8',
      rgb1: '192, 132, 252',
      rgb2: '236, 72, 153',
      rgb3: '56, 189, 248'
    },
    dynamicBg: true,
    audioReactive: true,
    animations: true,
    lyricsWordFill: true,
    glassOpacity: 52,
    specularIntensity: 75,
    track: { title: (window.__AuraI18n ? window.__AuraI18n.t('common.noTrack') : 'No track selected'), artist: '', videoId: '', canonicalKey: '', hiResArtUrl: '', pipArtUrl: '', thumbArtUrl: '', bgArtUrl: '', artUrl: '', hiResReady: false },
    playback: { playing: false, currentTime: 0, duration: 0, liked: false },
    bookmarks: [],
    abLoop: { a: null, b: null, enabled: false },
    lyrics: { lines: [], activeIndex: -1, hasSynced: false }
  };

  let refs = {};
  let dragging = false;
  let activeCoverLayer = 0;
  let activeBgLayer = 0;
  let lastCoverKey = '';
  let lastBgKey = '';
  let bgReqId = 0;
  let coverReqId = 0;
  let coverGraceTimer = null;
  let lastCoverSwitchAt = 0;
  let lastLyricsRenderKey = '';
  let lastLyricsActiveIdx = -2;
  let lastLyricsMode = '';
  let isManualScroll = false;
  let manualScrollTimer = null;
  let pipSpring = null;
  let pipResizeObserver = null;
  let pipResizeRaf = null;
  let pipWinResizeRaf = null;
  let lastInterludeIdx = -1;
  let needsInitialSnap = false;
  let pipLyricsVisible = false;
  let pipLyricsCloseTimer = null;
  let pipLyricsCloseRaf = null;
  let pipLyricsRevealTimer = null;
  let lastLyricTime = 0;
  let lastBeatWritten = -1;
  let lastMidWritten = -1;
  let activeWordState = { lineIdx: -1, node: null, words: [], spans: [], lastPcts: [], text: '' };

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  function el(doc, tag, attrs, ...children) {
    const node = doc.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'textContent') node.textContent = String(v);
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const c of children) {
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? doc.createTextNode(String(c)) : c);
    }
    return node;
  }

  function clearChildren(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function icon(doc, shapes, size = 16) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const s of shapes) {
      const shape = doc.createElementNS(SVG_NS, s.tag || 'path');
      for (const [k, v] of Object.entries(s)) {
        if (k === 'tag') continue;
        shape.setAttribute(k, String(v));
      }
      svg.appendChild(shape);
    }
    return svg;
  }

  const ICONS = {
    play: (doc, sz = 18) => icon(doc, [{ d: 'M8 5.5l11 6.5-11 6.5V5.5z', fill: 'currentColor' }], sz),
    pause: (doc, sz = 18) => icon(doc, [
      { tag: 'rect', x: 6, y: 5, width: 4.5, height: 14, rx: 1.4, fill: 'currentColor' },
      { tag: 'rect', x: 13.5, y: 5, width: 4.5, height: 14, rx: 1.4, fill: 'currentColor' }
    ], sz),
    prev: (doc, sz = 15) => icon(doc, [
      { d: 'M6 6v12', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      { d: 'M18 6.5L9.5 12 18 17.5V6.5z', fill: 'currentColor' }
    ], sz),
    next: (doc, sz = 15) => icon(doc, [
      { d: 'M18 6v12', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      { d: 'M6 6.5L14.5 12 6 17.5V6.5z', fill: 'currentColor' }
    ], sz),
    like: (doc, sz = 14) => icon(doc, [
      { d: 'M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0l4.3-6.6a1.6 1.6 0 0 1 2.9 1.1L13.5 9H19a2 2 0 0 1 2 2.3l-1.1 7.2A2 2 0 0 1 17.9 20H7', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }
    ], sz),
    lyrics: (doc, sz = 14) => icon(doc, [
      { d: 'M4 6h16M4 11h12M4 16h9M17 14v5.5a2 2 0 1 1-1.5-1.94V13l4-1v5.5a2 2 0 1 1-1.5-1.94', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    focus: (doc, sz = 14) => icon(doc, [
      { d: 'M14 4h6v6M20 4l-7 7M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz)
  };

  const PIP_CSS = `
    :root {
      --aura-accent: #c084fc;
      --aura-accent-2: #ec4899;
      --aura-accent-3: #38bdf8;
      --aura-accent-rgb: 192, 132, 252;
      --aura-accent-2-rgb: 236, 72, 153;
      --aura-accent-3-rgb: 56, 189, 248;
      --aura-glass-alpha: 0.52;
      --aura-specular: 0.75;
      --aura-beat: 0;
      --aura-mid: 0;
      --aura-rim-top: rgb(255 255 255 / calc(0.32 * var(--aura-specular)));
      --aura-rim-side: rgb(255 255 255 / calc(0.14 * var(--aura-specular)));
      --aura-rim-soft: rgb(255 255 255 / calc(0.08 * var(--aura-specular)));
      --aura-sheen-top: rgb(255 255 255 / calc(0.13 * var(--aura-specular)));
      --aura-panel-border: rgb(255 255 255 / calc(0.18 * var(--aura-specular) + 0.04));
      --aura-spring: cubic-bezier(0.32, 0.72, 0, 1);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
      color: #f7f7fb;
      background: #090910;
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }

    .pip-bg-wrap {
      position: fixed;
      inset: 0;
      overflow: hidden;
      contain: strict;
      isolation: isolate;
      z-index: 0;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.4s ease;
    }
    html.dynamic-bg .pip-bg-wrap { opacity: 1; }
    .pip-bg-layer {
      position: fixed;
      inset: -18%;
      background-position: center;
      background-size: cover;
      background-repeat: no-repeat;
      filter: blur(18px) saturate(1.55) brightness(0.58) contrast(1.08);
      opacity: 0;
      transition: opacity 0.48s ease;
      will-change: opacity;
    }
    .pip-bg-layer.active { opacity: 1; }
    .pip-bg-orb {
      position: fixed;
      width: 68vmax;
      height: 68vmax;
      border-radius: 50%;
      opacity: 0.22;
      pointer-events: none;
      will-change: transform, opacity;
    }
    .pip-bg-orb-1 {
      top: -28vmax;
      left: -24vmax;
      background: radial-gradient(circle, rgba(var(--aura-accent-rgb), 0.5) 0%, rgba(var(--aura-accent-rgb), 0.22) 38%, rgba(var(--aura-accent-rgb), 0.05) 64%, rgba(var(--aura-accent-rgb), 0) 78%);
    }
    .pip-bg-orb-2 {
      right: -28vmax;
      bottom: -30vmax;
      background: radial-gradient(circle, rgba(var(--aura-accent-3-rgb), 0.45) 0%, rgba(var(--aura-accent-3-rgb), 0.2) 38%, rgba(var(--aura-accent-3-rgb), 0.04) 64%, rgba(var(--aura-accent-3-rgb), 0) 78%);
    }
    html.aura-animations .pip-bg-orb-1 { animation: pipOrb1 18s ease-in-out infinite alternate; }
    html.aura-animations .pip-bg-orb-2 { animation: pipOrb2 23s ease-in-out infinite alternate; }
    html.aura-audio-reactive.aura-animations .pip-bg-orb-1 {
      scale: calc(1 + var(--aura-beat, 0) * 0.16);
      opacity: calc(0.2 + var(--aura-beat, 0) * 0.2);
    }
    html.aura-audio-reactive.aura-animations .pip-bg-orb-2 {
      scale: calc(1 + var(--aura-mid, 0) * 0.14);
      opacity: calc(0.2 + var(--aura-mid, 0) * 0.16);
    }
    html:not(.aura-animations) .pip-bg-layer,
    html:not(.aura-animations) .pip-bg-orb {
      transition: none !important;
      animation: none !important;
    }
    html:not(.aura-animations) .pip-shell.closing-lyrics .pip-lyrics {
      transition: none !important;
    }
    html:not(.aura-animations) .pip-lyrics.is-revealing,
    html:not(.aura-animations) .pip-lyric-line.is-revealing {
      animation: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .pip-shell.closing-lyrics .pip-lyrics {
        transition: none !important;
      }
      .pip-lyrics.is-revealing,
      .pip-lyric-line.is-revealing {
        animation: none !important;
      }
    }
    @keyframes pipOrb1 {
      0% { transform: translate3d(0%, 0%, 0) scale(1); }
      100% { transform: translate3d(16%, 14%, 0) scale(1.12); }
    }
    @keyframes pipOrb2 {
      0% { transform: translate3d(0%, 0%, 0) scale(1.04); }
      100% { transform: translate3d(-16%, -12%, 0) scale(0.94); }
    }

    .pip-vignette {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background:
        radial-gradient(circle at 18% 12%, rgba(var(--aura-accent-rgb), 0.22), transparent 56%),
        radial-gradient(circle at 86% 88%, rgba(var(--aura-accent-2-rgb), 0.18), transparent 60%),
        rgb(10 11 18 / clamp(0.28, calc(var(--aura-glass-alpha) - 0.08), 0.72));
    }
    .pip-noise {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      opacity: 0.032;
      mix-blend-mode: overlay;
      background-image:
        repeating-radial-gradient(circle at 17% 32%, rgba(255, 255, 255, 0.7) 0, rgba(255, 255, 255, 0) 1.4px),
        repeating-radial-gradient(circle at 73% 68%, rgba(0, 0, 0, 0.7) 0, rgba(0, 0, 0, 0) 1.6px);
      background-size: 24px 24px, 31px 31px;
    }

    .pip-shell {
      position: relative;
      z-index: 2;
      box-shadow:
        inset 0 1px 0 var(--aura-rim-top),
        inset 1px 0 0 var(--aura-rim-side),
        inset -1px 0 0 var(--aura-rim-soft);
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 12px 14px;
      gap: 8px;
      overflow: hidden;
    }

    .pip-main {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 0;
      min-width: 0;
      flex: 1;
    }

    .pip-cover-wrap {
      position: relative;
      width: clamp(56px, calc(100vh - 118px), 116px);
      height: clamp(56px, calc(100vh - 118px), 116px);
      aspect-ratio: 1 / 1;
      flex-shrink: 0;
      border-radius: 14px;
      overflow: hidden;
      background: rgba(255, 255, 255, 0.06);
      box-shadow:
        inset 0 1px 0 var(--aura-rim-top),
        0 10px 28px rgba(0, 0, 0, 0.48),
        0 0 20px rgba(var(--aura-accent-rgb), 0.24);
      border: 1px solid var(--aura-panel-border);
      cursor: pointer;
      transition: width 0.28s var(--aura-spring), height 0.28s var(--aura-spring), border-radius 0.28s ease, box-shadow 0.28s ease;
    }
    html:not(.aura-animations) .pip-cover-wrap {
      transition: none !important;
    }
    .pip-cover {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
      transform: scale(1);
      z-index: 1;
      transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: opacity, transform;
    }
    .pip-cover.entering {
      opacity: 0;
      transform: scale(0.96);
      z-index: 2;
      transition: none !important;
    }
    .pip-cover.active {
      opacity: 1;
      transform: scale(1);
      z-index: 2;
    }
    .pip-cover-wrap.instant .pip-cover,
    html:not(.aura-animations) .pip-cover {
      transition: none !important;
      transform: scale(1) !important;
    }
    .aura-cover-fallback {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(255, 255, 255, 0.56);
      background: linear-gradient(135deg, rgba(64, 52, 92, 0.9), rgba(28, 24, 42, 0.96));
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
      z-index: 1;
    }
    .pip-cover-wrap.is-error .aura-cover-fallback { opacity: 1; }
    .pip-cover-wrap.is-error .pip-cover { opacity: 0 !important; }
    .pip-cover-wrap.is-loading::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      background: linear-gradient(110deg, rgba(255, 255, 255, 0.03) 20%, rgba(255, 255, 255, 0.14) 48%, rgba(255, 255, 255, 0.03) 76%);
      background-size: 220% 100%;
      animation: pipShimmer 1.35s ease-in-out infinite;
    }
    html:not(.aura-animations) .pip-cover-wrap.is-loading::after {
      animation: none !important;
      background: rgba(255, 255, 255, 0.06);
    }
    @keyframes pipShimmer {
      0% { background-position: 180% 0; }
      100% { background-position: -40% 0; }
    }

    .pip-info-col {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 8px;
    }

    .pip-top-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }

    .pip-meta { min-width: 0; flex: 1; }
    .pip-title {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.24;
    }
    .pip-artist {
      font-size: 12px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.68);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 2px;
      line-height: 1.22;
    }

    .pip-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .pip-icon-btn {
      appearance: none;
      border: 1px solid var(--aura-rim-soft);
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background:
        linear-gradient(180deg, var(--aura-sheen-top), transparent),
        rgba(255, 255, 255, 0.09);
      color: rgba(255, 255, 255, 0.9);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;
      box-shadow: inset 0 1px 0 var(--aura-rim-side);
      transition: background 0.15s ease, color 0.15s ease, transform 0.18s var(--aura-spring), box-shadow 0.15s ease;
    }
    .pip-icon-btn:hover {
      background:
        linear-gradient(180deg, var(--aura-rim-side), transparent),
        rgba(255, 255, 255, 0.18);
      box-shadow: inset 0 1px 0 var(--aura-rim-top);
      transform: scale(1.06);
    }
    .pip-icon-btn:active { transform: scale(0.92); }
    .pip-icon-btn.active {
      background: rgba(var(--aura-accent-rgb), 0.38);
      border-color: rgba(var(--aura-accent-rgb), 0.65);
      box-shadow: inset 0 1px 0 var(--aura-rim-top), 0 0 12px rgba(var(--aura-accent-rgb), 0.32);
      color: #fff;
    }

    .pip-controls {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .pip-play-btn {
      appearance: none;
      border: none;
      width: 36px;
      height: 36px;
      flex-shrink: 0;
      border-radius: 50%;
      background: linear-gradient(180deg, #ffffff 0%, #eaeaf4 100%);
      color: #0e0e16;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow:
        inset 0 1.5px 0 rgba(255, 255, 255, 0.95),
        0 6px 18px rgba(0, 0, 0, 0.42),
        0 0 18px rgba(var(--aura-accent-rgb), 0.38);
      transition: transform 0.18s var(--aura-spring), box-shadow 0.18s ease;
    }
    .pip-play-btn:hover { transform: scale(1.08); }
    .pip-play-btn:active { transform: scale(0.93); }

    .pip-times {
      margin-left: auto;
      font-size: 11px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.68);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .pip-scrubber {
      position: relative;
      height: 16px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      cursor: pointer;
      touch-action: none;
    }
    .pip-track {
      position: relative;
      width: 100%;
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.18);
      transition: height 0.14s ease;
    }
    .pip-scrubber:hover .pip-track,
    .pip-scrubber.dragging .pip-track { height: 7px; }
    .pip-ab {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.48);
      border-left: 2px solid #38bdf8;
      border-right: 2px solid #38bdf8;
      pointer-events: none;
      display: none;
    }
    .pip-fill {
      position: absolute;
      top: 0;
      left: 0;
      bottom: 0;
      width: 0%;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--aura-accent), var(--aura-accent-2));
    }
    .pip-pins {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .pip-pin {
      position: absolute;
      top: 50%;
      width: 5px;
      height: 10px;
      border-radius: 999px;
      transform: translate(-50%, -50%);
      background: #fde047;
      box-shadow: 0 0 6px rgba(253, 224, 71, 0.9);
      pointer-events: auto;
      cursor: pointer;
    }
    .pip-tooltip {
      position: absolute;
      bottom: calc(100% + 2px);
      transform: translateX(-50%);
      padding: 2px 6px;
      border-radius: 7px;
      font-size: 10px;
      font-weight: 600;
      background: rgba(14, 15, 24, 0.9);
      border: 1px solid var(--aura-panel-border);
      box-shadow: inset 0 1px 0 var(--aura-rim-side);
      font-variant-numeric: tabular-nums;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.12s ease;
    }
    .pip-scrubber:hover .pip-tooltip,
    .pip-scrubber.dragging .pip-tooltip { opacity: 1; }

    .pip-lyrics {
      display: none;
      flex-direction: column;
      flex-shrink: 0;
      gap: 2px;
      padding: 6px 11px;
      border-radius: 12px;
      background:
        linear-gradient(180deg, var(--aura-sheen-top), transparent),
        rgb(12 13 22 / clamp(0.28, calc(var(--aura-glass-alpha) - 0.08), 0.7));
      border: 1px solid var(--aura-panel-border);
      box-shadow: inset 0 1px 0 var(--aura-rim-side);
      min-height: 0;
      overflow: hidden;
    }
    .pip-shell.show-lyrics .pip-lyrics { display: flex; }

    .pip-shell.closing-lyrics .pip-lyrics {
      display: flex;
      pointer-events: none;
      opacity: 1;
      transform: translate3d(0, 0, 0);
      filter: blur(0px);
      transition: opacity 0.2s cubic-bezier(0.4, 0, 1, 1), transform 0.2s cubic-bezier(0.4, 0, 1, 1), filter 0.2s ease;
      will-change: opacity, transform, filter;
    }
    .pip-shell.closing-lyrics .pip-lyrics.is-closing-out {
      opacity: 0;
      transform: translate3d(0, 8px, 0);
      filter: blur(3px);
    }

    @keyframes pipLyricsBoxIn {
      from {
        opacity: 0;
        transform: translate3d(0, 10px, 0);
        filter: blur(4px);
      }
    }
    @keyframes pipLyricReveal {
      from {
        opacity: 0;
        transform: translate3d(0, 14px, 0);
        filter: blur(6px);
      }
    }

    .pip-lyrics.is-revealing {
      animation: pipLyricsBoxIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
    }
    .pip-lyric-line.is-revealing {
      animation: pipLyricReveal 0.42s cubic-bezier(0.22, 1, 0.36, 1) var(--pip-reveal-delay, 20ms) backwards;
    }

    .pip-lyric-line {
      appearance: none;
      border: none;
      background: transparent;
      color: rgba(255, 255, 255, 0.54);
      font-family: inherit;
      font-size: 12px;
      line-height: 1.32;
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      padding: 1px 0;
      transition: color 0.18s ease;
    }
    .pip-lyric-line:hover { color: rgba(255, 255, 255, 0.9); }
    .pip-lyric-line.active {
      color: #fff;
      font-weight: 700;
      text-shadow: 0 0 12px rgba(var(--aura-accent-rgb), 0.58);
    }

    /* Karaoke word fill inside active line */
    .pip-lyric-line.has-word-fill {
      text-shadow: none;
    }
    .pip-w {
      --w: 0%;
      display: inline;
      background-image: linear-gradient(
        90deg,
        rgba(255, 255, 255, 1) calc(var(--w) - 3%),
        rgba(255, 255, 255, 0.42) calc(var(--w) + 5%)
      );
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      -webkit-text-fill-color: transparent;
    }
    .pip-w.done {
      background-image: none;
      color: #fff;
      -webkit-text-fill-color: #fff;
      text-shadow: 0 0 14px rgba(var(--aura-accent-rgb), 0.5);
    }

    /* Cover-focused scaling when lyrics are OFF (horizontal & medium windows) */
    @media (min-height: 147px) {
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-cover-wrap {
        width: clamp(58px, min(calc(100vh - 50px), 42vw), 240px);
        height: clamp(58px, min(calc(100vh - 50px), 42vw), 240px);
        border-radius: clamp(12px, 3vmin, 22px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-info-col {
        justify-content: center;
        gap: clamp(6px, 2vh, 14px);
      }
    }

    /* Cover-focused card when lyrics are OFF and window is square/tall */
    @media (min-height: 250px) and (max-aspect-ratio: 1.35/1) {
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) {
        padding: clamp(12px, 2.8vmin, 24px);
        gap: clamp(8px, 1.8vh, 14px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-main {
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex: 1;
        min-height: 0;
        gap: clamp(10px, 2.2vh, 18px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-cover-wrap {
        width: clamp(96px, min(calc(100vw - 36px), calc(100vh - 142px)), 460px);
        height: clamp(96px, min(calc(100vw - 36px), calc(100vh - 142px)), 460px);
        border-radius: clamp(16px, 3.5vmin, 26px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-info-col {
        width: 100%;
        flex: 0 0 auto;
        gap: clamp(6px, 1.2vh, 10px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-title {
        font-size: clamp(14px, min(2.6vh, 4vw), 22px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-artist {
        font-size: clamp(12px, min(2vh, 3vw), 16px);
      }
    }

    @media (min-height: 310px) {
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) {
        padding: clamp(14px, 2.8vmin, 26px);
        gap: clamp(8px, 1.8vh, 16px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-main {
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex: 1;
        min-height: 0;
        gap: clamp(10px, 2.2vh, 18px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-cover-wrap {
        width: clamp(104px, min(calc(100vw - 40px), calc(100vh - 150px)), 480px);
        height: clamp(104px, min(calc(100vw - 40px), calc(100vh - 150px)), 480px);
        border-radius: clamp(16px, 3.5vmin, 26px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-info-col {
        width: 100%;
        flex: 0 0 auto;
        gap: clamp(6px, 1.2vh, 12px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-title {
        font-size: clamp(15px, min(2.6vh, 3.6vw), 24px);
      }
      .pip-shell:not(.show-lyrics):not(.closing-lyrics) .pip-artist {
        font-size: clamp(12.5px, min(2vh, 2.8vw), 17px);
      }
    }

    /* Ultra-compact strip mode */
    @media (max-height: 146px) {
      .pip-shell { padding: 8px 10px; gap: 4px; justify-content: center; }
      .pip-main { gap: 10px; }
      .pip-cover-wrap {
        width: clamp(38px, calc(100vh - 34px), 62px);
        height: clamp(38px, calc(100vh - 34px), 62px);
        border-radius: 10px;
      }
      .pip-lyrics { display: none !important; }
      .pip-info-col { gap: 4px; }
      .pip-title { font-size: 12.5px; }
      .pip-artist { font-size: 11px; margin-top: 0; }
      .pip-icon-btn { width: 24px; height: 24px; }
      .pip-play-btn { width: 28px; height: 28px; }
      .pip-scrubber { height: 12px; }
    }

    /* Narrow width safety */
    @media (max-width: 320px) {
      .pip-shell { padding: 10px; gap: 6px; }
      .pip-main { gap: 8px; }
      .pip-actions { gap: 2px; }
      .pip-icon-btn { width: 24px; height: 24px; }
      .pip-play-btn { width: 30px; height: 30px; }
      .pip-controls { gap: 5px; }
      .pip-times { font-size: 10px; }
      .pip-title { font-size: 13px; }
      .pip-artist { font-size: 11px; }
    }

    /* Spacious karaoke mode WITH lyrics: keep header sleek so lyrics get max height */
    @media (min-height: 300px) {
      .pip-shell.show-lyrics,
      .pip-shell.closing-lyrics {
        padding: clamp(12px, 2.2vmin, 22px);
        gap: clamp(8px, 1.4vh, 14px);
      }
      .pip-shell.show-lyrics .pip-main,
      .pip-shell.closing-lyrics .pip-main {
        flex-direction: row;
        align-items: center;
        flex: 0 0 auto;
        gap: clamp(10px, 1.8vw, 16px);
      }
      .pip-shell.show-lyrics .pip-cover-wrap,
      .pip-shell.closing-lyrics .pip-cover-wrap {
        width: clamp(58px, min(14vh, 22vw), 96px);
        height: clamp(58px, min(14vh, 22vw), 96px);
        border-radius: clamp(12px, 2vmin, 18px);
      }
      .pip-shell.show-lyrics .pip-info-col,
      .pip-shell.closing-lyrics .pip-info-col {
        flex: 1;
        min-width: 0;
        gap: clamp(5px, 1vh, 9px);
      }
      .pip-shell.show-lyrics .pip-title,
      .pip-shell.closing-lyrics .pip-title {
        font-size: clamp(14px, min(2.2vh, 2.6vw), 22px);
      }
      .pip-shell.show-lyrics .pip-artist,
      .pip-shell.closing-lyrics .pip-artist {
        font-size: clamp(12px, min(1.7vh, 2vw), 16px);
      }
      .pip-shell.show-lyrics .pip-lyrics,
      .pip-shell.closing-lyrics .pip-lyrics {
        position: relative;
        flex: 1;
        flex-shrink: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        justify-content: flex-start;
        gap: clamp(10px, 2vh, 20px);
        padding: 32% clamp(12px, 3vw, 38px) 52%;
        scrollbar-width: none;
        -ms-overflow-style: none;
        background: transparent;
        border: none;
        box-shadow: none;
        -webkit-mask-image: linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.22) 7%, #000 18%, #000 78%, rgba(0, 0, 0, 0.22) 92%, transparent 100%);
        mask-image: linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.22) 7%, #000 18%, #000 78%, rgba(0, 0, 0, 0.22) 92%, transparent 100%);
      }
      .pip-shell.show-lyrics .pip-lyrics::-webkit-scrollbar,
      .pip-shell.closing-lyrics .pip-lyrics::-webkit-scrollbar {
        display: none;
        width: 0;
        height: 0;
      }
      .pip-shell.show-lyrics .pip-lyric-line,
      .pip-shell.closing-lyrics .pip-lyric-line {
        font-size: clamp(16px, min(3.3vh, 3.2vw), 28px);
        line-height: 1.36;
        font-weight: 700;
        max-width: min(920px, 100%);
        margin: 0 auto;
        white-space: normal;
        text-align: center;
        flex-shrink: 0;
        padding: 4px 12px;
        border-radius: 12px;
        transform-origin: center center;
        scale: 1;
        opacity: 0.45;
        filter: blur(0px);
        will-change: transform, opacity, filter;
        transition: color 0.36s ease, opacity 0.44s cubic-bezier(0.22, 1, 0.36, 1), scale 0.48s cubic-bezier(0.22, 1, 0.36, 1), filter 0.42s cubic-bezier(0.22, 1, 0.36, 1), text-shadow 0.38s ease, background 0.16s ease;
      }
      .pip-shell.show-lyrics .pip-lyric-line[data-dist="1"] { opacity: 0.5; filter: blur(0.5px); }
      .pip-shell.show-lyrics .pip-lyric-line.past[data-dist="1"] { opacity: 0.36; filter: blur(0.9px); }
      .pip-shell.show-lyrics .pip-lyric-line[data-dist="2"] { opacity: 0.32; filter: blur(1.3px); }
      .pip-shell.show-lyrics .pip-lyric-line.past[data-dist="2"] { opacity: 0.22; filter: blur(1.7px); }
      .pip-shell.show-lyrics .pip-lyric-line[data-dist="3"] { opacity: 0.2; filter: blur(2.1px); }
      .pip-shell.show-lyrics .pip-lyric-line[data-dist="4"] { opacity: 0.12; filter: blur(2.8px); }
      .pip-shell.show-lyrics .pip-lyrics:hover .pip-lyric-line:not(.active) {
        filter: blur(0px);
        opacity: 0.58;
      }
      .pip-shell.show-lyrics .pip-lyrics:hover .pip-lyric-line.past:not(.active) { opacity: 0.44; }
      .pip-shell.show-lyrics .pip-lyric-line:hover {
        color: #fff;
        opacity: 0.96 !important;
        filter: blur(0px) !important;
        background: rgba(255, 255, 255, 0.08);
      }
      .pip-shell.show-lyrics .pip-lyric-line.active {
        color: #fff;
        font-weight: 750;
        opacity: 1;
        scale: 1.06;
        filter: blur(0px);
        text-shadow: 0 2px 18px rgba(0, 0, 0, 0.36), 0 0 24px rgba(var(--aura-accent-rgb), 0.55);
      }
      .pip-shell.show-lyrics .pip-lyric-line.active.has-word-fill {
        text-shadow: none;
      }
      .pip-shell.show-lyrics .pip-lyric-line.is-interlude {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 4px 10px;
        opacity: 0.18;
        scale: 0.85;
        filter: blur(0px);
      }
      .pip-shell.show-lyrics .pip-lyric-line.is-interlude.active {
        padding: 8px 10px;
        opacity: 1;
        scale: 1;
        filter: blur(0px);
        text-shadow: none;
      }
      .pip-interlude-dot {
        --dot-lit: 0.28;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.92);
        opacity: var(--dot-lit);
        transform: scale(calc(0.76 + var(--dot-lit) * 0.34));
        box-shadow: 0 0 calc(var(--dot-lit) * 12px) rgba(var(--aura-accent-rgb), calc(var(--dot-lit) * 0.72));
        transition: opacity 0.14s linear, transform 0.14s linear, box-shadow 0.14s linear;
      }
    }
  `;

  function sanitizeUrl(url) {
    if (Covers) return Covers.sanitizeArtUrl(url);
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith('data:')) return '';
    return trimmed;
  }

  function getArtBaseKey(url) {
    if (Covers) return Covers.getArtBaseKey(url);
    if (!url) return '';
    return url.replace(/=w\d+-h\d+[^?#]*/, '');
  }

  function applyAppearanceToDoc() {
    if (!pipDoc) return;
    pipDoc.documentElement.removeAttribute('data-aura-theme');
    pipDoc.documentElement.classList.toggle('dynamic-bg', Boolean(lastState.dynamicBg));
    pipDoc.documentElement.classList.toggle('aura-audio-reactive', Boolean(lastState.audioReactive && lastState.dynamicBg && lastState.animations));
    pipDoc.documentElement.classList.toggle('aura-animations', Boolean(lastState.animations));
    const glass = Math.max(20, Math.min(85, Number(lastState.glassOpacity) || 52));
    const specRaw = Number(lastState.specularIntensity);
    const spec = Number.isFinite(specRaw) ? Math.max(0, Math.min(100, specRaw)) : 75;
    pipDoc.documentElement.style.setProperty('--aura-glass-alpha', (glass / 100).toFixed(2));
    pipDoc.documentElement.style.setProperty('--aura-specular', (spec / 100).toFixed(2));
    const a = lastState.accent;
    if (a) {
      pipDoc.documentElement.style.setProperty('--aura-accent', a.c1);
      pipDoc.documentElement.style.setProperty('--aura-accent-2', a.c2);
      if (a.c3) pipDoc.documentElement.style.setProperty('--aura-accent-3', a.c3);
      pipDoc.documentElement.style.setProperty('--aura-accent-rgb', a.rgb1);
      pipDoc.documentElement.style.setProperty('--aura-accent-2-rgb', a.rgb2);
      if (a.rgb3) pipDoc.documentElement.style.setProperty('--aura-accent-3-rgb', a.rgb3);
    }
  }

  function applyBackground(url, rawUrl = '', videoId = '') {
    if (!pipDoc || !refs.bgLayers) return;
    const candidates = Covers
      ? Covers.buildFallbackChain(rawUrl || url, 'bg', videoId)
      : [sanitizeUrl(url)].filter(Boolean);
    if (candidates.length === 0) return;
    const key = getArtBaseKey(candidates[0]) || candidates[0];
    if (!key || key === lastBgKey) return;
    lastBgKey = key;

    bgReqId += 1;
    const reqId = bgReqId;

    const commitBg = (resolvedUrl) => {
      if (!pipDoc || !refs.bgLayers || reqId !== bgReqId || !resolvedUrl) return;
      const nextIdx = activeBgLayer === 0 ? 1 : 0;
      const nextLayer = refs.bgLayers[nextIdx];
      const currLayer = refs.bgLayers[activeBgLayer];
      nextLayer.style.backgroundImage = `url("${resolvedUrl.replace(/"/g, '\\"')}")`;
      nextLayer.classList.add('active');
      currLayer.classList.remove('active');
      activeBgLayer = nextIdx;
    };

    if (Covers) {
      if (Covers.isUrlReady(candidates[0])) {
        commitBg(candidates[0]);
        return;
      }
      Covers.loadWithFallback(candidates, { priority: true }).then((res) => {
        if (res && res.ok && res.url) commitBg(res.url);
      });
    } else {
      commitBg(candidates[0]);
    }
  }

  function applyCover(trackInfo) {
    if (!pipDoc || !refs.coverLayers || !refs.coverWrap) return;
    const wrap = refs.coverWrap;
    const info = trackInfo || {};
    const rawArt = sanitizeUrl(info.artUrl || info.pipArtUrl || info.hiResArtUrl || '');
    const role = info.hiResReady && info.hiResArtUrl ? 'full' : 'pip';
    const videoId = info.videoId || '';
    const candidates = Covers
      ? Covers.buildFallbackChain(rawArt, role, videoId)
      : [info.hiResReady && info.hiResArtUrl ? info.hiResArtUrl : (info.pipArtUrl || rawArt)].filter(Boolean);
    const previewUrl = sanitizeUrl(info.thumbArtUrl || info.artUrl || '');

    if (refs.coverFallback && Covers) {
      Covers.applyFallbackGradient(refs.coverFallback, info.title || info.canonicalKey || 'aura');
    }

    const coverKey = `${info.canonicalKey || ''}|${candidates[0] || ''}`;
    if (coverKey === lastCoverKey && (wrap.classList.contains('is-error') || wrap.classList.contains('is-loaded'))) {
      return;
    }
    lastCoverKey = coverKey;

    coverReqId += 1;
    const reqId = coverReqId;
    if (coverGraceTimer) {
      clearTimeout(coverGraceTimer);
      coverGraceTimer = null;
    }

    const showErrorFallback = () => {
      if (!pipDoc || !refs.coverLayers || !refs.coverWrap) return;
      for (const layer of refs.coverLayers) {
        layer.classList.remove('active', 'entering');
        layer.removeAttribute('src');
      }
      wrap.classList.remove('is-loading', 'is-loaded');
      wrap.classList.add('is-error');
    };

    if (candidates.length === 0) {
      showErrorFallback();
      return;
    }

    const now = Date.now();
    const isRapid = lastCoverSwitchAt > 0 && (now - lastCoverSwitchAt < RAPID_SKIP_MS);
    lastCoverSwitchAt = now;
    const currLayer = refs.coverLayers[activeCoverLayer];
    const hasCurrentSrc = Boolean(currLayer && currLayer.getAttribute('src') && currLayer.classList.contains('active'));
    const useInstant = !lastState.animations || isRapid || !hasCurrentSrc;

    const commitCover = (url, instant, isSilentUpgrade) => {
      if (!pipDoc || !refs.coverLayers || !refs.coverWrap || !url) return;
      const nextIdx = activeCoverLayer === 0 ? 1 : 0;
      const nextImg = refs.coverLayers[nextIdx];
      const currImg = refs.coverLayers[activeCoverLayer];

      wrap.classList.remove('is-loading', 'is-error');
      wrap.classList.add('is-loaded');

      if (instant || isSilentUpgrade) {
        wrap.classList.add('instant');
        nextImg.classList.remove('entering');
        nextImg.setAttribute('src', url);
        nextImg.classList.add('active');
        currImg.classList.remove('active', 'entering');
        activeCoverLayer = nextIdx;
        void wrap.offsetWidth;
        wrap.classList.remove('instant');
        return;
      }

      wrap.classList.remove('instant');
      nextImg.classList.remove('active');
      nextImg.classList.add('entering');
      nextImg.setAttribute('src', url);
      void nextImg.offsetWidth;
      nextImg.classList.remove('entering');
      nextImg.classList.add('active');
      currImg.classList.remove('active', 'entering');
      activeCoverLayer = nextIdx;
    };

    const primaryUrl = candidates[0];
    if (info.hiResReady || (Covers && Covers.isUrlReady(primaryUrl))) {
      commitCover(primaryUrl, useInstant, false);
      return;
    }

    if (!hasCurrentSrc) {
      wrap.classList.add('is-loading');
      wrap.classList.remove('is-error');
    }

    let previewShown = false;
    if (previewUrl && previewUrl !== primaryUrl) {
      coverGraceTimer = setTimeout(() => {
        coverGraceTimer = null;
        if (!pipDoc || reqId !== coverReqId) return;
        if (Covers) {
          Covers.preloadUrl(previewUrl, { priority: true }).then((ok) => {
            if (!ok || !pipDoc || reqId !== coverReqId) return;
            previewShown = true;
            commitCover(previewUrl, useInstant, false);
          });
        } else {
          previewShown = true;
          commitCover(previewUrl, useInstant, false);
        }
      }, COVER_GRACE_MS);
    }

    if (Covers) {
      Covers.loadWithFallback(candidates, { priority: true }).then((res) => {
        if (coverGraceTimer) {
          clearTimeout(coverGraceTimer);
          coverGraceTimer = null;
        }
        if (!pipDoc || reqId !== coverReqId) return;
        if (res && res.ok && res.url) {
          commitCover(res.url, previewShown ? true : useInstant, previewShown);
        } else if (!previewShown) {
          showErrorFallback();
        }
      });
    } else {
      commitCover(primaryUrl, useInstant, false);
    }
  }

  function renderBookmarksAndAB() {
    if (!pipDoc || !refs.pins) return;
    const dur = lastState.playback.duration || 0;
    clearChildren(refs.pins);
    if (dur > 0 && Array.isArray(lastState.bookmarks)) {
      for (const bm of lastState.bookmarks) {
        const pct = Math.max(0, Math.min(100, (bm.time / dur) * 100));
        const pin = el(pipDoc, 'div', {
          className: 'pip-pin',
          title: `${formatTime(bm.time)} — ${bm.label}`,
          onClick: (e) => {
            e.stopPropagation();
            if (callbacks.onSeek) callbacks.onSeek(bm.time);
          }
        });
        pin.style.left = `${pct}%`;
        refs.pins.appendChild(pin);
      }
    }
    if (refs.ab) {
      const ab = lastState.abLoop || {};
      if (dur > 0 && ab.a !== null && ab.b !== null && ab.b > ab.a) {
        const left = Math.max(0, Math.min(100, (ab.a / dur) * 100));
        const right = Math.max(0, Math.min(100, (ab.b / dur) * 100));
        refs.ab.style.display = 'block';
        refs.ab.style.left = `${left}%`;
        refs.ab.style.width = `${Math.max(1, right - left)}%`;
        refs.ab.style.opacity = ab.enabled ? '1' : '0.45';
      } else {
        refs.ab.style.display = 'none';
      }
    }
  }

  function createPipSpring(scrollEl) {
    const anchorRatio = 0.38;
    const stiffness = 115;
    const damping = 21;
    let raf = null;
    let lastTs = 0;
    let pos = 0;
    let vel = 0;
    let target = 0;
    let lastIdx = -1;
    const lineStates = new Map();

    function clearLineOffsets() {
      for (const node of lineStates.keys()) node.style.translate = '';
      lineStates.clear();
    }

    function stop() {
      if (raf !== null && pipWin) {
        pipWin.cancelAnimationFrame(raf);
      }
      raf = null;
      lastTs = 0;
    }

    function computeTarget(idx) {
      if (!scrollEl || !scrollEl.children || idx < 0 || idx >= scrollEl.children.length) return null;
      const node = scrollEl.children[idx];
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const raw = node.offsetTop - scrollEl.clientHeight * anchorRatio + node.offsetHeight / 2;
      return Math.max(0, Math.min(maxScroll, raw));
    }

    function step(ts) {
      raf = null;
      if (!pipWin || pipWin.closed || !scrollEl) {
        clearLineOffsets();
        return;
      }
      const now = ts || pipWin.performance.now();
      const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
      lastTs = now;

      const acc = stiffness * (target - pos) - damping * vel;
      vel += acc * dt;
      pos += vel * dt;
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      if (pos < 0) { pos = 0; if (vel < 0) vel = 0; }
      else if (pos > maxScroll) { pos = maxScroll; if (vel > 0) vel = 0; }
      scrollEl.scrollTop = pos;

      let linesBusy = false;
      for (const [node, st] of lineStates.entries()) {
        if (!node.isConnected) {
          lineStates.delete(node);
          continue;
        }
        if (now < st.wakeAt) {
          const lag = Math.max(-24, Math.min(24, pos - st.pos));
          node.style.translate = `0 ${lag.toFixed(2)}px`;
          linesBusy = true;
          continue;
        }
        const lAcc = stiffness * (target - st.pos) - damping * st.vel;
        st.vel += lAcc * dt;
        st.pos += st.vel * dt;
        if (Math.abs(target - st.pos) < 0.4 && Math.abs(st.vel) < 2.2) {
          st.pos = target;
          st.vel = 0;
          node.style.translate = '';
          lineStates.delete(node);
        } else {
          const lag = Math.max(-24, Math.min(24, pos - st.pos));
          node.style.translate = `0 ${lag.toFixed(2)}px`;
          linesBusy = true;
        }
      }

      const containerDone = Math.abs(target - pos) < 0.35 && Math.abs(vel) < 2;
      if (containerDone && !linesBusy) {
        pos = target;
        vel = 0;
        scrollEl.scrollTop = target;
        clearLineOffsets();
        lastTs = 0;
        return;
      }

      raf = pipWin.requestAnimationFrame(step);
    }

    function scrollToLine(idx, immediate = false, wave = true) {
      if (!pipWin || pipWin.closed) return;
      const nextTarget = computeTarget(idx);
      if (nextTarget === null) return;
      lastIdx = idx;

      if (raf === null) {
        pos = scrollEl.scrollTop;
        vel = 0;
      }
      target = nextTarget;

      if (immediate) {
        stop();
        clearLineOffsets();
        pos = target;
        vel = 0;
        scrollEl.scrollTop = target;
        return;
      }

      if (!wave || Math.abs(target - pos) > scrollEl.clientHeight * 0.85) {
        clearLineOffsets();
      } else {
        const nodes = scrollEl.children;
        const now = pipWin.performance.now();
        const dir = target >= pos ? 1 : -1;
        const from = Math.max(0, idx - 5);
        const to = Math.min(nodes.length - 1, idx + 8);
        for (let i = from; i <= to; i += 1) {
          const node = nodes[i];
          const delta = (i - idx) * dir;
          const rank = Math.abs(i - idx);
          let delay = 0;
          if (i !== idx) {
            delay = delta > 0 ? rank * 34 : rank * 22;
            if (delay > 220) delay = 220;
          }
          const existing = lineStates.get(node);
          if (existing) existing.wakeAt = now + delay;
          else lineStates.set(node, { pos, vel: 0, wakeAt: now + delay });
        }
      }

      if (raf === null) {
        lastTs = 0;
        raf = pipWin.requestAnimationFrame(step);
      }
    }

    function scrollToTop(immediate = false) {
      lastIdx = -1;
      target = 0;
      if (!pipWin || pipWin.closed) return;
      if (immediate) {
        stop();
        clearLineOffsets();
        pos = 0;
        vel = 0;
        if (scrollEl) scrollEl.scrollTop = 0;
        return;
      }
      if (raf === null && scrollEl) {
        pos = scrollEl.scrollTop;
        vel = 0;
      }
      clearLineOffsets();
      if (raf === null) {
        lastTs = 0;
        raf = pipWin.requestAnimationFrame(step);
      }
    }

    function reset() {
      stop();
      clearLineOffsets();
      lastIdx = -1;
      pos = 0;
      vel = 0;
      target = 0;
      if (scrollEl) scrollEl.scrollTop = 0;
    }

    function cancel() {
      stop();
      clearLineOffsets();
      if (scrollEl) {
        pos = scrollEl.scrollTop;
        target = pos;
      }
      vel = 0;
    }

    function recenter(immediate = false) {
      if (lastIdx >= 0) scrollToLine(lastIdx, immediate, false);
      else scrollToTop(true);
    }

    return { scrollToLine, scrollToTop, reset, cancel, recenter, stop, clearLineOffsets };
  }

  function enterManualScroll() {
    isManualScroll = true;
    if (pipSpring) pipSpring.cancel();
    if (manualScrollTimer) clearTimeout(manualScrollTimer);
    manualScrollTimer = setTimeout(() => {
      isManualScroll = false;
      manualScrollTimer = null;
      if (lastLyricsMode === 'tall' && pipSpring) {
        if (lastState.lyrics.activeIndex >= 0) {
          pipSpring.scrollToLine(lastState.lyrics.activeIndex, false, true);
        } else {
          pipSpring.scrollToTop(false);
        }
      }
    }, 4500);
  }

  function exitManualScroll() {
    if (manualScrollTimer) {
      clearTimeout(manualScrollTimer);
      manualScrollTimer = null;
    }
    isManualScroll = false;
  }

  function resetDotGroup(node) {
    if (!node || !node.classList.contains('is-interlude')) return;
    const dots = node.children;
    for (let d = 0; d < dots.length; d += 1) {
      dots[d].style.setProperty('--dot-lit', '0.28');
    }
  }

  function canAnimatePipLyrics() {
    if (!lastState.animations || !pipWin) return false;
    try {
      if (pipWin.matchMedia && pipWin.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (_err) { /* ignore */ }
    return true;
  }

  function resetPipLyricsClosing() {
    if (pipLyricsCloseTimer !== null) {
      clearTimeout(pipLyricsCloseTimer);
      pipLyricsCloseTimer = null;
    }
    if (pipLyricsCloseRaf !== null && pipWin) {
      try { pipWin.cancelAnimationFrame(pipLyricsCloseRaf); } catch (_e) { /* ignore */ }
      pipLyricsCloseRaf = null;
    } else {
      pipLyricsCloseRaf = null;
    }
    if (refs.shell) refs.shell.classList.remove('closing-lyrics');
    if (refs.lyrics) refs.lyrics.classList.remove('is-closing-out');
  }

  function clearPipLyricsReveal() {
    if (pipLyricsRevealTimer !== null) {
      clearTimeout(pipLyricsRevealTimer);
      pipLyricsRevealTimer = null;
    }
    if (refs.lyrics) {
      refs.lyrics.classList.remove('is-revealing');
      const lines = refs.lyrics.querySelectorAll('.pip-lyric-line.is-revealing');
      for (let i = 0; i < lines.length; i += 1) {
        lines[i].classList.remove('is-revealing');
        lines[i].style.removeProperty('--pip-reveal-delay');
      }
    }
  }

  function playPipLyricsReveal(baseDelay = 20) {
    if (!canAnimatePipLyrics() || !pipDoc || !refs.lyrics) return;
    clearPipLyricsReveal();
    void refs.lyrics.offsetWidth;
    refs.lyrics.classList.add('is-revealing');

    if (lastLyricsMode === 'tall') {
      const nodes = refs.lyrics.children;
      const scrollTop = refs.lyrics.scrollTop;
      const viewH = refs.lyrics.clientHeight;
      let rank = 0;

      if (viewH > 0) {
        const minY = scrollTop - 80;
        const maxY = scrollTop + viewH + 100;
        for (let i = 0; i < nodes.length; i += 1) {
          const node = nodes[i];
          const top = node.offsetTop;
          const bottom = top + node.offsetHeight;
          if (bottom >= minY && top <= maxY) {
            const delay = Math.round(baseDelay + Math.min(240, rank * 32));
            node.style.setProperty('--pip-reveal-delay', `${delay}ms`);
            node.classList.add('is-revealing');
            rank += 1;
          }
        }
      } else {
        const activeIdx = Math.max(0, lastState.lyrics.activeIndex);
        const from = Math.max(0, activeIdx - 3);
        const to = Math.min(nodes.length - 1, activeIdx + 5);
        for (let i = from; i <= to; i += 1) {
          const node = nodes[i];
          const delay = Math.round(baseDelay + Math.min(240, rank * 32));
          node.style.setProperty('--pip-reveal-delay', `${delay}ms`);
          node.classList.add('is-revealing');
          rank += 1;
        }
      }

      const maxDelay = Math.min(240, Math.max(0, rank - 1) * 32);
      pipLyricsRevealTimer = setTimeout(clearPipLyricsReveal, Math.round(baseDelay + maxDelay + 480));
      return;
    }

    pipLyricsRevealTimer = setTimeout(clearPipLyricsReveal, 400);
  }

  function clearActiveWordFill() {
    if (activeWordState.node && activeWordState.node.isConnected) {
      activeWordState.node.classList.remove('has-word-fill');
      if (activeWordState.text) {
        activeWordState.node.textContent = activeWordState.text;
      }
    }
    activeWordState = { lineIdx: -1, node: null, words: [], spans: [], lastPcts: [], text: '' };
  }

  function applyWordFillToTime(time) {
    if (!Lyrics || !lastState.lyricsWordFill) return;
    const { spans, words, lastPcts } = activeWordState;
    if (!spans.length || !words.length) return;
    const t = Number(time) || 0;
    for (let i = 0; i < spans.length; i += 1) {
      const fill = Lyrics.getWordFill(words[i], t);
      const pct = Math.max(0, Math.min(100, Math.round(fill * 100)));
      if (pct === lastPcts[i]) continue;
      lastPcts[i] = pct;
      const span = spans[i];
      if (pct >= 100) {
        span.classList.add('done');
        span.style.setProperty('--w', '100%');
      } else {
        span.classList.remove('done');
        span.style.setProperty('--w', `${pct}%`);
      }
    }
  }

  function mountWordFillOnNode(node, lineIdx, line) {
    if (!pipDoc || !node || !line || line.isInterlude || !Lyrics || !lastState.lyricsWordFill) {
      clearActiveWordFill();
      return;
    }
    if (activeWordState.lineIdx === lineIdx && activeWordState.node === node && activeWordState.text === line.text) {
      applyWordFillToTime(lastLyricTime);
      return;
    }
    clearActiveWordFill();
    const words = Lyrics.getWordTimings(line);
    if (!Array.isArray(words) || words.length === 0) return;

    clearChildren(node);
    const spans = [];
    const lastPcts = [];
    for (let i = 0; i < words.length; i += 1) {
      const raw = String(words[i].text || '');
      const m = raw.match(/^(.*?)(\s*)$/);
      const main = m ? m[1] : raw;
      const ws = m ? m[2] : '';
      const span = pipDoc.createElement('span');
      span.className = 'pip-w';
      span.style.setProperty('--w', '0%');
      span.textContent = main || raw;
      node.appendChild(span);
      if (ws) node.appendChild(pipDoc.createTextNode(ws));
      spans.push(span);
      lastPcts.push(-1);
    }
    node.classList.add('has-word-fill');
    activeWordState = { lineIdx, node, words, spans, lastPcts, text: line.text };
    applyWordFillToTime(lastLyricTime);
  }

  function renderLyrics(forceScroll = false, immediate = false) {
    if (!pipDoc || !refs.lyrics || !refs.shell) return;
    const { lines, activeIndex, hasSynced } = lastState.lyrics;
    const shouldShow = showLyricsOverride !== null
      ? showLyricsOverride
      : (lyricsEnabled && hasSynced);

    if (refs.lyricsBtn) refs.lyricsBtn.classList.toggle('active', shouldShow);
    const nextVisible = Boolean(shouldShow && hasSynced && Array.isArray(lines) && lines.length > 0);
    if (!nextVisible) {
      clearActiveWordFill();
      if (pipSpring) pipSpring.reset();
      if (pipLyricsVisible) {
        pipLyricsVisible = false;
        clearPipLyricsReveal();
        if (canAnimatePipLyrics()) {
          resetPipLyricsClosing();
          refs.shell.classList.remove('show-lyrics');
          refs.shell.classList.add('closing-lyrics');
          pipLyricsCloseRaf = pipWin.requestAnimationFrame(() => {
            pipLyricsCloseRaf = null;
            if (!refs.lyrics) return;
            void refs.lyrics.offsetWidth;
            refs.lyrics.classList.add('is-closing-out');
          });
          pipLyricsCloseTimer = setTimeout(resetPipLyricsClosing, 220);
        } else {
          resetPipLyricsClosing();
          refs.shell.classList.remove('show-lyrics');
        }
      } else {
        refs.shell.classList.remove('show-lyrics');
      }
      return;
    }

    const wasVisible = pipLyricsVisible;
    pipLyricsVisible = true;
    resetPipLyricsClosing();
    refs.shell.classList.add('show-lyrics');

    const isTall = Boolean(pipWin && pipWin.innerHeight >= TALL_HEIGHT_PX);
    const mode = isTall ? 'tall' : 'compact';

    const renderTag = lastState.lyrics.renderTag || '';

    if (isTall) {
      const trackKey = `tall|${renderTag}|${lines.length}|${lines[0]?.time || 0}|${lines[0]?.text || ''}|${lines[0]?.isInterlude ? 1 : 0}`;
      const rebuilt = trackKey !== lastLyricsRenderKey || mode !== lastLyricsMode;
      if (rebuilt) {
        clearActiveWordFill();
        lastLyricsRenderKey = trackKey;
        lastLyricsMode = mode;
        lastLyricsActiveIdx = -2;
        lastInterludeIdx = -1;
        needsInitialSnap = true;
        exitManualScroll();
        if (pipSpring) pipSpring.reset();
        clearChildren(refs.lyrics);
        const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          if (line.isInterlude) {
            const btn = el(pipDoc, 'button', {
              type: 'button',
              className: 'pip-lyric-line is-interlude',
              'aria-label': tr('lyrics.interludeAria'),
              title: tr('lyrics.jumpTo', { time: formatTime(line.time) }),
              onClick: () => {
                exitManualScroll();
                if (callbacks.onSeek) callbacks.onSeek(line.time);
              }
            },
            el(pipDoc, 'span', { className: 'pip-interlude-dot' }),
            el(pipDoc, 'span', { className: 'pip-interlude-dot' }),
            el(pipDoc, 'span', { className: 'pip-interlude-dot' }));
            btn.dataset.dist = '4';
            refs.lyrics.appendChild(btn);
          } else {
            const btn = el(pipDoc, 'button', {
              type: 'button',
              className: 'pip-lyric-line',
              dir: 'auto',
              textContent: line.text,
              title: tr('lyrics.jumpTo', { time: formatTime(line.time) }),
              onClick: () => {
                exitManualScroll();
                if (callbacks.onSeek) callbacks.onSeek(line.time);
              }
            });
            btn.dataset.dist = '4';
            refs.lyrics.appendChild(btn);
          }
        }
      }

      if (activeIndex !== lastLyricsActiveIdx || forceScroll || !wasVisible) {
        const shouldSnap = immediate || needsInitialSnap || !wasVisible;
        lastLyricsActiveIdx = activeIndex;
        needsInitialSnap = false;
        const nodes = refs.lyrics.children;
        for (let i = 0; i < nodes.length; i += 1) {
          const n = nodes[i];
          n.classList.toggle('active', i === activeIndex);
          n.classList.toggle('past', activeIndex >= 0 && i < activeIndex);
          const dist = activeIndex >= 0 ? Math.min(4, Math.abs(i - activeIndex)) : Math.min(4, i);
          n.dataset.dist = String(dist);
        }
        if (activeIndex >= 0 && nodes[activeIndex] && lines[activeIndex]) {
          mountWordFillOnNode(nodes[activeIndex], activeIndex, lines[activeIndex]);
        } else {
          clearActiveWordFill();
        }
        if (lastInterludeIdx >= 0 && lastInterludeIdx !== activeIndex) {
          resetDotGroup(nodes[lastInterludeIdx]);
          lastInterludeIdx = -1;
        }
        if (!isManualScroll && pipSpring) {
          if (activeIndex >= 0 && nodes[activeIndex]) {
            pipSpring.scrollToLine(activeIndex, shouldSnap, !shouldSnap);
          } else if (activeIndex < 0) {
            pipSpring.scrollToTop(shouldSnap);
          }
        }
      }

      if (!wasVisible || rebuilt) {
        playPipLyricsReveal(wasVisible ? 20 : 30);
      }
      return;
    }

    // Compact mode: crisp 2-line preview without scrollbar (handles interludes cleanly)
    const key = `compact|${renderTag}|${activeIndex}|${lines.length}|${lines[0]?.text || ''}|${lines[0]?.isInterlude ? 1 : 0}`;
    const rebuilt = key !== lastLyricsRenderKey || mode !== lastLyricsMode;
    if (rebuilt) {
      clearActiveWordFill();
      lastLyricsRenderKey = key;
      lastLyricsMode = mode;
      lastLyricsActiveIdx = activeIndex;

      if (pipSpring) pipSpring.cancel();
      clearChildren(refs.lyrics);
      const base = activeIndex < 0 ? 0 : activeIndex;
      const indices = [base];
      // Find next non-interlude line for the second preview row
      for (let j = base + 1; j < lines.length; j += 1) {
        if (!lines[j].isInterlude) {
          indices.push(j);
          break;
        }
      }

      for (const idx of indices) {
        const line = lines[idx];
        const isActiveLine = idx === activeIndex;
        const displayText = line.isInterlude ? '• • •' : line.text;
        const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
        const btn = el(pipDoc, 'button', {
          type: 'button',
          className: `pip-lyric-line${isActiveLine ? ' active' : ''}`,
          dir: line.isInterlude ? 'ltr' : 'auto',
          textContent: displayText,
          title: tr('lyrics.jumpTo', { time: formatTime(line.time) }),
          onClick: () => {
            if (callbacks.onSeek) callbacks.onSeek(line.time);
          }
        });
        refs.lyrics.appendChild(btn);
        if (isActiveLine && !line.isInterlude) {
          mountWordFillOnNode(btn, idx, line);
        }
      }
    }

    if (!wasVisible) {
      playPipLyricsReveal(20);
    }
  }

  function buildUI() {
    const doc = pipDoc;
    const style = doc.createElement('style');
    style.textContent = PIP_CSS;
    doc.head.appendChild(style);
    doc.title = 'YT Music Aura';

    const bgA = el(doc, 'div', { className: 'pip-bg-layer active' });
    const bgB = el(doc, 'div', { className: 'pip-bg-layer' });
    const orb1 = el(doc, 'div', { className: 'pip-bg-orb pip-bg-orb-1' });
    const orb2 = el(doc, 'div', { className: 'pip-bg-orb pip-bg-orb-2' });
    const bgWrap = el(doc, 'div', { className: 'pip-bg-wrap' }, bgA, bgB, orb1, orb2);
    const vignette = el(doc, 'div', { className: 'pip-vignette' });
    const noise = el(doc, 'div', { className: 'pip-noise' });

    const coverFallback = Covers
      ? Covers.createFallbackNode(doc, lastState.track.title || 'aura', 28)
      : el(doc, 'div', { className: 'aura-cover-fallback' });
    const coverA = el(doc, 'img', { className: 'pip-cover', alt: '', decoding: 'async', referrerpolicy: 'no-referrer' });
    const coverB = el(doc, 'img', { className: 'pip-cover', alt: '', decoding: 'async', referrerpolicy: 'no-referrer' });
    const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
    const coverWrap = el(doc, 'div', {
      className: 'pip-cover-wrap is-error',
      title: tr('pip.openMain'),
      onClick: () => callbacks.onFocusMain && callbacks.onFocusMain()
    }, coverFallback, coverA, coverB);

    const titleEl = el(doc, 'div', { className: 'pip-title', textContent: lastState.track.title });
    const artistEl = el(doc, 'div', { className: 'pip-artist', textContent: lastState.track.artist });

    const likeBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-icon-btn',
      title: tr('common.like'),
      onClick: () => callbacks.onLike && callbacks.onLike()
    }, ICONS.like(doc, 14));

    const lyricsBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-icon-btn',
      title: tr('pip.toggleLyrics'),
      onClick: () => {
        const currentlyOn = showLyricsOverride !== null
          ? showLyricsOverride
          : (lyricsEnabled && lastState.lyrics.hasSynced);
        showLyricsOverride = !currentlyOn;
        lastLyricsRenderKey = '';
        renderLyrics();
      }
    }, ICONS.lyrics(doc, 14));

    const focusBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-icon-btn',
      title: tr('pip.backToYtm'),
      onClick: () => callbacks.onFocusMain && callbacks.onFocusMain()
    }, ICONS.focus(doc, 14));

    const prevBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-icon-btn',
      title: tr('common.prevTrack'),
      onClick: () => callbacks.onPrev && callbacks.onPrev()
    }, ICONS.prev(doc, 14));

    const playBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-play-btn',
      title: tr('common.playPause'),
      onClick: () => callbacks.onPlayPause && callbacks.onPlayPause()
    }, ICONS.play(doc, 17));

    const nextBtn = el(doc, 'button', {
      type: 'button',
      className: 'pip-icon-btn',
      title: tr('common.nextTrack'),
      onClick: () => callbacks.onNext && callbacks.onNext()
    }, ICONS.next(doc, 14));

    const timesEl = el(doc, 'div', { className: 'pip-times', textContent: '0:00 / 0:00' });

    const controls = el(doc, 'div', { className: 'pip-controls' }, prevBtn, playBtn, nextBtn, timesEl);

    const topRow = el(doc, 'div', { className: 'pip-top-row' },
      el(doc, 'div', { className: 'pip-meta' }, titleEl, artistEl),
      el(doc, 'div', { className: 'pip-actions' }, likeBtn, lyricsBtn, focusBtn)
    );

    const infoCol = el(doc, 'div', { className: 'pip-info-col' }, topRow, controls);

    const abEl = el(doc, 'div', { className: 'pip-ab' });
    const fillEl = el(doc, 'div', { className: 'pip-fill' });
    const pinsEl = el(doc, 'div', { className: 'pip-pins' });
    const tooltipEl = el(doc, 'div', { className: 'pip-tooltip', textContent: '0:00' });
    const scrubber = el(doc, 'div', { className: 'pip-scrubber' },
      el(doc, 'div', { className: 'pip-track' }, abEl, fillEl, pinsEl),
      tooltipEl
    );

    function ratioFrom(e) {
      const rect = scrubber.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    }

    function updateHover(e) {
      const dur = lastState.playback.duration || 0;
      const r = ratioFrom(e);
      tooltipEl.style.left = `${r * 100}%`;
      tooltipEl.textContent = formatTime(r * dur);
      return { r, dur };
    }

    scrubber.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('pip-pin')) return;
      dragging = true;
      scrubber.classList.add('dragging');
      try { scrubber.setPointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
      const { r, dur } = updateHover(e);
      if (dur > 0) {
        fillEl.style.width = `${r * 100}%`;
        if (callbacks.onSeek) callbacks.onSeek(r * dur);
      }
    });

    scrubber.addEventListener('pointermove', (e) => {
      const { r, dur } = updateHover(e);
      if (dragging && dur > 0) {
        fillEl.style.width = `${r * 100}%`;
        if (callbacks.onSeek) callbacks.onSeek(r * dur);
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      scrubber.classList.remove('dragging');
      try { scrubber.releasePointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
    };
    scrubber.addEventListener('pointerup', endDrag);
    scrubber.addEventListener('pointercancel', endDrag);

    const lyricsBox = el(doc, 'div', { className: 'pip-lyrics' });
    lyricsBox.addEventListener('wheel', () => {
      if (lastLyricsMode === 'tall' && lastState.lyrics.hasSynced) enterManualScroll();
    }, { passive: true });
    lyricsBox.addEventListener('touchstart', () => {
      if (lastLyricsMode === 'tall' && lastState.lyrics.hasSynced) enterManualScroll();
    }, { passive: true });

    const shell = el(doc, 'div', { className: 'pip-shell' },
      el(doc, 'div', { className: 'pip-main' }, coverWrap, infoCol),
      scrubber,
      lyricsBox
    );

    doc.body.appendChild(bgWrap);
    doc.body.appendChild(vignette);
    doc.body.appendChild(noise);
    doc.body.appendChild(shell);

    refs = {
      bgWrap,
      bgLayers: [bgA, bgB],
      coverWrap,
      coverFallback,
      coverLayers: [coverA, coverB],
      title: titleEl,
      artist: artistEl,
      likeBtn,
      lyricsBtn,
      focusBtn,
      prevBtn,
      playBtn,
      nextBtn,
      times: timesEl,
      fill: fillEl,
      ab: abEl,
      pins: pinsEl,
      lyrics: lyricsBox,
      shell
    };

    pipSpring = createPipSpring(lyricsBox);

    if (pipWin.ResizeObserver) {
      pipResizeObserver = new pipWin.ResizeObserver(() => {
        if (!pipWin || pipWin.closed || lastLyricsMode !== 'tall' || isManualScroll) return;
        if (pipResizeRaf !== null) return;
        pipResizeRaf = pipWin.requestAnimationFrame(() => {
          pipResizeRaf = null;
          if (pipSpring && !isManualScroll && lastLyricsMode === 'tall') {
            if (lastState.lyrics.activeIndex >= 0) {
              pipSpring.scrollToLine(lastState.lyrics.activeIndex, Boolean(needsInitialSnap), false);
            } else {
              pipSpring.scrollToTop(true);
            }
            needsInitialSnap = false;
          }
        });
      });
      pipResizeObserver.observe(lyricsBox);
    }

    pipWin.addEventListener('resize', () => {
      if (!pipWin || pipWin.closed || pipWinResizeRaf !== null) return;
      pipWinResizeRaf = pipWin.requestAnimationFrame(() => {
        pipWinResizeRaf = null;
        if (pipWin && !pipWin.closed) renderLyrics(true, true);
      });
    });

    // Hydrate with latest cached state
    lastCoverKey = '';
    lastBgKey = '';
    activeBgLayer = 0;
    activeCoverLayer = 0;
    lastLyricsRenderKey = '';
    lastLyricsActiveIdx = -2;
    lastLyricsMode = '';
    lastInterludeIdx = -1;
    needsInitialSnap = true;
    pipLyricsVisible = false;
    resetPipLyricsClosing();
    clearPipLyricsReveal();
    applyAppearanceToDoc();
    syncTrack(lastState.track);
    syncPlayback(lastState.playback);
    renderBookmarksAndAB();
    renderLyrics(true, true);
  }

  function init(cbs) {
    callbacks = cbs || {};
  }

  function isOpen() {
    return Boolean(pipWin && !pipWin.closed);
  }

  async function open() {
    if (isOpen()) {
      pipWin.focus();
      return true;
    }
    if (!('documentPictureInPicture' in window) || !window.documentPictureInPicture?.requestWindow) {
      if (callbacks.onToast) {
        callbacks.onToast(window.__AuraI18n ? window.__AuraI18n.t('pip.unsupportedToast') : 'Document PiP requires desktop Chrome 116+.');
      }
      return false;
    }
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({
        width: 380,
        height: 210
      });
      pipDoc = pipWin.document;
      buildUI();
      pipWin.addEventListener('pagehide', () => {
        if (coverGraceTimer) {
          clearTimeout(coverGraceTimer);
          coverGraceTimer = null;
        }
        if (pipSpring) { pipSpring.stop(); pipSpring = null; }
        if (pipResizeObserver) { try { pipResizeObserver.disconnect(); } catch (_e) { /* ignore */ } pipResizeObserver = null; }
        if (pipResizeRaf !== null && pipWin) { try { pipWin.cancelAnimationFrame(pipResizeRaf); } catch (_e) { /* ignore */ } }
        pipResizeRaf = null;
        if (pipWinResizeRaf !== null && pipWin) { try { pipWin.cancelAnimationFrame(pipWinResizeRaf); } catch (_e) { /* ignore */ } }
        pipWinResizeRaf = null;
        resetPipLyricsClosing();
        clearPipLyricsReveal();
        clearActiveWordFill();
        pipLyricsVisible = false;
        exitManualScroll();
        coverReqId += 1;
        bgReqId += 1;
        lastBeatWritten = -1;
        lastMidWritten = -1;
        pipWin = null;
        pipDoc = null;
        refs = {};
        lastCoverKey = '';
        lastBgKey = '';
        activeBgLayer = 0;
        activeCoverLayer = 0;
        lastLyricsRenderKey = '';
        lastLyricsActiveIdx = -2;
        lastLyricsMode = '';
        lastInterludeIdx = -1;
        if (callbacks.onStateChange) callbacks.onStateChange(false);
      });
      if (callbacks.onStateChange) callbacks.onStateChange(true);
      return true;
    } catch (_err) {
      if (callbacks.onToast) {
        callbacks.onToast(window.__AuraI18n ? window.__AuraI18n.t('pip.openFailToast') : 'Could not open mini-player. Try again.');
      }
      return false;
    }
  }

  function close() {
    if (isOpen()) {
      try { pipWin.close(); } catch (_err) { /* ignore */ }
    }
  }

  function toggle() {
    if (isOpen()) {
      close();
    } else {
      open();
    }
  }

  function syncAppearance(accentVars, opts) {
    if (accentVars) lastState.accent = accentVars;
    const prevWordFill = lastState.lyricsWordFill;
    if (opts && typeof opts === 'object') {
      if (typeof opts.dynamicBg === 'boolean') lastState.dynamicBg = opts.dynamicBg;
      if (typeof opts.audioReactive === 'boolean') lastState.audioReactive = opts.audioReactive;
      if (typeof opts.animations === 'boolean') lastState.animations = opts.animations;
      if (typeof opts.lyricsWordFill === 'boolean') lastState.lyricsWordFill = opts.lyricsWordFill;
      if (Number.isFinite(Number(opts.glassOpacity))) lastState.glassOpacity = Number(opts.glassOpacity);
      if (Number.isFinite(Number(opts.specularIntensity))) lastState.specularIntensity = Number(opts.specularIntensity);
    }
    applyAppearanceToDoc();
    if (isOpen() && prevWordFill !== lastState.lyricsWordFill) {
      if (!lastState.lyricsWordFill) {
        clearActiveWordFill();
      } else {
        lastLyricsRenderKey = '';
        renderLyrics(true, true);
      }
    }
  }

  function syncTrack(trackInfo) {
    if (!trackInfo) return;
    const prevKey = lastState.track && lastState.track.trackKey;
    const nextKey = trackInfo.trackKey;
    if (nextKey && prevKey && nextKey !== prevKey) {
      exitManualScroll();
      if (pipSpring) pipSpring.reset();
      needsInitialSnap = true;
    }
    lastState.track = { ...trackInfo };
    if (!isOpen()) return;
    const isEmpty = window.__AuraI18n ? window.__AuraI18n.isEmptyTrackTitle(trackInfo.title) : !trackInfo.title;
    if (refs.title) refs.title.textContent = isEmpty ? (window.__AuraI18n ? window.__AuraI18n.t('common.noTrack') : 'No track selected') : trackInfo.title;
    if (refs.artist) refs.artist.textContent = trackInfo.artist || '';
    applyCover(trackInfo);
    const bgArt = trackInfo.bgArtUrl || trackInfo.thumbArtUrl || trackInfo.artUrl || '';
    if (bgArt || trackInfo.videoId) applyBackground(bgArt, trackInfo.artUrl || bgArt, trackInfo.videoId || '');
  }

  function syncPlayback(playback) {
    if (!playback) return;
    lastState.playback = { ...lastState.playback, ...playback };
    if (!isOpen() || !pipDoc) return;

    const { playing, currentTime, duration, liked } = lastState.playback;
    const pct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

    if (!dragging && refs.fill) {
      refs.fill.style.width = `${pct}%`;
    }
    if (refs.times) {
      refs.times.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
    }
    if (refs.playBtn) {
      const want = playing ? 'pause' : 'play';
      if (refs.playBtn.dataset.state !== want) {
        refs.playBtn.dataset.state = want;
        clearChildren(refs.playBtn);
        refs.playBtn.appendChild(playing ? ICONS.pause(pipDoc, 16) : ICONS.play(pipDoc, 17));
      }
    }
    if (refs.likeBtn) {
      refs.likeBtn.classList.toggle('active', Boolean(liked));
    }
  }

  function syncBookmarksAndAB(bookmarks, abLoop, duration) {
    lastState.bookmarks = Array.isArray(bookmarks) ? bookmarks : [];
    lastState.abLoop = abLoop || { a: null, b: null, enabled: false };
    if (Number.isFinite(duration)) lastState.playback.duration = duration;
    if (!isOpen()) return;
    renderBookmarksAndAB();
  }

  function syncLyrics(payload) {
    if (!payload) return;
    lastState.lyrics = {
      lines: Array.isArray(payload.lines) ? payload.lines : [],
      activeIndex: typeof payload.activeIndex === 'number' ? payload.activeIndex : -1,
      hasSynced: Boolean(payload.hasSynced),
      renderTag: typeof payload.renderTag === 'string' ? payload.renderTag : ''
    };
    if (!isOpen()) return;
    renderLyrics();
  }

  function syncInterludeProgress(progress) {
    if (!isOpen() || !refs.lyrics || lastLyricsMode !== 'tall') return;
    const activeIdx = lastState.lyrics.activeIndex;
    const line = activeIdx >= 0 ? lastState.lyrics.lines[activeIdx] : null;
    const nodes = refs.lyrics.children;
    if (!line || !line.isInterlude) {
      if (lastInterludeIdx >= 0) {
        resetDotGroup(nodes[lastInterludeIdx]);
        lastInterludeIdx = -1;
      }
      return;
    }
    if (lastInterludeIdx !== activeIdx) {
      if (lastInterludeIdx >= 0) resetDotGroup(nodes[lastInterludeIdx]);
      lastInterludeIdx = activeIdx;
    }
    const node = nodes[activeIdx];
    if (!node || !node.classList.contains('is-interlude')) return;
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    const dots = node.children;
    for (let d = 0; d < dots.length; d += 1) {
      const segStart = d / 3;
      const local = Math.max(0, Math.min(1, (p - segStart) * 3));
      const lit = 0.28 + local * 0.72;
      dots[d].style.setProperty('--dot-lit', lit.toFixed(3));
    }
  }

  function syncLyricsTime(effectiveTime) {
    lastLyricTime = Number(effectiveTime) || 0;
    if (!isOpen() || !lastState.lyricsWordFill || !pipLyricsVisible) return;
    applyWordFillToTime(lastLyricTime);
  }

  function syncAudioLevel(beat, mid) {
    if (!isOpen() || !pipDoc) return;
    const target = refs.bgWrap || pipDoc.documentElement;
    const qb = Math.round(Math.max(0, Math.min(1, Number(beat) || 0)) * 200) / 200;
    const qm = Math.round(Math.max(0, Math.min(1, Number(mid) || 0)) * 200) / 200;
    if (qb !== lastBeatWritten) {
      lastBeatWritten = qb;
      target.style.setProperty('--aura-beat', qb.toFixed(3));
    }
    if (qm !== lastMidWritten) {
      lastMidWritten = qm;
      target.style.setProperty('--aura-mid', qm.toFixed(3));
    }
  }

  function applyLanguage() {
    const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
    if (window.__AuraI18n && window.__AuraI18n.isEmptyTrackTitle(lastState.track.title)) {
      lastState.track.title = tr('common.noTrack');
    }
    if (!isOpen()) return;
    if (refs.coverWrap) refs.coverWrap.title = tr('pip.openMain');
    if (refs.likeBtn) refs.likeBtn.title = tr('common.like');
    if (refs.lyricsBtn) refs.lyricsBtn.title = tr('pip.toggleLyrics');
    if (refs.focusBtn) refs.focusBtn.title = tr('pip.backToYtm');
    if (refs.prevBtn) refs.prevBtn.title = tr('common.prevTrack');
    if (refs.playBtn) refs.playBtn.title = tr('common.playPause');
    if (refs.nextBtn) refs.nextBtn.title = tr('common.nextTrack');
    if (refs.title && window.__AuraI18n && window.__AuraI18n.isEmptyTrackTitle(lastState.track.title)) {
      refs.title.textContent = tr('common.noTrack');
    }
    lastLyricsRenderKey = '';
    renderLyrics(false, true);
  }

  window.__AuraPiP = {
    init,
    isOpen,
    open,
    close,
    toggle,
    syncAppearance,
    syncTrack,
    syncPlayback,
    syncBookmarksAndAB,
    syncLyrics,
    syncLyricsTime,
    syncInterludeProgress,
    syncAudioLevel,
    applyLanguage
  };
})();
