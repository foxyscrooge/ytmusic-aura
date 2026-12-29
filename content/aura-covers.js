(() => {
  'use strict';

  if (window.__AuraCovers) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ROLE_SIZES = {
    color: 60,
    thumb: 120,
    bg: 256,
    card: 320,
    pip: 544,
    full: 800
  };
  const MAX_URL_CACHE = 80;
  const MAX_TRACK_ART_CACHE = 300;
  const MAX_CONCURRENT_PRELOADS = 3;
  const ERROR_COOLDOWN_MS = 15000;
  const MAX_RETRIES_PER_URL = 2;
  const THUMB_RETRY_DELAY_MS = 6000;
  const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

  const urlStatusMap = new Map(); // url -> { status, promise, failedAt, retries }
  const trackArtMap = new Map();  // key -> { rawUrl, videoId }
  const preloadQueue = [];
  let activePreloads = 0;

  function touchLru(map, key, value, maxSize) {
    if (map.has(key)) map.delete(key);
    map.set(key, value);
    while (map.size > maxSize) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }

  function hashString(str) {
    const s = String(str || 'aura');
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function sanitizeArtUrl(rawUrl, imgEl = null) {
    let candidate = rawUrl;
    if (imgEl && typeof imgEl.getAttribute === 'function') {
      const attrSrc = imgEl.getAttribute('src');
      if (!attrSrc || !String(attrSrc).trim()) return '';
      candidate = attrSrc;
    }
    if (typeof candidate !== 'string') return '';
    let trimmed = candidate.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('//')) trimmed = `https:${trimmed}`;

    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('about:') ||
      lower.startsWith('javascript:')
    ) {
      return '';
    }

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch (_err) {
      return '';
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'music.youtube.com' || host === 'www.youtube.com' || host === 'youtube.com') &&
      !parsed.pathname.startsWith('/vi/')
    ) {
      return '';
    }
    return parsed.href;
  }

  function getArtBaseKey(url) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return '';
    if (clean.includes('googleusercontent.com') || clean.includes('ggpht.com')) {
      return clean
        .replace(/=w\d+-h\d+[^?#]*/, '')
        .replace(/=s\d+[^?#]*/, '');
    }
    if (clean.includes('ytimg.com')) {
      return clean.replace(
        /(\/vi(?:_webp)?\/[a-zA-Z0-9_-]{6,20})\/(?:maxres|sd|hq|mq)?default\.(?:jpg|webp)(?:[?#].*)?$/i,
        '$1/default'
      );
    }
    return clean;
  }

  function resizeArtUrl(url, roleOrSize) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return '';
    const size = typeof roleOrSize === 'number'
      ? Math.max(32, Math.round(roleOrSize))
      : (ROLE_SIZES[roleOrSize] || ROLE_SIZES.pip);

    if (clean.includes('googleusercontent.com') || clean.includes('ggpht.com')) {
      if (/=w\d+-h\d+[^?#]*/.test(clean)) {
        return clean.replace(/=w\d+-h\d+[^?#]*/, `=w${size}-h${size}-l90-rj`);
      }
      if (/=s\d+[^?#]*/.test(clean)) {
        return clean.replace(/=s\d+[^?#]*/, `=w${size}-h${size}-l90-rj`);
      }
      return clean;
    }

    if (clean.includes('ytimg.com')) {
      const targetName = size <= 180 ? 'mqdefault.jpg' : 'hqdefault.jpg';
      if (/(\/vi(?:_webp)?\/[a-zA-Z0-9_-]{6,20})\/(?:maxres|sd|hq|mq)?default\.(?:jpg|webp)/i.test(clean)) {
        return clean.replace(
          /(\/vi(?:_webp)?\/[a-zA-Z0-9_-]{6,20})\/(?:maxres|sd|hq|mq)?default\.(?:jpg|webp)(?:[?#].*)?$/i,
          `$1/${targetName}`
        );
      }
    }

    return clean;
  }

  function getYtImgFallback(videoId, role = 'thumb') {
    const vid = String(videoId || '').trim();
    if (!VIDEO_ID_RE.test(vid)) return '';
    const name = (role === 'thumb' || role === 'bg' || role === 'color') ? 'mqdefault.jpg' : 'hqdefault.jpg';
    return `https://i.ytimg.com/vi/${vid}/${name}`;
  }

  function buildFallbackChain(rawUrl, role = 'thumb', videoId = '') {
    const out = [];
    const pushUnique = (u) => {
      const clean = sanitizeArtUrl(u);
      if (clean && !out.includes(clean)) out.push(clean);
    };

    const cleanRaw = sanitizeArtUrl(rawUrl);
    if (cleanRaw) {
      pushUnique(resizeArtUrl(cleanRaw, role));
      if (role === 'full') {
        pushUnique(resizeArtUrl(cleanRaw, 'pip'));
      }
      pushUnique(cleanRaw);
    }

    const vid = String(videoId || '').trim();
    if (VIDEO_ID_RE.test(vid)) {
      pushUnique(getYtImgFallback(vid, role));
      pushUnique(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
    }

    return out;
  }

  function makeCanonicalKey(title, artist, videoId = '') {
    const vid = String(videoId || '').trim();
    if (VIDEO_ID_RE.test(vid)) return `vid:${vid}`;
    const normTitle = String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const primaryArtist = String(artist || '').split(/[•·]/)[0].toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normTitle && !primaryArtist) return '';
    return `txt:${normTitle}__${primaryArtist}`;
  }

  function rememberTrackArt(videoId, canonicalKey, rawUrl) {
    const clean = sanitizeArtUrl(rawUrl);
    if (!clean) return;
    const vid = String(videoId || '').trim();
    const record = { rawUrl: clean, videoId: VIDEO_ID_RE.test(vid) ? vid : '' };
    if (record.videoId) {
      touchLru(trackArtMap, `vid:${record.videoId}`, record, MAX_TRACK_ART_CACHE);
    }
    if (canonicalKey && canonicalKey !== `vid:${record.videoId}`) {
      touchLru(trackArtMap, canonicalKey, record, MAX_TRACK_ART_CACHE);
    }
  }

  function lookupCachedArt(videoId, canonicalKey) {
    const vid = String(videoId || '').trim();
    if (VIDEO_ID_RE.test(vid)) {
      const byVid = trackArtMap.get(`vid:${vid}`);
      if (byVid && byVid.rawUrl) {
        touchLru(trackArtMap, `vid:${vid}`, byVid, MAX_TRACK_ART_CACHE);
        return byVid.rawUrl;
      }
    }
    if (canonicalKey) {
      const byKey = trackArtMap.get(canonicalKey);
      if (byKey && byKey.rawUrl) {
        touchLru(trackArtMap, canonicalKey, byKey, MAX_TRACK_ART_CACHE);
        return byKey.rawUrl;
      }
    }
    return '';
  }

  function isUrlReady(url) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return false;
    const entry = urlStatusMap.get(clean);
    return Boolean(entry && entry.status === 'ready');
  }

  function markUrlReady(url) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return;
    touchLru(urlStatusMap, clean, {
      status: 'ready',
      promise: Promise.resolve(true),
      failedAt: 0,
      retries: 0
    }, MAX_URL_CACHE);
  }

  function markUrlError(url) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return;
    const prev = urlStatusMap.get(clean);
    touchLru(urlStatusMap, clean, {
      status: 'error',
      promise: null,
      failedAt: Date.now(),
      retries: (prev ? prev.retries : 0) + 1
    }, MAX_URL_CACHE);
  }

  function shouldSkipErroredUrl(url, bypassCooldown = false) {
    if (bypassCooldown) return false;
    const entry = urlStatusMap.get(url);
    if (!entry || entry.status !== 'error') return false;
    if (entry.retries >= MAX_RETRIES_PER_URL && Date.now() - entry.failedAt < ERROR_COOLDOWN_MS * 3) {
      return true;
    }
    return Date.now() - entry.failedAt < ERROR_COOLDOWN_MS;
  }

  function runImageLoad(url) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return Promise.resolve(false);

    const existing = urlStatusMap.get(clean);
    if (existing) {
      touchLru(urlStatusMap, clean, existing, MAX_URL_CACHE);
      if (existing.status === 'ready') return Promise.resolve(true);
      if (existing.status === 'loading' && existing.promise) return existing.promise;
    }

    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    const prevRetries = existing ? existing.retries : 0;

    const entry = {
      status: 'loading',
      promise: null,
      failedAt: 0,
      retries: prevRetries
    };

    entry.promise = new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        if (ok) {
          entry.status = 'ready';
          entry.failedAt = 0;
          entry.retries = 0;
        } else {
          entry.status = 'error';
          entry.failedAt = Date.now();
          entry.retries = prevRetries + 1;
        }
        resolve(ok);
      };

      img.onload = () => {
        if (!img.naturalWidth || img.naturalWidth <= 0) {
          done(false);
          return;
        }
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).then(() => done(true));
        } else {
          done(true);
        }
      };
      img.onerror = () => done(false);
    });

    touchLru(urlStatusMap, clean, entry, MAX_URL_CACHE);
    img.src = clean;
    return entry.promise;
  }

  function drainPreloadQueue() {
    while (activePreloads < MAX_CONCURRENT_PRELOADS && preloadQueue.length > 0) {
      const task = preloadQueue.shift();
      if (!task) continue;
      const { url, resolve } = task;
      const existing = urlStatusMap.get(url);
      if (existing && (existing.status === 'ready' || existing.status === 'loading')) {
        (existing.promise || Promise.resolve(true)).then(resolve);
        continue;
      }
      if (shouldSkipErroredUrl(url, false)) {
        resolve(false);
        continue;
      }
      activePreloads += 1;
      runImageLoad(url).then((ok) => {
        activePreloads = Math.max(0, activePreloads - 1);
        resolve(ok);
        drainPreloadQueue();
      });
    }
  }

  function preloadUrl(url, options = {}) {
    const clean = sanitizeArtUrl(url);
    if (!clean) return Promise.resolve(false);
    const existing = urlStatusMap.get(clean);
    if (existing) {
      touchLru(urlStatusMap, clean, existing, MAX_URL_CACHE);
      if (existing.status === 'ready') return Promise.resolve(true);
      if (existing.status === 'loading' && existing.promise) return existing.promise;
    }
    if (options.priority) {
      return runImageLoad(clean);
    }
    if (shouldSkipErroredUrl(clean, false)) {
      return Promise.resolve(false);
    }
    if (preloadQueue.some((t) => t.url === clean)) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      preloadQueue.push({ url: clean, resolve });
      drainPreloadQueue();
    });
  }

  async function loadWithFallback(candidates, options = {}) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return { ok: false, url: '' };
    }
    const bypassCooldown = Boolean(options.bypassCooldown);
    const seen = new Set();

    // First try non-errored / cooled-down URLs
    for (let i = 0; i < candidates.length; i += 1) {
      const url = sanitizeArtUrl(candidates[i]);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      if (isUrlReady(url)) return { ok: true, url };
      if (shouldSkipErroredUrl(url, bypassCooldown)) continue;
      const ok = await preloadUrl(url, { priority: options.priority !== false });
      if (ok) return { ok: true, url };
    }

    return { ok: false, url: '' };
  }

  function applyFallbackGradient(node, seedStr) {
    if (!node) return;
    const h = hashString(seedStr || 'aura') % 360;
    const h2 = (h + 42) % 360;
    node.style.background = `linear-gradient(135deg, hsla(${h}, 34%, 26%, 0.92), hsla(${h2}, 30%, 16%, 0.96))`;
  }

  function createFallbackNode(doc, seedStr, iconSize = 20) {
    const targetDoc = doc || document;
    const box = targetDoc.createElement('div');
    box.className = 'aura-cover-fallback';
    box.setAttribute('aria-hidden', 'true');
    applyFallbackGradient(box, seedStr);

    const svg = targetDoc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(iconSize));
    svg.setAttribute('height', String(iconSize));
    svg.setAttribute('fill', 'none');

    const path = targetDoc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');

    svg.appendChild(path);
    box.appendChild(svg);
    return box;
  }

  function tryStartThumbCandidate(wrap, state, bypassCooldown = false) {
    const { img, candidates } = state;
    if (!img) return;
    if (state.retryTimer) {
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
    }

    while (state.index < candidates.length) {
      const nextUrl = candidates[state.index];
      if (!bypassCooldown && shouldSkipErroredUrl(nextUrl, false)) {
        state.index += 1;
        continue;
      }

      const alreadyReady = isUrlReady(nextUrl);
      if (!alreadyReady) {
        wrap.classList.add('is-loading');
        wrap.classList.remove('is-loaded', 'is-error');
      } else {
        wrap.classList.remove('is-error');
      }

      state.currentUrl = nextUrl;
      if (img.getAttribute('src') !== nextUrl) {
        img.setAttribute('src', nextUrl);
      }

      if (img.complete && img.naturalWidth > 0) {
        markUrlReady(nextUrl);
        wrap.classList.add('is-loaded');
        wrap.classList.remove('is-loading', 'is-error');
        if (typeof state.onUrlReady === 'function') state.onUrlReady(nextUrl);
      }
      return;
    }

    // All candidates exhausted
    state.currentUrl = '';
    img.removeAttribute('src');
    wrap.classList.remove('is-loading', 'is-loaded');
    wrap.classList.add('is-error');
    if (typeof state.onUrlReady === 'function') state.onUrlReady('');

    if (candidates.length > 0 && !state.didDelayedRetry) {
      state.didDelayedRetry = true;
      state.retryTimer = setTimeout(() => {
        state.retryTimer = null;
        if (!wrap.isConnected || state.token !== wrap.__auraThumbState?.token) return;
        state.index = 0;
        tryStartThumbCandidate(wrap, state, true);
      }, THUMB_RETRY_DELAY_MS);
    }
  }

  function updateQueueThumb(wrap, item) {
    if (!wrap || !wrap.__auraThumbState) return;
    const state = wrap.__auraThumbState;
    const seed = (item && (item.title || item.canonicalKey || item.videoId)) || 'aura';
    applyFallbackGradient(state.fallback, seed);

    const rawArt = item ? sanitizeArtUrl(item.art || item.artUrl || '') : '';
    const videoId = item && item.videoId ? String(item.videoId).trim() : '';
    const effectiveRaw = rawArt || lookupCachedArt(videoId, item && item.canonicalKey);
    const candidates = buildFallbackChain(effectiveRaw, state.role || 'thumb', videoId);
    const chainKey = candidates.join('|');

    if (chainKey === state.chainKey) {
      if (wrap.classList.contains('is-loaded') || wrap.classList.contains('is-loading')) {
        return;
      }
      if (candidates.length === 0) return;
    }

    state.token += 1;
    state.chainKey = chainKey;
    state.candidates = candidates;
    state.index = 0;
    state.didDelayedRetry = false;
    tryStartThumbCandidate(wrap, state, false);
  }

  function createQueueThumb(item, doc, options = null) {
    const targetDoc = doc || document;
    const role = (options && typeof options.role === 'string' && options.role) ? options.role : 'thumb';
    const onUrlReady = (options && typeof options.onUrlReady === 'function') ? options.onUrlReady : null;
    const wrap = targetDoc.createElement('div');
    wrap.className = 'aura-queue-thumb-wrap is-loading';

    const seed = (item && (item.title || item.canonicalKey || item.videoId)) || 'aura';
    const fallback = createFallbackNode(targetDoc, seed, role === 'card' ? 28 : 18);

    const img = targetDoc.createElement('img');
    img.className = 'aura-queue-thumb';
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('alt', '');

    const state = {
      img,
      fallback,
      role,
      onUrlReady,
      candidates: [],
      index: 0,
      chainKey: '__init__',
      currentUrl: '',
      token: 0,
      didDelayedRetry: false,
      retryTimer: null
    };

    img.addEventListener('load', () => {
      if (!state.currentUrl || img.getAttribute('src') !== state.currentUrl) return;
      if (!img.naturalWidth || img.naturalWidth <= 0) {
        markUrlError(state.currentUrl);
        state.index += 1;
        tryStartThumbCandidate(wrap, state, false);
        return;
      }
      markUrlReady(state.currentUrl);
      wrap.classList.add('is-loaded');
      wrap.classList.remove('is-loading', 'is-error');
      if (typeof state.onUrlReady === 'function') state.onUrlReady(state.currentUrl);
    });

    img.addEventListener('error', () => {
      if (!state.currentUrl) return;
      markUrlError(state.currentUrl);
      state.index += 1;
      tryStartThumbCandidate(wrap, state, false);
    });

    wrap.appendChild(fallback);
    wrap.appendChild(img);
    wrap.__auraThumbState = state;

    updateQueueThumb(wrap, item);
    return wrap;
  }

  window.__AuraCovers = {
    ROLE_SIZES,
    sanitizeArtUrl,
    getArtBaseKey,
    resizeArtUrl,
    getYtImgFallback,
    buildFallbackChain,
    makeCanonicalKey,
    rememberTrackArt,
    lookupCachedArt,
    isUrlReady,
    preloadUrl,
    loadWithFallback,
    applyFallbackGradient,
    createFallbackNode,
    createQueueThumb,
    updateQueueThumb
  };
})();
