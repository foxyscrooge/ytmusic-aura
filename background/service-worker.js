'use strict';

const LRCLIB_BASE = 'https://lrclib.net/api';
const LASTWAVE_BASE = 'https://clashgram.org';
const KARALYR_BASE = 'https://karalyr.com/api';
const NETEASE_BASE = 'https://music.163.com/api';
const LYRICSOVH_BASE = 'https://api.lyrics.ovh';
const CLIENT_ID = 'YT-Music-Aura/0.15';
const FETCH_TIMEOUT_MS = 6500;

async function fetchWithTimeout(url, options = {}) {
  const ms = Number.isFinite(options.timeoutMs) ? options.timeoutMs : FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.headers || {})
      },
      body: options.body
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options = {}) {
  try {
    const res = await fetchWithTimeout(url, options);
    if (!res) return { ok: false, status: 0, data: null, networkError: true };
    if (res.status === 404) return { ok: false, status: 404, data: null, networkError: false };
    if (!res.ok) {
      const isTransient = res.status >= 500 || res.status === 429 || res.status === 408;
      return { ok: false, status: res.status, data: null, networkError: isTransient };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data, networkError: false };
  } catch (_err) {
    return { ok: false, status: 0, data: null, networkError: true };
  }
}

/* ---------- LRC / text normalization helpers ---------- */

const LRC_LINE_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_WORD_TAG_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const LRC_META_LINE_RE = /^\[(ar|ti|al|by|offset|length|re|ve):.*\]$/i;

function hasLrcTimestamps(text) {
  if (!text || typeof text !== 'string') return false;
  return /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(text);
}

function lrcToPlain(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return '';
  const lines = lrcText.split(/\r?\n/);
  const out = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (LRC_META_LINE_RE.test(trimmed)) continue;
    const cleaned = trimmed
      .replace(LRC_LINE_TAG_RE, '')
      .replace(LRC_WORD_TAG_RE, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (cleaned) out.push(cleaned);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function msToLrcTime(ms) {
  const totalSec = Math.max(0, (Number(ms) || 0) / 1000);
  const mm = Math.floor(totalSec / 60);
  const ss = Math.floor(totalSec % 60);
  const cs = Math.floor((totalSec - Math.floor(totalSec)) * 100);
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function lastwaveLinesToLyrics(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return { syncedLyrics: '', plainLyrics: '' };
  const lrcRows = [];
  const plainRows = [];
  for (const line of lines) {
    if (!line) continue;
    const text = String(line.text || '').trim();
    if (!text) continue;
    plainRows.push(text);
    const startMs = Number(line.start);
    if (!Number.isFinite(startMs)) continue;
    const lineTag = `[${msToLrcTime(startMs)}]`;
    if (Array.isArray(line.words) && line.words.length > 0) {
      const wordChunks = [];
      for (const w of line.words) {
        if (!w || typeof w.text !== 'string') continue;
        const wStart = Number(w.start);
        if (Number.isFinite(wStart)) {
          wordChunks.push(`<${msToLrcTime(wStart)}>${w.text}`);
        } else {
          wordChunks.push(w.text);
        }
      }
      if (wordChunks.length > 0) {
        lrcRows.push(`${lineTag}${wordChunks.join('')}`);
        continue;
      }
    }
    lrcRows.push(`${lineTag}${text}`);
  }
  return {
    syncedLyrics: lrcRows.join('\n').trim(),
    plainLyrics: plainRows.join('\n').trim()
  };
}

function cleanLyricsOvhText(raw) {
  let txt = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!txt) return '';
  // lyrics.ovh occasionally prepends a French header line: "Paroles de la chanson ... par ..."
  txt = txt.replace(/^Paroles de la chanson[^\n]*\n+/i, '').trim();
  return txt;
}

function tokenizeNormalized(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function computeTextOverlapScore(queryTitle, queryArtist, candTitle, candArtist) {
  const qTitleTokens = tokenizeNormalized(queryTitle);
  const qArtistTokens = tokenizeNormalized(queryArtist);
  const cTitleTokens = new Set(tokenizeNormalized(candTitle));
  const cArtistTokens = new Set(tokenizeNormalized(candArtist));
  const cAllTokens = new Set([...cTitleTokens, ...cArtistTokens]);

  let score = 0;
  if (qTitleTokens.length > 0) {
    let hits = 0;
    for (const t of qTitleTokens) {
      if (cTitleTokens.has(t)) hits += 1;
      else if (cAllTokens.has(t)) hits += 0.5;
    }
    score += Math.round((hits / qTitleTokens.length) * 50);
  }
  if (qArtistTokens.length > 0) {
    let hits = 0;
    for (const t of qArtistTokens) {
      if (cArtistTokens.has(t)) hits += 1;
      else if (cAllTokens.has(t)) hits += 0.4;
    }
    score += Math.round((hits / qArtistTokens.length) * 35);
  }
  return score;
}

function pickBestCandidate(list, duration, options = {}) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const ignoreDuration = Boolean(options.ignoreDuration);
  const preferDur = Number.isFinite(options.preferDuration) && options.preferDuration > 0 ? options.preferDuration : 0;
  const targetDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? duration : preferDur;
  const hasDur = targetDur > 0;
  const softDur = ignoreDuration && preferDur > 0;
  const wantTitle = String(options.title || '');
  const wantArtist = String(options.artist || '');

  const scored = list
    .filter((item) => item && !item.instrumental && (item.syncedLyrics || item.plainLyrics))
    .map((item) => {
      const hasSynced = Boolean(item.syncedLyrics && item.syncedLyrics.trim());
      const itemDur = Number(item.duration);
      const durDiff = hasDur && Number.isFinite(itemDur) && itemDur > 0
        ? Math.abs(itemDur - targetDur)
        : 9999;
      let score = options.plainOnly ? 20 : (hasSynced ? 100 : 10);
      if (hasDur && Number.isFinite(itemDur) && itemDur > 0) {
        if (softDur) {
          if (durDiff <= 3) score += 45;
          else if (durDiff <= 10) score += 32;
          else if (durDiff <= 20) score += 12;
        } else {
          if (durDiff <= 3) score += 60;
          else if (durDiff <= 8) score += 45;
          else if (durDiff <= 15) score += 25;
          else if (durDiff <= 30) score += 5;
          else score -= 30;
        }
      }
      if (wantTitle || wantArtist) {
        score += computeTextOverlapScore(
          wantTitle,
          wantArtist,
          item.trackName || item.name || item.title || '',
          item.artistName || item.artist || ''
        );
      }
      return { item, score, durDiff, hasSynced };
    });

  if (scored.length === 0) return null;
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.durDiff - b.durDiff;
  });
  return scored[0].item;
}

/* ---------- Provider 1: LRCLIB ---------- */

async function queryLrclib({ title, artist, album, duration, preferDuration = 0, ignoreDuration = false, plainOnly = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
  const softDur = Number.isFinite(preferDuration) && preferDuration > 0 ? Math.round(preferDuration) : 0;

  if (!cleanTitle) return { ok: false, networkError: false };

  let hadNetworkError = false;
  let plainFallback = null;

  if (cleanArtist) {
    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist
    });
    if (cleanAlbum && !ignoreDuration) params.set('album_name', cleanAlbum);
    if (roundedDur > 0) params.set('duration', String(roundedDur));

    const exactRes = await fetchJson(`${LRCLIB_BASE}/get?${params.toString()}`);
    if (exactRes.networkError) hadNetworkError = true;
    const exact = exactRes.data;
    if (exact && !exact.instrumental) {
      const exactDur = Number(exact.duration) || 0;
      if (exact.syncedLyrics && exact.syncedLyrics.trim()) {
        return {
          ok: true,
          syncedLyrics: exact.syncedLyrics,
          plainLyrics: exact.plainLyrics || lrcToPlain(exact.syncedLyrics),
          duration: exactDur,
          source: 'lrclib',
          networkError: false
        };
      }
      if (exact.plainLyrics && exact.plainLyrics.trim()) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: exact.plainLyrics.trim(),
          duration: exactDur,
          source: 'lrclib',
          networkError: false
        };
        if (plainOnly) return plainFallback;
      }
    }

    const searchParams = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist
    });
    const searchRes = await fetchJson(`${LRCLIB_BASE}/search?${searchParams.toString()}`);
    if (searchRes.networkError) hadNetworkError = true;
    const best = pickBestCandidate(searchRes.data, roundedDur, {
      ignoreDuration,
      preferDuration: softDur,
      plainOnly,
      title: cleanTitle,
      artist: cleanArtist
    });
    if (best && best.syncedLyrics && best.syncedLyrics.trim()) {
      return {
        ok: true,
        syncedLyrics: best.syncedLyrics,
        plainLyrics: best.plainLyrics || lrcToPlain(best.syncedLyrics),
        duration: Number(best.duration) || 0,
        source: 'lrclib',
        networkError: false
      };
    }
    if (best && best.plainLyrics && !plainFallback) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: best.plainLyrics.trim(),
        duration: Number(best.duration) || 0,
        source: 'lrclib',
        networkError: false
      };
      if (plainOnly) return plainFallback;
    }
  }

  const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  const broadParams = new URLSearchParams({ q });
  const broadRes = await fetchJson(`${LRCLIB_BASE}/search?${broadParams.toString()}`);
  if (broadRes.networkError) hadNetworkError = true;
  const broadBest = pickBestCandidate(broadRes.data, roundedDur, {
    ignoreDuration,
    preferDuration: softDur,
    plainOnly,
    title: cleanTitle,
    artist: cleanArtist
  });
  if (broadBest) {
    if (broadBest.syncedLyrics && broadBest.syncedLyrics.trim()) {
      return {
        ok: true,
        syncedLyrics: broadBest.syncedLyrics,
        plainLyrics: broadBest.plainLyrics || lrcToPlain(broadBest.syncedLyrics),
        duration: Number(broadBest.duration) || 0,
        source: 'lrclib',
        networkError: false
      };
    }
    if (broadBest.plainLyrics && !plainFallback) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: broadBest.plainLyrics.trim(),
        duration: Number(broadBest.duration) || 0,
        source: 'lrclib',
        networkError: false
      };
    }
  }

  if (plainFallback) return plainFallback;
  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 2: Lastwave (clashgram.org) ---------- */

async function queryLastwave({ title, artist, album, duration, preferDuration = 0, videoId, ignoreDuration = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const cleanVid = String(videoId || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
  const rankDur = roundedDur || (Number.isFinite(preferDuration) && preferDuration > 0 ? Math.round(preferDuration) : 0);
  const headers = { 'X-Client-ID': CLIENT_ID };

  let hadNetworkError = false;

  // 1. Direct lookup by YouTube video ID when available (skip in mashup mode)
  if (cleanVid && !ignoreDuration) {
    const vidRes = await fetchJson(`${LASTWAVE_BASE}/v1/lyrics?yt_id=${encodeURIComponent(cleanVid)}`, { headers });
    if (vidRes.networkError) hadNetworkError = true;
    if (vidRes.ok && vidRes.data && Array.isArray(vidRes.data.lines)) {
      const converted = lastwaveLinesToLyrics(vidRes.data.lines);
      if (converted.syncedLyrics || converted.plainLyrics) {
        const vDur = Number(vidRes.data.durationMs) > 0
          ? Math.round(Number(vidRes.data.durationMs) / 1000)
          : (Number(vidRes.data.duration) || 0);
        return {
          ok: true,
          syncedLyrics: converted.syncedLyrics,
          plainLyrics: converted.plainLyrics,
          duration: vDur,
          source: 'lastwave',
          networkError: false
        };
      }
    }
  }

  // 2. LRCLIB-compatible /api/get
  if (cleanTitle && cleanArtist) {
    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist
    });
    if (cleanAlbum && !ignoreDuration) params.set('album_name', cleanAlbum);
    if (roundedDur > 0) params.set('duration', String(roundedDur));

    const getRes = await fetchJson(`${LASTWAVE_BASE}/api/get?${params.toString()}`, { headers });
    if (getRes.networkError) hadNetworkError = true;
    const d = getRes.data;
    if (getRes.ok && d && !d.instrumental && (d.syncedLyrics || d.plainLyrics)) {
      return {
        ok: true,
        syncedLyrics: String(d.syncedLyrics || '').trim(),
        plainLyrics: String(d.plainLyrics || lrcToPlain(d.syncedLyrics || '')).trim(),
        duration: Number(d.duration) || 0,
        source: 'lastwave',
        networkError: false
      };
    }
  }

  // 3. Fallback /v1/search -> /api/get for best match
  const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  if (q) {
    const searchRes = await fetchJson(
      `${LASTWAVE_BASE}/v1/search?q=${encodeURIComponent(q)}&limit=6`,
      { headers }
    );
    if (searchRes.networkError) hadNetworkError = true;
    const items = Array.isArray(searchRes.data && searchRes.data.results) ? searchRes.data.results : [];
    if (items.length > 0) {
      const scored = items.map((it) => {
        const durSec = Number(it.durationMs) > 0 ? Number(it.durationMs) / 1000 : 0;
        let score = it.syncType === 'word' ? 110 : (it.syncType === 'line' ? 100 : 20);
        score += computeTextOverlapScore(cleanTitle, cleanArtist, it.title, it.artist);
        if (rankDur > 0 && durSec > 0) {
          const diff = Math.abs(durSec - rankDur);
          if (diff <= 4) score += 50;
          else if (diff <= 10) score += 30;
          else if (!ignoreDuration && diff > 30) score -= 25;
        }
        return { it, score, durSec };
      });
      scored.sort((a, b) => b.score - a.score);
      const top = scored[0] && scored[0].it;
      if (top && top.title && top.artist) {
        const p = new URLSearchParams({
          track_name: top.title,
          artist_name: top.artist
        });
        if (scored[0].durSec > 0) p.set('duration', String(Math.round(scored[0].durSec)));
        const fetchTop = await fetchJson(`${LASTWAVE_BASE}/api/get?${p.toString()}`, { headers });
        if (fetchTop.networkError) hadNetworkError = true;
        const td = fetchTop.data;
        if (fetchTop.ok && td && !td.instrumental && (td.syncedLyrics || td.plainLyrics)) {
          return {
            ok: true,
            syncedLyrics: String(td.syncedLyrics || '').trim(),
            plainLyrics: String(td.plainLyrics || lrcToPlain(td.syncedLyrics || '')).trim(),
            duration: Number(td.duration) || Math.round(scored[0].durSec) || 0,
            source: 'lastwave',
            networkError: false
          };
        }
      }
    }
  }

  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 3: Karalyr (karalyr.com) ---------- */

async function queryKaralyr({ title, artist, album, duration, preferDuration = 0, videoId, ignoreDuration = false, plainOnly = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const cleanVid = String(videoId || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
  const softDur = Number.isFinite(preferDuration) && preferDuration > 0 ? Math.round(preferDuration) : 0;
  const headers = { 'X-Karalyr-Client': CLIENT_ID };

  let hadNetworkError = false;
  let plainFallback = null;

  if ((cleanTitle && cleanArtist) || (cleanVid && !ignoreDuration)) {
    const params = new URLSearchParams();
    if (cleanTitle) params.set('track_name', cleanTitle);
    if (cleanArtist) params.set('artist_name', cleanArtist);
    if (cleanAlbum && !ignoreDuration) params.set('album_name', cleanAlbum);
    if (roundedDur > 0) params.set('duration', String(roundedDur));
    if (cleanVid && !ignoreDuration) params.set('youtube_id', cleanVid);

    const exactRes = await fetchJson(`${KARALYR_BASE}/get?${params.toString()}`, { headers });
    if (exactRes.networkError) hadNetworkError = true;
    const d = exactRes.data;
    if (exactRes.ok && d && !d.instrumental) {
      const dDur = Number(d.duration) || 0;
      if (d.syncedLyrics && d.syncedLyrics.trim()) {
        return {
          ok: true,
          syncedLyrics: d.syncedLyrics.trim(),
          plainLyrics: String(d.plainLyrics || lrcToPlain(d.syncedLyrics)).trim(),
          duration: dDur,
          source: 'karalyr',
          networkError: false
        };
      }
      if (d.plainLyrics && d.plainLyrics.trim()) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: d.plainLyrics.trim(),
          duration: dDur,
          source: 'karalyr',
          networkError: false
        };
        if (plainOnly) return plainFallback;
      }
    }
  }

  const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  if (q) {
    const searchRes = await fetchJson(`${KARALYR_BASE}/search?q=${encodeURIComponent(q)}`, { headers });
    if (searchRes.networkError) hadNetworkError = true;
    const list = Array.isArray(searchRes.data)
      ? searchRes.data
      : (Array.isArray(searchRes.data && searchRes.data.results) ? searchRes.data.results : []);
    const best = pickBestCandidate(list, roundedDur, {
      ignoreDuration,
      preferDuration: softDur,
      plainOnly,
      title: cleanTitle,
      artist: cleanArtist
    });
    if (best) {
      if (best.syncedLyrics && best.syncedLyrics.trim()) {
        return {
          ok: true,
          syncedLyrics: best.syncedLyrics.trim(),
          plainLyrics: String(best.plainLyrics || lrcToPlain(best.syncedLyrics)).trim(),
          duration: Number(best.duration) || 0,
          source: 'karalyr',
          networkError: false
        };
      }
      if (best.plainLyrics && best.plainLyrics.trim() && !plainFallback) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: best.plainLyrics.trim(),
          duration: Number(best.duration) || 0,
          source: 'karalyr',
          networkError: false
        };
      }
    }
  }

  if (plainFallback) return plainFallback;
  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 4: NetEase Cloud Music ---------- */

async function fetchNetEaseLyricById(songId) {
  const res = await fetchJson(
    `${NETEASE_BASE}/song/lyric?id=${encodeURIComponent(String(songId))}&lv=-1&tv=-1`
  );
  if (res.networkError) return { ok: false, networkError: true };
  const d = res.data;
  if (!res.ok || !d || d.nolyric || d.uncollected) return { ok: false, networkError: false };
  const rawLrc = String((d.lrc && d.lrc.lyric) || '').trim();
  if (!rawLrc || rawLrc.length < 12) return { ok: false, networkError: false };
  // Skip NetEase instrumental notices
  if (/纯音乐，请欣赏|此歌曲为没有填词的纯音乐/i.test(rawLrc)) {
    return { ok: false, networkError: false };
  }
  const hasSynced = hasLrcTimestamps(rawLrc);
  const plain = hasSynced ? lrcToPlain(rawLrc) : rawLrc;
  if (!plain || plain.length < 10) return { ok: false, networkError: false };
  return {
    ok: true,
    syncedLyrics: hasSynced ? rawLrc : '',
    plainLyrics: plain,
    source: 'netease',
    networkError: false
  };
}

async function queryNetEase({ title, artist, duration, preferDuration = 0, ignoreDuration = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  if (!q) return { ok: false, networkError: false };

  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
  const rankDur = roundedDur || (Number.isFinite(preferDuration) && preferDuration > 0 ? Math.round(preferDuration) : 0);
  let hadNetworkError = false;

  const searchRes = await fetchJson(
    `${NETEASE_BASE}/search/get/web?s=${encodeURIComponent(q)}&type=1&offset=0&total=true&limit=6`
  );
  if (searchRes.networkError) hadNetworkError = true;
  const songs = Array.isArray(searchRes.data && searchRes.data.result && searchRes.data.result.songs)
    ? searchRes.data.result.songs
    : [];
  if (songs.length === 0) return { ok: false, networkError: hadNetworkError };

  const scored = songs.map((song) => {
    const sArtist = Array.isArray(song.artists) ? song.artists.map((a) => a && a.name).filter(Boolean).join(', ') : '';
    const durSec = Number(song.duration) > 0 ? Number(song.duration) / 1000 : 0;
    let score = computeTextOverlapScore(cleanTitle, cleanArtist, song.name || '', sArtist);
    if (rankDur > 0 && durSec > 0) {
      const diff = Math.abs(durSec - rankDur);
      if (diff <= 4) score += 50;
      else if (diff <= 10) score += 30;
      else if (diff <= 20) score += 10;
      else if (!ignoreDuration && diff > 35) score -= 25;
    }
    return { song, score, durSec };
  });
  scored.sort((a, b) => b.score - a.score);

  // Try top 2 matches
  const tries = scored.slice(0, 2);
  let plainFallback = null;
  for (const { song, durSec } of tries) {
    if (!song || !song.id) continue;
    const lrcRes = await fetchNetEaseLyricById(song.id);
    if (lrcRes.networkError) hadNetworkError = true;
    if (lrcRes.ok) {
      const withDur = { ...lrcRes, duration: Math.round(durSec) || 0 };
      if (withDur.syncedLyrics) return withDur;
      if (!plainFallback) plainFallback = withDur;
    }
  }

  if (plainFallback) return plainFallback;
  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 5: Lyrics.ovh (plain text last resort) ---------- */

async function queryLyricsOvh({ title, artist, timeoutMs }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  if (!cleanTitle) return { ok: false, networkError: false };

  const fetchOpts = Number.isFinite(timeoutMs) ? { timeoutMs } : {};
  let hadNetworkError = false;

  if (cleanArtist) {
    const url = `${LYRICSOVH_BASE}/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
    const res = await fetchJson(url, fetchOpts);
    if (res.networkError) hadNetworkError = true;
    const text = res.ok && res.data && res.data.lyrics ? cleanLyricsOvhText(res.data.lyrics) : '';
    if (text) {
      return { ok: true, syncedLyrics: '', plainLyrics: text, source: 'lyricsovh', networkError: false };
    }
  } else {
    // Use suggest endpoint to infer artist + title when artist is omitted
    const sugRes = await fetchJson(`${LYRICSOVH_BASE}/suggest/${encodeURIComponent(cleanTitle)}`, fetchOpts);
    if (sugRes.networkError) hadNetworkError = true;
    const items = Array.isArray(sugRes.data && sugRes.data.data) ? sugRes.data.data : [];
    const top = items.find((it) => it && it.title && it.artist && it.artist.name);
    if (top) {
      const url = `${LYRICSOVH_BASE}/v1/${encodeURIComponent(top.artist.name)}/${encodeURIComponent(top.title)}`;
      const res = await fetchJson(url, fetchOpts);
      if (res.networkError) hadNetworkError = true;
      const text = res.ok && res.data && res.data.lyrics ? cleanLyricsOvhText(res.data.lyrics) : '';
      if (text) {
        return { ok: true, syncedLyrics: '', plainLyrics: text, source: 'lyricsovh', networkError: false };
      }
    }
  }

  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Full cascade ---------- */

async function runLyricsCascade({ title, artist, album, duration, preferDuration = 0, videoId, ignoreDuration = false, plainOnly = false }) {
  let anyNetworkError = false;
  let plainFallback = null;

  const rememberPlain = (res) => {
    if (!plainFallback && res && res.ok && (res.plainLyrics || res.syncedLyrics)) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: res.plainLyrics || lrcToPlain(res.syncedLyrics || ''),
        duration: Number(res.duration) || 0,
        source: res.source,
        networkError: false
      };
    }
  };

  // 1. LRCLIB
  const lrclib = await queryLrclib({ title, artist, album, duration, preferDuration, ignoreDuration, plainOnly });
  if (lrclib.networkError) anyNetworkError = true;
  if (lrclib.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: lrclib.plainLyrics || lrcToPlain(lrclib.syncedLyrics),
        duration: Number(lrclib.duration) || 0,
        source: 'lrclib',
        networkError: false
      };
    }
    if (lrclib.syncedLyrics) return lrclib;
    rememberPlain(lrclib);
  }

  // 2. Lastwave (clashgram.org)
  const lastwave = await queryLastwave({ title, artist, album, duration, preferDuration, videoId, ignoreDuration });
  if (lastwave.networkError) anyNetworkError = true;
  if (lastwave.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: lastwave.plainLyrics || lrcToPlain(lastwave.syncedLyrics),
        duration: Number(lastwave.duration) || 0,
        source: 'lastwave',
        networkError: false
      };
    }
    if (lastwave.syncedLyrics) return lastwave;
    rememberPlain(lastwave);
  }

  // 3. Karalyr (karalyr.com)
  const karalyr = await queryKaralyr({ title, artist, album, duration, preferDuration, videoId, ignoreDuration, plainOnly });
  if (karalyr.networkError) anyNetworkError = true;
  if (karalyr.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: karalyr.plainLyrics || lrcToPlain(karalyr.syncedLyrics),
        duration: Number(karalyr.duration) || 0,
        source: 'karalyr',
        networkError: false
      };
    }
    if (karalyr.syncedLyrics) return karalyr;
    rememberPlain(karalyr);
  }

  // 4. NetEase (synced LRC)
  const netease = await queryNetEase({ title, artist, duration, preferDuration, ignoreDuration });
  if (netease.networkError) anyNetworkError = true;
  if (netease.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: netease.plainLyrics || lrcToPlain(netease.syncedLyrics),
        duration: Number(netease.duration) || 0,
        source: 'netease',
        networkError: false
      };
    }
    if (netease.syncedLyrics) return netease;
    rememberPlain(netease);
  }

  // If any earlier provider had plain lyrics, return it before hitting Lyrics.ovh
  if (plainFallback) return plainFallback;

  // 5. Lyrics.ovh (plain text last resort before YT Music DOM)
  const ovh = await queryLyricsOvh({ title, artist });
  if (ovh.networkError) anyNetworkError = true;
  if (ovh.ok) return ovh;

  return { ok: false, networkError: anyNetworkError };
}

/* ---------- Mashup & fan-reupload detection + plain-text fallback ---------- */

const MASHUP_INDICATOR_RE = /(mashup|мешап|мэшап|remix|ремикс|bootleg|бутлег|slowed|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer|думер|для\s+думеров|8d\s*audio|bass\s*boost|перезалив|reupload|tiktok\s*version|phonk\s*version|×|\bvs\.?\b|\s[xх]\s|\s\+\s|\s\/\s)/i;
const MASHUP_CHANNEL_RE = /(mashup|мешап|мэшап|doomer|думер|nightcore|slowed|reverb|reupload|edits?\b|mixes?\b)/i;
const TEMPO_SHIFT_RE = /\b(slowed|sped\s*up|speed\s*up|nightcore|daycore)\b/i;
const MASHUP_SEPARATOR_RE = /\s*(?:×|\bvs\.?\b|\s+[xх]\s+|\s+\+\s+|\s+\/\s+|\s+&\s+|\s*,\s*|\s+(?:и|and|und)\s+)\s*/i;
const ARTIST_SPLIT_RE = /\s*(?:,|;|&|×|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b|\bund\b|\s+и\s+|\by\b|\bet\b|\s+[xх]\s+)\s*/i;

function splitArtistList(rawArtist) {
  const src = String(rawArtist || '').trim();
  if (!src) return [];
  const parts = src
    .split(ARTIST_SPLIT_RE)
    .map((p) => p.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim())
    .filter((p) => p.length >= 2);
  const out = [];
  const seen = new Set();
  for (const p of parts) {
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}
const QUERY_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'feat', 'prod', 'edit', 'mix', 'version', 'official', 'audio', 'video', 'music', 'song', 'track', 'full', 'live', 'cover',
  'для', 'про', 'под', 'над', 'без', 'или', 'как', 'что', 'это', 'при', 'его', 'она', 'они', 'все', 'всё', 'версия', 'песня', 'трек', 'клип', 'текст'
]);
const LEADING_ARTICLES = new Set(['the', 'a', 'an', 'la', 'le', 'les', 'el', 'los', 'las', 'de', 'da', 'do']);

function looksLikeMashupOrFanUpload(rawTitle, rawArtist) {
  const t = String(rawTitle || '');
  const a = String(rawArtist || '');
  return MASHUP_INDICATOR_RE.test(t) || MASHUP_CHANNEL_RE.test(a);
}

function stripMashupNoise(raw) {
  let s = String(raw || '');
  // Remove bracketed/parenthesized garbage tags
  s = s.replace(/[\(\[\{][^)\]\}]*(mashup|мешап|мэшап|remix|ремикс|bootleg|slowed|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer|думер|8d|bass\s*boost|official|lyrics?|audio|video|hd|4k|mv|edit|version|версия|перезалив|tiktok|full)[^)\]\}]*[\)\]\}]/gi, ' ');
  // Remove standalone noise phrases
  s = s
    .replace(/\b(mashup|remix|bootleg|slowed(\s*\+?\s*reverb)?|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer(\s*wave)?|8d\s*audio|bass\s*boosted?|reupload|tiktok\s*version|lyric\s*video|lyrics|official\s*(music\s*)?(video|audio))\b/gi, ' ')
    .replace(/(^|[\s\-–—|])(мешап|мэшап|ремикс|бутлег|для\s+думеров|думеров|думерская\s+версия|думер|перезалив|фан[- ]?версия|текст\s+песни|клип|версия)(?=$|[\s\-–—|.,!?])/gi, ' ')
    .replace(/[«»"'""„]/g, ' ')
    .replace(/\s*\|\s*.*$/, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:,+]+|[\s\-–—:,+]+$/g, '')
    .trim();
  return s;
}

function splitByScriptBoundary(segment) {
  // e.g. "Molchat Doma Юморист" -> { head: "Molchat Doma", tail: "Юморист" }
  const words = String(segment || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const isCyr = (w) => /[\u0400-\u04ff]/.test(w);
  const isLat = (w) => /[a-zA-Z]/.test(w);
  for (let i = 1; i < words.length; i += 1) {
    const prev = words[i - 1];
    const curr = words[i];
    if ((isLat(prev) && isCyr(curr)) || (isCyr(prev) && isLat(curr))) {
      return {
        head: words.slice(0, i).join(' '),
        tail: words.slice(i).join(' ')
      };
    }
  }
  return null;
}

function pickLongestRareWord(text) {
  const words = String(text || '')
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  let best = '';
  let bestIdx = -1;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const low = w.toLowerCase();
    if (w.length < 4 || /^\d+$/.test(w) || QUERY_STOPWORDS.has(low)) continue;
    if (w.length > best.length || (w.length === best.length && i > bestIdx)) {
      best = w;
      bestIdx = i;
    }
  }
  return best;
}

function buildSmartQueryVariants(rawInput, options = {}) {
  const max = Number.isFinite(options.max) && options.max > 0 ? options.max : 8;
  const cleaned = stripMashupNoise(rawInput);
  if (!cleaned) return [];

  const variants = [];
  const seenPairs = new Set();
  const seenText = new Set();

  const addVariant = (artist, title) => {
    const a = String(artist || '').replace(/\s{2,}/g, ' ').trim();
    const t = String(title || '').replace(/\s{2,}/g, ' ').trim();
    if (!t || t.length < 2) return;
    const full = a ? `${a} ${t}` : t;
    const pairKey = `${a.toLowerCase()}|${t.toLowerCase()}`;
    const textKey = full.toLowerCase();
    if (seenPairs.has(pairKey)) return;
    // Avoid adding a duplicate plain text query if the exact same combined string is already queued
    if (!a && seenText.has(textKey)) return;
    seenPairs.add(pairKey);
    seenText.add(textKey);
    variants.push({ artist: a, title: t, query: full });
  };

  // Split by mashup separators: ×, " vs ", " x ", " х ", " + ", " / ", " & "
  const parts = cleaned
    .split(MASHUP_SEPARATOR_RE)
    .map((p) => p.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim())
    .filter(Boolean);

  const standaloneTails = [];

  if (parts.length >= 2) {
    const structuredSplitParts = new Set();

    // 1. If any part itself has "Artist - Title", prioritize it and pair title with other short parts
    for (let i = 0; i < parts.length; i += 1) {
      const dashMatch = parts[i].match(/^(.+?)\s+[-–—]\s+(.+)$/);
      if (dashMatch) {
        structuredSplitParts.add(i);
        const dArtist = dashMatch[1].trim();
        const dTitle = dashMatch[2].trim();
        for (let j = 0; j < parts.length; j += 1) {
          if (j === i) continue;
          const otherWords = parts[j].split(/\s+/).filter(Boolean);
          if (otherWords.length <= 3) {
            addVariant(parts[j], dTitle);
          }
        }
        addVariant(dArtist, dTitle);
        standaloneTails.push(dTitle);
      }
    }

    // 2. Script boundary in any part (e.g. "Face" × "Molchat Doma Юморист" -> "Face" + "Юморист")
    for (let i = 0; i < parts.length; i += 1) {
      const scriptSplit = splitByScriptBoundary(parts[i]);
      if (scriptSplit) {
        structuredSplitParts.add(i);
        for (let j = 0; j < parts.length; j += 1) {
          if (j === i) continue;
          const otherWords = parts[j].split(/\s+/).filter(Boolean);
          if (otherWords.length <= 3) {
            addVariant(parts[j], scriptSplit.tail);
          }
        }
        addVariant(scriptSplit.head, scriptSplit.tail);
        standaloneTails.push(scriptSplit.tail);
      }
    }

    // 3. Same-language mashups: pair short artist parts with trailing 1-2 words of longer parts
    for (let i = 0; i < parts.length; i += 1) {
      if (structuredSplitParts.has(i)) continue;
      const pWords = parts[i].split(/\s+/).filter(Boolean);
      if (pWords.length < 3) continue;
      const tail1 = pWords.slice(-1).join(' ');
      const tail2 = pWords.slice(-2).join(' ');
      const tail1IsGood = tail1.length >= 3 && !QUERY_STOPWORDS.has(tail1.toLowerCase());
      for (let j = 0; j < parts.length; j += 1) {
        if (j === i) continue;
        const otherWords = parts[j].split(/\s+/).filter(Boolean);
        if (otherWords.length <= 2) {
          if (pWords.length === 3 && tail1IsGood) {
            addVariant(parts[j], tail1);
            addVariant(parts[j], tail2);
          } else {
            addVariant(parts[j], tail2);
            if (tail1IsGood) addVariant(parts[j], tail1);
          }
        }
      }
      if (tail1IsGood) standaloneTails.push(tail1);
      standaloneTails.push(tail2);
    }

    // 4. Standalone multi-word parts
    for (const p of parts) {
      if (p.split(/\s+/).length >= 2) {
        addVariant('', p);
      }
    }

    // 5. Standalone extracted tails (e.g. "Юморист")
    for (const tail of standaloneTails) {
      addVariant('', tail);
    }

    // 6. Combined without separators
    addVariant('', parts.join(' '));
  } else {
    // No mashup separator (or already stripped in manual input)
    const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashMatch) {
      addVariant(dashMatch[1], dashMatch[2]);
      standaloneTails.push(dashMatch[2].trim());
    }

    const scriptSplit = splitByScriptBoundary(cleaned);
    if (scriptSplit) {
      const headWords = scriptSplit.head.split(/\s+/).filter(Boolean);
      if (headWords.length >= 2) {
        const firstChunk = (LEADING_ARTICLES.has(headWords[0].toLowerCase()) && headWords.length >= 3)
          ? headWords.slice(0, 2).join(' ')
          : headWords[0];
        addVariant(firstChunk, scriptSplit.tail);
        if (headWords.length >= 3) {
          addVariant(headWords.slice(-2).join(' '), scriptSplit.tail);
        }
      }
      addVariant(scriptSplit.head, scriptSplit.tail);
      standaloneTails.push(scriptSplit.tail);
    }

    // Same-language combinations: drop middle words, pair first 1-2 words with last 1-2 words
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      const firstIsArticle = LEADING_ARTICLES.has(words[0].toLowerCase());
      const first1 = firstIsArticle ? words.slice(0, 2).join(' ') : words[0];
      const first1Count = firstIsArticle ? 2 : 1;
      const first2 = words.slice(0, Math.min(2, words.length - 1)).join(' ');
      const last1 = words[words.length - 1];
      const last2 = words.slice(-2).join(' ');
      const last1Good = last1.length >= 3 && !QUERY_STOPWORDS.has(last1.toLowerCase());

      if (words.length >= first1Count + 2) {
        if (last1Good) addVariant(first1, last1);
        if (words.length >= first1Count + 3) addVariant(first1, last2);
      }
      if (words.length >= 4) {
        if (last1Good) addVariant(first2, last1);
        if (words.length >= 5) addVariant(first2, last2);
        addVariant('', last2);
        addVariant('', first2);
      }
    }

    for (const tail of standaloneTails) {
      addVariant('', tail);
    }

    addVariant('', cleaned);
  }

  // Final fallback: longest rare word (useful when artist + title mixes fail completely)
  const allWords = cleaned.split(/\s+/).filter(Boolean);
  if (allWords.length >= 2) {
    const rareWord = pickLongestRareWord(cleaned);
    if (rareWord) addVariant('', rareWord);
  }

  return variants.slice(0, max);
}

function buildMashupQueries(rawTitle) {
  return buildSmartQueryVariants(rawTitle, { max: 8 });
}

async function fetchLyricsWithFallback(message) {
  const cleanTitle = String(message.title || '').trim();
  const cleanArtist = String(message.artist || '').trim();
  const rawTitle = String(message.rawTitle || cleanTitle).trim();
  const rawArtist = String(message.rawArtist || cleanArtist).trim();
  const cleanAlbum = String(message.album || '').trim();
  const duration = Number.isFinite(message.duration) ? message.duration : 0;
  const videoId = String(message.videoId || '').trim();

  if (!cleanTitle && !rawTitle) return { ok: false, networkError: false };

  const primary = await runLyricsCascade({
    title: cleanTitle || rawTitle,
    artist: cleanArtist,
    album: cleanAlbum,
    duration,
    videoId,
    ignoreDuration: false,
    plainOnly: false
  });

  if (primary.ok) return primary;

  let anyNetworkError = Boolean(primary.networkError);

  // Multi-artist collaboration fallback (e.g. "GORILLA GLUE, LIL NAKUR и Maladoy Prince" -> "GORILLA GLUE")
  const splitArtists = splitArtistList(cleanArtist);
  if (splitArtists.length >= 2) {
    for (const singleArtist of splitArtists.slice(0, 2)) {
      if (singleArtist.toLowerCase() === cleanArtist.toLowerCase()) continue;
      const collabRes = await runLyricsCascade({
        title: cleanTitle || rawTitle,
        artist: singleArtist,
        album: '',
        duration,
        videoId: '',
        ignoreDuration: false,
        plainOnly: false
      });
      if (collabRes.networkError) anyNetworkError = true;
      if (collabRes.ok) return collabRes;
    }
  }

  // Duration-verified title-only fallback for standard tracks when artist spelling/transliteration differs
  const isMashup = looksLikeMashupOrFanUpload(rawTitle, rawArtist);
  if (!isMashup && cleanTitle.length >= 3 && duration > 0) {
    const titleOnlyRes = await runLyricsCascade({
      title: cleanTitle,
      artist: '',
      album: '',
      duration,
      videoId: '',
      ignoreDuration: false,
      plainOnly: false
    });
    if (titleOnlyRes.networkError) anyNetworkError = true;
    if (titleOnlyRes.ok) {
      const candDur = Number(titleOnlyRes.duration) || 0;
      if (candDur > 0 && Math.abs(candDur - duration) <= 5) {
        return titleOnlyRes;
      }
    }
  }

  // Mashup / fan-reupload smart fallback (keeps synced lyrics if duration matches within ~10s)
  if (looksLikeMashupOrFanUpload(rawTitle, rawArtist)) {
    const isTempoShifted = TEMPO_SHIFT_RE.test(rawTitle);
    const candidates = buildMashupQueries(rawTitle);
    for (const cand of candidates) {
      const mashupRes = await runLyricsCascade({
        title: cand.title,
        artist: cand.artist,
        album: '',
        duration: 0,
        preferDuration: isTempoShifted ? 0 : duration,
        videoId: '',
        ignoreDuration: true,
        plainOnly: isTempoShifted
      });
      if (mashupRes.networkError) anyNetworkError = true;
      if (mashupRes.ok && (mashupRes.syncedLyrics || mashupRes.plainLyrics)) {
        const candDur = Number(mashupRes.duration) || 0;
        const durClose = !isTempoShifted && duration > 0 && candDur > 0 && Math.abs(candDur - duration) <= 10;
        const keepSynced = Boolean(durClose && mashupRes.syncedLyrics && mashupRes.syncedLyrics.trim());
        const plain = String(mashupRes.plainLyrics || lrcToPlain(mashupRes.syncedLyrics || '')).trim();
        if (keepSynced || plain) {
          return {
            ok: true,
            syncedLyrics: keepSynced ? mashupRes.syncedLyrics : '',
            plainLyrics: plain,
            source: mashupRes.source,
            isMashup: true,
            networkError: false
          };
        }
      }
    }
  }

  return { ok: false, networkError: anyNetworkError };
}

/* ---------- Manual search across all providers ---------- */

async function fetchProvidersForSearch(query) {
  const q = String(query || '').trim();
  if (!q) return { items: [], allNetworkError: false };

  const [lrclibRes, lastwaveRes, karalyrRes, neteaseRes, ovhRes] = await Promise.all([
    fetchJson(`${LRCLIB_BASE}/search?q=${encodeURIComponent(q)}`),
    fetchJson(`${LASTWAVE_BASE}/v1/search?q=${encodeURIComponent(q)}&limit=10`, {
      headers: { 'X-Client-ID': CLIENT_ID }
    }),
    fetchJson(`${KARALYR_BASE}/search?q=${encodeURIComponent(q)}`, {
      headers: { 'X-Karalyr-Client': CLIENT_ID }
    }),
    fetchJson(`${NETEASE_BASE}/search/get/web?s=${encodeURIComponent(q)}&type=1&offset=0&total=true&limit=6`),
    fetchJson(`${LYRICSOVH_BASE}/suggest/${encodeURIComponent(q)}`)
  ]);

  const allNetworkError = Boolean(
    lrclibRes.networkError && lastwaveRes.networkError && karalyrRes.networkError && neteaseRes.networkError && ovhRes.networkError
  );

  const items = [];

  // 1. LRCLIB
  if (lrclibRes.ok && Array.isArray(lrclibRes.data)) {
    for (const it of lrclibRes.data.slice(0, 12)) {
      if (!it || it.instrumental || (!it.syncedLyrics && !it.plainLyrics)) continue;
      const synced = String(it.syncedLyrics || '').trim();
      const plain = String(it.plainLyrics || lrcToPlain(synced)).trim();
      items.push({
        id: `lrclib:${it.id || `${it.trackName}|${it.artistName}`}`,
        source: 'lrclib',
        title: String(it.trackName || it.name || '').trim(),
        artist: String(it.artistName || '').trim(),
        album: String(it.albumName || '').trim(),
        duration: Number(it.duration) || 0,
        hasSynced: Boolean(synced),
        syncedLyrics: synced,
        plainLyrics: plain,
        needsResolve: false,
        providerId: it.id || ''
      });
    }
  }

  // 2. Lastwave
  const lwItems = Array.isArray(lastwaveRes.data && lastwaveRes.data.results) ? lastwaveRes.data.results : [];
  for (const it of lwItems.slice(0, 8)) {
    if (!it || !it.title) continue;
    items.push({
      id: `lastwave:${it.id || `${it.title}|${it.artist}`}`,
      source: 'lastwave',
      title: String(it.title || '').trim(),
      artist: String(it.artist || '').trim(),
      album: String(it.album || '').trim(),
      duration: Number(it.durationMs) > 0 ? Math.round(Number(it.durationMs) / 1000) : 0,
      hasSynced: it.syncType === 'word' || it.syncType === 'line',
      syncedLyrics: '',
      plainLyrics: '',
      needsResolve: true,
      providerId: it.id || ''
    });
  }

  // 3. Karalyr
  const krItems = Array.isArray(karalyrRes.data)
    ? karalyrRes.data
    : (Array.isArray(karalyrRes.data && karalyrRes.data.results) ? karalyrRes.data.results : []);
  for (const it of krItems.slice(0, 8)) {
    if (!it || it.instrumental || (!it.syncedLyrics && !it.plainLyrics)) continue;
    const synced = String(it.syncedLyrics || '').trim();
    const plain = String(it.plainLyrics || lrcToPlain(synced)).trim();
    items.push({
      id: `karalyr:${it.id || `${it.trackName}|${it.artistName}`}`,
      source: 'karalyr',
      title: String(it.trackName || it.name || it.title || '').trim(),
      artist: String(it.artistName || it.artist || '').trim(),
      album: String(it.albumName || it.album || '').trim(),
      duration: Number(it.duration) || 0,
      hasSynced: Boolean(synced),
      syncedLyrics: synced,
      plainLyrics: plain,
      needsResolve: false,
      providerId: it.id || ''
    });
  }

  // 4. NetEase
  const neSongs = Array.isArray(neteaseRes.data && neteaseRes.data.result && neteaseRes.data.result.songs)
    ? neteaseRes.data.result.songs
    : [];
  for (const song of neSongs.slice(0, 6)) {
    if (!song || !song.id || !song.name) continue;
    const sArtist = Array.isArray(song.artists) ? song.artists.map((a) => a && a.name).filter(Boolean).join(', ') : '';
    items.push({
      id: `netease:${song.id}`,
      source: 'netease',
      title: String(song.name || '').trim(),
      artist: sArtist,
      album: String((song.album && song.album.name) || '').trim(),
      duration: Number(song.duration) > 0 ? Math.round(Number(song.duration) / 1000) : 0,
      hasSynced: true,
      syncedLyrics: '',
      plainLyrics: '',
      needsResolve: true,
      providerId: song.id
    });
  }

  // 5. Lyrics.ovh suggest (proxies Deezer catalog — verify /v1/ actually has lyrics so phantom hits aren't shown)
  const ovhRaw = Array.isArray(ovhRes.data && ovhRes.data.data) ? ovhRes.data.data : [];
  const ovhCandidates = [];
  const ovhSeen = new Set();
  for (const it of ovhRaw) {
    if (!it || !it.title || !it.artist || !it.artist.name) continue;
    const oTitle = String(it.title || '').trim();
    const oArtist = String(it.artist.name || '').trim();
    const key = `${oArtist.toLowerCase()}|${oTitle.toLowerCase()}`;
    if (ovhSeen.has(key)) continue;
    ovhSeen.add(key);
    ovhCandidates.push({ it, oTitle, oArtist });
    if (ovhCandidates.length >= 3) break;
  }
  if (ovhCandidates.length > 0) {
    const verifiedOvh = await Promise.all(
      ovhCandidates.map(async ({ it, oTitle, oArtist }) => {
        const res = await queryLyricsOvh({ title: oTitle, artist: oArtist, timeoutMs: 3200 });
        if (!res.ok || !res.plainLyrics) return null;
        return {
          id: `lyricsovh:${it.id || `${oArtist}|${oTitle}`}`,
          source: 'lyricsovh',
          title: oTitle,
          artist: oArtist,
          album: String((it.album && it.album.title) || '').trim(),
          duration: Number(it.duration) || 0,
          hasSynced: false,
          syncedLyrics: '',
          plainLyrics: res.plainLyrics,
          needsResolve: false,
          providerId: it.id || ''
        };
      })
    );
    for (const v of verifiedOvh) {
      if (v) items.push(v);
    }
  }

  return { items, allNetworkError };
}

function scoreManualCandidate(item, qTokens, trackTokens, targetDuration) {
  const sourceBonus = { lrclib: 8, lastwave: 6, karalyr: 4, netease: 2, lyricsovh: 0 };
  let score = (item.hasSynced ? 70 : 12) + (sourceBonus[item.source] ?? 0);

  const cTitleTokens = new Set(tokenizeNormalized(item.title));
  const cArtistTokens = new Set(tokenizeNormalized(item.artist));
  const cAllTokens = new Set([...cTitleTokens, ...cArtistTokens]);

  // Token overlap with the user's search query
  if (qTokens.length > 0) {
    let hits = 0;
    let titleHits = 0;
    for (const t of qTokens) {
      if (cTitleTokens.has(t)) {
        hits += 1;
        titleHits += 1;
      } else if (cArtistTokens.has(t)) {
        hits += 0.9;
      }
    }
    score += Math.round((hits / qTokens.length) * 48);
    if (titleHits > 0) score += 10;
  }

  // Mild bonus for matching tokens from the currently playing track title
  if (trackTokens.length > 0) {
    let tHits = 0;
    for (const t of trackTokens) {
      if (cAllTokens.has(t)) tHits += 1;
    }
    if (tHits > 0) {
      score += Math.min(18, Math.round((tHits / trackTokens.length) * 18));
    }
  }

  // Duration proximity (strong boost within ±10s)
  const itemDur = Number(item.duration) || 0;
  let durDiff = 9999;
  if (targetDuration > 0 && itemDur > 0) {
    durDiff = Math.abs(itemDur - targetDuration);
    if (durDiff <= 3) score += 55;
    else if (durDiff <= 10) score += 42;
    else if (durDiff <= 20) score += 18;
    else if (durDiff <= 35) score += 4;
    else if (durDiff > 60) score -= 22;
  }

  return { score, durDiff };
}

async function searchAllProviders(rawQuery, options = {}) {
  const q = String(rawQuery || '').trim();
  if (!q) return { ok: true, results: [], networkError: false };

  const targetDuration = Number.isFinite(options.duration) && options.duration > 0 ? options.duration : 0;
  const trackTitle = String(options.trackTitle || '').trim();

  const results = [];
  const seen = new Set();
  const pushUnique = (item) => {
    if (!item || !item.title) return;
    const key = `${item.source}|${item.title.toLowerCase()}|${item.artist.toLowerCase()}|${Math.round(item.duration || 0)}|${item.hasSynced ? 1 : 0}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  const primary = await fetchProvidersForSearch(q);
  let anyNetworkError = primary.allNetworkError;
  for (const it of primary.items) pushUnique(it);

  // Automatic fallback cascade when primary query yields 0 or very few results
  if (results.length < 3) {
    const normalizedQ = q.toLowerCase().replace(/\s+/g, ' ');
    const subQueries = buildSmartQueryVariants(q, { max: 6 })
      .map((v) => v.query)
      .filter((sq) => sq && sq.toLowerCase().replace(/\s+/g, ' ') !== normalizedQ)
      .slice(0, 4);

    if (subQueries.length > 0) {
      const firstBatch = subQueries.slice(0, 2);
      const firstResponses = await Promise.all(firstBatch.map((sq) => fetchProvidersForSearch(sq)));
      for (const r of firstResponses) {
        if (!r.allNetworkError) anyNetworkError = false;
        for (const it of r.items) pushUnique(it);
      }

      if (results.length < 3 && subQueries.length > 2) {
        const secondBatch = subQueries.slice(2, 4);
        const secondResponses = await Promise.all(secondBatch.map((sq) => fetchProvidersForSearch(sq)));
        for (const r of secondResponses) {
          if (!r.allNetworkError) anyNetworkError = false;
          for (const it of r.items) pushUnique(it);
        }
      }
    }
  }

  const qTokens = tokenizeNormalized(stripMashupNoise(q) || q);
  const trackTokens = trackTitle ? tokenizeNormalized(stripMashupNoise(trackTitle) || trackTitle) : [];
  const sourceRank = { lrclib: 0, lastwave: 1, karalyr: 2, netease: 3, lyricsovh: 4 };

  const ranked = results.map((item) => {
    const { score, durDiff } = scoreManualCandidate(item, qTokens, trackTokens, targetDuration);
    return { item, score, durDiff };
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.item.hasSynced !== b.item.hasSynced) return a.item.hasSynced ? -1 : 1;
    if (a.durDiff !== b.durDiff) return a.durDiff - b.durDiff;
    return (sourceRank[a.item.source] ?? 9) - (sourceRank[b.item.source] ?? 9);
  });

  return {
    ok: true,
    results: ranked.slice(0, 28).map((r) => r.item),
    networkError: anyNetworkError && results.length === 0
  };
}

async function resolveLyricCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') return { ok: false };
  if (candidate.syncedLyrics || candidate.plainLyrics) {
    return {
      ok: true,
      syncedLyrics: String(candidate.syncedLyrics || ''),
      plainLyrics: String(candidate.plainLyrics || lrcToPlain(candidate.syncedLyrics || '')),
      source: candidate.source || 'lrclib'
    };
  }

  if (candidate.source === 'lastwave') {
    const headers = { 'X-Client-ID': CLIENT_ID };
    const params = new URLSearchParams({
      track_name: candidate.title || '',
      artist_name: candidate.artist || ''
    });
    if (Number(candidate.duration) > 0) params.set('duration', String(Math.round(candidate.duration)));
    const getRes = await fetchJson(`${LASTWAVE_BASE}/api/get?${params.toString()}`, { headers });
    if (getRes.ok && getRes.data && (getRes.data.syncedLyrics || getRes.data.plainLyrics)) {
      return {
        ok: true,
        syncedLyrics: String(getRes.data.syncedLyrics || '').trim(),
        plainLyrics: String(getRes.data.plainLyrics || lrcToPlain(getRes.data.syncedLyrics || '')).trim(),
        source: 'lastwave'
      };
    }
    const v1Params = new URLSearchParams({
      title: candidate.title || '',
      artist: candidate.artist || ''
    });
    const v1Res = await fetchJson(`${LASTWAVE_BASE}/v1/lyrics?${v1Params.toString()}`, { headers });
    if (v1Res.ok && v1Res.data && Array.isArray(v1Res.data.lines)) {
      const converted = lastwaveLinesToLyrics(v1Res.data.lines);
      if (converted.syncedLyrics || converted.plainLyrics) {
        return {
          ok: true,
          syncedLyrics: converted.syncedLyrics,
          plainLyrics: converted.plainLyrics,
          source: 'lastwave'
        };
      }
    }
    return { ok: false };
  }

  let directRes = { ok: false };
  if (candidate.source === 'netease' && candidate.providerId) {
    directRes = await fetchNetEaseLyricById(candidate.providerId);
  } else if (candidate.source === 'lyricsovh') {
    directRes = await queryLyricsOvh({ title: candidate.title, artist: candidate.artist, timeoutMs: 4500 });
  } else if (candidate.source === 'karalyr') {
    directRes = await queryKaralyr({ title: candidate.title, artist: candidate.artist, duration: candidate.duration });
  }

  if (directRes && directRes.ok && (directRes.syncedLyrics || directRes.plainLyrics)) {
    return directRes;
  }

  // Fast bounded parallel cross-provider fallback (skips the already-failed source)
  if (candidate.title) {
    const candDur = Number(candidate.duration) || 0;
    const fallbackQuery = {
      title: candidate.title,
      artist: candidate.artist || '',
      album: candidate.album || '',
      duration: candDur,
      preferDuration: candDur,
      videoId: '',
      ignoreDuration: !(candDur > 0),
      plainOnly: false
    };
    const tasks = [];
    if (candidate.source !== 'lrclib') tasks.push(queryLrclib(fallbackQuery));
    if (candidate.source !== 'lastwave') tasks.push(queryLastwave(fallbackQuery));
    if (candidate.source !== 'karalyr') tasks.push(queryKaralyr(fallbackQuery));
    if (candidate.source !== 'netease') tasks.push(queryNetEase(fallbackQuery));

    const settled = await Promise.race([
      Promise.all(tasks.map((p) => p.catch(() => ({ ok: false })))),
      new Promise((resolve) => setTimeout(() => resolve([]), 6000))
    ]);
    let plainHit = null;
    for (const r of settled) {
      if (r && r.ok && r.syncedLyrics) return r;
      if (!plainHit && r && r.ok && r.plainLyrics) plainHit = r;
    }
    if (plainHit) return plainHit;
  }

  return { ok: false };
}

/* ---------- Lyrics translation & romanization (Multi-provider: Bing Web + Google + Local) ---------- */

const GOOGLE_TRANSLATE_HOSTS = [
  { key: 'googleGtx', url: 'https://translate.googleapis.com/translate_a/single' },
  { key: 'googleWeb', url: 'https://translate.google.com/translate_a/single' }
];
const BING_TRANSLATOR_PAGE = 'https://www.bing.com/translator';

const GOOGLE_CHUNK_CHARS = 1500;
const GOOGLE_CHUNK_LINES = 30;
const BING_CHUNK_CHARS = 800;
const BING_CHUNK_LINES = 18;
const BING_TIMEOUT_MS = 6500;
const GOOGLE_TIMEOUT_MS = 5000;
const RATE_LIMIT_COOLDOWN_MS = 5 * 60 * 1000;
const NETWORK_ERROR_COOLDOWN_MS = 60 * 1000;
const BING_AUTH_ERROR_COOLDOWN_MS = 25 * 1000;
const BING_ERROR_COOLDOWN_MS = 60 * 1000;
const BING_AUTH_SESSION_KEY = 'aura_bing_auth_v1';

const providerCooldownUntil = {
  googleGtx: 0,
  googleWeb: 0,
  bing: 0
};
let bingAuthCache = { origin: 'https://www.bing.com', ig: '', iid: 'translator.5028', key: '', token: '', count: 0, expiresAt: 0 };
let bingAuthPromise = null;

async function runWithConcurrency(items, limit, worker, shouldStop = null) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const results = new Array(list.length);
  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(limit, list.length));
  async function pump() {
    while (nextIdx < list.length) {
      if (shouldStop && shouldStop()) break;
      const i = nextIdx;
      nextIdx += 1;
      results[i] = await worker(list[i], i);
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => pump()));
  return results;
}

function readBingAuthSession() {
  return new Promise((resolve) => {
    try {
      if (!chrome?.storage?.session) {
        resolve(null);
        return;
      }
      chrome.storage.session.get(BING_AUTH_SESSION_KEY, (data) => {
        if (chrome.runtime?.lastError) {
          resolve(null);
          return;
        }
        const entry = data && data[BING_AUTH_SESSION_KEY];
        if (entry && entry.token && entry.key && Number(entry.expiresAt) > Date.now()) {
          resolve(entry);
        } else {
          resolve(null);
        }
      });
    } catch (_err) {
      resolve(null);
    }
  });
}

function writeBingAuthSession(entry) {
  try {
    if (!chrome?.storage?.session) return;
    if (!entry) {
      chrome.storage.session.remove(BING_AUTH_SESSION_KEY);
    } else {
      chrome.storage.session.set({ [BING_AUTH_SESSION_KEY]: entry });
    }
  } catch (_err) { /* ignore */ }
}

function isProviderCooledDown(key) {
  return Date.now() < (providerCooldownUntil[key] || 0);
}

function setProviderCooldown(key, ms) {
  providerCooldownUntil[key] = Date.now() + ms;
}

function hasNonLatinLetters(text) {
  const s = String(text || '');
  if (!s) return false;
  try {
    return /\p{L}/u.test(s.replace(/\p{Script=Latin}/gu, ''));
  } catch (_err) {
    return /[^\u0000-\u024F\u1E00-\u1EFF\s\d\p{P}]/u.test(s);
  }
}

function inferDominantLangFromTexts(texts) {
  if (!Array.isArray(texts)) return '';
  for (let i = 0; i < texts.length; i += 1) {
    if (/[\u3040-\u309F\u30A0-\u30FF]/.test(texts[i])) return 'ja';
  }
  for (let i = 0; i < texts.length; i += 1) {
    if (/[\uAC00-\uD7AF]/.test(texts[i])) return 'ko';
  }
  return '';
}

function isDeterministicLocalScript(line) {
  const s = String(line || '');
  if (!hasNonLatinLetters(s)) return false;
  let stripped = s
    .replace(/[\u0400-\u04FF\u0370-\u03FF\u1F00-\u1FFF\u10A0-\u10FF\u0530-\u058F]/g, '')
    .replace(/[\u0300-\u036f]/g, '');
  // Pure Kana lines (no Kanji) can be romanized locally in <1ms
  if (/[\u3040-\u30FF]/.test(s) && !/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(s)) {
    stripped = stripped.replace(/[\u3040-\u30FF]/g, '');
  }
  try {
    stripped = stripped.replace(/\p{Script=Latin}/gu, '');
    return !/\p{L}/u.test(stripped);
  } catch (_err) {
    return !/[^\u0000-\u024F\u1E00-\u1EFF\s\d\p{P}]/u.test(stripped);
  }
}

function normalizeTargetForBing(target) {
  const raw = String(target || 'en').trim().toLowerCase();
  if (raw === 'zh' || raw === 'zh-cn') return 'zh-Hans';
  if (raw === 'zh-tw' || raw === 'zh-hk') return 'zh-Hant';
  if (raw === 'iw') return 'he';
  return raw || 'en';
}

function normalizeLangCode(code) {
  const raw = String(code || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'zh-cn' || raw === 'zh-hans') return 'zh-Hans';
  if (raw === 'zh-tw' || raw === 'zh-hk' || raw === 'zh-hant') return 'zh-Hant';
  if (raw === 'iw') return 'he';
  return raw;
}

function detectMsTranslitSpec(line, lineLang = '', dominantLang = '') {
  const s = String(line || '');
  if (!hasNonLatinLetters(s)) return null;
  const ll = normalizeLangCode(lineLang);
  const dl = normalizeLangCode(dominantLang);
  const lang = ll || dl;

  // Japanese (Hiragana or Katakana present)
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(s)) {
    return { lang: 'ja', fromScript: 'Jpan' };
  }
  // Korean (Hangul)
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(s)) {
    return { lang: 'ko', fromScript: 'Kore' };
  }
  // CJK Ideographs (Kanji if track/line is Japanese, else Chinese)
  if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(s)) {
    if (lang === 'ja' || dl === 'ja') return { lang: 'ja', fromScript: 'Jpan' };
    if (lang === 'zh-Hant' || lang === 'yue' || dl === 'zh-Hant' || dl === 'yue') {
      return { lang: 'zh-Hant', fromScript: 'Hant' };
    }
    return { lang: 'zh-Hans', fromScript: 'Hans' };
  }
  // Cyrillic
  if (/[\u0400-\u04FF]/.test(s)) {
    const cyrlMap = {
      ru: 'ru', uk: 'uk', be: 'be', bg: 'bg', kk: 'kk', ky: 'ky',
      mk: 'mk', mn: 'mn', 'mn-cyrl': 'mn', sr: 'sr-Cyrl', 'sr-cyrl': 'sr-Cyrl',
      tg: 'tg', tt: 'tt'
    };
    const picked = cyrlMap[ll.toLowerCase()] || cyrlMap[dl.toLowerCase()] || 'ru';
    return { lang: picked, fromScript: 'Cyrl' };
  }
  // Arabic / Persian / Urdu / Sindhi
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s)) {
    const arabMap = { ar: 'ar', fa: 'fa', ur: 'ur', sd: 'sd' };
    const picked = arabMap[ll.toLowerCase()] || arabMap[dl.toLowerCase()] || 'ar';
    return { lang: picked, fromScript: 'Arab' };
  }
  // Hebrew
  if (/[\u0590-\u05FF]/.test(s)) return { lang: 'he', fromScript: 'Hebr' };
  // Greek
  if (/[\u0370-\u03FF\u1F00-\u1FFF]/.test(s)) return { lang: 'el', fromScript: 'Grek' };
  // Devanagari (Hindi / Marathi)
  if (/[\u0900-\u097F]/.test(s)) return { lang: ll === 'mr' || dl === 'mr' ? 'mr' : 'hi', fromScript: 'Deva' };
  // Bengali / Assamese
  if (/[\u0980-\u09FF]/.test(s)) return { lang: ll === 'as' || dl === 'as' ? 'as' : 'bn', fromScript: 'Beng' };
  // Gurmukhi (Punjabi)
  if (/[\u0A00-\u0A7F]/.test(s)) return { lang: 'pa', fromScript: 'Guru' };
  // Gujarati
  if (/[\u0A80-\u0AFF]/.test(s)) return { lang: 'gu', fromScript: 'Gujr' };
  // Oriya
  if (/[\u0B00-\u0B7F]/.test(s)) return { lang: 'or', fromScript: 'Orya' };
  // Tamil
  if (/[\u0B80-\u0BFF]/.test(s)) return { lang: 'ta', fromScript: 'Taml' };
  // Telugu
  if (/[\u0C00-\u0C7F]/.test(s)) return { lang: 'te', fromScript: 'Telu' };
  // Kannada
  if (/[\u0C80-\u0CFF]/.test(s)) return { lang: 'kn', fromScript: 'Knda' };
  // Malayalam
  if (/[\u0D00-\u0D7F]/.test(s)) return { lang: 'ml', fromScript: 'Mlym' };
  // Sinhala
  if (/[\u0D80-\u0DFF]/.test(s)) return { lang: 'si', fromScript: 'Sinh' };
  // Thai
  if (/[\u0E00-\u0E7F]/.test(s)) return { lang: 'th', fromScript: 'Thai' };

  return null;
}

function chunkTexts(texts, maxChars, maxLines) {
  const chunks = [];
  let cur = [];
  let len = 0;
  for (let i = 0; i < texts.length; i += 1) {
    const t = texts[i];
    if (cur.length && (cur.length >= maxLines || len + t.length + 1 > maxChars)) {
      chunks.push(cur);
      cur = [];
      len = 0;
    }
    cur.push({ idx: i, text: t });
    len += t.length + 1;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

async function getBingAuth(forceRefresh = false) {
  if (forceRefresh) {
    bingAuthCache.expiresAt = 0;
    writeBingAuthSession(null);
  } else if (bingAuthCache.token && bingAuthCache.key && Date.now() < bingAuthCache.expiresAt) {
    return bingAuthCache;
  } else {
    const persisted = await readBingAuthSession();
    if (persisted) {
      bingAuthCache = { ...persisted, count: Number(persisted.count) || 0 };
      return bingAuthCache;
    }
  }

  if (bingAuthPromise) return bingAuthPromise;

  bingAuthPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BING_TIMEOUT_MS);
    try {
      const res = await fetch(BING_TRANSLATOR_PAGE, {
        method: 'GET',
        credentials: 'include',
        signal: controller.signal,
        headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }
      });
      if (!res || !res.ok) {
        if (res && (res.status === 429 || res.status === 403)) {
          setProviderCooldown('bing', BING_ERROR_COOLDOWN_MS);
        } else {
          setProviderCooldown('bing', BING_AUTH_ERROR_COOLDOWN_MS);
        }
        return null;
      }
      let origin = 'https://www.bing.com';
      try {
        if (res.url) origin = new URL(res.url).origin;
      } catch (_err) { /* keep default */ }

      const html = await res.text();
      const igMatch = html.match(/IG\s*:\s*"([A-Za-z0-9]+)"/);
      const iidMatch = html.match(/data-iid="(translator\.\d+)"/i);
      let key = '';
      let token = '';
      let ttlMs = 45 * 60 * 1000;

      const abuseMatch = html.match(/params_AbusePreventionHelper\s*=\s*\[\s*(\d+)\s*,\s*"([^"]+)"(?:\s*,\s*(\d+))?/);
      if (abuseMatch) {
        key = abuseMatch[1];
        token = abuseMatch[2];
        const parsedTtl = Number(abuseMatch[3]);
        if (Number.isFinite(parsedTtl) && parsedTtl > 180000) {
          ttlMs = Math.min(45 * 60 * 1000, parsedTtl - 120000);
        }
      } else {
        const altMatch = html.match(/"key"\s*:\s*"?(\d+)"?\s*,\s*"token"\s*:\s*"([^"]+)"/);
        if (altMatch) {
          key = altMatch[1];
          token = altMatch[2];
        }
      }

      if (!key || !token) return null;
      bingAuthCache = {
        origin,
        ig: igMatch ? igMatch[1] : '',
        iid: iidMatch ? iidMatch[1] : 'translator.5028',
        key,
        token,
        count: 0,
        expiresAt: Date.now() + ttlMs
      };
      writeBingAuthSession(bingAuthCache);
      return bingAuthCache;
    } catch (_err) {
      setProviderCooldown('bing', BING_AUTH_ERROR_COOLDOWN_MS);
      return null;
    } finally {
      clearTimeout(timer);
      bingAuthPromise = null;
    }
  })();

  return bingAuthPromise;
}

async function callBingTranslateV3(text, fromLang, toLang, retryAuth = true) {
  if (isProviderCooledDown('bing')) return null;
  const auth = await getBingAuth(false);
  if (!auth) return null;

  auth.count += 1;
  const query = new URLSearchParams({
    isVertical: '1',
    IG: auth.ig,
    IID: `${auth.iid}.${auth.count}`
  });
  const url = `${auth.origin}/ttranslatev3?${query.toString()}`;
  const body = new URLSearchParams({
    fromLang: fromLang || 'auto-detect',
    text,
    to: toLang,
    token: auth.token,
    key: auth.key
  }).toString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BING_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json, text/plain, */*'
      },
      body
    });
    if ((res.status === 401 || res.status === 403) && retryAuth) {
      const fresh = await getBingAuth(true);
      if (!fresh) return null;
      return callBingTranslateV3(text, fromLang, toLang, false);
    }
    if (res.status === 429) {
      setProviderCooldown('bing', BING_ERROR_COOLDOWN_MS);
      return null;
    }
    if (!res.ok) return null;
    const raw = await res.text();
    if (!raw || raw.trim().startsWith('<')) return null;
    const data = JSON.parse(raw);

    // Bing returns { statusCode: 205 } when AbusePreventionHelper token expires
    if (data && !Array.isArray(data) && (data.statusCode === 205 || data.statusCode === 401) && retryAuth) {
      const fresh = await getBingAuth(true);
      if (!fresh) return null;
      return callBingTranslateV3(text, fromLang, toLang, false);
    }

    if (!Array.isArray(data) || !data[0]) return null;
    const first = data[0];
    const detected = normalizeLangCode(first.detectedLanguage && first.detectedLanguage.language);
    const trObj = Array.isArray(first.translations) ? first.translations[0] : null;
    const translated = trObj && typeof trObj.text === 'string' ? trObj.text : '';
    const translit = trObj && trObj.transliteration && typeof trObj.transliteration.text === 'string'
      ? trObj.transliteration.text
      : '';
    const inputTranslit = data[1] && typeof data[1].inputTransliteration === 'string'
      ? data[1].inputTransliteration
      : '';
    return { lang: detected, translated, translit, inputTranslit };
  } catch (_err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripLineNumberPrefix(line) {
  return String(line || '').replace(/^\s*[\[\uFF3B\u3010]\s*\d+\s*[\]\uFF3D\u3011]\s*/, '').trim();
}

function parseNumberedLines(text, count) {
  const raw = String(text || '').replace(/\r\n/g, '\n');
  const lines = new Array(count).fill('');
  const re = /(?:^|[\n\s])[\[\uFF3B\u3010]\s*(\d+)\s*[\]\uFF3D\u3011]\s*/g;
  const markers = [];
  let m;
  while ((m = re.exec(raw)) !== null) {
    const num = Number(m[1]);
    if (num >= 1 && num <= count) {
      markers.push({ idx: num - 1, start: m.index, contentStart: m.index + m[0].length });
    }
  }
  if (markers.length === 0) return null;

  for (let i = 0; i < markers.length; i += 1) {
    const cur = markers[i];
    const end = i + 1 < markers.length ? markers[i + 1].start : raw.length;
    if (!lines[cur.idx]) {
      lines[cur.idx] = raw.slice(cur.contentStart, end).replace(/\r?\n+/g, ' ').trim();
    }
  }

  const missing = [];
  for (let i = 0; i < count; i += 1) {
    if (!lines[i]) missing.push(i);
  }
  return { lines, complete: missing.length === 0, missing };
}

async function translateLinesBing(texts, target) {
  if (isProviderCooledDown('bing')) return null;
  const auth = await getBingAuth(false);
  if (!auth) return null;

  const bingTarget = normalizeTargetForBing(target);
  const chunks = chunkTexts(texts, BING_CHUNK_CHARS, BING_CHUNK_LINES);
  const translations = new Array(texts.length).fill('');
  const inputRomanized = new Array(texts.length).fill('');
  const lineLangs = new Array(texts.length).fill('');
  const langCounts = new Map();
  let anySucceeded = false;

  function captureInputTranslit(items, rawTranslit) {
    if (!rawTranslit || !items.length) return;
    if (items.length === 1) {
      const val = stripLineNumberPrefix(rawTranslit.replace(/\r?\n+/g, ' '));
      if (val && !hasNonLatinLetters(val)) {
        inputRomanized[items[0].idx] = val;
      }
      return;
    }
    const parsed = parseNumberedLines(rawTranslit, items.length);
    if (parsed) {
      for (let i = 0; i < items.length; i += 1) {
        const val = (parsed.lines[i] || '').trim();
        if (val && !hasNonLatinLetters(val) && !inputRomanized[items[i].idx]) {
          inputRomanized[items[i].idx] = val;
        }
      }
      return;
    }
    const split = splitLinesKeepCount(rawTranslit, items.length);
    if (split) {
      for (let i = 0; i < items.length; i += 1) {
        const val = stripLineNumberPrefix(split[i]);
        if (val && !hasNonLatinLetters(val) && !inputRomanized[items[i].idx]) {
          inputRomanized[items[i].idx] = val;
        }
      }
    }
  }

  async function translateSingleItem(item) {
    if (isProviderCooledDown('bing')) return false;
    const one = await callBingTranslateV3(item.text, 'auto-detect', bingTarget);
    if (!one) return false;
    if (one.inputTranslit) captureInputTranslit([item], one.inputTranslit);
    const cleaned = one.translated ? one.translated.replace(/\r?\n+/g, ' ').trim() : '';
    if (cleaned) {
      translations[item.idx] = cleaned;
      if (one.lang) {
        lineLangs[item.idx] = one.lang;
        langCounts.set(one.lang, (langCounts.get(one.lang) || 0) + 1);
      }
      return true;
    }
    return false;
  }

  async function runChunk(items, depth = 0) {
    if (isProviderCooledDown('bing') || items.length === 0) return false;
    if (items.length === 1) return translateSingleItem(items[0]);

    // Tag lines with [1]..[N] so Bing's translator preserves exact line boundaries
    const payload = items.map((it, i) => `[${i + 1}] ${it.text}`).join('\n');
    const r = await callBingTranslateV3(payload, 'auto-detect', bingTarget);
    if (!r) return false;
    if (r.lang) {
      langCounts.set(r.lang, (langCounts.get(r.lang) || 0) + items.length);
    }
    if (r.inputTranslit) captureInputTranslit(items, r.inputTranslit);

    const parsed = parseNumberedLines(r.translated, items.length);
    if (parsed) {
      let wroteAny = false;
      for (let i = 0; i < items.length; i += 1) {
        if (parsed.lines[i]) {
          translations[items[i].idx] = parsed.lines[i];
          if (r.lang && !lineLangs[items[i].idx]) lineLangs[items[i].idx] = r.lang;
          wroteAny = true;
        }
      }
      if (parsed.complete) return true;
      const missingItems = parsed.missing.map((i) => items[i]);
      if (missingItems.length <= 3) {
        const resList = await runWithConcurrency(missingItems, 3, translateSingleItem, () => isProviderCooledDown('bing'));
        return wroteAny || resList.some(Boolean);
      }
      if (depth < 2) {
        const retryOk = await runChunk(missingItems, depth + 1);
        return wroteAny || retryOk;
      }
      return wroteAny;
    }

    const split = splitLinesKeepCount(r.translated, items.length);
    if (split) {
      for (let i = 0; i < items.length; i += 1) {
        translations[items[i].idx] = stripLineNumberPrefix(split[i]);
        if (r.lang && !lineLangs[items[i].idx]) lineLangs[items[i].idx] = r.lang;
      }
      return true;
    }

    if (items.length > 2 && depth < 2) {
      const mid = Math.ceil(items.length / 2);
      const [okL, okR] = await Promise.all([
        runChunk(items.slice(0, mid), depth + 1),
        runChunk(items.slice(mid), depth + 1)
      ]);
      return okL || okR;
    }

    const resList = await runWithConcurrency(items, 3, translateSingleItem, () => isProviderCooledDown('bing'));
    return resList.some(Boolean);
  }

  const chunkResults = await runWithConcurrency(
    chunks,
    3,
    (chunk) => runChunk(chunk, 0),
    () => isProviderCooledDown('bing')
  );
  anySucceeded = chunkResults.some(Boolean);

  if (!anySucceeded) return null;
  let dominantLang = '';
  let maxCount = 0;
  for (const [code, count] of langCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      dominantLang = code;
    }
  }
  return { lang: dominantLang, lineLangs, translations, romanized: inputRomanized };
}

async function transliterateLinesBing(texts, lineLangs, dominantLang, skipMask = null) {
  if (isProviderCooledDown('bing')) return new Array(texts.length).fill('');
  const auth = await getBingAuth(false);
  if (!auth) return new Array(texts.length).fill('');

  const romanized = new Array(texts.length).fill('');
  const groups = new Map();

  for (let i = 0; i < texts.length; i += 1) {
    if (skipMask && skipMask[i]) continue;
    const spec = detectMsTranslitSpec(texts[i], lineLangs[i] || '', dominantLang);
    if (!spec) continue;
    if (!groups.has(spec.lang)) groups.set(spec.lang, []);
    groups.get(spec.lang).push({ idx: i, text: texts[i] });
  }

  async function translitSingleItem(langCode, item) {
    if (isProviderCooledDown('bing')) return false;
    const one = await callBingTranslateV3(item.text, langCode, langCode);
    const oneRm = one ? (one.inputTranslit || one.translit).replace(/\r?\n+/g, ' ').trim() : '';
    if (oneRm && !hasNonLatinLetters(oneRm)) {
      romanized[item.idx] = oneRm;
      return true;
    }
    return false;
  }

  async function runTranslitChunk(langCode, items, depth = 0) {
    if (isProviderCooledDown('bing') || items.length === 0) return false;
    if (items.length === 1) return translitSingleItem(langCode, items[0]);
    // Translating fromLang=X -> to=X on Bing ttranslatev3 returns data[1].inputTransliteration (preserving \n)
    const r = await callBingTranslateV3(items.map((it) => it.text).join('\n'), langCode, langCode);
    const rawRm = r ? (r.inputTranslit || r.translit) : '';
    if (!rawRm) return false;

    const rm = splitLinesKeepCount(rawRm, items.length);
    if (rm) {
      let accepted = false;
      for (let i = 0; i < items.length; i += 1) {
        const candidate = (rm[i] || '').trim();
        if (candidate && !hasNonLatinLetters(candidate)) {
          romanized[items[i].idx] = candidate;
          accepted = true;
        }
      }
      if (accepted) return true;
    }

    if (items.length > 2 && depth < 2) {
      const mid = Math.ceil(items.length / 2);
      const [okL, okR] = await Promise.all([
        runTranslitChunk(langCode, items.slice(0, mid), depth + 1),
        runTranslitChunk(langCode, items.slice(mid), depth + 1)
      ]);
      return okL || okR;
    }

    const resList = await runWithConcurrency(
      items,
      3,
      (item) => translitSingleItem(langCode, item),
      () => isProviderCooledDown('bing')
    );
    return resList.some(Boolean);
  }

  const tasks = [];
  for (const [langCode, items] of groups.entries()) {
    const subChunks = chunkTexts(items.map((x) => x.text), 650, 12);
    let offset = 0;
    for (const sc of subChunks) {
      const sliceItems = items.slice(offset, offset + sc.length);
      offset += sc.length;
      tasks.push({ langCode, sliceItems });
    }
  }

  await runWithConcurrency(
    tasks,
    3,
    (task) => runTranslitChunk(task.langCode, task.sliceItems, 0),
    () => isProviderCooledDown('bing')
  );

  return romanized;
}

/* ---------- Google Translate fallback (keyless gtx with 429 circuit-breaker) ---------- */

async function translateTextGoogle(text, target) {
  for (const host of GOOGLE_TRANSLATE_HOSTS) {
    if (isProviderCooledDown(host.key)) continue;
    const params = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: target, dj: '1' });
    params.append('dt', 't');
    params.append('dt', 'rm');
    const url = `${host.url}?${params.toString()}`;
    try {
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        timeoutMs: GOOGLE_TIMEOUT_MS,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json'
        },
        body: new URLSearchParams({ q: text }).toString()
      });
      if (res.status === 429 || res.status === 403) {
        setProviderCooldown(host.key, RATE_LIMIT_COOLDOWN_MS);
        continue;
      }
      if (!res.ok) continue;
      const rawText = await res.text();
      if (!rawText || rawText.trim().startsWith('<')) {
        setProviderCooldown(host.key, RATE_LIMIT_COOLDOWN_MS);
        continue;
      }
      const data = JSON.parse(rawText);
      const sentences = Array.isArray(data && data.sentences) ? data.sentences : [];
      let translated = '';
      let romanized = '';
      for (const s of sentences) {
        if (typeof s.trans === 'string') translated += s.trans;
        if (typeof s.src_translit === 'string') romanized += s.src_translit;
      }
      return { translated, romanized, lang: normalizeLangCode(data && data.src) };
    } catch (_err) {
      setProviderCooldown(host.key, NETWORK_ERROR_COOLDOWN_MS);
      continue;
    }
  }
  return null;
}

function splitLinesKeepCount(text, count) {
  const cleaned = String(text || '').replace(/\r\n/g, '\n').replace(/\n+$/, '');
  const parts = cleaned.split('\n');
  if (parts.length === count) return parts.map((p) => p.trim());
  return null;
}

async function translateLinesGoogle(texts, target) {
  if (GOOGLE_TRANSLATE_HOSTS.every((h) => isProviderCooledDown(h.key))) return null;
  const chunks = chunkTexts(texts, GOOGLE_CHUNK_CHARS, GOOGLE_CHUNK_LINES);
  const translations = new Array(texts.length).fill('');
  const romanized = new Array(texts.length).fill('');
  let detectedLang = '';
  let anySucceeded = false;

  async function runChunk(items, depth = 0) {
    if (GOOGLE_TRANSLATE_HOSTS.every((h) => isProviderCooledDown(h.key))) return false;
    const r = await translateTextGoogle(items.map((it) => it.text).join('\n'), target);
    if (!r) return false;
    if (!detectedLang && r.lang) detectedLang = r.lang;

    const tr = splitLinesKeepCount(r.translated, items.length);
    const rm = r.romanized ? splitLinesKeepCount(r.romanized, items.length) : null;

    if (tr) {
      for (let i = 0; i < items.length; i += 1) {
        translations[items[i].idx] = tr[i] || '';
        if (rm) romanized[items[i].idx] = rm[i] || '';
      }
      return true;
    }

    // Only binary-split if translation alignment itself broke, with strict depth cap to avoid 429 storms
    if (items.length > 1 && depth < 2) {
      const mid = Math.ceil(items.length / 2);
      const [okL, okR] = await Promise.all([
        runChunk(items.slice(0, mid), depth + 1),
        runChunk(items.slice(mid), depth + 1)
      ]);
      return okL || okR;
    }

    // Best-effort alignment for single/remaining lines
    const rawTr = String(r.translated || '').replace(/\r\n/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
    if (items.length === 1) {
      translations[items[0].idx] = rawTr.join(' ');
      if (r.romanized) romanized[items[0].idx] = String(r.romanized).replace(/\r?\n+/g, ' ').trim();
      return Boolean(translations[items[0].idx] || romanized[items[0].idx]);
    }
    return false;
  }

  const chunkResults = await runWithConcurrency(
    chunks,
    2,
    (chunk) => runChunk(chunk, 0),
    () => GOOGLE_TRANSLATE_HOSTS.every((h) => isProviderCooledDown(h.key))
  );
  anySucceeded = chunkResults.some(Boolean);

  if (!anySucceeded) return null;
  return { lang: detectedLang, translations, romanized };
}

/* ---------- Built-in local algorithmic transliteration fallback ---------- */

const HANGUL_L = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HANGUL_V = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HANGUL_T = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'l', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

function romanizeHangul(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0xAC00 && code <= 0xD7A3) {
      const sIdx = code - 0xAC00;
      const l = Math.floor(sIdx / 588);
      const v = Math.floor((sIdx % 588) / 28);
      const t = sIdx % 28;
      out += HANGUL_L[l] + HANGUL_V[v] + HANGUL_T[t];
    } else {
      out += str[i];
    }
  }
  return out;
}

const KANA_DIGRAPHS = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo', ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', うぃ: 'wi', うぇ: 'we', うぉ: 'wo', ヴぁ: 'va', ヴぃ: 'vi', ヴぇ: 've', ヴぉ: 'vo'
};

const KANA_SINGLES = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ペ: 'pe', ぽ: 'po', ぺ: 'pe',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ヴ: 'vu'
};

function katakanaToHiragana(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0x30A1 && code <= 0x30F6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += str[i];
    }
  }
  return out;
}

function romanizeKanaOnly(str) {
  const hira = katakanaToHiragana(str);
  let out = '';
  let geminate = false;
  for (let i = 0; i < hira.length; i += 1) {
    const ch = hira[i];
    if (ch === 'っ') {
      geminate = true;
      continue;
    }
    if (ch === 'ー') {
      const m = out.match(/[aeiou]$/i);
      if (m) out += m[0];
      continue;
    }
    const pair = hira.slice(i, i + 2);
    let rom = KANA_DIGRAPHS[pair];
    if (rom) {
      i += 1;
    } else {
      rom = KANA_SINGLES[ch];
    }
    if (rom) {
      if (geminate) {
        out += rom.startsWith('ch') ? 't' : rom[0];
        geminate = false;
      }
      out += rom;
    } else {
      geminate = false;
      out += ch;
    }
  }
  return out;
}

const CYRILLIC_TO_LATIN = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u', ђ: 'dj', ј: 'j', љ: 'lj', њ: 'nj', ћ: 'c', џ: 'dz',
  ә: 'a', ғ: 'gh', қ: 'q', ң: 'ng', ө: 'o', ұ: 'u', ү: 'u', һ: 'h'
};

const GREEK_TO_LATIN = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i',
  κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's',
  τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o'
};

const GEORGIAN_TO_LATIN = {
  ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i',
  კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's',
  ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts',
  ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h'
};

const ARMENIAN_TO_LATIN = {
  ա: 'a', բ: 'b', գ: 'g', դ: 'd', ե: 'e', զ: 'z', է: 'e', ը: 'y', թ: 't',
  ժ: 'zh', ի: 'i', լ: 'l', խ: 'kh', ծ: 'ts', կ: 'k', հ: 'h', ձ: 'dz', ղ: 'gh',
  ճ: 'ch', մ: 'm', յ: 'y', ն: 'n', շ: 'sh', ո: 'o', չ: 'ch', պ: 'p', ջ: 'j',
  ռ: 'r', ս: 's', վ: 'v', տ: 't', ր: 'r', ց: 'ts', ւ: 'v', փ: 'p', ք: 'k',
  օ: 'o', ֆ: 'f', և: 'ev'
};

function mapCharsWithCase(str, table) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    const lower = ch.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(table, lower)) {
      const rep = table[lower];
      if (!rep) continue;
      if (ch !== lower && ch === ch.toUpperCase()) {
        out += rep[0].toUpperCase() + rep.slice(1);
      } else {
        out += rep;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function localRomanizeLine(line) {
  const s = String(line || '').trim();
  if (!s || !hasNonLatinLetters(s)) return '';
  let cur = s;
  let changed = false;

  if (/[\uAC00-\uD7A3]/.test(cur)) {
    cur = romanizeHangul(cur);
    changed = true;
  }
  // Only apply local kana romanization if there are NO Kanji characters left
  if (/[\u3040-\u30FF]/.test(cur) && !/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(cur)) {
    cur = romanizeKanaOnly(cur);
    changed = true;
  }
  if (/[\u0400-\u04FF]/.test(cur)) {
    cur = mapCharsWithCase(cur, CYRILLIC_TO_LATIN);
    changed = true;
  }
  if (/[\u0370-\u03FF\u1F00-\u1FFF]/.test(cur)) {
    const baseGreek = cur.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    cur = mapCharsWithCase(baseGreek, GREEK_TO_LATIN);
    changed = true;
  }
  if (/[\u10A0-\u10FF]/.test(cur)) {
    cur = mapCharsWithCase(cur, GEORGIAN_TO_LATIN);
    changed = true;
  }
  if (/[\u0530-\u058F]/.test(cur)) {
    cur = mapCharsWithCase(cur, ARMENIAN_TO_LATIN);
    changed = true;
  }

  return changed ? cur.replace(/\s+/g, ' ').trim() : '';
}

async function translateLyricLines(lines, target = 'en', options = {}) {
  const needTranslate = options.needTranslate !== false;
  const needRomanize = options.needRomanize !== false;
  const src = Array.isArray(lines) ? lines.map((l) => String(l || '').replace(/\s+/g, ' ').trim()) : [];
  const lineToUniqueIdx = new Array(src.length).fill(-1);
  const uniqueTexts = [];
  const uniqueMap = new Map();

  for (let i = 0; i < src.length; i += 1) {
    const t = src[i];
    if (!t) continue;
    const key = t;
    let uIdx = uniqueMap.get(key);
    if (uIdx === undefined) {
      uIdx = uniqueTexts.length;
      uniqueMap.set(key, uIdx);
      uniqueTexts.push(t);
    }
    lineToUniqueIdx[i] = uIdx;
  }
  if (uniqueTexts.length === 0) return { ok: false };

  let uTrans = new Array(uniqueTexts.length).fill('');
  let uRoman = new Array(uniqueTexts.length).fill('');
  let uLineLangs = new Array(uniqueTexts.length).fill('');
  let lang = '';
  let gotAnyTranslation = false;

  // Pre-fill deterministic local scripts (Cyrillic, pure Kana, Greek, Georgian, Armenian) in <1ms
  for (let i = 0; i < uniqueTexts.length; i += 1) {
    if (isDeterministicLocalScript(uniqueTexts[i])) {
      const localRm = localRomanizeLine(uniqueTexts[i]);
      if (localRm) uRoman[i] = localRm;
    }
  }

  const inferredLang = inferDominantLangFromTexts(uniqueTexts);

  if (needTranslate) {
    // 1) Primary: Bing Web Translator (ttranslatev3, VPN-friendly)
    const bingRes = await translateLinesBing(uniqueTexts, target);
    if (bingRes) {
      uTrans = bingRes.translations;
      uLineLangs = bingRes.lineLangs;
      lang = bingRes.lang || '';
      gotAnyTranslation = uTrans.some(Boolean);
      if (Array.isArray(bingRes.romanized)) {
        for (let i = 0; i < uniqueTexts.length; i += 1) {
          if (!uRoman[i] && bingRes.romanized[i]) uRoman[i] = bingRes.romanized[i];
        }
      }
    }

    // 2) Fallback: Google Translate if Bing translation failed
    if (!gotAnyTranslation) {
      const gRes = await translateLinesGoogle(uniqueTexts, target);
      if (gRes) {
        uTrans = gRes.translations;
        lang = lang || gRes.lang || '';
        gotAnyTranslation = uTrans.some(Boolean);
        for (let i = 0; i < uniqueTexts.length; i += 1) {
          if (!uRoman[i] && gRes.romanized[i]) uRoman[i] = gRes.romanized[i];
        }
      }
    }
  }

  if (needRomanize) {
    const skipMask = uniqueTexts.map((t, i) => Boolean(uRoman[i]) || !hasNonLatinLetters(t));
    if (skipMask.some((skip) => !skip)) {
      const bingRm = await transliterateLinesBing(uniqueTexts, uLineLangs, lang || inferredLang, skipMask);
      for (let i = 0; i < uniqueTexts.length; i += 1) {
        if (!uRoman[i] && bingRm[i]) uRoman[i] = bingRm[i];
      }

      const missingRomanIndices = [];
      for (let i = 0; i < uniqueTexts.length; i += 1) {
        if (hasNonLatinLetters(uniqueTexts[i]) && !uRoman[i]) {
          missingRomanIndices.push(i);
        }
      }

      if (missingRomanIndices.length > 0 && !GOOGLE_TRANSLATE_HOSTS.every((h) => isProviderCooledDown(h.key))) {
        const subsetTexts = missingRomanIndices.map((i) => uniqueTexts[i]);
        const gRmRes = await translateLinesGoogle(subsetTexts, target);
        if (gRmRes) {
          if (!lang && gRmRes.lang) lang = gRmRes.lang;
          for (let j = 0; j < missingRomanIndices.length; j += 1) {
            const k = missingRomanIndices[j];
            if (!uRoman[k] && gRmRes.romanized[j]) uRoman[k] = gRmRes.romanized[j];
          }
        }
      }
    }

    // Final offline safety net: local algorithmic transliteration for remaining non-Latin lines
    for (let i = 0; i < uniqueTexts.length; i += 1) {
      if (!uRoman[i] && hasNonLatinLetters(uniqueTexts[i])) {
        const localRm = localRomanizeLine(uniqueTexts[i]);
        if (localRm) uRoman[i] = localRm;
      }
    }
  }

  const translations = new Array(src.length).fill('');
  const romanized = new Array(src.length).fill('');
  const fullLineLangs = new Array(src.length).fill('');
  for (let origIdx = 0; origIdx < src.length; origIdx += 1) {
    const k = lineToUniqueIdx[origIdx];
    if (k < 0) continue;
    const orig = src[origIdx];
    const t = (uTrans[k] || '').trim();
    translations[origIdx] = t && t.toLowerCase() !== orig.toLowerCase() ? t : '';
    const r = (uRoman[k] || '').trim();
    romanized[origIdx] = r && r.toLowerCase() !== orig.toLowerCase() ? r : '';
    fullLineLangs[origIdx] = uLineLangs[k] || '';
  }

  const allNonLatinRomanized = uniqueTexts.every((t, i) => !hasNonLatinLetters(t) || Boolean(uRoman[i]));
  const hasTranslations = Boolean(needTranslate && (translations.some(Boolean) || gotAnyTranslation));
  const hasRomanized = Boolean(needRomanize || allNonLatinRomanized);
  const ok = hasTranslations || (needRomanize && (romanized.some(Boolean) || !uniqueTexts.some(hasNonLatinLetters)));
  if (!ok) return { ok: false };
  return {
    ok: true,
    lang: lang || inferredLang,
    lineLangs: fullLineLangs,
    translations,
    romanized,
    hasTranslations,
    hasRomanized
  };
}

function respondAsync(promise, sendResponse) {
  promise
    .then((result) => {
      try { sendResponse(result); } catch (_err) { /* channel closed */ }
    })
    .catch(() => {
      try { sendResponse({ ok: false }); } catch (_err) { /* ignore */ }
    });
  return true;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;
  if (message.type === 'AURA_TRANSLATE_LYRICS') {
    const target = /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(String(message.target || '')) ? message.target : 'en';
    return respondAsync(
      translateLyricLines(message.lines, target, {
        needTranslate: message.needTranslate !== false,
        needRomanize: message.needRomanize !== false
      }),
      sendResponse
    );
  }
  if (message.type === 'AURA_SEARCH_LYRICS') {
    return respondAsync(searchAllProviders(message.query, {
      duration: Number.isFinite(message.duration) ? message.duration : 0,
      trackTitle: String(message.trackTitle || '').trim(),
      trackArtist: String(message.trackArtist || '').trim()
    }), sendResponse);
  }
  if (message.type === 'AURA_RESOLVE_LYRIC_CANDIDATE') {
    return respondAsync(resolveLyricCandidate(message.candidate), sendResponse);
  }
  if (message.type === 'AURA_FETCH_LYRICS') {
    return respondAsync(fetchLyricsWithFallback(message), sendResponse);
  }
  return false;
});
