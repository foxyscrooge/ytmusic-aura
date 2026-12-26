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

  function sendRuntimeMessage(payload) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.sendMessage) {
          resolve({ ok: false, networkError: true });
          return;
        }
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError || !res) {
            resolve({ ok: false, networkError: true });
            return;
          }
          resolve(res);
        });
      } catch (_err) {
        resolve({ ok: false, networkError: true });
      }
    });
  }

  function sendFetchMessage(payload) {
    return sendRuntimeMessage({ type: 'AURA_FETCH_LYRICS', ...payload });
  }

  function searchLyricsManual(query) {
    return sendRuntimeMessage({ type: 'AURA_SEARCH_LYRICS', query: String(query || '').trim() });
  }

  function resolveManualCandidate(candidate) {
    return sendRuntimeMessage({ type: 'AURA_RESOLVE_LYRIC_CANDIDATE', candidate });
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

  /**
   * Returns [{ text, start, end }] for the line (cached on the line object).
   * Uses exact enhanced-LRC word times when available, otherwise estimates
   * a natural singing pace distributed by token length.
   */
  function getWordTimings(line) {
    if (!line || line.isInterlude || !line.text) return [];
    if (Array.isArray(line.__wordTimings) && line.__wordTimingsEnd === line.endTime) {
      return line.__wordTimings;
    }
    const start = Number(line.time) || 0;
    const rawEnd = Number.isFinite(line.endTime) ? line.endTime : start + 8;
    const gap = Math.max(0.4, Math.min(14, rawEnd - start));
    let out = [];

    if (Array.isArray(line.words) && line.words.length) {
      const lastEnd = Number.isFinite(line.wordsEnd) ? line.wordsEnd : null;
      out = line.words.map((w, i) => {
        const next = line.words[i + 1];
        let end = next ? next.time : (lastEnd !== null ? lastEnd : Math.min(rawEnd, w.time + Math.max(0.35, (w.text.trim().length) * 0.12)));
        if (!(end > w.time)) end = w.time + 0.25;
        return { text: w.text, start: w.time, end };
      });
      // Make sure words separated by spaces render with a gap
      for (let i = 0; i < out.length - 1; i += 1) {
        if (!/\s$/.test(out[i].text) && !CJK_RE.test(out[i].text)) out[i].text += ' ';
      }
    } else {
      const tokens = tokenizeLine(line.text);
      const totalWeight = tokens.reduce((s, t) => s + weightOf(t), 0) || 1;
      const chars = line.text.replace(/\s+/g, '').length;
      const paced = CJK_RE.test(line.text) ? chars * 0.26 + 0.4 : chars * 0.085 + 0.55;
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
      Object.defineProperty(line, '__wordTimings', { value: out, writable: true, configurable: true, enumerable: false });
      Object.defineProperty(line, '__wordTimingsEnd', { value: line.endTime, writable: true, configurable: true, enumerable: false });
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

  const TRANSLATION_KEY = 'aura_lyrics_translations_v2';
  const MAX_TRANSLATION_ENTRIES = 120;
  let translationMap = null;
  const translationInflight = new Map();
  const ROMANIZE_LANGS = /^(ja|ko|zh|zh-cn|zh-tw|zh-hk|th|el|hi|ar|he|fa|ru|uk|be|bg|sr|ka|hy)$/i;
  const NON_LATIN_SCRIPT_RE = /[\u0400-\u04ff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0600-\u06ff\u0590-\u05ff\u0370-\u03ff\u0e00-\u0e7f\u0900-\u097f]/;
  const CYRILLIC_RE = /[\u0400-\u04ff]/;

  function lineDiffersFromTargetScript(line, targetBase) {
    const s = String(line || '');
    if (!s.trim()) return false;
    if (targetBase === 'en') return NON_LATIN_SCRIPT_RE.test(s);
    if (targetBase === 'ru') return /[a-zA-Z]/.test(s) && !CYRILLIC_RE.test(s) || /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0600-\u06ff]/.test(s);
    return true;
  }

  function sendTranslateMessage(lines, target) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.sendMessage) {
          resolve({ ok: false });
          return;
        }
        chrome.runtime.sendMessage({ type: 'AURA_TRANSLATE_LYRICS', lines, target }, (res) => {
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
   * Translates the given lyric texts. Resolves to
   * { ok, lang, translations: string[], romanized: string[] } aligned with `texts`.
   * Preserves translations on mixed-language tracks even if the dominant language matches `target`.
   */
  async function translateLines(trackKey, texts, target = ((window.__AuraI18n && window.__AuraI18n.getLang()) || 'en')) {
    const list = Array.isArray(texts) ? texts.map((t) => String(t || '')) : [];
    if (!trackKey || list.every((t) => !t.trim())) return { ok: false };
    if (!translationMap) translationMap = await loadStorage(TRANSLATION_KEY);
    const cacheKey = `${trackKey}|${target}`;
    const cached = translationMap[cacheKey];
    if (cached && Array.isArray(cached.translations) && cached.translations.length === list.length) {
      return { ok: true, lang: cached.lang || '', translations: cached.translations, romanized: cached.romanized || [] };
    }
    if (translationInflight.has(cacheKey)) return translationInflight.get(cacheKey);

    const promise = (async () => {
      try {
        const res = await sendTranslateMessage(list, target);
        if (!res || !res.ok) return { ok: false };
        const lang = String(res.lang || '').toLowerCase();
        const targetBase = String(target || 'en').toLowerCase().split('-')[0];
        const sameLang = Boolean(lang && lang.split('-')[0] === targetBase);
        const rawTranslations = Array.isArray(res.translations) ? res.translations : [];
        const rawRomanized = Array.isArray(res.romanized) ? res.romanized : [];

        const translations = sameLang
          ? rawTranslations.map((t, i) => (t && lineDiffersFromTargetScript(list[i], targetBase) ? t : ''))
          : rawTranslations;
        const romanized = rawRomanized.map((r, i) => {
          if (!r) return '';
          if (NON_LATIN_SCRIPT_RE.test(list[i] || '')) {
            // Avoid romanizing Cyrillic when the user's UI language is already Russian
            if (targetBase === 'ru' && CYRILLIC_RE.test(list[i] || '')) return '';
            return r;
          }
          return !sameLang && ROMANIZE_LANGS.test(lang) ? r : '';
        });

        const entry = { lang, translations, romanized, updatedAt: Date.now() };
        translationMap[cacheKey] = entry;
        pruneMap(translationMap, MAX_TRANSLATION_ENTRIES, 'updatedAt');
        saveStorage(TRANSLATION_KEY, translationMap);
        return { ok: true, lang, translations, romanized };
      } finally {
        translationInflight.delete(cacheKey);
      }
    })();
    translationInflight.set(cacheKey, promise);
    return promise;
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
