(() => {
  'use strict';

  if (window.__AuraIcons) return;

  const Utils = window.__AuraUtils;
  if (!Utils || typeof Utils.svgIcon !== 'function') return;
  const { svgIcon } = Utils;

  window.__AuraIcons = {
    clock: (sz = 17) => svgIcon([
      { tag: 'circle', cx: 12, cy: 12, r: 9, stroke: 'currentColor', 'stroke-width': 2 },
      { d: 'M12 7v5l3.2 2', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    expand: (sz = 17) => svgIcon([
      { d: 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    shrink: (sz = 17) => svgIcon([
      { d: 'M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    sparkles: (sz = 17) => svgIcon([
      { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linejoin': 'round' },
      { d: 'M19 3v4M21 5h-4', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round' }
    ], sz),
    pip: (sz = 16) => svgIcon([
      { tag: 'rect', x: 3, y: 5, width: 18, height: 14, rx: 2.5, stroke: 'currentColor', 'stroke-width': 1.9 },
      { tag: 'rect', x: 11.5, y: 11, width: 7, height: 5.5, rx: 1.2, fill: 'currentColor' }
    ], sz),
    close: (sz = 17) => svgIcon([
      { d: 'M6 6l12 12M18 6L6 18', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }
    ], sz),
    lyrics: (sz = 16) => svgIcon([
      { d: 'M4 6h16M4 11h12M4 16h9M17 14v5.5a2 2 0 1 1-1.5-1.94V13l4-1v5.5a2 2 0 1 1-1.5-1.94', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    play: (sz = 24) => svgIcon([
      { d: 'M8 5.5l11 6.5-11 6.5V5.5z', fill: 'currentColor' }
    ], sz),
    pause: (sz = 24) => svgIcon([
      { tag: 'rect', x: 6, y: 5, width: 4.5, height: 14, rx: 1.5, fill: 'currentColor' },
      { tag: 'rect', x: 13.5, y: 5, width: 4.5, height: 14, rx: 1.5, fill: 'currentColor' }
    ], sz),
    prev: (sz = 20) => svgIcon([
      { d: 'M6 6v12', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      { d: 'M18 6.5L9.5 12 18 17.5V6.5z', fill: 'currentColor' }
    ], sz),
    next: (sz = 20) => svgIcon([
      { d: 'M18 6v12', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      { d: 'M6 6.5L14.5 12 6 17.5V6.5z', fill: 'currentColor' }
    ], sz),
    shuffle: (sz = 17) => svgIcon([
      { d: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    repeat: (sz = 17) => svgIcon([
      { d: 'M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    like: (sz = 17) => svgIcon([
      { d: 'M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0l4.3-6.6a1.6 1.6 0 0 1 2.9 1.1L13.5 9H19a2 2 0 0 1 2 2.3l-1.1 7.2A2 2 0 0 1 17.9 20H7', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }
    ], sz),
    dislike: (sz = 17) => svgIcon([
      { d: 'M17 14V3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3zm0 0l-4.3 6.6a1.6 1.6 0 0 1-2.9-1.1l.7-4.5H5a2 2 0 0 1-2-2.3l1.1-7.2A2 2 0 0 1 6.1 4H17', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }
    ], sz),
    volume: (sz = 17) => svgIcon([
      { d: 'M11 5L6 9H3v6h3l5 4V5z', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linejoin': 'round' },
      { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.8 5.8a9 9 0 0 1 0 12.4', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round' }
    ], sz),
    mute: (sz = 17) => svgIcon([
      { d: 'M11 5L6 9H3v6h3l5 4V5zM16 9l5 6M21 9l-5 6', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    queue: (sz = 14) => svgIcon([
      { d: 'M4 6h16M4 12h16M4 18h10', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }
    ], sz),
    translate: (sz = 14) => svgIcon([
      { d: 'M4 5h9M8.5 3v2M6 5c.6 3.6 2.5 6.4 5.5 8M11 5c-.6 3.6-2.8 6.4-6 8', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { d: 'M12.5 20l3.7-9 3.8 9M13.8 17h4.9', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    romanize: (sz = 14) => svgIcon([
      { d: 'M4 17l3.5-10L11 17M5.2 14h4.6', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { d: 'M14 9h6m-2.5-2.5L20 9l-2.5 2.5M20 15h-6m2.5-2.5L14 15l2.5 2.5', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    comments: (sz = 14) => svgIcon([
      { d: 'M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4 3.5V15a2.5 2.5 0 0 1-1-2V6.5z', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }
    ], sz),
    related: (sz = 14) => svgIcon([
      { tag: 'circle', cx: 12, cy: 12, r: 8.5, stroke: 'currentColor', 'stroke-width': 1.8 },
      { tag: 'circle', cx: 12, cy: 12, r: 2.5, stroke: 'currentColor', 'stroke-width': 1.8 }
    ], sz),
    refresh: (sz = 14) => svgIcon([
      { d: 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { d: 'M20 4v4.5h-4.5', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz),
    plus: (sz = 14) => svgIcon([
      { d: 'M12 5v14M5 12h14', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round' }
    ], sz),
    album: (sz = 14) => svgIcon([
      { tag: 'circle', cx: 12, cy: 12, r: 8.5, stroke: 'currentColor', 'stroke-width': 1.8 },
      { tag: 'circle', cx: 12, cy: 12, r: 2.5, fill: 'currentColor' }
    ], sz),
    radio: (sz = 14) => svgIcon([
      { tag: 'circle', cx: 12, cy: 12, r: 2, fill: 'currentColor' },
      { d: 'M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.7 5.7a9 9 0 0 0 0 12.6M18.3 5.7a9 9 0 0 1 0 12.6', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }
    ], sz),
    search: (sz = 15) => svgIcon([
      { tag: 'circle', cx: 11, cy: 11, r: 6.5, stroke: 'currentColor', 'stroke-width': 2 },
      { d: 'M16 16l4.5 4.5', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }
    ], sz),
    eject: (sz = 15) => svgIcon([
      { d: 'M12 5.5L5.5 13.5h13L12 5.5z', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linejoin': 'round' },
      { d: 'M5.5 17.5h13', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }
    ], sz),
    back: (sz = 14) => svgIcon([
      { d: 'M15 6l-6 6 6 6', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
    ], sz)
  };
})();
