(() => {
  'use strict';

  if (window.__AuraLyrics) return;

  const CACHE_KEY = 'aura_lyrics_cache_v1';
  const OFFSETS_KEY = 'aura_lyrics_offsets_v1';
  const MANUAL_KEY = 'aura_lyrics_manual_v1';
  const MAX_CACHE_ENTRIES = 150;
  const MAX_OFFSET_ENTRIES = 300;
  const MAX_MANUAL_ENTRIES = 300;
  const MISS_TTL_MS = 6 * 60 * 60 * 1000;

  let cacheMap = {};
  let offsetsMap = {};
  let manualMap = {};
  let cacheLoaded = false;
  const inflight = new Map();

  function loadStorage(key) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.storage?.local) {
          resolve({});
          return;
        }
        chrome.storage.local.get({ [key]: {} }, (data) => {
          resolve((data && data[key] && typeof data[key] === 'object') ? data[key] : {});
        });
      } catch (_err) {
        resolve({});
      }
    });
  }

  function saveStorage(key, value) {
    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.set({ [key]: value });
      }
    } catch (_err) {
      // ignore
    }
  }

  async function loadCache() {
    if (cacheLoaded) return;
    const [c, o, m] = await Promise.all([
      loadStorage(CACHE_KEY),
      loadStorage(OFFSETS_KEY),
      loadStorage(MANUAL_KEY)
    ]);
    cacheMap = c;
    offsetsMap = o;
    manualMap = m;
    cacheLoaded = true;
  }

  function pruneMap(map, maxSize, timeField) {
    const keys = Object.keys(map);
    if (keys.length <= maxSize) return map;
    keys.sort((a, b) => {
      const ta = Number(map[a]?.[timeField] || 0);
      const tb = Number(map[b]?.[timeField] || 0);
      return ta - tb;
    });
    const toRemove = keys.length - maxSize;
    for (let i = 0; i < toRemove; i += 1) {
      delete map[keys[i]];
    }
    return map;
  }

  function parseLRC(lrcText) {
    if (!lrcText || typeof lrcText !== 'string') return [];
    const lines = lrcText.split(/\r?\n/);
    const timeTagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const wordTagRe = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
    const rawEntries = [];

    const tagToSec = (mm, ss, frac) => {
      let f = 0;
      if (frac) f = Number(frac) / (frac.length === 3 ? 1000 : frac.length === 2 ? 100 : 10);
      return Number(mm) * 60 + Number(ss) + f;
    };

    // Enhanced LRC: "<mm:ss.xx>word <mm:ss.xx>word" -> [{ text, time }]
    const parseWords = (body, lineTime) => {
      wordTagRe.lastIndex = 0;
      if (!wordTagRe.test(body)) return null;
      wordTagRe.lastIndex = 0;
      const words = [];
      let lastIdx = 0;
      let curTime = lineTime;
      let m;
      while ((m = wordTagRe.exec(body)) !== null) {
        const chunk = body.slice(lastIdx, m.index);
        if (chunk.trim()) words.push({ text: chunk, time: curTime });
        else if (chunk && words.length) words[words.length - 1].text += chunk;
        curTime = tagToSec(m[1], m[2], m[3]);
        lastIdx = m.index + m[0].length;
      }
      const tail = body.slice(lastIdx);
      if (tail.trim()) words.push({ text: tail, time: curTime });
      // A trailing tag without text marks the end of the last word
      const endTime = tail.trim() ? null : curTime;
      if (words.length === 0) return null;
      return { words, endTime };
    };

    for (const raw of lines) {
      if (!raw) continue;
      const matches = [];
      let m;
      timeTagRe.lastIndex = 0;
      while ((m = timeTagRe.exec(raw)) !== null) {
        const min = Number(m[1]);
        const sec = Number(m[2]);
        let frac = 0;
        if (m[3]) {
          frac = Number(m[3]) / (m[3].length === 3 ? 1000 : m[3].length === 2 ? 100 : 10);
        }
        matches.push(min * 60 + sec + frac);
      }
      if (matches.length === 0) continue;

      const body = raw.replace(timeTagRe, '');
      const text = body.replace(wordTagRe, '').replace(/\s{2,}/g, ' ').trim();
      for (const time of matches) {
        const parsed = matches.length === 1 ? parseWords(body.trim(), time) : null;
        rawEntries.push({
          time,
          text,
          words: parsed ? parsed.words : null,
          wordsEnd: parsed ? parsed.endTime : null
        });
      }
    }

    if (rawEntries.length === 0) return [];
    rawEntries.sort((a, b) => a.time - b.time);

    // Find first and last non-empty lyric indices (ignore trailing empty markers)
    let firstTextIdx = -1;
    let lastTextIdx = -1;
    for (let i = 0; i < rawEntries.length; i += 1) {
      if (rawEntries[i].text) {
        if (firstTextIdx === -1) firstTextIdx = i;
        lastTextIdx = i;
      }
    }
    if (firstTextIdx === -1) return [];

    const result = [];
    const firstLine = rawEntries[firstTextIdx];
    if (firstLine.time >= 4.5) {
      result.push({ time: 0, endTime: firstLine.time, text: '', isInterlude: true });
    }

    let pendingEmptyTime = null;
    let prevLyricTime = null;

    for (let i = firstTextIdx; i <= lastTextIdx; i += 1) {
      const entry = rawEntries[i];
      if (!entry.text) {
        // Collapse consecutive empty markers; keep earliest timestamp in the gap
        if (pendingEmptyTime === null) pendingEmptyTime = entry.time;
        continue;
      }

      if (prevLyricTime !== null) {
        if (pendingEmptyTime !== null && entry.time - pendingEmptyTime >= 4.5) {
          result.push({ time: pendingEmptyTime, endTime: entry.time, text: '', isInterlude: true });
        } else if (entry.time - prevLyricTime >= 7.5 && entry.time - (prevLyricTime + 3.2) >= 4.0) {
          result.push({ time: prevLyricTime + 3.2, endTime: entry.time, text: '', isInterlude: true });
        }
      }

      const line = { time: entry.time, endTime: Infinity, text: entry.text, isInterlude: false };
      if (entry.words && entry.words.length) {
        line.words = entry.words;
        if (Number.isFinite(entry.wordsEnd)) line.wordsEnd = entry.wordsEnd;
      }
      result.push(line);
      prevLyricTime = entry.time;
      pendingEmptyTime = null;
    }

    for (let i = 0; i < result.length; i += 1) {
      result[i].endTime = i + 1 < result.length ? result[i + 1].time : Infinity;
    }

    return result;
  }

  function cleanTitle(raw) {
    return String(raw || '')
      .replace(/[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer|hd|4k|mv)|lyrics?|audio|video|visualizer|hd|4k|mv|remaster(ed)?(\s*\d{4})?|radio\s*edit|explicit|clean)\s*[\)\]]/gi, ' ')
      .replace(/\s*\|\s*.*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function cleanArtist(raw) {
    const first = String(raw || '')
      .split(/[•·]/)[0]
      .trim();
    return first
      .replace(/\s*(feat\.?|ft\.?|featuring)\s+.+$/i, '')
      .replace(/\s*-\s*topic$/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function cleanTrackQuery(title, artist, album) {
    const msMeta = (navigator.mediaSession && navigator.mediaSession.metadata) || null;
    const norm = (s) => String(s || '').trim().toLowerCase();
    const msMatches = Boolean(
      msMeta && (!title || (msMeta.title && norm(msMeta.title) === norm(title)))
    );
    const rawTitle = title || (msMeta && msMeta.title) || '';
    let rawArtist = artist || '';
    let rawAlbum = album || '';

    if (msMatches && msMeta.artist) {
      rawArtist = msMeta.artist;
    } else if (rawArtist.includes('•') || rawArtist.includes('·')) {
      const parts = rawArtist.split(/[•·]/).map((s) => s.trim()).filter(Boolean);
      rawArtist = parts[0] || '';
      if (!rawAlbum && parts.length >= 2 && !/^\d{4}$/.test(parts[1])) {
        rawAlbum = parts[1];
      }
    }
    if (!rawAlbum && msMatches && msMeta.album) {
      rawAlbum = msMeta.album;
    }

    return {
      title: cleanTitle(rawTitle) || String(rawTitle || '').trim(),
      artist: cleanArtist(rawArtist),
      album: String(rawAlbum || '').trim()
    };
  }

  function getOffset(trackKey) {
    if (!trackKey) return 0;
    const entry = offsetsMap[trackKey];
    if (typeof entry === 'number' && Number.isFinite(entry)) return entry;
    if (entry && typeof entry.value === 'number' && Number.isFinite(entry.value)) return entry.value;
    return 0;
  }

  function setOffset(trackKey, value) {
    if (!trackKey) return 0;
    const rounded = Math.max(-15, Math.min(15, Math.round(value * 10) / 10));
    if (rounded === 0) {
      delete offsetsMap[trackKey];
    } else {
      offsetsMap[trackKey] = { value: rounded, updatedAt: Date.now() };
      pruneMap(offsetsMap, MAX_OFFSET_ENTRIES, 'updatedAt');
    }
    saveStorage(OFFSETS_KEY, offsetsMap);
    return rounded;
  }

  function resetOffset(trackKey) {
    return setOffset(trackKey, 0);
  }

  function findNativeLyricsTab() {
    const tabs = Array.from(document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab'));
    let lyricsTab = tabs.find((t) => {
      const txt = (t.textContent || '').trim().toLowerCase();
      return txt.includes('текст') || txt.includes('lyric');
    });
    if (!lyricsTab && tabs.length >= 2) lyricsTab = tabs[1];
    return lyricsTab || null;
  }

  function isNativeLyricsTabEnabled(tab = findNativeLyricsTab()) {
    if (!tab) return false;
    if (tab.hasAttribute('disabled') || tab.disabled) return false;
    if (tab.getAttribute('aria-disabled') === 'true') return false;
    return true;
  }

  function isNativeLyricsTabSelected(tab = findNativeLyricsTab()) {
    if (!tab) return false;
    return tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('iron-selected');
  }

  function readRawLyricsDOM() {
    const renderer = document.querySelector('ytmusic-section-list-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
    if (!renderer) return '';
    const desc = renderer.querySelector('ytmusic-description-shelf-renderer .description');
    const text = desc && desc.textContent ? desc.textContent.trim() : '';
    return text.length > 20 ? text : '';
  }

  function extractLyricsFromDOM(options = {}) {
    const { requireSelected = false, staleText = '' } = options || {};
    const lyricsTab = findNativeLyricsTab();
    if (!isNativeLyricsTabEnabled(lyricsTab)) return '';
    if (requireSelected && !isNativeLyricsTabSelected(lyricsTab)) return '';
    const text = readRawLyricsDOM();
    if (!text) return '';
    if (staleText && text === staleText) return '';
    return text;
  }

  function getManualStorageKey(videoId, fallbackKey) {
    const vid = String(videoId || '').trim();
    if (vid) return `vid:${vid}`;
    const fb = String(fallbackKey || '').trim();
    return fb ? `key:${fb}` : '';
  }

  function getManualLyrics(videoId, fallbackKey) {
    const mKey = getManualStorageKey(videoId, fallbackKey);
    if (!mKey) return null;
    const entry = manualMap[mKey];
    if (entry && (entry.syncedLyrics || entry.plainLyrics)) return entry;
    return null;
  }

  function hasManualLyrics(videoId, fallbackKey) {
    return Boolean(getManualLyrics(videoId, fallbackKey));
  }

  async function setManualLyrics(videoId, fallbackKey, data) {
    await loadCache();
    const mKey = getManualStorageKey(videoId, fallbackKey);
    if (!mKey || !data) return formatResult('', '', 'none');
    const syncedLyrics = String(data.syncedLyrics || '').trim();
    const plainLyrics = String(data.plainLyrics || '').trim();
    const source = String(data.source || 'lrclib').trim() || 'lrclib';
    manualMap[mKey] = {
      syncedLyrics,
      plainLyrics,
      source,
      title: String(data.title || '').trim(),
      artist: String(data.artist || '').trim(),
      duration: Number(data.duration) || 0,
      updatedAt: Date.now()
    };
    pruneMap(manualMap, MAX_MANUAL_ENTRIES, 'updatedAt');
    saveStorage(MANUAL_KEY, manualMap);
    return formatResult(syncedLyrics, plainLyrics, source, { isManual: true });
  }

  async function clearManualLyrics(videoId, fallbackKey) {
    await loadCache();
    const mKey = getManualStorageKey(videoId, fallbackKey);
    if (!mKey) return;
    if (mKey in manualMap) {
      delete manualMap[mKey];
      saveStorage(MANUAL_KEY, manualMap);
    }
  }

  function sendRuntimeMessage(payload, timeoutMs = 25000) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(val);
      };
      const timer = timeoutMs > 0
        ? setTimeout(() => done({ ok: false, networkError: true, timedOut: true }), timeoutMs)
        : null;
      try {
        if (!chrome?.runtime?.sendMessage) {
          done({ ok: false, networkError: true });
          return;
        }
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError || !res) {
            done({ ok: false, networkError: true });
            return;
          }
          done(res);
        });
      } catch (_err) {
        done({ ok: false, networkError: true });
      }
    });
  }

  function sendFetchMessage(payload) {
    return sendRuntimeMessage({ type: 'AURA_FETCH_LYRICS', ...payload }, 30000);
  }

  function searchLyricsManual(query, options = {}) {
    const opts = typeof options === 'number'
      ? { duration: options }
      : (options && typeof options === 'object' ? options : {});
    return sendRuntimeMessage({
      type: 'AURA_SEARCH_LYRICS',
      query: String(query || '').trim(),
      duration: Number.isFinite(opts.duration) && opts.duration > 0 ? opts.duration : 0,
      trackTitle: String(opts.trackTitle || '').trim(),
      trackArtist: String(opts.trackArtist || '').trim()
    }, 20000);
  }

  function resolveManualCandidate(candidate) {
    return sendRuntimeMessage({ type: 'AURA_RESOLVE_LYRIC_CANDIDATE', candidate }, 14000);
  }

  function formatResult(syncedLyrics, plainLyrics, source, meta = {}) {
    const synced = parseLRC(syncedLyrics || '');
    const plain = String(plainLyrics || '').trim();
    const isMashup = Boolean(meta && meta.isMashup);
    const isManual = Boolean(meta && meta.isManual);
    if (synced.length > 0) {
      return { synced, plain, source: source || 'lrclib', isMashup, isManual };
    }
    if (plain) {
      return { synced: [], plain, source: source || 'lrclib', isMashup, isManual };
    }
    return { synced: [], plain: '', source: 'none', isMashup: false, isManual: false };
  }

  async function fetchLyrics({ trackKey, cacheKey, videoId, title, artist, album, duration, force = false, ignoreManual = false }) {
    const key = String(cacheKey || trackKey || '').trim();
    const isEmptyTitle = window.__AuraI18n ? window.__AuraI18n.isEmptyTrackTitle(title) : (!title || title === 'Трек не выбран' || title === 'No track selected');
    if (!key || isEmptyTitle) {
      return formatResult('', '', 'none');
    }
    await loadCache();

    if (!ignoreManual) {
      const manual = getManualLyrics(videoId, key);
      if (manual) {
        return formatResult(manual.syncedLyrics, manual.plainLyrics, manual.source || 'lrclib', { isManual: true });
      }
    }

    const cached = cacheMap[key];
    if (!force && cached) {
      const age = Date.now() - Number(cached.fetchedAt || 0);
      const hasContent = Boolean(cached.syncedLyrics || cached.plainLyrics);
      if (hasContent || age < MISS_TTL_MS) {
        cached.fetchedAt = cached.fetchedAt || Date.now();
        return formatResult(
          cached.syncedLyrics,
          cached.plainLyrics,
          hasContent ? (cached.source || 'lrclib') : 'none',
          { isMashup: Boolean(cached.isMashup) }
        );
      }
    }

    if (inflight.has(key)) {
      return inflight.get(key);
    }

    const promise = (async () => {
      try {
        const cleaned = cleanTrackQuery(title, artist, album);
        const res = await sendFetchMessage({
          title: cleaned.title,
          artist: cleaned.artist,
          rawTitle: String(title || '').trim(),
          rawArtist: String(artist || '').trim(),
          album: cleaned.album,
          videoId: String(videoId || '').trim(),
          duration: Number.isFinite(duration) ? duration : 0
        });

        if (res && res.ok && (res.syncedLyrics || res.plainLyrics)) {
          const source = res.source || 'lrclib';
          const isMashup = Boolean(res.isMashup);
          cacheMap[key] = {
            syncedLyrics: res.syncedLyrics || '',
            plainLyrics: res.plainLyrics || '',
            source,
            isMashup,
            fetchedAt: Date.now()
          };
          pruneMap(cacheMap, MAX_CACHE_ENTRIES, 'fetchedAt');
          saveStorage(CACHE_KEY, cacheMap);
          return formatResult(res.syncedLyrics, res.plainLyrics, source, { isMashup });
        }

        // Only negative-cache confirmed misses; never cache transient network/timeout errors
        if (res && !res.networkError) {
          cacheMap[key] = {
            syncedLyrics: '',
            plainLyrics: '',
            source: 'none',
            isMashup: false,
            fetchedAt: Date.now()
          };
          pruneMap(cacheMap, MAX_CACHE_ENTRIES, 'fetchedAt');
          saveStorage(CACHE_KEY, cacheMap);
        }
        return formatResult('', '', 'none');
      } finally {
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  function getActiveIndex(lines, currentTime, offset = 0) {
    if (!Array.isArray(lines) || lines.length === 0) return -1;
    const adjusted = (Number(currentTime) || 0) - (Number(offset) || 0);
    if (adjusted < lines[0].time) return -1;

    let lo = 0;
    let hi = lines.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].time <= adjusted) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  /* ---------- Word timings for karaoke fill ---------- */

  const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

  function tokenizeLine(text) {
    const src = String(text || '');
    if (!src) return [];
    if (CJK_RE.test(src)) {
      // Per-character for Japanese / Chinese, keep latin words and spaces glued
      return src.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff][\s\u3000]*|[^\s\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+[\s\u3000]*|[\s\u3000]+/g) || [src];
    }
    return src.match(/\S+\s*|\s+/g) || [src];
  }

  function weightOf(token) {
    const t = token.trim();
    if (!t) return 0.2;
    return CJK_RE.test(t) ? 1.6 : t.length + 0.6;
  }

  function interpolateCurveTime(curve, frac) {
    if (!curve.length) return 0;
    const f = Math.max(0, Math.min(1, Number(frac) || 0));
    if (f <= 0) return curve[0].start;
    if (f >= 1) return curve[curve.length - 1].end;
    for (let i = 0; i < curve.length; i += 1) {
      const seg = curve[i];
      if (f <= seg.p1 || i === curve.length - 1) {
        const segSpan = Math.max(1e-6, seg.p1 - seg.p0);
        const local = Math.max(0, Math.min(1, (f - seg.p0) / segSpan));
        return seg.start + (seg.end - seg.start) * local;
      }
    }
    return curve[curve.length - 1].end;
  }

  /**
   * Returns [{ text, start, end }] for the line (cached on the line object).
   * Uses exact enhanced-LRC word times when available, otherwise estimates
   * a natural singing pace distributed by token length.
   * When `overrideText` (or `line.overrideText`) is given, maps karaoke word
   * timings onto the replacement text (e.g. primary romanization).
   */
  function getWordTimings(line, overrideText = null) {
    if (!line || line.isInterlude) return [];
    const replacement = typeof overrideText === 'string' && overrideText.trim()
      ? overrideText
      : (typeof line.overrideText === 'string' && line.overrideText.trim() ? line.overrideText : '');
    const baseText = String(line.origText || line.text || replacement || '');
    const hasOverride = Boolean(replacement && replacement !== baseText);
    if (!baseText) return [];

    if (hasOverride) {
      if (Array.isArray(line.__wordTimingsOverride)
        && line.__wordTimingsOverrideText === replacement
        && line.__wordTimingsOverrideEnd === line.endTime) {
        return line.__wordTimingsOverride;
      }
    } else if (Array.isArray(line.__wordTimings) && line.__wordTimingsEnd === line.endTime) {
      return line.__wordTimings;
    }

    const start = Number(line.time) || 0;
    const rawEnd = Number.isFinite(line.endTime) ? line.endTime : start + 8;
    const gap = Math.max(0.4, Math.min(14, rawEnd - start));
    let out = [];

    if (Array.isArray(line.words) && line.words.length) {
      const lastEnd = Number.isFinite(line.wordsEnd) ? line.wordsEnd : null;
      const origWords = line.words.map((w, i) => {
        const next = line.words[i + 1];
        let end = next ? next.time : (lastEnd !== null ? lastEnd : Math.min(rawEnd, w.time + Math.max(0.35, (w.text.trim().length) * 0.12)));
        if (!(end > w.time)) end = w.time + 0.25;
        return { text: w.text, start: w.time, end };
      });
      if (!hasOverride) {
        out = origWords;
        // Make sure words separated by spaces render with a gap
        for (let i = 0; i < out.length - 1; i += 1) {
          if (!/\s$/.test(out[i].text) && !CJK_RE.test(out[i].text)) out[i].text += ' ';
        }
      } else {
        const origWeights = origWords.map((w) => weightOf(w.text));
        const origTotal = origWeights.reduce((s, n) => s + n, 0) || 1;
        let pAcc = 0;
        const curve = origWords.map((w, i) => {
          const p0 = pAcc / origTotal;
          pAcc += origWeights[i];
          const p1 = pAcc / origTotal;
          return { p0, p1, start: w.start, end: w.end };
        });
        const tokens = tokenizeLine(replacement);
        const totalWeight = tokens.reduce((s, t) => s + weightOf(t), 0) || 1;
        let wAcc = 0;
        out = tokens.map((t) => {
          const f0 = wAcc / totalWeight;
          wAcc += weightOf(t);
          const f1 = wAcc / totalWeight;
          const sTime = interpolateCurveTime(curve, f0);
          const eTime = Math.max(sTime + 0.04, interpolateCurveTime(curve, f1));
          return { text: t, start: sTime, end: eTime };
        });
      }
    } else {
      const displayText = hasOverride ? replacement : baseText;
      const tokens = tokenizeLine(displayText);
      const totalWeight = tokens.reduce((s, t) => s + weightOf(t), 0) || 1;
      const pacingSource = baseText;
      const chars = pacingSource.replace(/\s+/g, '').length;
      const paced = CJK_RE.test(pacingSource) ? chars * 0.26 + 0.4 : chars * 0.085 + 0.55;
      const span = Math.max(0.35, Math.min(gap - 0.12, Math.max(0.9, paced)));
      let acc = start;
      out = tokens.map((t) => {
        const dur = (weightOf(t) / totalWeight) * span;
        const w = { text: t, start: acc, end: acc + dur };
        acc += dur;
        return w;
      });
    }

    try {
      if (hasOverride) {
        Object.defineProperty(line, '__wordTimingsOverride', { value: out, writable: true, configurable: true, enumerable: false });
        Object.defineProperty(line, '__wordTimingsOverrideText', { value: replacement, writable: true, configurable: true, enumerable: false });
        Object.defineProperty(line, '__wordTimingsOverrideEnd', { value: line.endTime, writable: true, configurable: true, enumerable: false });
      } else {
        Object.defineProperty(line, '__wordTimings', { value: out, writable: true, configurable: true, enumerable: false });
        Object.defineProperty(line, '__wordTimingsEnd', { value: line.endTime, writable: true, configurable: true, enumerable: false });
      }
    } catch (_err) {
      // frozen object - just skip caching
    }
    return out;
  }

  function getWordFill(word, time) {
    if (!word) return 0;
    const t = Number(time) || 0;
    if (t <= word.start) return 0;
    if (t >= word.end) return 1;
    return (t - word.start) / Math.max(0.001, word.end - word.start);
  }

  /* ---------- Translation / romanization ---------- */

  const TRANSLATION_KEY = 'aura_lyrics_translations_v4';
  const MAX_TRANSLATION_ENTRIES = 120;
  let translationMap = null;
  const translationInflight = new Map();
  const CYRILLIC_RE = /[\u0400-\u04ff]/;

  function hasNonLatinScript(line) {
    const s = String(line || '');
    if (!s) return false;
    try {
      return /\p{L}/u.test(s.replace(/\p{Script=Latin}/gu, ''));
    } catch (_err) {
      return /[^\u0000-\u024F\u1E00-\u1EFF\s\d]/.test(s);
    }
  }

  function hasNonCyrillicLetters(line) {
    const s = String(line || '');
    if (!s) return false;
    try {
      return /\p{L}/u.test(s.replace(/\p{Script=Cyrillic}/gu, ''));
    } catch (_err) {
      return /[a-zA-Z]/.test(s) || /[^\u0000-\u04FF\s\d]/.test(s);
    }
  }

  function isOnlyCyrillicScript(line) {
    const s = String(line || '');
    return CYRILLIC_RE.test(s) && !hasNonCyrillicLetters(s);
  }

  function hashLyricLines(list) {
    let h = 2166136261;
    for (let i = 0; i < list.length; i += 1) {
      const s = list[i] || '';
      for (let j = 0; j < s.length; j += 1) {
        h ^= s.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
      h ^= 10;
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function lineDiffersFromTargetScript(line, targetBase, lineLang = '') {
    const s = String(line || '');
    if (!s.trim()) return false;
    const llBase = String(lineLang || '').toLowerCase().split('-')[0];
    if (llBase && llBase !== targetBase) return true;
    if (targetBase === 'en') return hasNonLatinScript(s);
    if (targetBase === 'ru') return hasNonCyrillicLetters(s);
    return true;
  }

  function sendTranslateMessage(lines, target, options = {}) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.sendMessage) {
          resolve({ ok: false });
          return;
        }
        chrome.runtime.sendMessage({
          type: 'AURA_TRANSLATE_LYRICS',
          lines,
          target,
          needTranslate: options.needTranslate !== false,
          needRomanize: options.needRomanize !== false
        }, (res) => {
          if (chrome.runtime.lastError || !res) {
            resolve({ ok: false });
            return;
          }
          resolve(res);
        });
      } catch (_err) {
        resolve({ ok: false });
      }
    });
  }

  /**
   * Translates and/or romanizes the given lyric texts. Resolves to
   * { ok, lang, translations: string[], romanized: string[], hasTranslations, hasRomanized }
   * aligned with `texts`, merging partial cached entries cleanly.
   */
  async function translateLines(trackKey, texts, target = ((window.__AuraI18n && window.__AuraI18n.getLang()) || 'en'), options = {}) {
    const list = Array.isArray(texts) ? texts.map((t) => String(t || '')) : [];
    if (!trackKey || list.every((t) => !t.trim())) return { ok: false };
    const needTranslate = options.needTranslate !== false;
    const needRomanize = options.needRomanize !== false;
    if (!needTranslate && !needRomanize) return { ok: false };

    if (!translationMap) translationMap = await loadStorage(TRANSLATION_KEY);
    const cacheKey = `${trackKey}|${target}|${hashLyricLines(list)}`;
    const cached = translationMap[cacheKey];
    const cachedHasTr = Boolean(
      cached && cached.hasTranslations !== false && Array.isArray(cached.translations) && cached.translations.length === list.length
    );
    const cachedHasRm = Boolean(
      cached && cached.hasRomanized !== false && Array.isArray(cached.romanized) && cached.romanized.length === list.length
    );
    const fetchTr = needTranslate && !cachedHasTr;
    const fetchRm = needRomanize && !cachedHasRm;

    if (!fetchTr && !fetchRm) {
      return {
        ok: true,
        lang: cached.lang || '',
        translations: cached.translations,
        romanized: cached.romanized || [],
        hasTranslations: cachedHasTr,
        hasRomanized: cachedHasRm
      };
    }

    const inflightKey = `${cacheKey}|${fetchTr ? 1 : 0}|${fetchRm ? 1 : 0}`;
    if (translationInflight.has(inflightKey)) return translationInflight.get(inflightKey);

    const promise = (async () => {
      try {
        const res = await sendTranslateMessage(list, target, { needTranslate: fetchTr, needRomanize: fetchRm });
        if (!res || !res.ok) return { ok: false };

        const latestCached = translationMap[cacheKey] || {};
        const latestHasTr = Boolean(
          latestCached.hasTranslations !== false && Array.isArray(latestCached.translations) && latestCached.translations.length === list.length
        );
        const latestHasRm = Boolean(
          latestCached.hasRomanized !== false && Array.isArray(latestCached.romanized) && latestCached.romanized.length === list.length
        );

        const lang = String(res.lang || latestCached.lang || '').toLowerCase();
        const targetBase = String(target || 'en').toLowerCase().split('-')[0];
        const sameLang = Boolean(lang && lang.split('-')[0] === targetBase);
        const rawTranslations = Array.isArray(res.translations) ? res.translations : [];
        const rawRomanized = Array.isArray(res.romanized) ? res.romanized : [];
        const lineLangs = Array.isArray(res.lineLangs) ? res.lineLangs : [];

        let mergedTranslations = latestHasTr ? latestCached.translations.slice() : new Array(list.length).fill('');
        let mergedHasTr = latestHasTr;
        if (fetchTr) {
          const newTranslations = sameLang
            ? rawTranslations.map((t, i) => (t && lineDiffersFromTargetScript(list[i], targetBase, lineLangs[i]) ? t : ''))
            : rawTranslations;
          mergedTranslations = list.map((_, i) => newTranslations[i] || mergedTranslations[i] || '');
          mergedHasTr = Boolean(res.hasTranslations !== false && (mergedTranslations.some(Boolean) || sameLang));
        }

        let mergedRomanized = latestHasRm ? latestCached.romanized.slice() : new Array(list.length).fill('');
        let mergedHasRm = latestHasRm;
        if (fetchRm || res.hasRomanized) {
          const newRomanized = rawRomanized.map((r, i) => {
            if (!r) return '';
            const origLine = list[i] || '';
            if (hasNonLatinScript(origLine)) {
              // Avoid romanizing pure Cyrillic lines when the user's UI language is already Russian
              if (targetBase === 'ru' && isOnlyCyrillicScript(origLine)) return '';
              return r;
            }
            return '';
          });
          mergedRomanized = list.map((_, i) => newRomanized[i] || mergedRomanized[i] || '');
          if (fetchRm) {
            mergedHasRm = Boolean(res.hasRomanized !== false);
          } else if (res.hasRomanized) {
            mergedHasRm = true;
          }
        }

        const hasUsefulData = mergedTranslations.some(Boolean) || mergedRomanized.some(Boolean) || sameLang;
        if (hasUsefulData && (mergedHasTr || mergedHasRm)) {
          const entry = {
            lang,
            translations: mergedTranslations,
            romanized: mergedRomanized,
            hasTranslations: mergedHasTr,
            hasRomanized: mergedHasRm,
            updatedAt: Date.now()
          };
          translationMap[cacheKey] = entry;
          pruneMap(translationMap, MAX_TRANSLATION_ENTRIES, 'updatedAt');
          saveStorage(TRANSLATION_KEY, translationMap);
        }
        return {
          ok: true,
          lang,
          translations: mergedTranslations,
          romanized: mergedRomanized,
          hasTranslations: mergedHasTr,
          hasRomanized: mergedHasRm
        };
      } finally {
        translationInflight.delete(inflightKey);
      }
    })();
    translationInflight.set(inflightKey, promise);
    return promise;
  }

  /* ---------- Primary-language romanization formatting (EN Latin / RU Cyrillic) ---------- */

  const JA_RU_RULES = [
    ['shya', 'ся'], ['shyu', 'сю'], ['shyo', 'сё'],
    ['chya', 'тя'], ['chyu', 'тю'], ['chyo', 'тё'],
    ['sha', 'ся'], ['shu', 'сю'], ['sho', 'сё'], ['shi', 'си'],
    ['cha', 'тя'], ['chu', 'тю'], ['cho', 'тё'], ['chi', 'ти'],
    ['tsu', 'цу'], ['dzu', 'дзу'],
    ['jya', 'дзя'], ['jyu', 'дзю'], ['jyo', 'дзё'],
    ['ja', 'дзя'], ['ju', 'дзю'], ['jo', 'дзё'], ['ji', 'дзи'],
    ['kya', 'кя'], ['kyu', 'кю'], ['kyo', 'кё'],
    ['gya', 'гя'], ['gyu', 'гю'], ['gyo', 'гё'],
    ['nya', 'ня'], ['nyu', 'ню'], ['nyo', 'нё'],
    ['hya', 'хя'], ['hyu', 'хю'], ['hyo', 'хё'],
    ['bya', 'бя'], ['byu', 'бю'], ['byo', 'бё'],
    ['pya', 'пя'], ['pyu', 'пю'], ['pyo', 'пё'],
    ['mya', 'мя'], ['myu', 'мю'], ['myo', 'мё'],
    ['rya', 'ря'], ['ryu', 'рю'], ['ryo', 'рё'],
    ['fu', 'фу'], ['wo', 'о'], ['wa', 'ва'],
    ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'], ['ye', 'е'],
    ['ou', 'о'], ['uu', 'у'], ['aa', 'а'], ['ii', 'и'], ['ee', 'э'],
    ['ei', 'эй'], ['ai', 'ай'], ['oi', 'ой'], ['ui', 'уй'],
    ['sh', 'с'], ['ch', 'т'], ['ts', 'ц'], ['dz', 'дз'],
    ['a', 'а'], ['i', 'и'], ['u', 'у'], ['e', 'э'], ['o', 'о'],
    ['k', 'к'], ['s', 'с'], ['t', 'т'], ['n', 'н'], ['h', 'х'],
    ['m', 'м'], ['y', 'й'], ['r', 'р'], ['w', 'в'], ['g', 'г'],
    ['z', 'дз'], ['d', 'д'], ['b', 'б'], ['p', 'п'], ['f', 'ф'],
    ['j', 'дз'], ['l', 'л'], ['v', 'в'], ['c', 'к'], ['q', 'к'], ['x', 'кс']
  ];

  const KO_RU_RULES = [
    ['yeo', 'ё'], ['yae', 'йэ'], ['wae', 'вэ'], ['woe', 'ве'],
    ['eo', 'о'], ['eu', 'ы'], ['ae', 'э'], ['oe', 'ве'], ['ui', 'ый'],
    ['wa', 'ва'], ['wo', 'во'], ['wi', 'ви'],
    ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'], ['ye', 'е'],
    ['ch', 'чх'], ['sh', 'щ'], ['ng', 'н'], ['kh', 'кх'], ['th', 'тх'], ['ph', 'пх'],
    ['kk', 'кк'], ['tt', 'тт'], ['pp', 'пп'], ['ss', 'сс'], ['jj', 'чч'],
    ['a', 'а'], ['e', 'е'], ['i', 'и'], ['o', 'о'], ['u', 'у'],
    ['g', 'г'], ['k', 'к'], ['n', 'н'], ['d', 'д'], ['t', 'т'],
    ['r', 'р'], ['l', 'л'], ['m', 'м'], ['b', 'б'], ['p', 'п'],
    ['s', 'с'], ['j', 'дж'], ['h', 'х'], ['w', 'в'], ['y', 'й'],
    ['f', 'ф'], ['v', 'в'], ['z', 'з'], ['c', 'к'], ['q', 'к'], ['x', 'кс']
  ];

  const ZH_RU_RULES = [
    ['iang', 'ян'], ['iong', 'юн'], ['uang', 'уан'], ['ueng', 'уэн'],
    ['ian', 'янь'], ['iao', 'яо'], ['ing', 'ин'], ['ong', 'ун'],
    ['ang', 'ан'], ['eng', 'эн'], ['uan', 'уань'], ['uai', 'уай'], ['uen', 'унь'],
    ['zh', 'чж'], ['ch', 'ч'], ['sh', 'ш'], ['ng', 'н'],
    ['ia', 'я'], ['ie', 'е'], ['iu', 'ю'], ['in', 'инь'],
    ['ua', 'уа'], ['uo', 'о'], ['ui', 'уй'], ['un', 'унь'],
    ['ai', 'ай'], ['ei', 'эй'], ['ao', 'ао'], ['ou', 'оу'],
    ['an', 'ань'], ['en', 'энь'], ['er', 'эр'],
    ['ya', 'я'], ['ye', 'е'], ['yo', 'ё'], ['yu', 'ю'], ['yi', 'и'], ['wu', 'у'], ['wa', 'ва'], ['wo', 'во'],
    ['ü', 'юй'], ['a', 'а'], ['e', 'э'], ['i', 'и'], ['o', 'о'], ['u', 'у'],
    ['b', 'б'], ['p', 'п'], ['m', 'м'], ['f', 'ф'], ['d', 'д'], ['t', 'т'],
    ['n', 'н'], ['l', 'л'], ['g', 'г'], ['k', 'к'], ['h', 'х'], ['j', 'цз'],
    ['q', 'ц'], ['x', 'с'], ['z', 'цз'], ['c', 'ц'], ['s', 'с'], ['r', 'ж'],
    ['w', 'в'], ['y', 'й'], ['v', 'в']
  ];

  const GENERAL_RU_RULES = [
    ['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['ch', 'ч'], ['sh', 'ш'],
    ['kh', 'х'], ['ts', 'ц'], ['th', 'т'], ['ph', 'ф'], ['ng', 'нг'],
    ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'], ['ye', 'е'],
    ['ae', 'э'], ['oe', 'ё'], ['ue', 'ю'], ['ai', 'ай'], ['ei', 'эй'], ['oi', 'ой'], ['au', 'ау'], ['ou', 'оу'],
    ['a', 'а'], ['b', 'б'], ['c', 'к'], ['d', 'д'], ['e', 'е'], ['f', 'ф'],
    ['g', 'г'], ['h', 'х'], ['i', 'и'], ['j', 'дж'], ['k', 'к'], ['l', 'л'],
    ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'к'], ['r', 'р'],
    ['s', 'с'], ['t', 'т'], ['u', 'у'], ['v', 'в'], ['w', 'в'], ['x', 'кс'],
    ['y', 'й'], ['z', 'з']
  ];

  function normalizeLatinDiacritics(str, keepUmlautU = false) {
    let s = String(str || '');
    if (keepUmlautU) {
      s = s.replace(/[ǖǘǚǜü]/g, 'ü').replace(/[ǕǗǙǛÜ]/g, 'Ü');
    }
    if (!keepUmlautU) {
      return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return s
      .replace(/ü/g, '\uE001')
      .replace(/Ü/g, '\uE002')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\uE001/g, 'ü')
      .replace(/\uE002/g, 'Ü');
  }

  function applyCasePattern(srcSlice, mapped) {
    if (!mapped) return '';
    const letters = srcSlice.replace(/[^a-zA-ZüÜ]/g, '');
    if (!letters) return mapped;
    if (letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
      return mapped.toUpperCase();
    }
    if (letters[0] === letters[0].toUpperCase() && letters[0] !== letters[0].toLowerCase()) {
      return mapped[0].toUpperCase() + mapped.slice(1);
    }
    return mapped;
  }

  function transliterateWordToCyrillic(word, rules) {
    const lower = word.toLowerCase();
    const isAllUpper = word.length > 1 && word === word.toUpperCase() && word !== lower;
    let out = '';
    let i = 0;
    while (i < lower.length) {
      let matched = false;
      for (let r = 0; r < rules.length; r += 1) {
        const [pat, rep] = rules[r];
        if (lower.startsWith(pat, i)) {
          const srcSlice = word.slice(i, i + pat.length);
          out += isAllUpper ? rep.toUpperCase() : applyCasePattern(srcSlice, rep);
          i += pat.length;
          matched = true;
          break;
        }
      }
      if (!matched) {
        out += word[i];
        i += 1;
      }
    }
    return out;
  }

  function transliterateLatinToCyrillic(text, sourceLang = '') {
    const src = String(text || '');
    if (!src.trim()) return '';
    const langBase = String(sourceLang || '').toLowerCase().split('-')[0];
    const isZh = langBase === 'zh';
    const cleaned = normalizeLatinDiacritics(src, isZh);
    const rules = langBase === 'ja'
      ? JA_RU_RULES
      : (langBase === 'ko' ? KO_RU_RULES : (isZh ? ZH_RU_RULES : GENERAL_RU_RULES));
    return cleaned.replace(/[a-zA-ZüÜ]+/g, (word) => transliterateWordToCyrillic(word, rules));
  }

  function formatRomanization(romanText, sourceLang = '', targetLang = ((window.__AuraI18n && window.__AuraI18n.getLang()) || 'en')) {
    const raw = String(romanText || '').trim();
    if (!raw) return '';
    const targetBase = String(targetLang || 'en').toLowerCase().split('-')[0];
    if (targetBase === 'ru') {
      if (CYRILLIC_RE.test(raw) && !/[a-zA-Z]/.test(raw)) return raw;
      return transliterateLatinToCyrillic(raw, sourceLang);
    }
    return raw;
  }

  function clearCaches() {
    cacheMap = {};
    translationMap = {};
    saveStorage(CACHE_KEY, {});
    saveStorage(TRANSLATION_KEY, {});
  }

  try {
    if (chrome && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes) return;
        if (changes[OFFSETS_KEY]) {
          const val = changes[OFFSETS_KEY].newValue;
          offsetsMap = (val && typeof val === 'object') ? val : {};
        }
        if (changes[MANUAL_KEY]) {
          const val = changes[MANUAL_KEY].newValue;
          manualMap = (val && typeof val === 'object') ? val : {};
        }
      });
    }
  } catch (_err) {
    // ignore storage listener errors
  }

  window.__AuraLyrics = {
    loadCache,
    getWordTimings,
    getWordFill,
    translateLines,
    formatRomanization,
    clearCaches,
    parseLRC,
    cleanTrackQuery,
    getOffset,
    setOffset,
    resetOffset,
    getManualLyrics,
    hasManualLyrics,
    setManualLyrics,
    clearManualLyrics,
    searchLyricsManual,
    resolveManualCandidate,
    fetchLyrics,
    getActiveIndex,
    findNativeLyricsTab,
    isNativeLyricsTabEnabled,
    isNativeLyricsTabSelected,
    readRawLyricsDOM,
    extractLyricsFromDOM
  };
})();
