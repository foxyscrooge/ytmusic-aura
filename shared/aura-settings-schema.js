(() => {
  'use strict';

  if (window.__AuraSettingsSchema) return;

  const VERSION = '0.16';

  const STORAGE_KEYS = {
    settingsCache: 'ytmusic_aura_settings_v1',
    bookmarks: 'aura_bookmarks_v1',
    positions: 'aura_positions_v1',
    lyricsOffsets: 'aura_lyrics_offsets_v1',
    history: 'ytmusic_aura_history_v1'
  };

  const DEFAULT_SETTINGS = {
    language: 'en',
    dynamicBg: true,
    auroraVeils: true,
    audioReactive: true,
    vinylMode: true,
    previousTrackCovers: false,
    glassPanels: true,
    animations: true,
    ecoMode: false,
    cleanMode: true,
    enhancedLyrics: true,
    lyricsWordFill: true,
    lyricsTranslate: false,
    lyricsRomanizeMode: 'off',
    lyricsRomanizePrimary: false,
    blurIntensity: 72,
    glassOpacity: 52,
    specularIntensity: 75,
    zenMode: true,
    rememberLongPos: true,
    hideSidePanel: true,
    playerFirstMode: true
  };

  const SLIDERS_SPEC = [
    { key: 'glassOpacity', labelKey: 'slider.glassOpacity', label: 'Glass opacity', min: 20, max: 85, step: 1, unit: '%' },
    { key: 'specularIntensity', labelKey: 'slider.specularIntensity', label: 'Specular glow', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'blurIntensity', labelKey: 'slider.blurIntensity', label: 'Background blur', min: 20, max: 120, step: 2, unit: 'px' }
  ];

  const TOGGLES_SPEC = [
    { key: 'playerFirstMode', labelKey: 'toggle.playerFirstMode', shortLabelKey: 'toggle.playerFirstMode.short', label: 'Player as main screen (hide YT Music home)', shortLabel: 'Player as main screen' },
    { key: 'dynamicBg', labelKey: 'toggle.dynamicBg', shortLabelKey: 'toggle.dynamicBg.short', label: 'Dynamic background & accents from cover', shortLabel: 'Dynamic background & accents' },
    { key: 'auroraVeils', labelKey: 'toggle.auroraVeils', shortLabelKey: 'toggle.auroraVeils.short', label: 'Aurora light veils in background', shortLabel: 'Aurora light veils' },
    { key: 'audioReactive', labelKey: 'toggle.audioReactive', shortLabelKey: 'toggle.audioReactive.short', label: 'Audio-reactive background (bass)', shortLabel: 'Audio-reactive bass glow' },
    { key: 'vinylMode', labelKey: 'toggle.vinylMode', shortLabelKey: 'toggle.vinylMode.short', label: 'Vinyl record behind cover art', shortLabel: 'Vinyl record' },
    { key: 'previousTrackCovers', labelKey: 'toggle.previousTrackCovers', shortLabelKey: 'toggle.previousTrackCovers.short', label: 'Previous track covers scattered on the left', shortLabel: 'Previous track covers' },
    { key: 'glassPanels', labelKey: 'toggle.glassPanels', shortLabelKey: 'toggle.glassPanels.short', label: 'Frosted glass (blur) for panels', shortLabel: 'Frosted glass (blur)' },
    { key: 'animations', labelKey: 'toggle.animations', shortLabelKey: 'toggle.animations.short', label: 'Smooth cover & card animations', shortLabel: 'Smooth animations' },
    { key: 'ecoMode', labelKey: 'toggle.ecoMode', shortLabelKey: 'toggle.ecoMode.short', label: 'GPU Eco mode (less blur & animations)', shortLabel: 'GPU Eco mode' },
    { key: 'cleanMode', labelKey: 'toggle.cleanMode', shortLabelKey: 'toggle.cleanMode.short', label: 'Clean mode (hide banners & scrollbars)', shortLabel: 'Clean mode' },
    { key: 'enhancedLyrics', labelKey: 'toggle.enhancedLyrics', shortLabelKey: 'toggle.enhancedLyrics.short', label: 'Enhanced song lyrics', shortLabel: 'Enhanced lyrics' },
    { key: 'lyricsWordFill', labelKey: 'toggle.lyricsWordFill', shortLabelKey: 'toggle.lyricsWordFill.short', label: 'Karaoke word fill on active line', shortLabel: 'Karaoke word fill' },
    { key: 'lyricsTranslate', labelKey: 'toggle.lyricsTranslate', shortLabelKey: 'toggle.lyricsTranslate.short', label: 'Lyrics translation (EN)', shortLabel: 'Lyrics translation (EN)' },
    { key: 'lyricsRomanizePrimary', labelKey: 'toggle.lyricsRomanizePrimary', shortLabelKey: 'toggle.lyricsRomanizePrimary.short', label: 'Replace lyrics with romanization (primary language)', shortLabel: 'Romanization as main lyrics' },
    { key: 'zenMode', labelKey: 'toggle.zenMode', shortLabelKey: 'toggle.zenMode.short', label: 'Zen mode in fullscreen player', shortLabel: 'Zen mode (auto-hide)' },
    { key: 'rememberLongPos', labelKey: 'toggle.rememberLongPos', shortLabelKey: 'toggle.rememberLongPos.short', label: 'Remember position in mixes (15+ min)', shortLabel: 'Remember position (15+ min)' },
    { key: 'hideSidePanel', labelKey: 'toggle.hideSidePanel', shortLabelKey: 'toggle.hideSidePanel.short', label: 'Queue & Lyrics buttons in bottom bar', shortLabel: 'Queue & Lyrics in bottom bar' }
  ];

  const SLIDER_KEYS = new Map(SLIDERS_SPEC.map((s) => [s.key, s]));
  const TOGGLE_KEYS = new Set(TOGGLES_SPEC.map((t) => t.key));

  function clamp(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function sanitizeSettings(raw) {
    const src = isPlainObject(raw) ? raw : {};
    const out = {};
    for (const [key, defVal] of Object.entries(DEFAULT_SETTINGS)) {
      if (key === 'language') {
        out.language = src.language === 'ru' ? 'ru' : 'en';
      } else if (key === 'lyricsRomanizeMode') {
        const m = src.lyricsRomanizeMode;
        if (m === 'off' || m === 'sub' || m === 'primary') {
          out.lyricsRomanizeMode = m;
        } else {
          out.lyricsRomanizeMode = src.lyricsRomanizePrimary ? 'primary' : 'off';
        }
      } else if (SLIDER_KEYS.has(key)) {
        const spec = SLIDER_KEYS.get(key);
        const clamped = clamp(src[key], spec.min, spec.max, defVal);
        out[key] = spec.step >= 1 ? Math.round(clamped) : clamped;
      } else if (TOGGLE_KEYS.has(key)) {
        out[key] = key in src ? Boolean(src[key]) : Boolean(defVal);
      } else {
        out[key] = key in src ? src[key] : defVal;
      }
    }
    out.lyricsRomanizePrimary = out.lyricsRomanizeMode === 'primary';
    return out;
  }

  function storageGet(area, defaults) {
    return new Promise((resolve) => {
      try {
        const store = chrome && chrome.storage && chrome.storage[area];
        if (!store || typeof store.get !== 'function') {
          resolve(isPlainObject(defaults) ? { ...defaults } : {});
          return;
        }
        store.get(defaults, (data) => {
          resolve(isPlainObject(data) ? data : (isPlainObject(defaults) ? { ...defaults } : {}));
        });
      } catch (_err) {
        resolve(isPlainObject(defaults) ? { ...defaults } : {});
      }
    });
  }

  function storageSet(area, payload) {
    return new Promise((resolve) => {
      try {
        const store = chrome && chrome.storage && chrome.storage[area];
        if (!store || typeof store.set !== 'function') {
          resolve(false);
          return;
        }
        store.set(payload, () => {
          resolve(!(chrome.runtime && chrome.runtime.lastError));
        });
      } catch (_err) {
        resolve(false);
      }
    });
  }

  function updateLocalSettingsCache(settingsObj) {
    try {
      if (typeof location !== 'undefined' && location.hostname === 'music.youtube.com') {
        localStorage.setItem(STORAGE_KEYS.settingsCache, JSON.stringify(settingsObj));
      }
    } catch (_err) {
      // ignore localStorage errors
    }
  }

  async function resetToDefaults() {
    const defaults = { ...DEFAULT_SETTINGS };
    updateLocalSettingsCache(defaults);
    await storageSet('sync', defaults);
    return defaults;
  }

  async function exportBackupPayload() {
    const [syncData, localData] = await Promise.all([
      storageGet('sync', DEFAULT_SETTINGS),
      storageGet('local', {
        [STORAGE_KEYS.bookmarks]: {},
        [STORAGE_KEYS.positions]: {},
        [STORAGE_KEYS.lyricsOffsets]: {}
      })
    ]);
    return {
      app: 'ytmusic-aura',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      settings: sanitizeSettings(syncData),
      bookmarks: isPlainObject(localData[STORAGE_KEYS.bookmarks]) ? localData[STORAGE_KEYS.bookmarks] : {},
      positions: isPlainObject(localData[STORAGE_KEYS.positions]) ? localData[STORAGE_KEYS.positions] : {},
      lyricsOffsets: isPlainObject(localData[STORAGE_KEYS.lyricsOffsets]) ? localData[STORAGE_KEYS.lyricsOffsets] : {}
    };
  }

  function downloadJson(payload, filenamePrefix = 'ytmusic-aura-backup') {
    const stamp = new Date().toISOString().slice(0, 10);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}-${stamp}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        if (a.parentElement) a.parentElement.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (_err) {
        // ignore cleanup errors
      }
    }, 1000);
  }

  function sanitizeBookmarks(raw) {
    const out = {};
    let count = 0;
    if (!isPlainObject(raw)) return { data: out, count };
    for (const [trackKey, list] of Object.entries(raw)) {
      if (!trackKey || !Array.isArray(list)) continue;
      const valid = [];
      for (const item of list) {
        if (!isPlainObject(item)) continue;
        const time = Number(item.time);
        if (!Number.isFinite(time) || time < 0) continue;
        valid.push({
          id: typeof item.id === 'string' && item.id ? item.id : `bm_${Date.now()}_${count}`,
          time,
          label: typeof item.label === 'string' ? item.label : '',
          createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now()
        });
        count += 1;
      }
      if (valid.length > 0) out[trackKey] = valid;
    }
    return { data: out, count };
  }

  function sanitizePositions(raw) {
    const out = {};
    let count = 0;
    if (!isPlainObject(raw)) return { data: out, count };
    for (const [trackKey, item] of Object.entries(raw)) {
      if (!trackKey || !isPlainObject(item)) continue;
      const time = Number(item.time);
      const duration = Number(item.duration);
      if (!Number.isFinite(time) || time < 0 || !Number.isFinite(duration) || duration < 0) continue;
      out[trackKey] = {
        time: Math.floor(time),
        duration: Math.floor(duration),
        updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now()
      };
      count += 1;
    }
    return { data: out, count };
  }

  function sanitizeOffsets(raw) {
    const out = {};
    let count = 0;
    if (!isPlainObject(raw)) return { data: out, count };
    for (const [trackKey, entry] of Object.entries(raw)) {
      if (!trackKey) continue;
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        const value = clamp(Math.round(entry * 10) / 10, -15, 15, 0);
        if (value !== 0) {
          out[trackKey] = { value, updatedAt: Date.now() };
          count += 1;
        }
      } else if (isPlainObject(entry) && Number.isFinite(Number(entry.value))) {
        const value = clamp(Math.round(Number(entry.value) * 10) / 10, -15, 15, 0);
        if (value !== 0) {
          out[trackKey] = {
            value,
            updatedAt: Number.isFinite(Number(entry.updatedAt)) ? Number(entry.updatedAt) : Date.now()
          };
          count += 1;
        }
      }
    }
    return { data: out, count };
  }

  async function importBackupPayload(rawObj) {
    const t = (key, fallback) => (window.__AuraI18n ? window.__AuraI18n.t(key) : fallback);
    if (!isPlainObject(rawObj)) {
      return { ok: false, error: t('schema.invalidJson', 'Invalid JSON file format.') };
    }
    const hasAppMarker = rawObj.app === 'ytmusic-aura';
    const hasSettingsObj = isPlainObject(rawObj.settings);
    const hasDirectKey = Object.keys(DEFAULT_SETTINGS).some((k) => k in rawObj);
    if (!hasAppMarker && !hasSettingsObj && !hasDirectKey) {
      return { ok: false, error: t('schema.notAuraBackup', 'This file does not look like a YT Music Aura backup.') };
    }

    const nextSettings = sanitizeSettings(hasSettingsObj ? rawObj.settings : rawObj);
    const localPatch = {};
    const counts = { bookmarks: 0, positions: 0, offsets: 0 };

    if (isPlainObject(rawObj.bookmarks)) {
      const bm = sanitizeBookmarks(rawObj.bookmarks);
      localPatch[STORAGE_KEYS.bookmarks] = bm.data;
      counts.bookmarks = bm.count;
    }
    if (isPlainObject(rawObj.positions)) {
      const pos = sanitizePositions(rawObj.positions);
      localPatch[STORAGE_KEYS.positions] = pos.data;
      counts.positions = pos.count;
    }
    if (isPlainObject(rawObj.lyricsOffsets)) {
      const off = sanitizeOffsets(rawObj.lyricsOffsets);
      localPatch[STORAGE_KEYS.lyricsOffsets] = off.data;
      counts.offsets = off.count;
    }

    updateLocalSettingsCache(nextSettings);
    await storageSet('sync', nextSettings);
    if (Object.keys(localPatch).length > 0) {
      await storageSet('local', localPatch);
    }

    return { ok: true, settings: nextSettings, counts };
  }

  window.__AuraSettingsSchema = {
    VERSION,
    STORAGE_KEYS,
    DEFAULT_SETTINGS,
    SLIDERS_SPEC,
    TOGGLES_SPEC,
    clamp,
    sanitizeSettings,
    resetToDefaults,
    exportBackupPayload,
    downloadJson,
    importBackupPayload
  };
})();
