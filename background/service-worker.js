'use strict';

const LRCLIB_BASE = 'https://lrclib.net/api';
const LASTWAVE_BASE = 'https://clashgram.org';
const KARALYR_BASE = 'https://karalyr.com/api';
const NETEASE_BASE = 'https://music.163.com/api';
const LYRICSOVH_BASE = 'https://api.lyrics.ovh';
const CLIENT_ID = 'YT-Music-Aura/0.14';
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
  const hasDur = !ignoreDuration && Number.isFinite(duration) && duration > 0;
  const wantTitle = String(options.title || '');
  const wantArtist = String(options.artist || '');

  const scored = list
    .filter((item) => item && !item.instrumental && (item.syncedLyrics || item.plainLyrics))
    .map((item) => {
      const hasSynced = Boolean(item.syncedLyrics && item.syncedLyrics.trim());
      const itemDur = Number(item.duration);
      const durDiff = hasDur && Number.isFinite(itemDur) && itemDur > 0
        ? Math.abs(itemDur - duration)
        : 9999;
      let score = options.plainOnly ? 20 : (hasSynced ? 100 : 10);
      if (hasDur && Number.isFinite(itemDur) && itemDur > 0) {
        if (durDiff <= 3) score += 60;
        else if (durDiff <= 8) score += 45;
        else if (durDiff <= 15) score += 25;
        else if (durDiff <= 30) score += 5;
        else score -= 30;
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

async function queryLrclib({ title, artist, album, duration, ignoreDuration = false, plainOnly = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;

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
      if (exact.syncedLyrics && exact.syncedLyrics.trim()) {
        return {
          ok: true,
          syncedLyrics: exact.syncedLyrics,
          plainLyrics: exact.plainLyrics || lrcToPlain(exact.syncedLyrics),
          source: 'lrclib',
          networkError: false
        };
      }
      if (exact.plainLyrics && exact.plainLyrics.trim()) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: exact.plainLyrics.trim(),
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
      plainOnly,
      title: cleanTitle,
      artist: cleanArtist
    });
    if (best && best.syncedLyrics && best.syncedLyrics.trim()) {
      return {
        ok: true,
        syncedLyrics: best.syncedLyrics,
        plainLyrics: best.plainLyrics || lrcToPlain(best.syncedLyrics),
        source: 'lrclib',
        networkError: false
      };
    }
    if (best && best.plainLyrics && !plainFallback) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: best.plainLyrics.trim(),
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
        source: 'lrclib',
        networkError: false
      };
    }
    if (broadBest.plainLyrics && !plainFallback) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: broadBest.plainLyrics.trim(),
        source: 'lrclib',
        networkError: false
      };
    }
  }

  if (plainFallback) return plainFallback;
  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 2: Lastwave (clashgram.org) ---------- */

async function queryLastwave({ title, artist, album, duration, videoId, ignoreDuration = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const cleanVid = String(videoId || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
  const headers = { 'X-Client-ID': CLIENT_ID };

  let hadNetworkError = false;

  // 1. Direct lookup by YouTube video ID when available (skip in mashup mode)
  if (cleanVid && !ignoreDuration) {
    const vidRes = await fetchJson(`${LASTWAVE_BASE}/v1/lyrics?yt_id=${encodeURIComponent(cleanVid)}`, { headers });
    if (vidRes.networkError) hadNetworkError = true;
    if (vidRes.ok && vidRes.data && Array.isArray(vidRes.data.lines)) {
      const converted = lastwaveLinesToLyrics(vidRes.data.lines);
      if (converted.syncedLyrics || converted.plainLyrics) {
        return {
          ok: true,
          syncedLyrics: converted.syncedLyrics,
          plainLyrics: converted.plainLyrics,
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
        if (!ignoreDuration && roundedDur > 0 && durSec > 0) {
          const diff = Math.abs(durSec - roundedDur);
          if (diff <= 4) score += 50;
          else if (diff <= 10) score += 30;
          else if (diff > 30) score -= 25;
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

async function queryKaralyr({ title, artist, album, duration, videoId, ignoreDuration = false, plainOnly = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const cleanAlbum = String(album || '').trim();
  const cleanVid = String(videoId || '').trim();
  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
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
      if (d.syncedLyrics && d.syncedLyrics.trim()) {
        return {
          ok: true,
          syncedLyrics: d.syncedLyrics.trim(),
          plainLyrics: String(d.plainLyrics || lrcToPlain(d.syncedLyrics)).trim(),
          source: 'karalyr',
          networkError: false
        };
      }
      if (d.plainLyrics && d.plainLyrics.trim()) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: d.plainLyrics.trim(),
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
          source: 'karalyr',
          networkError: false
        };
      }
      if (best.plainLyrics && best.plainLyrics.trim() && !plainFallback) {
        plainFallback = {
          ok: true,
          syncedLyrics: '',
          plainLyrics: best.plainLyrics.trim(),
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

async function queryNetEase({ title, artist, duration, ignoreDuration = false }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  if (!q) return { ok: false, networkError: false };

  const roundedDur = !ignoreDuration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0;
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
    if (!ignoreDuration && roundedDur > 0 && durSec > 0) {
      const diff = Math.abs(durSec - roundedDur);
      if (diff <= 4) score += 50;
      else if (diff <= 10) score += 30;
      else if (diff <= 20) score += 10;
      else if (diff > 35) score -= 25;
    }
    return { song, score };
  });
  scored.sort((a, b) => b.score - a.score);

  // Try top 2 matches
  const tries = scored.slice(0, 2);
  let plainFallback = null;
  for (const { song } of tries) {
    if (!song || !song.id) continue;
    const lrcRes = await fetchNetEaseLyricById(song.id);
    if (lrcRes.networkError) hadNetworkError = true;
    if (lrcRes.ok) {
      if (lrcRes.syncedLyrics) return lrcRes;
      if (!plainFallback) plainFallback = lrcRes;
    }
  }

  if (plainFallback) return plainFallback;
  return { ok: false, networkError: hadNetworkError };
}

/* ---------- Provider 5: Lyrics.ovh (plain text last resort) ---------- */

async function queryLyricsOvh({ title, artist }) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  if (!cleanTitle) return { ok: false, networkError: false };

  let hadNetworkError = false;

  if (cleanArtist) {
    const url = `${LYRICSOVH_BASE}/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
    const res = await fetchJson(url);
    if (res.networkError) hadNetworkError = true;
    const text = res.ok && res.data && res.data.lyrics ? cleanLyricsOvhText(res.data.lyrics) : '';
    if (text) {
      return { ok: true, syncedLyrics: '', plainLyrics: text, source: 'lyricsovh', networkError: false };
    }
  } else {
    // Use suggest endpoint to infer artist + title when artist is omitted
    const sugRes = await fetchJson(`${LYRICSOVH_BASE}/suggest/${encodeURIComponent(cleanTitle)}`);
    if (sugRes.networkError) hadNetworkError = true;
    const items = Array.isArray(sugRes.data && sugRes.data.data) ? sugRes.data.data : [];
    const top = items.find((it) => it && it.title && it.artist && it.artist.name);
    if (top) {
      const url = `${LYRICSOVH_BASE}/v1/${encodeURIComponent(top.artist.name)}/${encodeURIComponent(top.title)}`;
      const res = await fetchJson(url);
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

async function runLyricsCascade({ title, artist, album, duration, videoId, ignoreDuration = false, plainOnly = false }) {
  let anyNetworkError = false;
  let plainFallback = null;

  const rememberPlain = (res) => {
    if (!plainFallback && res && res.ok && (res.plainLyrics || res.syncedLyrics)) {
      plainFallback = {
        ok: true,
        syncedLyrics: '',
        plainLyrics: res.plainLyrics || lrcToPlain(res.syncedLyrics || ''),
        source: res.source,
        networkError: false
      };
    }
  };

  // 1. LRCLIB
  const lrclib = await queryLrclib({ title, artist, album, duration, ignoreDuration, plainOnly });
  if (lrclib.networkError) anyNetworkError = true;
  if (lrclib.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: lrclib.plainLyrics || lrcToPlain(lrclib.syncedLyrics),
        source: 'lrclib',
        networkError: false
      };
    }
    if (lrclib.syncedLyrics) return lrclib;
    rememberPlain(lrclib);
  }

  // 2. Lastwave (clashgram.org)
  const lastwave = await queryLastwave({ title, artist, album, duration, videoId, ignoreDuration });
  if (lastwave.networkError) anyNetworkError = true;
  if (lastwave.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: lastwave.plainLyrics || lrcToPlain(lastwave.syncedLyrics),
        source: 'lastwave',
        networkError: false
      };
    }
    if (lastwave.syncedLyrics) return lastwave;
    rememberPlain(lastwave);
  }

  // 3. Karalyr (karalyr.com)
  const karalyr = await queryKaralyr({ title, artist, album, duration, videoId, ignoreDuration, plainOnly });
  if (karalyr.networkError) anyNetworkError = true;
  if (karalyr.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: karalyr.plainLyrics || lrcToPlain(karalyr.syncedLyrics),
        source: 'karalyr',
        networkError: false
      };
    }
    if (karalyr.syncedLyrics) return karalyr;
    rememberPlain(karalyr);
  }

  // 4. NetEase (synced LRC)
  const netease = await queryNetEase({ title, artist, duration, ignoreDuration });
  if (netease.networkError) anyNetworkError = true;
  if (netease.ok) {
    if (plainOnly) {
      return {
        ok: true,
        syncedLyrics: '',
        plainLyrics: netease.plainLyrics || lrcToPlain(netease.syncedLyrics),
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

function buildMashupQueries(rawTitle) {
  const cleaned = stripMashupNoise(rawTitle);
  if (!cleaned) return [];

  const queries = [];
  const seen = new Set();
  const addQuery = (artist, title) => {
    const a = String(artist || '').trim();
    const t = String(title || '').trim();
    if (!t || t.length < 2) return;
    const key = `${a.toLowerCase()}|${t.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    queries.push({ artist: a, title: t });
  };

  // Split by mashup separators: ×, " x ", " х ", " vs ", " + ", " / "
  const parts = cleaned
    .split(/\s*(?:×|\bvs\.?\b|\s+[xх]\s+|\s+\+\s+|\s+\/\s+)\s*/i)
    .map((p) => p.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    // 1. If any part itself has "Artist - Title", prioritize those directly
    for (const p of parts) {
      const dashMatch = p.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      if (dashMatch) {
        addQuery(dashMatch[1], dashMatch[2]);
      }
    }

    // 2. Check for script boundary in later parts (e.g. "Face" × "Molchat Doma Юморист" -> "Face" + "Юморист")
    for (let i = 0; i < parts.length; i += 1) {
      const scriptSplit = splitByScriptBoundary(parts[i]);
      if (scriptSplit) {
        // Pair tail (likely song title) with every other short part (likely vocal artist)
        for (let j = 0; j < parts.length; j += 1) {
          if (j === i) continue;
          const otherWords = parts[j].split(/\s+/).filter(Boolean);
          if (otherWords.length <= 3) {
            addQuery(parts[j], scriptSplit.tail);
          }
        }
        addQuery(scriptSplit.head, scriptSplit.tail);
      }
    }

    // 3. If part[0] is short (1-2 words, likely artist A) and part[1] has >= 3 words,
    //    try pairing part[0] with trailing 1-2 words of part[1]
    const p0Words = parts[0].split(/\s+/).filter(Boolean);
    const p1Words = parts[1].split(/\s+/).filter(Boolean);
    if (p0Words.length <= 2 && p1Words.length >= 3) {
      addQuery(parts[0], p1Words.slice(-1).join(' '));
      addQuery(parts[0], p1Words.slice(-2).join(' '));
    }

    // 4. Try each multi-word part as a standalone search query
    for (const p of parts) {
      if (p.split(/\s+/).length >= 2) {
        addQuery('', p);
      }
    }

    // 5. Try combined without separators
    addQuery('', parts.join(' '));
  } else {
    // Single track reupload / slowed / reverb / doomer without mashup separator
    const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashMatch) {
      addQuery(dashMatch[1], dashMatch[2]);
    }
    const scriptSplit = splitByScriptBoundary(cleaned);
    if (scriptSplit) {
      addQuery(scriptSplit.head, scriptSplit.tail);
    }
    addQuery('', cleaned);
  }

  return queries.slice(0, 6);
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

  // Mashup / fan-reupload plain-text fallback
  if (looksLikeMashupOrFanUpload(rawTitle, rawArtist)) {
    const candidates = buildMashupQueries(rawTitle);
    for (const cand of candidates) {
      const mashupRes = await runLyricsCascade({
        title: cand.title,
        artist: cand.artist,
        album: '',
        duration: 0,
        videoId: '',
        ignoreDuration: true,
        plainOnly: true
      });
      if (mashupRes.networkError) anyNetworkError = true;
      if (mashupRes.ok && mashupRes.plainLyrics) {
        return {
          ok: true,
          syncedLyrics: '',
          plainLyrics: mashupRes.plainLyrics,
          source: mashupRes.source,
          isMashup: true,
          networkError: false
        };
      }
    }
  }

  return { ok: false, networkError: anyNetworkError };
}

/* ---------- Manual search across all providers ---------- */

async function searchAllProviders(rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return { ok: true, results: [], networkError: false };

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

  const anyNetworkError = Boolean(
    lrclibRes.networkError && lastwaveRes.networkError && karalyrRes.networkError && neteaseRes.networkError && ovhRes.networkError
  );

  const results = [];
  const seen = new Set();
  const pushUnique = (item) => {
    if (!item || !item.title) return;
    const key = `${item.source}|${item.title.toLowerCase()}|${item.artist.toLowerCase()}|${Math.round(item.duration || 0)}|${item.hasSynced ? 1 : 0}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  // 1. LRCLIB
  if (lrclibRes.ok && Array.isArray(lrclibRes.data)) {
    for (const it of lrclibRes.data.slice(0, 12)) {
      if (!it || it.instrumental || (!it.syncedLyrics && !it.plainLyrics)) continue;
      const synced = String(it.syncedLyrics || '').trim();
      const plain = String(it.plainLyrics || lrcToPlain(synced)).trim();
      pushUnique({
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
    pushUnique({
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
    pushUnique({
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
    pushUnique({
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

  // 5. Lyrics.ovh suggest (plain text)
  const ovhItems = Array.isArray(ovhRes.data && ovhRes.data.data) ? ovhRes.data.data : [];
  for (const it of ovhItems.slice(0, 5)) {
    if (!it || !it.title || !it.artist || !it.artist.name) continue;
    pushUnique({
      id: `lyricsovh:${it.id || `${it.artist.name}|${it.title}`}`,
      source: 'lyricsovh',
      title: String(it.title || '').trim(),
      artist: String(it.artist.name || '').trim(),
      album: String((it.album && it.album.title) || '').trim(),
      duration: Number(it.duration) || 0,
      hasSynced: false,
      syncedLyrics: '',
      plainLyrics: '',
      needsResolve: true,
      providerId: it.id || ''
    });
  }

  // Prioritize synced sources first, then plain
  const sourceRank = { lrclib: 0, lastwave: 1, karalyr: 2, netease: 3, lyricsovh: 4 };
  results.sort((a, b) => {
    if (a.hasSynced !== b.hasSynced) return a.hasSynced ? -1 : 1;
    return (sourceRank[a.source] ?? 9) - (sourceRank[b.source] ?? 9);
  });

  return { ok: true, results: results.slice(0, 28), networkError: anyNetworkError };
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

  if (candidate.source === 'netease' && candidate.providerId) {
    return fetchNetEaseLyricById(candidate.providerId);
  }

  if (candidate.source === 'lyricsovh') {
    return queryLyricsOvh({ title: candidate.title, artist: candidate.artist });
  }

  if (candidate.source === 'karalyr') {
    return queryKaralyr({ title: candidate.title, artist: candidate.artist, duration: candidate.duration });
  }

  return { ok: false };
}

/* ---------- Lyrics translation (Google Translate, keyless gtx endpoint) ---------- */

const TRANSLATE_BASE = 'https://translate.googleapis.com/translate_a/single';
const TRANSLATE_CHUNK_CHARS = 1800;

async function translateText(text, target) {
  const params = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: target, dj: '1' });
  params.append('dt', 't');
  params.append('dt', 'rm');
  const url = `${TRANSLATE_BASE}?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ q: text }).toString()
    });
    if (!res.ok) return null;
    const data = await res.json();
    // dj=1 -> { sentences: [{trans, orig} | {translit, src_translit}], src: 'ja' }
    const sentences = Array.isArray(data && data.sentences) ? data.sentences : [];
    let translated = '';
    let romanized = '';
    for (const s of sentences) {
      if (typeof s.trans === 'string') translated += s.trans;
      if (typeof s.src_translit === 'string') romanized += s.src_translit;
    }
    return { translated, romanized, lang: String((data && data.src) || '') };
  } catch (_err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function splitLinesKeepCount(text, count) {
  const parts = String(text || '').split(/\r?\n/);
  if (parts.length === count) return parts.map((p) => p.trim());
  return null;
}

async function translateLyricLines(lines, target = 'en') {
  const src = Array.isArray(lines) ? lines.map((l) => String(l || '').replace(/\s+/g, ' ').trim()) : [];
  const idx = [];
  const texts = [];
  src.forEach((t, i) => {
    if (t) {
      idx.push(i);
      texts.push(t);
    }
  });
  if (texts.length === 0) return { ok: false };

  // Chunk by characters to stay within request limits
  const chunks = [];
  let cur = [];
  let len = 0;
  for (const t of texts) {
    if (cur.length && len + t.length + 1 > TRANSLATE_CHUNK_CHARS) {
      chunks.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(t);
    len += t.length + 1;
  }
  if (cur.length) chunks.push(cur);

  async function translateChunkAdaptive(chunk) {
    const r = await translateText(chunk.join('\n'), target);
    if (!r) return null;
    const tr = splitLinesKeepCount(r.translated, chunk.length);
    const rm = r.romanized ? splitLinesKeepCount(r.romanized, chunk.length) : [];
    if (tr && rm !== null) {
      return {
        lang: r.lang || '',
        tr,
        rm: rm.length ? rm : new Array(chunk.length).fill('')
      };
    }
    // Binary split to preserve line alignment without flooding Google Translate with per-line requests
    if (chunk.length > 2) {
      const mid = Math.ceil(chunk.length / 2);
      const left = await translateChunkAdaptive(chunk.slice(0, mid));
      const right = await translateChunkAdaptive(chunk.slice(mid));
      if (left && right) {
        return {
          lang: left.lang || right.lang || r.lang || '',
          tr: [...left.tr, ...right.tr],
          rm: [...left.rm, ...right.rm]
        };
      }
    }
    // Smallest fallback (1-2 lines): translate individually sequentially to stay polite to rate limits
    const trOut = [];
    const rmOut = [];
    let detected = r.lang || '';
    for (const line of chunk) {
      const one = await translateText(line, target);
      if (one && !detected && one.lang) detected = one.lang;
      trOut.push(one ? one.translated.replace(/\r?\n+/g, ' ').trim() : '');
      rmOut.push(one && one.romanized ? one.romanized.replace(/\r?\n+/g, ' ').trim() : '');
    }
    return { lang: detected, tr: trOut, rm: rmOut };
  }

  const outTrans = [];
  const outRoman = [];
  let lang = '';
  for (const chunk of chunks) {
    const res = await translateChunkAdaptive(chunk);
    if (!res) return { ok: false };
    if (!lang && res.lang) lang = res.lang;
    outTrans.push(...res.tr);
    outRoman.push(...res.rm);
  }

  const translations = new Array(src.length).fill('');
  const romanized = new Array(src.length).fill('');
  idx.forEach((origIdx, k) => {
    const t = outTrans[k] || '';
    // Don't echo identical text back as a "translation"
    translations[origIdx] = t && t.toLowerCase() !== src[origIdx].toLowerCase() ? t : '';
    const r = outRoman[k] || '';
    romanized[origIdx] = r && r.toLowerCase() !== src[origIdx].toLowerCase() ? r : '';
  });
  return { ok: true, lang, translations, romanized };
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
    return respondAsync(translateLyricLines(message.lines, target), sendResponse);
  }
  if (message.type === 'AURA_SEARCH_LYRICS') {
    return respondAsync(searchAllProviders(message.query), sendResponse);
  }
  if (message.type === 'AURA_RESOLVE_LYRIC_CANDIDATE') {
    return respondAsync(resolveLyricCandidate(message.candidate), sendResponse);
  }
  if (message.type === 'AURA_FETCH_LYRICS') {
    return respondAsync(fetchLyricsWithFallback(message), sendResponse);
  }
  return false;
});
