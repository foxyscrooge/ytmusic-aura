(() => {
  'use strict';

  if (window.__AuraUtils) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  /* ---------- Trusted Types Safe DOM Helpers ---------- */

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, val] of Object.entries(attrs)) {
        if (val === undefined || val === null || val === false) continue;
        if (key === 'className') {
          node.className = val;
        } else if (key === 'textContent') {
          node.textContent = String(val);
        } else if (key === 'dataset' && typeof val === 'object') {
          for (const [dk, dv] of Object.entries(val)) {
            node.dataset[dk] = String(dv);
          }
        } else if (key.startsWith('on') && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (key === 'checked' || key === 'disabled' || key === 'value') {
          node[key] = val;
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    for (const child of children) {
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function svgIcon(shapes, size = 18, viewBox = '0 0 24 24') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const s of shapes) {
      const shape = document.createElementNS(SVG_NS, s.tag || 'path');
      for (const [k, v] of Object.entries(s)) {
        if (k === 'tag') continue;
        shape.setAttribute(k, String(v));
      }
      svg.appendChild(shape);
    }
    return svg;
  }

  function clearChildren(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  /* ---------- Time & Formatting Helpers ---------- */

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
    return `${m}:${ss}`;
  }

  function parseTime(str) {
    const clean = String(str || '').trim().replace(',', '.');
    if (!clean) return null;
    if (/^\d+(\.\d+)?$/.test(clean)) return Number(clean);
    const parts = clean.split(':').map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return null;
    if (parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
    const nums = parts.map(Number);
    if (nums.length === 2) return nums[0] * 60 + nums[1];
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  }

  function formatOffset(sec) {
    const v = Math.round((Number(sec) || 0) * 10) / 10;
    const unit = window.__AuraI18n ? window.__AuraI18n.getSecUnit() : 's';
    if (v === 0) return `0.0${unit}`;
    return `${v > 0 ? '+' : ''}${v.toFixed(1)}${unit}`;
  }

  /* ---------- Hash & Color / Palette Helpers ---------- */

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255)
    ];
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
      else if (max === gn) h = ((bn - rn) / d + 2) * 60;
      else h = ((rn - gn) / d + 4) * 60;
    }
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return [h, s, l];
  }

  function boostColor(r, g, b) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const targetS = Math.max(0.55, Math.min(0.88, s * 1.15));
    const targetL = Math.max(0.56, Math.min(0.72, l < 0.45 ? 0.62 : l));
    return hslToRgb(h, targetS, targetL);
  }

  function rgbToStr(rgb) {
    return `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`;
  }

  function shapeVinylRgb(r, g, b, minS, maxS, minL, maxL) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const targetS = Math.max(minS, Math.min(maxS, s));
    const targetL = Math.max(minL, Math.min(maxL, l));
    return hslToRgb(h, targetS, targetL);
  }

  function buildMonoVinylPalette(avgRgb) {
    const r = avgRgb ? avgRgb[0] : 128;
    const g = avgRgb ? avgRgb[1] : 130;
    const b = avgRgb ? avgRgb[2] : 138;
    const [h, s] = rgbToHsl(r, g, b);
    // Subtle warm/cool lean without adding artificial color
    const leanS = Math.min(0.11, s * 0.65);
    const base = hslToRgb(h, leanS, 0.13);
    const swirl1 = hslToRgb(h, leanS, 0.31);
    const swirl2 = hslToRgb(h, leanS * 0.85, 0.48);
    const swirl3 = hslToRgb(h, leanS, 0.2);
    const rim = hslToRgb(h, leanS * 0.75, 0.81);
    return {
      base: rgbToStr(base),
      swirl1: rgbToStr(swirl1),
      swirl2: rgbToStr(swirl2),
      swirl3: rgbToStr(swirl3),
      rim: rgbToStr(rim),
      isMono: true
    };
  }

  function buildChromaticVinylPalette(clusters) {
    const c0 = clusters[0];
    const [h0, s0] = rgbToHsl(c0[0], c0[1], c0[2]);
    const c1 = clusters[1] || hslToRgb((h0 + 34) % 360, Math.min(0.75, Math.max(0.28, s0 * 0.92)), 0.44);
    const c2 = clusters[2] || hslToRgb((h0 + 324) % 360, Math.min(0.7, Math.max(0.24, s0 * 0.82)), 0.38);
    const c3 = clusters[3] || c1;

    const base = shapeVinylRgb(c0[0], c0[1], c0[2], 0.24, 0.66, 0.16, 0.28);
    const swirl1 = shapeVinylRgb(c0[0], c0[1], c0[2], 0.34, 0.82, 0.36, 0.52);
    const swirl2 = shapeVinylRgb(c1[0], c1[1], c1[2], 0.32, 0.78, 0.32, 0.5);
    const swirl3 = shapeVinylRgb(c2[0], c2[1], c2[2], 0.28, 0.74, 0.26, 0.46);
    // Use brightest/distinct cluster or primary hue for the backlit rim
    const rimSrc = clusters.length >= 2 ? c3 : c0;
    const rimBase = shapeVinylRgb(c0[0], c0[1], c0[2], 0.42, 0.84, 0.62, 0.76);
    const rimAlt = shapeVinylRgb(rimSrc[0], rimSrc[1], rimSrc[2], 0.36, 0.8, 0.6, 0.76);
    const rim = [
      Math.round(rimBase[0] * 0.65 + rimAlt[0] * 0.35),
      Math.round(rimBase[1] * 0.65 + rimAlt[1] * 0.35),
      Math.round(rimBase[2] * 0.65 + rimAlt[2] * 0.35)
    ];

    return {
      base: rgbToStr(base),
      swirl1: rgbToStr(swirl1),
      swirl2: rgbToStr(swirl2),
      swirl3: rgbToStr(swirl3),
      rim: rgbToStr(rim),
      isMono: false
    };
  }

  function extractClustersFromImageData(data) {
    const buckets = new Map();
    let validPixels = 0;
    let chromaPixels = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 180) continue;
      validPixels += 1;
      sumR += r;
      sumG += g;
      sumB += b;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = (max + min) / 2;
      if (lum < 18 || lum > 240) continue;
      if (sat >= 0.16) chromaPixels += 1;

      const key = `${Math.round(r / 20) * 20},${Math.round(g / 20) * 20},${Math.round(b / 20) * 20}`;
      const prev = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0, satSum: 0 };
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count += 1;
      prev.satSum += sat;
      prev.score += 1 + sat * 3.4;
      buckets.set(key, prev);
    }

    const avgRgb = validPixels > 0 ? [sumR / validPixels, sumG / validPixels, sumB / validPixels] : [128, 130, 138];
    const chromaRatio = validPixels > 0 ? chromaPixels / validPixels : 0;

    const sortedAll = Array.from(buckets.values()).sort((x, y) => y.score - x.score);
    const chromaticBuckets = sortedAll.filter((bkt) => (bkt.satSum / bkt.count) >= 0.14);
    const isMono = validPixels === 0 || chromaRatio < 0.08 || chromaticBuckets.length === 0;

    if (isMono) {
      return { isMono: true, avgRgb, clusters: [], allBuckets: sortedAll };
    }

    const clusters = [];
    for (let i = 0; i < chromaticBuckets.length && clusters.length < 4; i += 1) {
      const cand = chromaticBuckets[i];
      const rgb = [cand.r / cand.count, cand.g / cand.count, cand.b / cand.count];
      const tooClose = clusters.some((prev) => Math.hypot(rgb[0] - prev[0], rgb[1] - prev[1], rgb[2] - prev[2]) <= 48);
      if (!tooClose) clusters.push(rgb);
    }
    if (clusters.length === 0) {
      return { isMono: true, avgRgb, clusters: [], allBuckets: sortedAll };
    }

    return { isMono: false, avgRgb, clusters, allBuckets: sortedAll };
  }

  function formatPalette(rgb1, rgb2, rgb3, vinylOverride = null) {
    const third = rgb3 || hslToRgb((rgbToHsl(rgb1[0], rgb1[1], rgb1[2])[0] + 135) % 360, 0.72, 0.62);
    const vinyl = vinylOverride || buildChromaticVinylPalette([rgb1, rgb2, third]);
    return {
      c1: `rgb(${rgb1[0]}, ${rgb1[1]}, ${rgb1[2]})`,
      c2: `rgb(${rgb2[0]}, ${rgb2[1]}, ${rgb2[2]})`,
      c3: `rgb(${third[0]}, ${third[1]}, ${third[2]})`,
      rgb1: `${rgb1[0]}, ${rgb1[1]}, ${rgb1[2]}`,
      rgb2: `${rgb2[0]}, ${rgb2[1]}, ${rgb2[2]}`,
      rgb3: `${third[0]}, ${third[1]}, ${third[2]}`,
      vinyl
    };
  }

  function computeFallbackPalette(seedStr) {
    const h1 = hashString(seedStr || 'aura') % 360;
    const h2 = (h1 + 48) % 360;
    const h3 = (h1 + 148) % 360;
    const rgb1 = hslToRgb(h1, 0.72, 0.64);
    const rgb2 = hslToRgb(h2, 0.68, 0.58);
    const rgb3 = hslToRgb(h3, 0.66, 0.6);
    const vinyl = buildChromaticVinylPalette([
      hslToRgb(h1, 0.52, 0.42),
      hslToRgb(h2, 0.48, 0.38),
      hslToRgb(h3, 0.44, 0.34)
    ]);
    return formatPalette(rgb1, rgb2, rgb3, vinyl);
  }

  function buildPaletteFromImageData(data, seedStr) {
    const info = extractClustersFromImageData(data);
    if (info.isMono) {
      const [h, s] = rgbToHsl(info.avgRgb[0], info.avgRgb[1], info.avgRgb[2]);
      const leanS = Math.min(0.14, s * 0.75);
      const a1 = hslToRgb(h, leanS, 0.74);
      const a2 = hslToRgb(h, leanS * 0.85, 0.6);
      const a3 = hslToRgb(h, leanS * 0.6, 0.48);
      return formatPalette(a1, a2, a3, buildMonoVinylPalette(info.avgRgb));
    }

    const clusters = info.clusters;
    const pRgb = clusters[0];
    let sRgb = clusters[1] || pRgb;
    if (clusters.length < 2 && info.allBuckets.length > 1) {
      for (let i = 1; i < info.allBuckets.length; i += 1) {
        const cand = info.allBuckets[i];
        const rgb = [cand.r / cand.count, cand.g / cand.count, cand.b / cand.count];
        if (Math.hypot(rgb[0] - pRgb[0], rgb[1] - pRgb[1], rgb[2] - pRgb[2]) > 56) {
          sRgb = rgb;
          break;
        }
      }
    }

    let tRgb = null;
    for (let i = 1; i < clusters.length; i += 1) {
      const cand = clusters[i];
      const distP = Math.hypot(cand[0] - pRgb[0], cand[1] - pRgb[1], cand[2] - pRgb[2]);
      const distS = Math.hypot(cand[0] - sRgb[0], cand[1] - sRgb[1], cand[2] - sRgb[2]);
      if (distP > 56 && distS > 56) {
        tRgb = boostColor(cand[0], cand[1], cand[2]);
        break;
      }
    }
    if (!tRgb) {
      const [ph, ps, pl] = rgbToHsl(pRgb[0], pRgb[1], pRgb[2]);
      tRgb = hslToRgb(
        (ph + 135) % 360,
        Math.max(0.56, Math.min(0.84, ps * 1.1)),
        Math.max(0.56, Math.min(0.7, pl < 0.42 ? 0.6 : pl))
      );
    }

    const vinyl = buildChromaticVinylPalette(clusters);
    return formatPalette(
      boostColor(pRgb[0], pRgb[1], pRgb[2]),
      boostColor(sRgb[0], sRgb[1], sRgb[2]),
      tRgb,
      vinyl
    );
  }

  function extractPaletteFromCandidates(candidates, seedStr, isStale) {
    const staleFn = typeof isStale === 'function' ? isStale : () => false;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return Promise.resolve(computeFallbackPalette(seedStr));
    }

    return new Promise((resolve) => {
      const tryIndex = (idx) => {
        if (staleFn()) {
          resolve(null);
          return;
        }
        if (idx >= candidates.length) {
          resolve(computeFallbackPalette(seedStr));
          return;
        }

        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        img.decoding = 'async';

        img.onload = () => {
          if (staleFn()) {
            resolve(null);
            return;
          }
          try {
            const size = 36;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, size, size);
            const data = ctx.getImageData(0, 0, size, size).data;
            resolve(buildPaletteFromImageData(data, seedStr));
          } catch (_err) {
            if (!staleFn()) tryIndex(idx + 1);
            else resolve(null);
          }
        };

        img.onerror = () => {
          if (!staleFn()) tryIndex(idx + 1);
          else resolve(null);
        };

        img.src = candidates[idx];
      };

      tryIndex(0);
    });
  }

  const MAX_VINYL_TINT_CACHE = 80;
  const vinylTintCache = new Map();

  function touchVinylTintCache(key, value) {
    if (vinylTintCache.has(key)) vinylTintCache.delete(key);
    vinylTintCache.set(key, value);
    while (vinylTintCache.size > MAX_VINYL_TINT_CACHE) {
      const oldest = vinylTintCache.keys().next().value;
      if (oldest === undefined) break;
      vinylTintCache.delete(oldest);
    }
  }

  function extractVinylTintForUrl(url, seedStr = 'aura') {
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    if (!cleanUrl) {
      return Promise.resolve(computeFallbackPalette(seedStr).vinyl);
    }
    const cached = vinylTintCache.get(cleanUrl);
    if (cached) {
      touchVinylTintCache(cleanUrl, cached);
      return cached;
    }

    const promise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';

      img.onload = () => {
        try {
          const size = 24;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          const info = extractClustersFromImageData(data);
          resolve(info.isMono ? buildMonoVinylPalette(info.avgRgb) : buildChromaticVinylPalette(info.clusters));
        } catch (_err) {
          resolve(computeFallbackPalette(seedStr).vinyl);
        }
      };

      img.onerror = () => {
        resolve(computeFallbackPalette(seedStr).vinyl);
      };

      img.src = cleanUrl;
    });

    touchVinylTintCache(cleanUrl, promise);
    return promise;
  }

  window.__AuraUtils = {
    SVG_NS,
    el,
    svgIcon,
    clearChildren,
    formatTime,
    parseTime,
    formatOffset,
    hashString,
    hslToRgb,
    rgbToHsl,
    boostColor,
    formatPalette,
    computeFallbackPalette,
    extractPaletteFromCandidates,
    extractVinylTintForUrl
  };
})();
