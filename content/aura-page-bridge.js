(() => {
  'use strict';

  if (window.__ytMusicAuraPageBridge) return;
  window.__ytMusicAuraPageBridge = true;

  const SYNC_EVENT = 'aura:sync-meta';
  const PLAY_EVENT = 'aura:play-track';
  const PLAY_CMD_ATTR = 'data-aura-play-cmd';
  const TIME_EVENT = 'aura:read-time';
  const SEEK_EVENT = 'aura:seek-to';
  const SEEK_ATTR = 'data-aura-seek-sec';
  const SHUFFLE_EVENT = 'aura:shuffle';
  const VOLUME_READ_EVENT = 'aura:read-volume';
  const VOLUME_SET_EVENT = 'aura:set-volume';
  const VOLUME_SYNCED_EVENT = 'aura:volume-synced';
  const VOLUME_CMD_ATTR = 'data-aura-vol-cmd';
  const VOLUME_OK_ATTR = 'data-aura-vol-ok';
  const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
  const MAX_KNOWN_MVT = 300;
  const QUEUE_SELECTOR = 'ytmusic-player-queue #contents ytmusic-player-queue-item, ytmusic-player-page ytmusic-player-queue-item';

  const knownMusicVideoTypes = new Map();
  let activePlayReqId = 0;
  let playFallbackTimers = [];
  let activeNavCleanup = null;
  let volumeHookedPlayer = null;
  let lastSyncedVol = null;
  let lastSyncedMuted = null;

  function isValidVideoId(v) {
    return typeof v === 'string' && VIDEO_ID_RE.test(v.trim());
  }

  function extractText(val) {
    if (typeof val === 'string') return val.trim();
    if (!val || typeof val !== 'object') return '';
    if (typeof val.simpleText === 'string') return val.simpleText.trim();
    if (Array.isArray(val.runs)) {
      return val.runs
        .map((r) => (r && typeof r.text === 'string' ? r.text : ''))
        .join('')
        .trim();
    }
    return '';
  }

  function normalizeTitle(str) {
    return String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function normalizeThumbUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    if (!/^https?:\/\//i.test(trimmed)) return '';
    return trimmed;
  }

  function pickBestThumb(thumbs) {
    if (!Array.isArray(thumbs) || thumbs.length === 0) return '';
    let bestUrl = '';
    let bestWidth = -1;
    for (let i = 0; i < thumbs.length; i += 1) {
      const t = thumbs[i];
      if (!t || typeof t !== 'object') continue;
      const url = normalizeThumbUrl(t.url);
      if (!url) continue;
      const w = Number(t.width);
      if (Number.isFinite(w) && w > 0) {
        if (w >= bestWidth) {
          bestWidth = w;
          bestUrl = url;
        }
      } else if (bestWidth < 0) {
        bestUrl = url;
      }
    }
    return bestUrl;
  }

  function setAttrIfChanged(el, name, value) {
    if (!el || !name) return;
    const next = value ? String(value) : '';
    const prev = el.getAttribute(name) || '';
    if (prev !== next) {
      if (next) el.setAttribute(name, next);
      else el.removeAttribute(name);
    }
  }

  function extractMusicVideoType(renderer) {
    try {
      const mvt = renderer &&
        renderer.navigationEndpoint &&
        renderer.navigationEndpoint.watchEndpoint &&
        renderer.navigationEndpoint.watchEndpoint.watchEndpointMusicSupportedConfigs &&
        renderer.navigationEndpoint.watchEndpoint.watchEndpointMusicSupportedConfigs.watchEndpointMusicConfig &&
        renderer.navigationEndpoint.watchEndpoint.watchEndpointMusicSupportedConfigs.watchEndpointMusicConfig.musicVideoType;
      return typeof mvt === 'string' && mvt.trim() ? mvt.trim() : '';
    } catch (_err) {
      return '';
    }
  }

  function rememberMusicVideoType(videoId, mvt) {
    if (!isValidVideoId(videoId) || !mvt) return;
    const vid = videoId.trim();
    if (knownMusicVideoTypes.has(vid)) knownMusicVideoTypes.delete(vid);
    knownMusicVideoTypes.set(vid, mvt);
    while (knownMusicVideoTypes.size > MAX_KNOWN_MVT) {
      const oldest = knownMusicVideoTypes.keys().next().value;
      if (oldest === undefined) break;
      knownMusicVideoTypes.delete(oldest);
    }
  }

  function getLivePlayerVideoId() {
    const moviePlayer = document.querySelector('#movie_player');
    if (!moviePlayer) return '';
    try {
      const vData = typeof moviePlayer.getVideoData === 'function' ? moviePlayer.getVideoData() : null;
      const vid = vData && vData.video_id ? String(vData.video_id).trim() : '';
      if (isValidVideoId(vid)) return vid;
    } catch (_err) {
      // ignore
    }
    try {
      const pResp = typeof moviePlayer.getPlayerResponse === 'function' ? moviePlayer.getPlayerResponse() : null;
      const respVid = pResp && pResp.videoDetails && pResp.videoDetails.videoId
        ? String(pResp.videoDetails.videoId).trim()
        : '';
      if (isValidVideoId(respVid)) return respVid;
    } catch (_err) {
      // ignore
    }
    return '';
  }

  function pickRendererFromQueueNode(node) {
    if (!node) return null;
    const d = node.data || (node.__data && node.__data.data) || null;
    if (node.playlistPanelVideoRenderer) return node.playlistPanelVideoRenderer;
    if (d) {
      if (d.playlistPanelVideoRenderer) return d.playlistPanelVideoRenderer;
      const wrapped = d.playlistPanelVideoWrapperRenderer &&
        d.playlistPanelVideoWrapperRenderer.primaryRenderer &&
        d.playlistPanelVideoWrapperRenderer.primaryRenderer.playlistPanelVideoRenderer;
      if (wrapped) return wrapped;
      if (d.videoId || d.thumbnail) return d;
    }
    if (node.__data && node.__data.data && node.__data.data.playlistPanelVideoRenderer) {
      return node.__data.data.playlistPanelVideoRenderer;
    }
    return null;
  }

  function extractQueueItemMeta(node) {
    try {
      const renderer = pickRendererFromQueueNode(node);
      if (!renderer) return;
      const rawVid = String(
        renderer.videoId ||
        (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint && renderer.navigationEndpoint.watchEndpoint.videoId) ||
        ''
      ).trim();
      const videoId = isValidVideoId(rawVid) ? rawVid : '';
      const art = pickBestThumb(renderer.thumbnail && renderer.thumbnail.thumbnails);
      const mvt = extractMusicVideoType(renderer);

      if (videoId && mvt) rememberMusicVideoType(videoId, mvt);

      const prevVid = node.getAttribute('data-aura-vid') || '';
      if (videoId) {
        setAttrIfChanged(node, 'data-aura-vid', videoId);
        if (art) {
          setAttrIfChanged(node, 'data-aura-art', art);
        } else if (prevVid && prevVid !== videoId) {
          setAttrIfChanged(node, 'data-aura-art', '');
        }
      } else if (art) {
        setAttrIfChanged(node, 'data-aura-art', art);
      }
    } catch (_err) {
      // ignore internal Polymer structure variations
    }
  }

  function collectSelectedQueueCandidate() {
    const selected = document.querySelector('ytmusic-player-queue-item[selected]');
    if (!selected) return null;
    const renderer = pickRendererFromQueueNode(selected);
    const rawVid = String(
      (renderer && (
        renderer.videoId ||
        (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint && renderer.navigationEndpoint.watchEndpoint.videoId)
      )) ||
      selected.getAttribute('data-aura-vid') ||
      ''
    ).trim();
    const videoId = isValidVideoId(rawVid) ? rawVid : '';
    const art = pickBestThumb(renderer && renderer.thumbnail && renderer.thumbnail.thumbnails) ||
      normalizeThumbUrl(selected.getAttribute('data-aura-art') || '');
    const titleEl = selected.querySelector('.song-title');
    const title = extractText(renderer && renderer.title) ||
      ((titleEl && titleEl.textContent && titleEl.textContent.trim()) || '');
    const mvt = extractMusicVideoType(renderer);
    if (!videoId && !art) return null;
    return { source: 'selected', videoId, art, title, mvt };
  }

  function collectBarCandidate(bar) {
    const barCandidates = [
      bar.currentItem,
      bar.__data && bar.__data.currentItem,
      bar.playerBarData
    ];
    for (let i = 0; i < barCandidates.length; i += 1) {
      const item = barCandidates[i];
      if (!item || typeof item !== 'object') continue;
      const renderer = item.playlistPanelVideoRenderer || item;
      const rawVid = String(
        renderer.videoId ||
        (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint && renderer.navigationEndpoint.watchEndpoint.videoId) ||
        ''
      ).trim();
      const videoId = isValidVideoId(rawVid) ? rawVid : '';
      const art = pickBestThumb(renderer.thumbnail && renderer.thumbnail.thumbnails);
      const title = extractText(renderer.title);
      const mvt = extractMusicVideoType(renderer);
      if (videoId || art) {
        return { source: 'bar', videoId, art, title, mvt };
      }
    }
    return null;
  }

  function collectMoviePlayerCandidate() {
    const moviePlayer = document.querySelector('#movie_player');
    if (!moviePlayer) return null;
    let videoId = '';
    let art = '';
    let title = '';
    try {
      const vData = typeof moviePlayer.getVideoData === 'function' ? moviePlayer.getVideoData() : null;
      if (vData) {
        const pv = vData.video_id ? String(vData.video_id).trim() : '';
        if (isValidVideoId(pv)) videoId = pv;
        if (typeof vData.title === 'string' && vData.title.trim()) title = vData.title.trim();
      }

      const pResp = typeof moviePlayer.getPlayerResponse === 'function' ? moviePlayer.getPlayerResponse() : null;
      const details = pResp && pResp.videoDetails ? pResp.videoDetails : null;
      if (details) {
        const respVid = details.videoId ? String(details.videoId).trim() : '';
        if (!videoId && isValidVideoId(respVid)) videoId = respVid;
        if (!videoId || !respVid || respVid === videoId) {
          if (!title && typeof details.title === 'string' && details.title.trim()) {
            title = details.title.trim();
          }
          if (details.thumbnail && Array.isArray(details.thumbnail.thumbnails)) {
            art = pickBestThumb(details.thumbnail.thumbnails);
          }
        }
      }
    } catch (_err) {
      // ignore player API errors
    }
    if (!videoId && !art) return null;
    return { source: 'player', videoId, art, title, mvt: '' };
  }

  function collectUrlCandidate() {
    try {
      if (window.location.pathname !== '/watch') return null;
      const v = new URLSearchParams(window.location.search).get('v') || '';
      const videoId = isValidVideoId(v) ? v.trim() : '';
      if (!videoId) return null;
      return { source: 'url', videoId, art: '', title: '', mvt: '' };
    } catch (_err) {
      return null;
    }
  }

  function extractPlayerBarMeta() {
    try {
      const bar = document.querySelector('ytmusic-player-bar');
      if (!bar) return;

      const titleEl = bar.querySelector('.title');
      const domTitleRaw = (titleEl && titleEl.textContent) ? titleEl.textContent.trim() : '';
      const domTitle = normalizeTitle(domTitleRaw);

      const selCand = collectSelectedQueueCandidate();
      const barCand = collectBarCandidate(bar);
      const playerCand = collectMoviePlayerCandidate();
      const urlCand = collectUrlCandidate();

      const allCandidates = [selCand, barCand, playerCand, urlCand].filter(Boolean);
      const fallbackOrder = [playerCand, barCand, selCand, urlCand].filter(Boolean);

      for (let i = 0; i < allCandidates.length; i += 1) {
        const c = allCandidates[i];
        if (c.videoId && c.mvt) rememberMusicVideoType(c.videoId, c.mvt);
      }

      let chosen = null;
      if (domTitle) {
        for (let i = 0; i < allCandidates.length; i += 1) {
          const c = allCandidates[i];
          if (c.videoId && normalizeTitle(c.title) === domTitle) {
            chosen = c;
            break;
          }
        }
      }
      if (!chosen) {
        for (let i = 0; i < fallbackOrder.length; i += 1) {
          if (fallbackOrder[i].videoId) {
            chosen = fallbackOrder[i];
            break;
          }
        }
      }
      if (!chosen && fallbackOrder.length > 0) {
        chosen = fallbackOrder[0];
      }

      const videoId = (chosen && chosen.videoId) || '';
      let art = (chosen && chosen.art) || '';
      const chosenTitle = (chosen && chosen.title) || domTitleRaw || '';

      if (videoId && !art) {
        for (let i = 0; i < allCandidates.length; i += 1) {
          const c = allCandidates[i];
          if (c.videoId === videoId && c.art) {
            art = c.art;
            break;
          }
        }
      }

      const prevVid = bar.getAttribute('data-aura-vid') || '';
      if (videoId) {
        setAttrIfChanged(bar, 'data-aura-vid', videoId);
        if (art) {
          setAttrIfChanged(bar, 'data-aura-art', art);
        } else if (prevVid && prevVid !== videoId) {
          // Avoid carrying stale cover from previous videoId
          setAttrIfChanged(bar, 'data-aura-art', '');
        }
      } else if (art) {
        setAttrIfChanged(bar, 'data-aura-art', art);
      }
      if (chosenTitle) {
        setAttrIfChanged(bar, 'data-aura-title', chosenTitle);
      }
    } catch (_err) {
      // ignore
    }
  }

  function getMoviePlayerApi() {
    const mp = document.getElementById('movie_player');
    if (mp && typeof mp.getCurrentTime === 'function') return mp;
    const ytPlayer = document.querySelector('ytmusic-player');
    const api = ytPlayer && (ytPlayer.playerApi || (typeof ytPlayer.getPlayerApi === 'function' ? ytPlayer.getPlayerApi() : null));
    if (api && typeof api.getCurrentTime === 'function') return api;
    return mp || null;
  }

  function getVolumePlayerApi() {
    const mp = document.getElementById('movie_player');
    if (mp && typeof mp.getVolume === 'function' && typeof mp.setVolume === 'function') return mp;
    const ytPlayer = document.querySelector('ytmusic-player');
    const playerApi = ytPlayer && (ytPlayer.playerApi || (typeof ytPlayer.getPlayerApi === 'function' ? ytPlayer.getPlayerApi() : null));
    if (playerApi && typeof playerApi.getVolume === 'function' && typeof playerApi.setVolume === 'function') return playerApi;
    const bar = document.querySelector('ytmusic-player-bar');
    const barApi = bar && (bar.playerApi || bar.playerApi_);
    if (barApi && typeof barApi.getVolume === 'function' && typeof barApi.setVolume === 'function') return barApi;
    return null;
  }

  function attachVolumeListener(mp) {
    if (!mp || mp === volumeHookedPlayer || typeof mp.addEventListener !== 'function') return;
    try {
      mp.addEventListener('onVolumeChange', () => {
        syncPlayerVolume(true);
      });
      volumeHookedPlayer = mp;
    } catch (_err) {
      // ignore
    }
  }

  function syncPlayerVolume(emitIfChanged = false) {
    try {
      const root = document.documentElement;
      const mp = getVolumePlayerApi();
      if (!root || !mp) return false;
      attachVolumeListener(mp);
      const rawVol = Number(mp.getVolume());
      if (!Number.isFinite(rawVol)) return false;
      const muted = typeof mp.isMuted === 'function' ? Boolean(mp.isMuted()) : false;
      const vol = Math.round(Math.max(0, Math.min(100, rawVol)));
      setAttrIfChanged(root, 'data-aura-pvol', String(vol));
      setAttrIfChanged(root, 'data-aura-pmuted', muted ? '1' : '0');
      setAttrIfChanged(root, 'data-aura-pvol-ts', String(Date.now()));
      const changed = lastSyncedVol !== vol || lastSyncedMuted !== muted;
      lastSyncedVol = vol;
      lastSyncedMuted = muted;
      if (emitIfChanged && changed) {
        document.dispatchEvent(new CustomEvent(VOLUME_SYNCED_EVENT, {
          detail: { volume: vol, muted }
        }));
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  function syncNativeVolumeBar(vol, muted) {
    if (muted) return;
    try {
      const sliders = document.querySelectorAll('ytmusic-player-bar #volume-slider, ytmusic-player-bar #expand-volume-slider');
      for (let i = 0; i < sliders.length; i += 1) {
        const s = sliders[i];
        if (s && Number(s.value) !== vol) {
          s.value = vol;
          if ('immediateValue' in s) s.immediateValue = vol;
        }
      }
    } catch (_err) {
      // ignore
    }
  }

  function handleSetVolume() {
    const root = document.documentElement;
    if (!root) return;
    const raw = root.getAttribute(VOLUME_CMD_ATTR);
    if (raw !== null) root.removeAttribute(VOLUME_CMD_ATTR);
    setAttrIfChanged(root, VOLUME_OK_ATTR, '0');
    if (!raw) return;

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (_err) {
      return;
    }
    if (!payload || typeof payload !== 'object') return;

    const mp = getVolumePlayerApi();
    if (!mp) return;
    attachVolumeListener(mp);

    try {
      const action = payload.action;
      if (action === 'set') {
        const target = Math.round(Math.max(0, Math.min(100, Number(payload.volume))));
        if (!Number.isFinite(target)) return;
        if (target > 0 && payload.unmute !== false && typeof mp.isMuted === 'function' && mp.isMuted() && typeof mp.unMute === 'function') {
          mp.unMute();
        }
        mp.setVolume(target);
        syncNativeVolumeBar(target, false);
      } else if (action === 'mute') {
        if (payload.muted) {
          if (typeof mp.mute === 'function') mp.mute();
        } else {
          if (typeof mp.unMute === 'function') mp.unMute();
          const cur = Number(mp.getVolume());
          if (!Number.isFinite(cur) || cur <= 0) {
            const fb = Math.round(Math.max(1, Math.min(100, Number(payload.fallbackVolume) || 50)));
            mp.setVolume(fb);
            syncNativeVolumeBar(fb, false);
          } else {
            syncNativeVolumeBar(Math.round(cur), false);
          }
        }
      } else if (action === 'restore') {
        const target = Math.round(Math.max(0, Math.min(100, Number(payload.volume))));
        if (Number.isFinite(target)) {
          mp.setVolume(target);
        }
        if (payload.muted) {
          if (typeof mp.mute === 'function') mp.mute();
        } else {
          if (typeof mp.isMuted === 'function' && mp.isMuted() && typeof mp.unMute === 'function') {
            mp.unMute();
          }
          if (Number.isFinite(target)) {
            syncNativeVolumeBar(target, false);
          }
        }
      } else {
        return;
      }
      setAttrIfChanged(root, VOLUME_OK_ATTR, '1');
      syncPlayerVolume(false);
    } catch (_err) {
      // leave VOLUME_OK_ATTR as '0' so caller can fall back
    }
  }

  function syncPlayerTime() {
    try {
      const root = document.documentElement;
      const mp = getMoviePlayerApi();
      if (!root || !mp) return;
      const cur = typeof mp.getCurrentTime === 'function' ? Number(mp.getCurrentTime()) : NaN;
      const dur = typeof mp.getDuration === 'function' ? Number(mp.getDuration()) : NaN;
      const vid = getLivePlayerVideoId();
      if (Number.isFinite(cur) && cur >= 0) {
        setAttrIfChanged(root, 'data-aura-pt', cur.toFixed(3));
        setAttrIfChanged(root, 'data-aura-pts', String(Date.now()));
      }
      if (Number.isFinite(dur) && dur > 0) {
        setAttrIfChanged(root, 'data-aura-pd', dur.toFixed(3));
      }
      if (vid) {
        setAttrIfChanged(root, 'data-aura-pv', vid);
      }
    } catch (_err) {
      // ignore
    }
  }

  function handleSeekTo() {
    try {
      const root = document.documentElement;
      if (!root) return;
      const raw = root.getAttribute(SEEK_ATTR);
      const sec = Number(raw);
      if (!Number.isFinite(sec) || sec < 0) return;
      const mp = document.getElementById('movie_player');
      if (mp && typeof mp.seekTo === 'function') {
        mp.seekTo(sec, true);
        syncPlayerTime();
      }
    } catch (_err) {
      // ignore
    }
  }

  function syncAllMeta() {
    const queueNodes = document.querySelectorAll(QUEUE_SELECTOR);
    for (let i = 0; i < queueNodes.length; i += 1) {
      extractQueueItemMeta(queueNodes[i]);
    }
    extractPlayerBarMeta();
    syncPlayerTime();
    syncPlayerVolume(false);
  }

  function clearPlayTimers() {
    if (typeof activeNavCleanup === 'function') {
      activeNavCleanup();
      activeNavCleanup = null;
    }
    for (let i = 0; i < playFallbackTimers.length; i += 1) {
      clearTimeout(playFallbackTimers[i]);
    }
    playFallbackTimers = [];
  }

  function schedulePlayTimer(fn, ms) {
    const id = setTimeout(fn, ms);
    playFallbackTimers.push(id);
    return id;
  }

  function scheduleMetaSyncs(reqId, delays) {
    for (let i = 0; i < delays.length; i += 1) {
      schedulePlayTimer(() => {
        if (reqId !== activePlayReqId) return;
        syncAllMeta();
      }, delays[i]);
    }
  }

  function handlePlayTrack() {
    const root = document.documentElement;
    const raw = root ? root.getAttribute(PLAY_CMD_ATTR) : '';
    if (root && raw !== null) root.removeAttribute(PLAY_CMD_ATTR);
    if (!raw) return;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_err) {
      return;
    }
    const videoId = parsed && typeof parsed.videoId === 'string' ? parsed.videoId.trim() : '';
    const playlistId = parsed && typeof parsed.playlistId === 'string' ? parsed.playlistId.trim() : '';
    if (!isValidVideoId(videoId)) return;

    activePlayReqId += 1;
    const reqId = activePlayReqId;
    clearPlayTimers();

    const moviePlayer = document.querySelector('#movie_player');
    let currentPlaylistId = '';
    try {
      currentPlaylistId = (new URLSearchParams(window.location.search).get('list') || '').trim();
    } catch (_err) {
      currentPlaylistId = '';
    }
    if (!currentPlaylistId && moviePlayer && typeof moviePlayer.getPlaylistId === 'function') {
      try {
        currentPlaylistId = String(moviePlayer.getPlaylistId() || '').trim();
      } catch (_err) {
        // ignore
      }
    }
    const needsPlaylistSwitch = Boolean(playlistId && playlistId !== currentPlaylistId);

    // Check 0: Already playing this videoId (in the same playlist context) -> restart from 0
    if (!needsPlaylistSwitch && getLivePlayerVideoId() === videoId) {
      try {
        if (moviePlayer && typeof moviePlayer.seekTo === 'function') {
          moviePlayer.seekTo(0, true);
          if (typeof moviePlayer.playVideo === 'function') moviePlayer.playVideo();
        } else {
          const video = document.querySelector('video.video-stream') || document.querySelector('video');
          if (video) {
            video.currentTime = 0;
            const p = video.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        }
      } catch (_err) {
        // ignore
      }
      scheduleMetaSyncs(reqId, [100, 400]);
      return;
    }

    // Check 1: Exists in current DOM queue -> click natively to preserve playlist (unless switching playlist)
    if (!needsPlaylistSwitch) {
      const queueNodes = document.querySelectorAll(QUEUE_SELECTOR);
      for (let i = 0; i < queueNodes.length; i += 1) {
        const node = queueNodes[i];
        const renderer = pickRendererFromQueueNode(node);
        const nodeVid = String(
          (renderer && (
            renderer.videoId ||
            (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint && renderer.navigationEndpoint.watchEndpoint.videoId)
          )) ||
          node.getAttribute('data-aura-vid') ||
          ''
        ).trim();
        if (nodeVid === videoId) {
          const playTarget = (node.querySelector && node.querySelector('ytmusic-play-button-renderer')) || node;
          if (playTarget && typeof playTarget.click === 'function') {
            playTarget.click();
          }
          scheduleMetaSyncs(reqId, [150, 500]);
          return;
        }
      }
    }

    // Check 2: Primary SPA navigation via yt-navigate
    const watchEndpoint = playlistId ? { videoId, playlistId } : { videoId };
    const mvt = knownMusicVideoTypes.get(videoId);
    if (mvt) {
      watchEndpoint.watchEndpointMusicSupportedConfigs = {
        watchEndpointMusicConfig: { musicVideoType: mvt }
      };
    }
    const watchUrl = playlistId
      ? `/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(playlistId)}`
      : `/watch?v=${encodeURIComponent(videoId)}`;
    const endpoint = {
      commandMetadata: {
        webCommandMetadata: {
          url: watchUrl,
          webPageType: 'WEB_PAGE_TYPE_WATCH',
          rootVe: 3832
        }
      },
      watchEndpoint
    };

    const beforeVid = getLivePlayerVideoId();
    const app = document.querySelector('ytmusic-app');
    const bar = document.querySelector('ytmusic-player-bar');
    const dispatchTarget = (app && bar && typeof app.contains === 'function' && app.contains(bar))
      ? bar
      : (app || document);

    let navStarted = false;
    const cleanupNavListeners = () => {
      window.removeEventListener('yt-navigate-start', onNavStart);
      document.removeEventListener('yt-navigate-start', onNavStart);
    };
    const onNavStart = () => {
      navStarted = true;
      cleanupNavListeners();
      if (activeNavCleanup === cleanupNavListeners) activeNavCleanup = null;
    };
    activeNavCleanup = cleanupNavListeners;
    window.addEventListener('yt-navigate-start', onNavStart);
    document.addEventListener('yt-navigate-start', onNavStart);

    try {
      dispatchTarget.dispatchEvent(new CustomEvent('yt-navigate', {
        bubbles: true,
        composed: true,
        detail: { endpoint }
      }));
    } catch (_err) {
      // ignore and allow fallbacks to run
    }

    const hasSwitched = () => {
      if (needsPlaylistSwitch) {
        try {
          const sp = new URLSearchParams(window.location.search);
          if (sp.get('v') === videoId && sp.get('list') === playlistId) return true;
        } catch (_err) {
          // ignore
        }
        try {
          if (moviePlayer && typeof moviePlayer.getPlaylistId === 'function') {
            if (getLivePlayerVideoId() === videoId && String(moviePlayer.getPlaylistId() || '').trim() === playlistId) {
              return true;
            }
          }
        } catch (_err) {
          // ignore
        }
        return false;
      }
      if (getLivePlayerVideoId() === videoId) return true;
      try {
        return new URLSearchParams(window.location.search).get('v') === videoId;
      } catch (_err) {
        return false;
      }
    };

    // Check 3: Fallback A at +400ms
    schedulePlayTimer(() => {
      if (reqId !== activePlayReqId) return;
      cleanupNavListeners();
      if (activeNavCleanup === cleanupNavListeners) activeNavCleanup = null;

      if (!hasSwitched() && !navStarted && app) {
        try {
          if (typeof app.navigate === 'function') {
            app.navigate(endpoint);
          } else if (typeof app.handleNavigate_ === 'function') {
            app.handleNavigate_(endpoint);
          } else if (typeof app.fire === 'function') {
            app.fire('yt-navigate', { endpoint });
          }
        } catch (_err) {
          // ignore and allow fallback B
        }
      }

      // Check 4: Fallback B — direct player load safety net
      // Total delay: +1100ms (400 + 700) if !navStarted, or +2200ms (400 + 1800) if navStarted
      const extraDelay = navStarted ? 1800 : 700;
      schedulePlayTimer(() => {
        if (reqId !== activePlayReqId) return;
        if (!hasSwitched() && getLivePlayerVideoId() === beforeVid) {
          try {
            if (moviePlayer && typeof moviePlayer.loadVideoById === 'function') {
              moviePlayer.loadVideoById(videoId);
              if (typeof moviePlayer.playVideo === 'function') {
                const video = document.querySelector('video.video-stream') || document.querySelector('video');
                if (!video || video.paused) moviePlayer.playVideo();
              }
            }
          } catch (_err) {
            // ignore
          }
        }
      }, extraDelay);
    }, 400);

    scheduleMetaSyncs(reqId, [150, 600, 1300]);
  }

  /* ---------- Discover & Innertube Bridge (Top-Left Horizontal Menu) ---------- */

  const BRIDGE_REQ_SOURCE = 'aura-content';
  const BRIDGE_RES_SOURCE = 'aura-bridge';

  function getCookieValue(name) {
    try {
      const cookies = document.cookie ? document.cookie.split(';') : [];
      const prefix = `${name}=`;
      for (let i = 0; i < cookies.length; i += 1) {
        const c = cookies[i].trim();
        if (c.startsWith(prefix)) return c.slice(prefix.length);
      }
    } catch (_err) {
      // ignore
    }
    return '';
  }

  async function computeSapisidHash(origin) {
    const sapisid = getCookieValue('__Secure-3PAPISID') || getCookieValue('SAPISID');
    if (!sapisid || !window.crypto || !window.crypto.subtle) return '';
    try {
      const ts = Math.floor(Date.now() / 1000);
      const data = new TextEncoder().encode(`${ts} ${sapisid} ${origin}`);
      const hashBuf = await window.crypto.subtle.digest('SHA-1', data);
      const hex = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `SAPISIDHASH ${ts}_${hex}`;
    } catch (_err) {
      return '';
    }
  }

  async function innertubePost(endpointPath, bodyPayload) {
    const ytcfg = window.ytcfg;
    const apiKey = ytcfg && typeof ytcfg.get === 'function' ? ytcfg.get('INNERTUBE_API_KEY') : '';
    const context = ytcfg && typeof ytcfg.get === 'function' ? ytcfg.get('INNERTUBE_CONTEXT') : null;
    if (!apiKey || !context) {
      throw new Error('YT Music API context unavailable');
    }
    const origin = window.location.origin || 'https://music.youtube.com';
    const authHeader = await computeSapisidHash(origin);
    const headers = {
      'Content-Type': 'application/json',
      'X-Origin': origin,
      'X-Goog-AuthUser': String((ytcfg.get && ytcfg.get('SESSION_INDEX')) || '0'),
      'X-YouTube-Client-Name': String((ytcfg.get && ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME')) || 67),
      'X-YouTube-Client-Version': String((ytcfg.get && ytcfg.get('INNERTUBE_CONTEXT_CLIENT_VERSION')) || '')
    };
    if (authHeader) headers.Authorization = authHeader;

    const url = `/youtubei/v1/${endpointPath}?key=${encodeURIComponent(apiKey)}&prettyPrint=false`;
    const resp = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ context, ...bodyPayload })
    });
    if (!resp.ok) {
      throw new Error(`Innertube ${endpointPath} failed (${resp.status})`);
    }
    return resp.json();
  }

  function extractAlbumFromRuns(runs) {
    if (!Array.isArray(runs)) return null;
    for (let i = 0; i < runs.length; i += 1) {
      const r = runs[i];
      const browse = r && r.navigationEndpoint && r.navigationEndpoint.browseEndpoint;
      const browseId = browse && typeof browse.browseId === 'string' ? browse.browseId.trim() : '';
      if (!browseId) continue;
      const pageType = browse.browseEndpointContextSupportedConfigs &&
        browse.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig &&
        browse.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig.pageType;
      if (
        pageType === 'MUSIC_PAGE_TYPE_ALBUM' ||
        browseId.startsWith('MPREb_') ||
        browseId.startsWith('OLAK5uy_')
      ) {
        return {
          browseId,
          title: (typeof r.text === 'string' && r.text.trim()) || ''
        };
      }
    }
    return null;
  }

  function getCurrentAlbumFromDom() {
    try {
      const selected = document.querySelector('ytmusic-player-queue-item[selected]');
      const renderer = selected ? pickRendererFromQueueNode(selected) : null;
      if (renderer) {
        const fromLong = extractAlbumFromRuns(renderer.longBylineText && renderer.longBylineText.runs);
        if (fromLong) return fromLong;
        const menuItems = renderer.menu && renderer.menu.menuRenderer && renderer.menu.menuRenderer.items;
        if (Array.isArray(menuItems)) {
          for (let i = 0; i < menuItems.length; i += 1) {
            const nav = menuItems[i] && menuItems[i].menuNavigationItemRenderer && menuItems[i].menuNavigationItemRenderer.navigationEndpoint;
            const browse = nav && nav.browseEndpoint;
            const browseId = browse && typeof browse.browseId === 'string' ? browse.browseId.trim() : '';
            const pageType = browse && browse.browseEndpointContextSupportedConfigs &&
              browse.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig &&
              browse.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig.pageType;
            if (browseId && (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || browseId.startsWith('MPREb_'))) {
              return { browseId, title: '' };
            }
          }
        }
      }
      const bar = document.querySelector('ytmusic-player-bar');
      if (bar) {
        const links = bar.querySelectorAll('a.yt-simple-endpoint');
        for (let i = 0; i < links.length; i += 1) {
          const href = links[i].getAttribute('href') || '';
          const m = href.match(/browse\/(MPREb_[a-zA-Z0-9_-]+|OLAK5uy_[a-zA-Z0-9_-]+)/);
          if (m && m[1]) {
            return {
              browseId: m[1],
              title: (links[i].textContent && links[i].textContent.trim()) || ''
            };
          }
        }
      }
    } catch (_err) {
      // ignore
    }
    return null;
  }

  function extractLikeStatusFromMenu(menuObj) {
    try {
      const topBtns = menuObj && menuObj.menuRenderer && menuObj.menuRenderer.topLevelButtons;
      if (Array.isArray(topBtns)) {
        for (let i = 0; i < topBtns.length; i += 1) {
          const lb = topBtns[i] && topBtns[i].likeButtonRenderer;
          if (lb && typeof lb.likeStatus === 'string') return lb.likeStatus;
        }
      }
    } catch (_err) {
      // ignore
    }
    return 'INDIFFERENT';
  }

  function parseResponsiveSongItem(renderer, fallbackArt = '') {
    if (!renderer || typeof renderer !== 'object') return null;
    let videoId = '';
    let playlistId = '';
    const playlistItemData = renderer.playlistItemData;
    if (playlistItemData && isValidVideoId(playlistItemData.videoId)) {
      videoId = playlistItemData.videoId.trim();
    }
    const overlayPlay = renderer.overlay &&
      renderer.overlay.musicItemThumbnailOverlayRenderer &&
      renderer.overlay.musicItemThumbnailOverlayRenderer.content &&
      renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer;
    const overlayWatch = overlayPlay && overlayPlay.playNavigationEndpoint && overlayPlay.playNavigationEndpoint.watchEndpoint;
    if (overlayWatch) {
      if (!videoId && isValidVideoId(overlayWatch.videoId)) {
        videoId = overlayWatch.videoId.trim();
      }
      if (typeof overlayWatch.playlistId === 'string' && overlayWatch.playlistId.trim()) {
        playlistId = overlayWatch.playlistId.trim();
      }
    }
    const flexCols = Array.isArray(renderer.flexColumns) ? renderer.flexColumns : [];
    let title = '';
    let artist = '';
    for (let i = 0; i < flexCols.length; i += 1) {
      const col = flexCols[i] && flexCols[i].musicResponsiveListItemFlexColumnRenderer;
      const textObj = col && col.text;
      if (!textObj) continue;
      if ((!videoId || !playlistId) && Array.isArray(textObj.runs)) {
        for (let r = 0; r < textObj.runs.length; r += 1) {
          const we = textObj.runs[r] && textObj.runs[r].navigationEndpoint &&
            textObj.runs[r].navigationEndpoint.watchEndpoint;
          if (we) {
            if (!videoId && isValidVideoId(we.videoId)) {
              videoId = we.videoId.trim();
            }
            if (!playlistId && typeof we.playlistId === 'string' && we.playlistId.trim()) {
              playlistId = we.playlistId.trim();
            }
          }
        }
      }
      const txt = extractText(textObj);
      if (i === 0 && txt) title = txt;
      else if (i === 1 && txt) artist = txt;
    }
    if (!videoId || !title) return null;

    const thumbList = renderer.thumbnail &&
      renderer.thumbnail.musicThumbnailRenderer &&
      renderer.thumbnail.musicThumbnailRenderer.thumbnail &&
      renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails;
    const art = pickBestThumb(thumbList) || fallbackArt || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const likeStatus = extractLikeStatusFromMenu(renderer.menu);

    return { videoId, playlistId, title, artist, art, likeStatus };
  }

  function parseTwoRowSongItem(renderer) {
    if (!renderer || typeof renderer !== 'object') return null;
    const we = (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint) ||
      (renderer.thumbnailOverlay &&
        renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer &&
        renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content &&
        renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer &&
        renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint &&
        renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint);
    const videoId = we && isValidVideoId(we.videoId) ? we.videoId.trim() : '';
    const title = extractText(renderer.title);
    if (!videoId || !title) return null;
    const artist = extractText(renderer.subtitle);
    const thumbList = renderer.thumbnailRenderer &&
      renderer.thumbnailRenderer.musicThumbnailRenderer &&
      renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail &&
      renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails;
    const art = pickBestThumb(thumbList) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const likeStatus = extractLikeStatusFromMenu(renderer.menu);
    return { videoId, title, artist, art, likeStatus };
  }

  function parsePlaylistPanelItem(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const r = entry.playlistPanelVideoRenderer ||
      (entry.playlistPanelVideoWrapperRenderer &&
        entry.playlistPanelVideoWrapperRenderer.primaryRenderer &&
        entry.playlistPanelVideoWrapperRenderer.primaryRenderer.playlistPanelVideoRenderer);
    if (!r) return null;
    const videoId = isValidVideoId(r.videoId) ? r.videoId.trim() : '';
    const title = extractText(r.title);
    if (!videoId || !title) return null;
    const artist = extractText(r.shortBylineText) || extractText(r.longBylineText);
    const art = pickBestThumb(r.thumbnail && r.thumbnail.thumbnails) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const likeStatus = extractLikeStatusFromMenu(r.menu);
    const album = extractAlbumFromRuns(r.longBylineText && r.longBylineText.runs);
    return { videoId, title, artist, art, likeStatus, album };
  }

  function collectSongsFromBrowseResponse(data, fallbackArt = '') {
    const songs = [];
    const seen = new Set();
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) visit(node[i]);
        return;
      }
      if (node.musicResponsiveListItemRenderer) {
        const item = parseResponsiveSongItem(node.musicResponsiveListItemRenderer, fallbackArt);
        if (item && !seen.has(item.videoId)) {
          seen.add(item.videoId);
          songs.push(item);
        }
        return;
      }
      if (node.musicTwoRowItemRenderer) {
        const item = parseTwoRowSongItem(node.musicTwoRowItemRenderer);
        if (item && !seen.has(item.videoId)) {
          seen.add(item.videoId);
          songs.push(item);
        }
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (k === 'menu' || k === 'trackingParams' || k === 'loggingContext') continue;
        visit(node[k]);
      }
    };
    visit(data && data.contents);
    return songs;
  }

  function extractPlaylistPanelAndTabs(nextData) {
    let panel = null;
    let relatedBrowseId = '';
    let continuation = '';
    let albumFromPanel = null;

    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) visit(node[i]);
        return;
      }
      if (node.playlistPanelRenderer && !panel) {
        panel = node.playlistPanelRenderer;
      }
      if (node.playlistPanelContinuation && !panel) {
        panel = node.playlistPanelContinuation;
      }
      if (node.tabRenderer && node.tabRenderer.endpoint && node.tabRenderer.endpoint.browseEndpoint) {
        const bid = node.tabRenderer.endpoint.browseEndpoint.browseId;
        if (typeof bid === 'string' && bid.startsWith('MPTRt_') && !relatedBrowseId) {
          relatedBrowseId = bid;
        }
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (k === 'menu' || k === 'trackingParams' || k === 'loggingContext') continue;
        visit(node[k]);
      }
    };
    visit(nextData);

    const panelItems = [];
    if (panel) {
      if (Array.isArray(panel.contents)) {
        for (let i = 0; i < panel.contents.length; i += 1) {
          const parsed = parsePlaylistPanelItem(panel.contents[i]);
          if (parsed) {
            if (!albumFromPanel && parsed.album) albumFromPanel = parsed.album;
            panelItems.push(parsed);
          }
        }
      }
      if (Array.isArray(panel.continuations)) {
        for (let i = 0; i < panel.continuations.length; i += 1) {
          const c = panel.continuations[i];
          const tok = (c.nextRadioContinuationData && c.nextRadioContinuationData.continuation) ||
            (c.nextContinuationData && c.nextContinuationData.continuation) || '';
          if (tok) {
            continuation = tok;
            break;
          }
        }
      }
    }

    return { panelItems, relatedBrowseId, continuation, albumFromPanel };
  }

  async function handleDiscoverInit(payload) {
    const videoId = payload && isValidVideoId(payload.videoId) ? payload.videoId.trim() : getLivePlayerVideoId();
    if (!videoId) {
      return { videoId: '', album: null, items: [], continuation: '', hasMore: false };
    }

    let album = getCurrentAlbumFromDom();
    let relatedBrowseId = '';
    let continuation = '';
    const collected = [];
    const seen = new Set([videoId]);

    const addUnique = (arr) => {
      for (let i = 0; i < arr.length; i += 1) {
        const it = arr[i];
        if (!it || !it.videoId || seen.has(it.videoId)) continue;
        seen.add(it.videoId);
        collected.push({
          videoId: it.videoId,
          title: it.title,
          artist: it.artist || '',
          art: it.art || `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
          likeStatus: it.likeStatus || 'INDIFFERENT'
        });
      }
    };

    try {
      const nextResp = await innertubePost('next', {
        videoId,
        playlistId: `RDAMVM${videoId}`,
        isAudioOnly: true,
        tunerSettingValue: 'AUTOMIX_SETTING_NORMAL'
      });
      const parsed = extractPlaylistPanelAndTabs(nextResp);
      relatedBrowseId = parsed.relatedBrowseId;
      continuation = parsed.continuation;
      if (!album) {
        const selfItem = parsed.panelItems.find((x) => x.videoId === videoId && x.album);
        if (selfItem && selfItem.album) album = selfItem.album;
      }

      if (relatedBrowseId) {
        try {
          const browseResp = await innertubePost('browse', { browseId: relatedBrowseId });
          const relatedSongs = collectSongsFromBrowseResponse(browseResp);
          addUnique(relatedSongs);
        } catch (_err) {
          // fallback to radio panel items below
        }
      }

      // Supplement with radio panel items so the strip is rich right away
      addUnique(parsed.panelItems);
    } catch (_err) {
      // ignore
    }

    return {
      videoId,
      album,
      items: collected,
      continuation,
      hasMore: collected.length > 0 || Boolean(continuation)
    };
  }

  async function handleDiscoverMoreRelated(payload) {
    const excludeIds = new Set(Array.isArray(payload && payload.excludeIds) ? payload.excludeIds : []);
    const seedVideoId = payload && isValidVideoId(payload.seedVideoId) ? payload.seedVideoId.trim() : getLivePlayerVideoId();
    const prevContinuation = payload && typeof payload.continuation === 'string' ? payload.continuation.trim() : '';

    const collected = [];
    let nextContinuation = '';

    const collectFromParsed = (parsed) => {
      if (parsed.continuation) nextContinuation = parsed.continuation;
      for (let i = 0; i < parsed.panelItems.length; i += 1) {
        const it = parsed.panelItems[i];
        if (!it || !it.videoId || excludeIds.has(it.videoId)) continue;
        excludeIds.add(it.videoId);
        collected.push({
          videoId: it.videoId,
          title: it.title,
          artist: it.artist || '',
          art: it.art || `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
          likeStatus: it.likeStatus || 'INDIFFERENT'
        });
      }
    };

    if (prevContinuation) {
      try {
        const contResp = await innertubePost('next', {
          continuation: prevContinuation,
          isAudioOnly: true
        });
        collectFromParsed(extractPlaylistPanelAndTabs(contResp));
      } catch (_err) {
        // fall through to seed radio
      }
    }

    if (collected.length < 6 && seedVideoId) {
      try {
        const radioResp = await innertubePost('next', {
          videoId: seedVideoId,
          playlistId: `RDAMVM${seedVideoId}`,
          isAudioOnly: true,
          tunerSettingValue: 'AUTOMIX_SETTING_NORMAL'
        });
        collectFromParsed(extractPlaylistPanelAndTabs(radioResp));
      } catch (_err) {
        // ignore
      }
    }

    return {
      items: collected,
      continuation: nextContinuation,
      hasMore: collected.length > 0 || Boolean(nextContinuation)
    };
  }

  async function handleDiscoverAlbum(payload) {
    const browseId = payload && typeof payload.browseId === 'string' ? payload.browseId.trim() : '';
    if (!browseId) return { albumTitle: '', albumArt: '', playlistId: '', items: [] };

    const resp = await innertubePost('browse', { browseId });
    let albumTitle = '';
    let albumArt = '';
    let playlistId = (browseId.startsWith('VL') && browseId.length > 2) ? browseId.slice(2) : '';

    const canonicalUrl = resp && resp.microformat && resp.microformat.microformatDataRenderer && resp.microformat.microformatDataRenderer.urlCanonical;
    if (!playlistId && typeof canonicalUrl === 'string') {
      const m = canonicalUrl.match(/[?&]list=([^&#]+)/);
      if (m && m[1]) playlistId = decodeURIComponent(m[1]).trim();
    }

    const isNonRadioPlaylistId = (id) => typeof id === 'string' && id.trim().length > 0 && !id.trim().startsWith('RDAM');

    const findPlaylistIdInNode = (node) => {
      if (!node || typeof node !== 'object' || playlistId) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) findPlaylistIdInNode(node[i]);
        return;
      }
      if (node.watchPlaylistEndpoint && isNonRadioPlaylistId(node.watchPlaylistEndpoint.playlistId)) {
        playlistId = node.watchPlaylistEndpoint.playlistId.trim();
        return;
      }
      if (node.watchEndpoint && isNonRadioPlaylistId(node.watchEndpoint.playlistId)) {
        playlistId = node.watchEndpoint.playlistId.trim();
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        if (keys[i] === 'trackingParams' || keys[i] === 'loggingContext') continue;
        findPlaylistIdInNode(node[keys[i]]);
      }
    };

    const findHeader = (node) => {
      if (!node || typeof node !== 'object' || (albumTitle && albumArt && playlistId)) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) findHeader(node[i]);
        return;
      }
      const hdr = node.musicResponsiveHeaderRenderer || node.musicDetailHeaderRenderer;
      if (hdr) {
        if (!albumTitle) albumTitle = extractText(hdr.title);
        const thumbs = (hdr.thumbnail && hdr.thumbnail.musicThumbnailRenderer && hdr.thumbnail.musicThumbnailRenderer.thumbnail && hdr.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails) ||
          (hdr.thumbnail && hdr.thumbnail.croppedSquareThumbnailRenderer && hdr.thumbnail.croppedSquareThumbnailRenderer.thumbnail && hdr.thumbnail.croppedSquareThumbnailRenderer.thumbnail.thumbnails);
        if (!albumArt) albumArt = pickBestThumb(thumbs);
        if (!playlistId) findPlaylistIdInNode(hdr);
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        if (keys[i] === 'menu' || keys[i] === 'trackingParams') continue;
        findHeader(node[keys[i]]);
      }
    };
    findHeader(resp && resp.header);
    if (!albumTitle || !albumArt || !playlistId) findHeader(resp && resp.contents);

    const items = collectSongsFromBrowseResponse(resp, albumArt);
    if (!playlistId) {
      const firstWithPl = items.find((it) => it && isNonRadioPlaylistId(it.playlistId));
      if (firstWithPl) playlistId = firstWithPl.playlistId.trim();
    }
    if (playlistId) {
      for (let i = 0; i < items.length; i += 1) {
        if (items[i] && !items[i].playlistId) items[i].playlistId = playlistId;
      }
    }
    return { albumTitle, albumArt, playlistId, items };
  }

  function dispatchYtMusicEndpoint(endpoint) {
    const app = document.querySelector('ytmusic-app');
    const bar = document.querySelector('ytmusic-player-bar');
    const dispatchTarget = (app && bar && typeof app.contains === 'function' && app.contains(bar))
      ? bar
      : (app || document);

    try {
      dispatchTarget.dispatchEvent(new CustomEvent('yt-navigate', {
        bubbles: true,
        composed: true,
        detail: { endpoint }
      }));
      return true;
    } catch (_err) {
      if (app && typeof app.navigate === 'function') {
        app.navigate(endpoint);
        return true;
      }
      return false;
    }
  }

  function handleDiscoverQueueNext(payload) {
    const videoId = payload && isValidVideoId(payload.videoId) ? payload.videoId.trim() : '';
    if (!videoId) return { ok: false };

    const endpoint = {
      queueAddEndpoint: {
        queueTarget: {
          videoId,
          onEmptyQueue: {
            watchEndpoint: { videoId }
          }
        },
        queueInsertPosition: 'INSERT_AFTER_CURRENT_VIDEO'
      }
    };

    const app = document.querySelector('ytmusic-app');
    try {
      if (app && typeof app.dispatchEvent === 'function') {
        app.dispatchEvent(new CustomEvent('yt-action', {
          bubbles: true,
          composed: true,
          detail: {
            actionName: 'yt-service-request',
            args: [app, endpoint]
          }
        }));
      }
    } catch (_err) {
      // fallback below
    }

    // Also route via yt-navigate if yt-action didn't consume it
    setTimeout(() => syncAllMeta(), 350);
    return { ok: true };
  }

  function handleDiscoverStartRadio(payload) {
    const videoId = payload && isValidVideoId(payload.videoId) ? payload.videoId.trim() : getLivePlayerVideoId();
    if (!videoId) return { ok: false };

    const playlistId = `RDAMVM${videoId}`;
    const endpoint = {
      commandMetadata: {
        webCommandMetadata: {
          url: `/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(playlistId)}`,
          webPageType: 'WEB_PAGE_TYPE_WATCH',
          rootVe: 3832
        }
      },
      watchEndpoint: {
        videoId,
        playlistId,
        params: 'wAEB'
      }
    };
    const ok = dispatchYtMusicEndpoint(endpoint);
    setTimeout(() => syncAllMeta(), 500);
    return { ok };
  }

  async function handleDiscoverRate(payload) {
    const videoId = payload && isValidVideoId(payload.videoId) ? payload.videoId.trim() : '';
    const status = payload && typeof payload.status === 'string' ? payload.status : '';
    if (!videoId || !['LIKE', 'DISLIKE', 'INDIFFERENT'].includes(status)) {
      return { ok: false };
    }
    const ep = status === 'LIKE' ? 'like/like' : (status === 'DISLIKE' ? 'like/dislike' : 'like/removelike');
    await innertubePost(ep, { target: { videoId } });
    return { ok: true, status };
  }

  function parseAlbumFromTwoRow(renderer) {
    if (!renderer || typeof renderer !== 'object') return null;
    const nav = renderer.navigationEndpoint && renderer.navigationEndpoint.browseEndpoint;
    const browseId = nav && typeof nav.browseId === 'string' ? nav.browseId.trim() : '';
    const title = extractText(renderer.title);
    if (!browseId || !title) return null;
    // Skip synthetic "New playlist" or non-collection entries
    if (browseId === 'FEmusic_liked_albums' || browseId === 'FEmusic_liked_playlists') return null;
    const subtitle = extractText(renderer.subtitle);
    const thumbList = renderer.thumbnailRenderer &&
      renderer.thumbnailRenderer.musicThumbnailRenderer &&
      renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail &&
      renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails;
    const art = pickBestThumb(thumbList);
    const playEp = renderer.thumbnailOverlay &&
      renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer &&
      renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content &&
      renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer &&
      renderer.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint;
    const playlistId = (playEp && playEp.watchPlaylistEndpoint && playEp.watchPlaylistEndpoint.playlistId) ||
      (playEp && playEp.watchEndpoint && playEp.watchEndpoint.playlistId) ||
      (browseId.startsWith('VL') ? browseId.slice(2) : '');
    return { browseId, playlistId: playlistId || '', title, subtitle, art };
  }

  function parseAlbumFromResponsive(renderer) {
    if (!renderer || typeof renderer !== 'object') return null;
    const nav = renderer.navigationEndpoint && renderer.navigationEndpoint.browseEndpoint;
    const browseId = nav && typeof nav.browseId === 'string' ? nav.browseId.trim() : '';
    if (!browseId) return null;
    const flexCols = Array.isArray(renderer.flexColumns) ? renderer.flexColumns : [];
    let title = '';
    let subtitle = '';
    for (let i = 0; i < flexCols.length; i += 1) {
      const col = flexCols[i] && flexCols[i].musicResponsiveListItemFlexColumnRenderer;
      const txt = col && col.text ? extractText(col.text) : '';
      if (i === 0 && txt) title = txt;
      else if (i === 1 && txt) subtitle = txt;
    }
    if (!title) return null;
    const thumbList = renderer.thumbnail &&
      renderer.thumbnail.musicThumbnailRenderer &&
      renderer.thumbnail.musicThumbnailRenderer.thumbnail &&
      renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails;
    const art = pickBestThumb(thumbList);
    const playEp = renderer.overlay &&
      renderer.overlay.musicItemThumbnailOverlayRenderer &&
      renderer.overlay.musicItemThumbnailOverlayRenderer.content &&
      renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer &&
      renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint;
    const playlistId = (playEp && playEp.watchPlaylistEndpoint && playEp.watchPlaylistEndpoint.playlistId) ||
      (playEp && playEp.watchEndpoint && playEp.watchEndpoint.playlistId) ||
      (browseId.startsWith('VL') ? browseId.slice(2) : '');
    return { browseId, playlistId: playlistId || '', title, subtitle, art };
  }

  function collectAlbumsFromBrowseResponse(data) {
    const items = [];
    const seen = new Set();
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) visit(node[i]);
        return;
      }
      if (node.musicTwoRowItemRenderer) {
        const parsed = parseAlbumFromTwoRow(node.musicTwoRowItemRenderer);
        if (parsed && !seen.has(parsed.browseId)) {
          seen.add(parsed.browseId);
          items.push(parsed);
        }
        return;
      }
      if (node.musicResponsiveListItemRenderer) {
        const parsed = parseAlbumFromResponsive(node.musicResponsiveListItemRenderer);
        if (parsed && !seen.has(parsed.browseId)) {
          seen.add(parsed.browseId);
          items.push(parsed);
        }
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (k === 'menu' || k === 'trackingParams' || k === 'loggingContext') continue;
        visit(node[k]);
      }
    };
    visit(data && data.contents);
    return items;
  }

  async function handleDiscoverUserAlbums() {
    let albums = [];
    let source = 'albums';
    try {
      const resp = await innertubePost('browse', { browseId: 'FEmusic_liked_albums' });
      albums = collectAlbumsFromBrowseResponse(resp);
    } catch (_err) {
      // fall through to playlists fallback
    }

    if (albums.length === 0) {
      try {
        const plResp = await innertubePost('browse', { browseId: 'FEmusic_liked_playlists' });
        albums = collectAlbumsFromBrowseResponse(plResp);
        source = 'playlists';
      } catch (_err) {
        // ignore
      }
    }

    return { items: albums, source };
  }

  async function handleDiscoverPlayPlaylist(payload) {
    let playlistId = payload && typeof payload.playlistId === 'string' ? payload.playlistId.trim() : '';
    let videoId = payload && isValidVideoId(payload.videoId) ? payload.videoId.trim() : '';
    const browseId = payload && typeof payload.browseId === 'string' ? payload.browseId.trim() : '';

    if (!playlistId && !videoId && browseId) {
      if (browseId.startsWith('VL') && browseId.length > 2) {
        playlistId = browseId.slice(2);
      } else {
        try {
          const alb = await handleDiscoverAlbum({ browseId });
          if (alb && alb.playlistId) {
            playlistId = alb.playlistId;
          }
          if (alb && Array.isArray(alb.items) && alb.items[0] && alb.items[0].videoId) {
            videoId = alb.items[0].videoId;
          }
        } catch (_err) {
          // ignore
        }
      }
    }

    if (!playlistId && !videoId) return { ok: false };

    let endpoint;
    if (videoId && playlistId) {
      endpoint = {
        commandMetadata: {
          webCommandMetadata: {
            url: `/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(playlistId)}`,
            webPageType: 'WEB_PAGE_TYPE_WATCH',
            rootVe: 3832
          }
        },
        watchEndpoint: { videoId, playlistId }
      };
    } else if (playlistId) {
      endpoint = {
        commandMetadata: {
          webCommandMetadata: {
            url: `/watch?list=${encodeURIComponent(playlistId)}`,
            webPageType: 'WEB_PAGE_TYPE_WATCH',
            rootVe: 3832
          }
        },
        watchPlaylistEndpoint: { playlistId }
      };
    } else {
      endpoint = {
        commandMetadata: {
          webCommandMetadata: {
            url: `/watch?v=${encodeURIComponent(videoId)}`,
            webPageType: 'WEB_PAGE_TYPE_WATCH',
            rootVe: 3832
          }
        },
        watchEndpoint: { videoId }
      };
    }

    const ok = dispatchYtMusicEndpoint(endpoint);
    setTimeout(() => syncAllMeta(), 500);
    return { ok };
  }

  function parseHomeItem(entry) {
    if (!entry || typeof entry !== 'object') return null;

    if (entry.musicTwoRowItemRenderer) {
      const r = entry.musicTwoRowItemRenderer;
      const title = extractText(r.title);
      if (!title) return null;
      const subtitle = extractText(r.subtitle);
      const thumbList = r.thumbnailRenderer &&
        r.thumbnailRenderer.musicThumbnailRenderer &&
        r.thumbnailRenderer.musicThumbnailRenderer.thumbnail &&
        r.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails;
      const art = pickBestThumb(thumbList);

      const nav = r.navigationEndpoint || {};
      const playEp = r.thumbnailOverlay &&
        r.thumbnailOverlay.musicItemThumbnailOverlayRenderer &&
        r.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content &&
        r.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer &&
        r.thumbnailOverlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint;

      const watchEp = nav.watchEndpoint || (playEp && playEp.watchEndpoint) || null;
      const watchPlEp = nav.watchPlaylistEndpoint || (playEp && playEp.watchPlaylistEndpoint) || null;
      const browseEp = nav.browseEndpoint || null;

      const videoId = watchEp && isValidVideoId(watchEp.videoId) ? watchEp.videoId.trim() : '';
      const browseId = browseEp && typeof browseEp.browseId === 'string' ? browseEp.browseId.trim() : '';
      const playlistId = (watchPlEp && watchPlEp.playlistId) ||
        (watchEp && watchEp.playlistId) ||
        (browseId.startsWith('VL') ? browseId.slice(2) : '');

      if (!videoId && !playlistId && !browseId) return null;

      // Distinguish individual track vs collection (mix/playlist/album)
      const isSong = Boolean(videoId && !browseId && !watchPlEp);
      return {
        kind: isSong ? 'song' : 'collection',
        videoId,
        playlistId: playlistId || '',
        browseId,
        title,
        artist: subtitle,
        subtitle,
        art: art || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
        likeStatus: extractLikeStatusFromMenu(r.menu)
      };
    }

    if (entry.musicResponsiveListItemRenderer) {
      const song = parseResponsiveSongItem(entry.musicResponsiveListItemRenderer);
      if (song) {
        return {
          kind: 'song',
          videoId: song.videoId,
          playlistId: '',
          browseId: '',
          title: song.title,
          artist: song.artist,
          subtitle: song.artist,
          art: song.art,
          likeStatus: song.likeStatus
        };
      }
      const alb = parseAlbumFromResponsive(entry.musicResponsiveListItemRenderer);
      if (alb) {
        return {
          kind: 'collection',
          videoId: '',
          playlistId: alb.playlistId,
          browseId: alb.browseId,
          title: alb.title,
          artist: alb.subtitle,
          subtitle: alb.subtitle,
          art: alb.art,
          likeStatus: 'INDIFFERENT'
        };
      }
    }

    return null;
  }

  function extractHomeFeedFromResponse(resp) {
    const chips = [];
    const shelves = [];
    let continuation = '';

    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i += 1) visit(node[i]);
        return;
      }

      if (node.chipCloudRenderer && Array.isArray(node.chipCloudRenderer.chips) && chips.length === 0) {
        for (let i = 0; i < node.chipCloudRenderer.chips.length; i += 1) {
          const c = node.chipCloudRenderer.chips[i] && node.chipCloudRenderer.chips[i].chipCloudChipRenderer;
          if (!c) continue;
          const label = extractText(c.text);
          const be = c.navigationEndpoint && c.navigationEndpoint.browseEndpoint;
          if (!label || !be || !be.browseId) continue;
          chips.push({
            label,
            browseId: be.browseId,
            params: be.params || '',
            active: Boolean(c.isSelected)
          });
        }
      }

      if (node.musicCarouselShelfRenderer) {
        const shelf = node.musicCarouselShelfRenderer;
        const hdr = shelf.header && (shelf.header.musicCarouselShelfBasicHeaderRenderer || shelf.header.musicImmersiveCarouselShelfBasicHeaderRenderer);
        const title = hdr ? extractText(hdr.title) : '';
        const subtitle = hdr ? extractText(hdr.strapline) : '';
        const items = [];
        const seen = new Set();
        const rawList = Array.isArray(shelf.contents) ? shelf.contents : [];
        for (let i = 0; i < rawList.length; i += 1) {
          const parsed = parseHomeItem(rawList[i]);
          if (!parsed) continue;
          const key = parsed.videoId || parsed.playlistId || parsed.browseId || parsed.title;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push(parsed);
        }
        if (title && items.length > 0) {
          shelves.push({ title, subtitle, items });
        }
        return;
      }

      if (node.musicShelfRenderer) {
        const shelf = node.musicShelfRenderer;
        const title = extractText(shelf.title);
        const items = [];
        const seen = new Set();
        const rawList = Array.isArray(shelf.contents) ? shelf.contents : [];
        for (let i = 0; i < rawList.length; i += 1) {
          const parsed = parseHomeItem(rawList[i]);
          if (!parsed) continue;
          const key = parsed.videoId || parsed.playlistId || parsed.browseId || parsed.title;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push(parsed);
        }
        if (title && items.length > 0) {
          shelves.push({ title, subtitle: '', items });
        }
        return;
      }

      if (!continuation && Array.isArray(node.continuations)) {
        for (let i = 0; i < node.continuations.length; i += 1) {
          const c = node.continuations[i];
          const tok = (c && c.nextContinuationData && c.nextContinuationData.continuation) || '';
          if (tok) {
            continuation = tok;
            break;
          }
        }
      }

      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (k === 'menu' || k === 'trackingParams' || k === 'loggingContext') continue;
        visit(node[k]);
      }
    };

    visit(resp && resp.contents);
    visit(resp && resp.continuationContents);
    return { chips, shelves, continuation };
  }

  async function handleDiscoverHome(payload) {
    const continuation = payload && typeof payload.continuation === 'string' ? payload.continuation.trim() : '';
    const params = payload && typeof payload.params === 'string' ? payload.params.trim() : '';
    const browseId = (payload && typeof payload.browseId === 'string' && payload.browseId.trim()) || 'FEmusic_home';

    let resp;
    if (continuation) {
      resp = await innertubePost('browse', { continuation });
    } else {
      const body = { browseId };
      if (params) body.params = params;
      resp = await innertubePost('browse', body);
    }

    return extractHomeFeedFromResponse(resp);
  }

  async function handleDiscoverSearch(payload) {
    const query = payload && typeof payload.query === 'string' ? payload.query.trim() : '';
    if (!query) return { query: '', items: [] };

    const collected = [];
    const seen = new Set();
    const addUnique = (arr) => {
      for (let i = 0; i < arr.length; i += 1) {
        const it = arr[i];
        if (!it || !it.videoId || seen.has(it.videoId)) continue;
        seen.add(it.videoId);
        collected.push({
          videoId: it.videoId,
          title: it.title,
          artist: it.artist || '',
          art: it.art || `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
          likeStatus: it.likeStatus || 'INDIFFERENT'
        });
      }
    };

    try {
      // Filtered songs search on YT Music
      const songResp = await innertubePost('search', {
        query,
        params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D'
      });
      addUnique(collectSongsFromBrowseResponse(songResp));
    } catch (_err) {
      // fall through to unfiltered search
    }

    if (collected.length < 6) {
      try {
        const allResp = await innertubePost('search', { query });
        addUnique(collectSongsFromBrowseResponse(allResp));
      } catch (_err) {
        // ignore
      }
    }

    return { query, items: collected.slice(0, 30) };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== BRIDGE_REQ_SOURCE || !msg.reqId || !msg.type) return;

    const reply = (ok, data, error = '') => {
      window.postMessage({
        source: BRIDGE_RES_SOURCE,
        reqId: msg.reqId,
        ok,
        data,
        error
      }, window.location.origin);
    };

    try {
      if (msg.type === 'discover:init') {
        reply(true, await handleDiscoverInit(msg.payload));
      } else if (msg.type === 'discover:more-related') {
        reply(true, await handleDiscoverMoreRelated(msg.payload));
      } else if (msg.type === 'discover:album') {
        reply(true, await handleDiscoverAlbum(msg.payload));
      } else if (msg.type === 'discover:user-albums') {
        reply(true, await handleDiscoverUserAlbums());
      } else if (msg.type === 'discover:home') {
        reply(true, await handleDiscoverHome(msg.payload));
      } else if (msg.type === 'discover:play-playlist') {
        reply(true, await handleDiscoverPlayPlaylist(msg.payload));
      } else if (msg.type === 'discover:search') {
        reply(true, await handleDiscoverSearch(msg.payload));
      } else if (msg.type === 'discover:queue-next') {
        reply(true, handleDiscoverQueueNext(msg.payload));
      } else if (msg.type === 'discover:start-radio') {
        reply(true, handleDiscoverStartRadio(msg.payload));
      } else if (msg.type === 'discover:rate') {
        reply(true, await handleDiscoverRate(msg.payload));
      }
    } catch (err) {
      reply(false, null, err && err.message ? err.message : 'Bridge error');
    }
  });

  function handleShuffleQueue() {
    let triggered = false;
    const bar = document.querySelector('ytmusic-player-bar');
    const app = document.querySelector('ytmusic-app');
    const queueEl = document.querySelector('ytmusic-player-queue');

    try {
      if (bar && typeof bar.onShuffleButtonClick_ === 'function') {
        bar.onShuffleButtonClick_();
        triggered = true;
      }
    } catch (_err) {
      // fall through
    }

    if (!triggered) {
      try {
        if (queueEl && typeof queueEl.shuffle === 'function') {
          queueEl.shuffle();
          triggered = true;
        }
      } catch (_err) {
        // fall through
      }
    }

    if (!triggered) {
      try {
        const store = (bar && bar.store) || (app && app.store) || (queueEl && queueEl.store);
        if (store && typeof store.dispatch === 'function') {
          store.dispatch({ type: 'SHUFFLE' });
          triggered = true;
        }
      } catch (_err) {
        // fall through
      }
    }

    if (!triggered) {
      const btnSelectors = [
        'ytmusic-player-bar .shuffle button',
        'ytmusic-player-bar tp-yt-paper-icon-button.shuffle',
        'ytmusic-player-bar yt-icon-button.shuffle',
        'ytmusic-player-bar .shuffle'
      ];
      for (let i = 0; i < btnSelectors.length; i += 1) {
        const btn = document.querySelector(btnSelectors[i]);
        if (btn && !btn.disabled && !btn.hasAttribute('disabled') && btn.getAttribute('aria-disabled') !== 'true') {
          try {
            btn.click();
            triggered = true;
            break;
          } catch (_err) {
            // continue
          }
        }
      }
    }

    if (!triggered) {
      try {
        const moviePlayer = document.querySelector('#movie_player');
        if (moviePlayer && typeof moviePlayer.setShuffle === 'function') {
          moviePlayer.setShuffle(true);
          triggered = true;
        }
      } catch (_err) {
        // ignore
      }
    }

    setTimeout(() => syncAllMeta(), 160);
    setTimeout(() => syncAllMeta(), 550);
  }

  document.addEventListener(SYNC_EVENT, syncAllMeta);
  document.addEventListener(PLAY_EVENT, handlePlayTrack);
  document.addEventListener(TIME_EVENT, syncPlayerTime);
  document.addEventListener(SEEK_EVENT, handleSeekTo);
  document.addEventListener(SHUFFLE_EVENT, handleShuffleQueue);
  document.addEventListener(VOLUME_READ_EVENT, () => syncPlayerVolume(false));
  document.addEventListener(VOLUME_SET_EVENT, handleSetVolume);
  syncAllMeta();
})();
