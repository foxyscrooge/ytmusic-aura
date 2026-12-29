(() => {
  'use strict';

  if (window.__ytMusicAuraLoaded) return;
  window.__ytMusicAuraLoaded = true;

  const I18n = window.__AuraI18n || null;
  const Schema = window.__AuraSettingsSchema || null;
  const Utils = window.__AuraUtils || null;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const isEmptyTrackTitle = (title) => (I18n ? I18n.isEmptyTrackTitle(title) : (!title || title === 'No track selected' || title === 'Трек не выбран'));
  const ICONS = window.__AuraIcons || {};
  const DomUI = window.__AuraDomUI || null;
  const PlaybackTools = window.__AuraPlaybackTools || null;
  const Visualizer = window.__AuraVisualizer || null;
  const VinylMod = window.__AuraVinyl || null;
  const Covers = window.__AuraCovers || null;
  const Lyrics = window.__AuraLyrics || null;
  const PiP = window.__AuraPiP || null;
  const QueuesMod = window.__AuraQueues || null;
  const DiscoverMod = window.__AuraDiscover || null;
  const PopoversMod = window.__AuraPopovers || null;
  const LyricsUIMod = window.__AuraLyricsUI || null;
  const SidePanelMod = window.__AuraSidePanel || null;

  const STORAGE_KEYS = (Schema && Schema.STORAGE_KEYS) || {
    settingsCache: 'ytmusic_aura_settings_v1',
    bookmarks: 'aura_bookmarks_v1',
    positions: 'aura_positions_v1',
    lyricsOffsets: 'aura_lyrics_offsets_v1',
    history: 'ytmusic_aura_history_v1'
  };
  const SETTINGS_CACHE_KEY = STORAGE_KEYS.settingsCache;
  const BOOKMARKS_KEY = STORAGE_KEYS.bookmarks;
  const POSITIONS_KEY = STORAGE_KEYS.positions;
  const HISTORY_STORAGE_KEY = STORAGE_KEYS.history;
  const MAX_PLAYED_HISTORY = 40;
  const MAX_POSITIONS = 100;
  const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
  const PLAY_TRACK_EVENT = 'aura:play-track';
  const PLAY_CMD_ATTR = 'data-aura-play-cmd';
  const SHUFFLE_EVENT = 'aura:shuffle';
  const VOLUME_READ_EVENT = 'aura:read-volume';
  const VOLUME_SET_EVENT = 'aura:set-volume';
  const VOLUME_SYNCED_EVENT = 'aura:volume-synced';
  const VOLUME_CMD_ATTR = 'data-aura-vol-cmd';
  const VOLUME_OK_ATTR = 'data-aura-vol-ok';
  const LONG_TRACK_MIN_SEC = 900; // 15 minutes
  const ZEN_IDLE_MS = 5000;
  const SLEEP_FADE_SEC = 10;
  const COVER_GRACE_MS = 80;
  const RAPID_SKIP_MS = 250;
  const BRIDGE_SYNC_THROTTLE_MS = 40;
  const HISTORY_MIN_STAY_MS = 1000;
  const EDGE_HOVER_OPEN_DELAY_MS = 160;

  const DEFAULT_SETTINGS = (Schema && Schema.DEFAULT_SETTINGS) || {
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
    hideSidePanel: true
  };

  const { el, clearChildren, formatTime } = Utils;

  let settings = { ...DEFAULT_SETTINGS };
  let bookmarksMap = {};
  let positionsMap = {};
  let accentState = {
    c1: '#c084fc',
    c2: '#ec4899',
    c3: '#38bdf8',
    rgb1: '192, 132, 252',
    rgb2: '236, 72, 153',
    rgb3: '56, 189, 248'
  };

  let currentTrack = {
    title: '',
    artist: '',
    album: '',
    videoId: '',
    canonicalKey: '',
    textKey: '',
    artUrl: '',
    hiResArtUrl: '',
    pipArtUrl: '',
    thumbArtUrl: '',
    bgArtUrl: '',
    colorArtUrl: '',
    artBaseKey: '',
    trackKey: ''
  };
  let currentTrackEnteredAt = 0;
  let playedHistory = [];
  let activeBgIndex = 0;
  let activeFsBgIndex = 0;
  let activeFsCoverIndex = 0;
  let lastArtForColor = '';
  let lastArtForBg = '';
  let lastBgResolvedUrl = '';
  let lastBakedBlur = -1;
  let bgRebakeTimer = null;
  let bgBakeCanvas = null;
  let bgReqId = 0;
  let lastFsCoverKey = '';
  let fsCoverReqId = 0;
  let fsCoverGraceTimer = null;
  let lastFsCoverSwitchAt = 0;
  let colorReqId = 0;
  let preloadTimer = null;
  let barObserver = null;
  let observedPlayerBar = null;
  let fastSyncScheduled = false;
  let lastBridgeSyncAt = 0;
  let lastPlayerClockAt = 0;
  let playerTimeOffset = 0;
  let lastPlayerClock = { time: NaN, duration: NaN, videoId: '' };
  let lastNonZeroVolume = 50; // 1..100
  let lastPlayerVolume = { volume: 100, muted: false, fromPlayer: false };
  let lastPlayerVolumeAt = 0;
  let isDraggingVolSlider = false;
  let auraApplyingVolume = false;

  let isFullscreenOpen = false;
  let isLyricsOpen = false;
  let sidePanelResizeRaf = null;
  let lyricsResizeObserver = null;
  let lyricsResizeRaf = null;

  const fastTextCache = {
    momentTime: '',
    momentPct: '',
    fsCurr: '',
    fsDur: ''
  };

  // Feature controllers
  let playbackTools = null;
  let queuesUI = null;
  let discoverUI = null;
  let popoversUI = null;
  let lyricsUI = null;
  let sidePanelUI = null;
  let vinylUI = null;

  // Track navigation direction for vinyl swap choreography
  let pendingNavDir = 1;
  let pendingNavAt = 0;
  function markNavDirection(dir) {
    pendingNavDir = dir < 0 ? -1 : 1;
    pendingNavAt = Date.now();
  }

  // Long-track resume state
  let resumedForTrackKey = '';
  let lastPositionSaveAt = 0;

  // Empty player mode state
  let isEmptyPlayerMode = false;
  let clearedVideoId = '';
  let clearedTrackKey = '';

  // Zen mode state
  let zenIdleTimer = null;
  let hoveringInteractiveFS = false;

  // Video & RAF loop state
  let boundVideo = null;
  let rafId = null;
  let lastFastTickAt = 0;
  const FAST_TICK_INTERVAL_MS = 32;

  const refs = {};
  const scrubbers = [];

  /* ---------- Shared DOM Helpers & Module Delegators ---------- */

  const toastMgr = DomUI ? DomUI.createToastManager() : { buildToastContainer: () => {}, showToast: () => {} };
  const buildToastContainer = () => { refs.toastContainer = toastMgr.buildToastContainer(); };
  const showToast = (msg, opts) => toastMgr.showToast(msg, opts);
  const attachGlassGlint = DomUI ? DomUI.createGlassGlint(() => settings) : () => {};
  const createBgOrbLayers = () => (DomUI ? DomUI.createBgOrbLayers() : []);
  const createBgAuroraLayers = () => (DomUI && typeof DomUI.createBgAuroraLayers === 'function' ? DomUI.createBgAuroraLayers() : []);
  const createScrubber = (opts = {}) => (DomUI ? DomUI.createScrubber({ getVideo, seekTo, scrubbers, isVisible: opts.isVisible }) : null);

  // Popovers delegation
  const setMomentTab = (tab) => popoversUI && popoversUI.setMomentTab(tab);
  const buildMomentPopover = () => popoversUI && popoversUI.buildMomentPopover();
  const updateABUI = () => popoversUI && popoversUI.updateABUI();
  const updateSleepUI = () => popoversUI && popoversUI.updateSleepUI();
  const ensureNativeBarOverlay = () => popoversUI && popoversUI.ensureNativeBarOverlay();
  const renderBookmarksAndPins = () => popoversUI && popoversUI.renderBookmarksAndPins();
  const buildSettingsDrawer = () => popoversUI && popoversUI.buildSettingsDrawer();
  const syncSettingsUI = () => popoversUI && popoversUI.syncSettingsUI();

  // Edge queues, top-left discover bar & mid-left search bar delegation
  const isDiscoverBarOpen = () => Boolean(discoverUI && discoverUI.isOpen());
  const openDiscoverBar = () => discoverUI && discoverUI.open();
  const openUserAlbumsBar = () => discoverUI && discoverUI.openUserAlbums();
  const closeDiscoverBar = () => discoverUI && discoverUI.closeImmediate();
  const scheduleCloseDiscoverBar = () => discoverUI && discoverUI.scheduleClose();
  const isSearchBarOpen = () => Boolean(discoverUI && discoverUI.isSearchOpen());
  const openSearchBar = (focusInput = false) => discoverUI && discoverUI.openSearch(focusInput);
  const closeSearchBar = () => discoverUI && discoverUI.closeSearchImmediate();
  const scheduleCloseSearchBar = () => discoverUI && discoverUI.scheduleCloseSearch();
  const isHomeDrawerOpen = () => Boolean(discoverUI && discoverUI.isHomeOpen());
  const openHomeDrawer = () => discoverUI && discoverUI.openHome();
  const closeHomeDrawer = () => discoverUI && discoverUI.closeHomeImmediate();
  const scheduleCloseHomeDrawer = () => discoverUI && discoverUI.scheduleCloseHome();
  const getActiveEdgeDrawer = () => (isDiscoverBarOpen() ? 'discover' : (isSearchBarOpen() ? 'search' : (isHomeDrawerOpen() ? 'home' : (queuesUI ? queuesUI.getActiveEdgeDrawer() : null))));
  const readQueueData = () => (queuesUI ? queuesUI.readQueueData() : { prev: [], next: [], prevSubtitle: '' });
  const refreshEdgeQueues = () => queuesUI && queuesUI.refreshEdgeQueues();
  const refreshPrevCovers = () => queuesUI && typeof queuesUI.refreshPrevCovers === 'function' && queuesUI.refreshPrevCovers();
  const openEdgeDrawer = (side) => queuesUI && queuesUI.openEdgeDrawer(side);
  const scheduleCloseEdgeDrawer = (side) => queuesUI && queuesUI.scheduleCloseEdgeDrawer(side);
  let edgeHoverOpenTimer = null;
  function clearEdgeHoverOpenTimer() {
    if (edgeHoverOpenTimer) {
      clearTimeout(edgeHoverOpenTimer);
      edgeHoverOpenTimer = null;
    }
  }
  function scheduleEdgeHoverOpen(isAlreadyOpen, openFn) {
    clearEdgeHoverOpenTimer();
    if (isAlreadyOpen()) {
      openFn();
      return;
    }
    edgeHoverOpenTimer = setTimeout(() => {
      edgeHoverOpenTimer = null;
      if (isFullscreenOpen) openFn();
    }, EDGE_HOVER_OPEN_DELAY_MS);
  }

  // Side panel delegation
  const isSidePanelOpen = () => Boolean(sidePanelUI && sidePanelUI.isOpen());
  const positionSidePanel = () => sidePanelUI && sidePanelUI.positionSidePanel();
  const setSidePanelOpen = (force) => sidePanelUI && sidePanelUI.setSidePanelOpen(force);
  const scheduleBarTabsSync = () => sidePanelUI && sidePanelUI.scheduleBarTabsSync();
  const syncBarTabs = () => sidePanelUI && sidePanelUI.syncBarTabs();
  const ensureBarTabs = () => sidePanelUI && sidePanelUI.ensureBarTabs();

  // Lyrics UI delegation
  const EMPTY_LYRICS_STATE = { trackKey: '', canonicalKey: '', synced: [], plain: '', source: 'none', loading: false, activeIndex: -1, renderedKey: '', needsInitialSnap: false, translationTrackKey: '', translationLoading: false, translations: [], romanized: [], lang: '' };
  const getLyricsState = () => (lyricsUI ? lyricsUI.getState() : EMPTY_LYRICS_STATE);
  const getLyricsSpring = () => (lyricsUI ? lyricsUI.getLyricsSpring() : null);
  const markTrackSwitchGuard = (v, vid) => lyricsUI && lyricsUI.markTrackSwitchGuard(v, vid);
  const clearTrackSwitchGuard = () => lyricsUI && lyricsUI.clearTrackSwitchGuard();
  const getEffectiveLyricsTime = (v) => (lyricsUI ? lyricsUI.getEffectiveLyricsTime(v) : (v ? (v.currentTime || 0) : 0));
  function isLyricsTrackCurrent(lState, track) {
    if (!lState || !track || !track.trackKey) return false;
    if (lState.trackKey !== track.trackKey) return false;
    const wantCanonical = track.canonicalKey || track.trackKey;
    if (lState.canonicalKey && wantCanonical && lState.canonicalKey !== wantCanonical) return false;
    return true;
  }
  const enterManualLyricsScroll = () => lyricsUI && lyricsUI.enterManualLyricsScroll();
  const exitManualLyricsScroll = (r) => lyricsUI && lyricsUI.exitManualLyricsScroll(r);
  const updateInterludeDots = (c, o) => lyricsUI && lyricsUI.updateInterludeDots(c, o);
  const adjustLyricsOffset = (d) => lyricsUI && lyricsUI.adjustLyricsOffset(d);
  const updateLyricsOffsetLabel = () => lyricsUI && lyricsUI.updateLyricsOffsetLabel();
  const canAnimateLyrics = () => Boolean(lyricsUI && lyricsUI.canAnimateLyrics());
  const resetCoverFlip = () => lyricsUI && lyricsUI.resetCoverFlip();
  const resetLyricsClosingState = () => lyricsUI && lyricsUI.resetLyricsClosingState();
  const clearLyricsReveal = () => lyricsUI && lyricsUI.clearLyricsReveal();
  const playLyricsReveal = (d) => lyricsUI && lyricsUI.playLyricsReveal(d);
  const startCoverFlip = (r, d) => lyricsUI && lyricsUI.startCoverFlip(r, d);
  const getEffectiveLyricTimeWithOffset = () => (lyricsUI ? lyricsUI.getEffectiveLyricTimeWithOffset() : 0);
  const clearActiveWordFill = () => lyricsUI && lyricsUI.clearActiveWordFill();
  const applyWordFillValues = (t) => lyricsUI && lyricsUI.applyWordFillValues(t);
  const syncActiveWordFillForLine = (i, t) => lyricsUI && lyricsUI.syncActiveWordFillForLine(i, t);
  const applySyncedTranslationsToDOM = () => lyricsUI && lyricsUI.applySyncedTranslationsToDOM();
  const renderPlainLyricsContent = () => lyricsUI && lyricsUI.renderPlainLyricsContent();
  const syncTranslationLoadingUI = () => lyricsUI && lyricsUI.syncTranslationLoadingUI && lyricsUI.syncTranslationLoadingUI();
  const ensureLyricsTranslation = (opts) => lyricsUI && lyricsUI.ensureLyricsTranslation(opts);
  const renderLyricsPanel = () => lyricsUI && lyricsUI.renderLyricsPanel();
  const updateActiveLyricLine = (f, i) => lyricsUI && lyricsUI.updateActiveLyricLine(f, i);
  const loadLyricsForCurrentTrack = (f) => lyricsUI && lyricsUI.loadLyricsForCurrentTrack(f);

  /* ---------- Settings & Storage ---------- */

  function syncPiPAppearance() {
    if (!PiP || typeof PiP.syncAppearance !== 'function') return;
    const glassOpacity = Math.max(20, Math.min(85, Number(settings.glassOpacity) || 52));
    const specularRaw = Number(settings.specularIntensity);
    const specularIntensity = Number.isFinite(specularRaw) ? Math.max(0, Math.min(100, specularRaw)) : 75;
    const eco = Boolean(settings.ecoMode);
    PiP.syncAppearance(accentState, {
      dynamicBg: Boolean(settings.dynamicBg),
      audioReactive: Boolean(settings.audioReactive && !eco),
      animations: Boolean(settings.animations && !eco),
      lyricsWordFill: Boolean(settings.lyricsWordFill),
      glassOpacity,
      specularIntensity: eco ? 0 : specularIntensity
    });
  }

  function refreshLanguageUI() {
    const unit = t('common.secUnit');
    if (refs.fsAbBadge) refs.fsAbBadge.title = t('fs.openAbSettings');
    if (refs.fsSleepBadge) refs.fsSleepBadge.title = t('fs.openSleepTimer');
    if (refs.fsLyricsToggleBtn) refs.fsLyricsToggleBtn.title = t('fs.lyricsTooltip');
    if (refs.fsLyricsToggleLabel) refs.fsLyricsToggleLabel.textContent = t('fs.lyricsBtn');
    if (refs.fsClearTrackBtn) refs.fsClearTrackBtn.title = t('fs.clearTrackTooltip');
    if (refs.fsPipBtn) refs.fsPipBtn.title = t('fs.pipTooltip');
    if (refs.fsNativeBtn) refs.fsNativeBtn.title = t('fs.nativeFsTooltip');
    if (refs.fsSettingsBtn) refs.fsSettingsBtn.title = t('fs.settingsTooltip');
    if (refs.fsCloseBtn) {
      refs.fsCloseBtn.title = settings.playerFirstMode ? t('fs.openRegularYtm') : t('common.closeEsc');
    }
    if (refs.fsCoverLayers) {
      refs.fsCoverLayers.forEach((img) => { img.alt = t('common.coverAlt'); });
    }
    if (refs.fsTonearm) {
      const playPauseLabel = t('common.playPauseSpace');
      refs.fsTonearm.title = playPauseLabel;
      refs.fsTonearm.setAttribute('aria-label', playPauseLabel);
    }
    if (refs.fsLyricsOffsetVal) refs.fsLyricsOffsetVal.title = t('lyrics.offsetResetTooltip');
    if (refs.fsLyricsOffsetMinusBtn) {
      refs.fsLyricsOffsetMinusBtn.textContent = `-0.5${unit}`;
      refs.fsLyricsOffsetMinusBtn.title = t('lyrics.offsetMinusTooltip');
    }
    if (refs.fsLyricsOffsetPlusBtn) {
      refs.fsLyricsOffsetPlusBtn.textContent = `+0.5${unit}`;
      refs.fsLyricsOffsetPlusBtn.title = t('lyrics.offsetPlusTooltip');
    }
    if (refs.fsLyricsTranslateBtn) refs.fsLyricsTranslateBtn.title = t('lyrics.translateTooltip');
    syncRomanizeButtonUI();
    syncTranslationLoadingUI();
    if (refs.fsLyricsManualBtn) refs.fsLyricsManualBtn.title = t('lyrics.manualSearchTooltip');
    if (refs.fsLyricsManualLabel) refs.fsLyricsManualLabel.textContent = t('lyrics.manualSearchBtn');
    if (refs.fsLyricsRefreshBtn) refs.fsLyricsRefreshBtn.title = t('lyrics.refreshTooltip');
    if (refs.fsLyricsRetryBtn) refs.fsLyricsRetryBtn.textContent = t('lyrics.retrySearch');
    if (refs.fsLyricsEmptyManualBtn) refs.fsLyricsEmptyManualBtn.textContent = t('lyrics.manualSearchBtn');
    if (refs.fsLyricsSearchInput) refs.fsLyricsSearchInput.placeholder = t('lyrics.manualSearchPlaceholder');
    if (refs.fsLyricsSearchSubmit) refs.fsLyricsSearchSubmit.textContent = t('lyrics.manualSearchSubmit');
    if (refs.fsLyricsSearchClose) refs.fsLyricsSearchClose.title = t('common.closeEsc');
    if (refs.fsLyricsSearchBoundLabel) refs.fsLyricsSearchBoundLabel.textContent = t('lyrics.manualSearchBound');
    if (refs.fsLyricsSearchResetBtn) refs.fsLyricsSearchResetBtn.textContent = t('lyrics.manualSearchReset');
    if (refs.fsLyricsResyncBtn) {
      refs.fsLyricsResyncBtn.textContent = t('lyrics.resyncBtn');
      refs.fsLyricsResyncBtn.title = t('lyrics.resyncTooltip');
    }
    if (refs.fsEmptyTitleEl) refs.fsEmptyTitleEl.textContent = t('fs.emptyTitle');
    if (refs.fsEmptySubEl) refs.fsEmptySubEl.textContent = t('fs.emptySub');
    if (refs.fsEmptySearchLabel) refs.fsEmptySearchLabel.textContent = t('fs.searchTracks');
    if (refs.fsEmptyAlbumsLabel) refs.fsEmptyAlbumsLabel.textContent = t('fs.myAlbums');
    if (refs.fsEmptyHomeLabel) refs.fsEmptyHomeLabel.textContent = t('fs.home');
    if (refs.queuePrevHeading) refs.queuePrevHeading.textContent = t('fs.queuePrevHeading');
    if (refs.queueNextHeading) refs.queueNextHeading.textContent = t('fs.queueNextHeading');
    if (refs.queueNextSubtitle) refs.queueNextSubtitle.textContent = t('fs.queueNextSub');
    if (refs.edgeLeftTopZone) refs.edgeLeftTopZone.title = t('fs.edgeDiscoverTooltip');
    if (refs.edgeLeftSearchZone) refs.edgeLeftSearchZone.title = t('fs.edgeSearchTooltip');
    if (refs.edgeLeftBottomZone) refs.edgeLeftBottomZone.title = t('fs.edgePrevTooltip');
    if (refs.edgeRightTopZone) refs.edgeRightTopZone.title = t('fs.edgeHomeTooltip');
    if (refs.edgeRightZone) refs.edgeRightZone.title = t('fs.edgeNextTooltip');
    if (refs.fsDislikeBtn) refs.fsDislikeBtn.title = t('common.dislike');
    if (refs.fsLikeBtn) refs.fsLikeBtn.title = t('common.like');
    if (refs.fsShuffleBtn) refs.fsShuffleBtn.title = t('common.shuffle');
    if (refs.fsStepBackBtn) refs.fsStepBackBtn.textContent = `-10${unit}`;
    if (refs.fsStepFwdBtn) refs.fsStepFwdBtn.textContent = `+10${unit}`;
    if (refs.fsPrevBtn) refs.fsPrevBtn.title = t('common.prev');
    if (refs.fsPlayBtn) refs.fsPlayBtn.title = t('common.playPauseSpace');
    if (refs.fsNextBtn) refs.fsNextBtn.title = t('common.next');
    if (refs.fsRepeatBtn) refs.fsRepeatBtn.title = t('common.repeat');
    if (refs.fsMomentsBtn) refs.fsMomentsBtn.title = t('fs.momentsTooltip');
    if (refs.fsMomentsLabel) refs.fsMomentsLabel.textContent = t('fs.momentsBtn');
    if (refs.fsMuteBtn) refs.fsMuteBtn.title = t('common.volume');
    if (refs.barAbBadge) refs.barAbBadge.title = t('fs.openAbLoop');
    if (refs.barSleepBadge) refs.barSleepBadge.title = t('fs.openSleepTimer');
    if (refs.barMomentsBtn) refs.barMomentsBtn.title = t('fs.barMomentsTooltip');
    if (refs.barPipBtn) refs.barPipBtn.title = t('fs.pipTooltip');
    if (refs.barFsBtn) refs.barFsBtn.title = t('fs.barFsTooltip');
    if (refs.barSettingsBtn) refs.barSettingsBtn.title = t('fs.barSettingsTooltip');

    if (isEmptyPlayerActive()) {
      applyEmptyPlayerUI(true);
    } else if (refs.fsTitle && isEmptyTrackTitle(refs.fsTitle.textContent)) {
      refs.fsTitle.textContent = t('common.noTrack');
    }
    if (popoversUI && typeof popoversUI.applyLanguage === 'function') popoversUI.applyLanguage();
    if (discoverUI && typeof discoverUI.applyLanguage === 'function') discoverUI.applyLanguage();
    if (sidePanelUI && typeof sidePanelUI.applyLanguage === 'function') sidePanelUI.applyLanguage();
    if (lyricsUI && typeof lyricsUI.applyLanguage === 'function') lyricsUI.applyLanguage();
    if (PiP && typeof PiP.applyLanguage === 'function') PiP.applyLanguage();
    if (refs.prevCoversScatter) refs.prevCoversScatter.setAttribute('aria-label', t('fs.prevCoversAria'));
    if (queuesUI && typeof queuesUI.refreshEdgeQueues === 'function') queuesUI.refreshEdgeQueues();
    refreshPrevCovers();
  }

  function applySettings() {
    const root = document.documentElement;
    const eco = Boolean(settings.ecoMode);
    const nextLang = I18n ? I18n.normalizeLang(settings.language) : (settings.language === 'ru' ? 'ru' : 'en');
    const prevLang = I18n ? I18n.getLang() : nextLang;
    if (I18n) I18n.setLang(nextLang);
    const langChanged = nextLang !== prevLang;

    root.removeAttribute('data-aura-theme');
    root.classList.toggle('aura-dynamic-bg', Boolean(settings.dynamicBg));
    root.classList.toggle('aura-aurora-veils', Boolean(settings.auroraVeils));
    root.classList.toggle('aura-vinyl-mode', Boolean(settings.vinylMode));
    root.classList.toggle('aura-prev-covers', Boolean(settings.previousTrackCovers));
    root.classList.toggle('aura-glass-panels', Boolean(settings.glassPanels));
    root.classList.toggle('aura-animations', Boolean(settings.animations));
    root.classList.toggle('aura-eco-mode', eco);
    root.classList.toggle('aura-clean-mode', Boolean(settings.cleanMode));
    root.classList.toggle('aura-enhanced-lyrics', Boolean(settings.enhancedLyrics));
    root.classList.toggle('aura-hide-side-panel', Boolean(settings.hideSidePanel));
    root.classList.toggle('aura-player-first', Boolean(settings.playerFirstMode));
    if (refs.fsCloseBtn) {
      refs.fsCloseBtn.title = settings.playerFirstMode ? t('fs.openRegularYtm') : t('common.closeEsc');
    }

    const blur = Math.max(20, Math.min(120, Number(settings.blurIntensity) || 72));
    const glassOpacity = Math.max(20, Math.min(85, Number(settings.glassOpacity) || 52));
    const specularRaw = Number(settings.specularIntensity);
    const specularIntensity = Number.isFinite(specularRaw) ? Math.max(0, Math.min(100, specularRaw)) : 75;

    root.style.setProperty('--aura-blur', `${blur}px`);
    root.style.setProperty('--aura-glass-alpha', (glassOpacity / 100).toFixed(2));
    root.style.setProperty('--aura-specular', (specularIntensity / 100).toFixed(2));

    const effectiveBakeBlur = eco ? Math.min(blur, 32) : blur;
    if (lastBgResolvedUrl && lastBakedBlur !== effectiveBakeBlur) {
      if (bgRebakeTimer) clearTimeout(bgRebakeTimer);
      bgRebakeTimer = setTimeout(() => {
        bgRebakeTimer = null;
        if (lastBgResolvedUrl) rebakeCurrentBackground(lastBgResolvedUrl);
      }, 120);
    }

    if (Visualizer) {
      Visualizer.configure({
        enabled: Boolean(settings.audioReactive),
        dynamicBg: Boolean(settings.dynamicBg),
        animations: Boolean(settings.animations),
        ecoMode: eco
      });
    }

    const romanMode = getRomanizeMode();
    if (refs.fsLyricsTranslateBtn) {
      refs.fsLyricsTranslateBtn.classList.toggle('active', Boolean(settings.lyricsTranslate));
    }
    syncRomanizeButtonUI();
    if (refs.fsLyricsBody) {
      refs.fsLyricsBody.classList.toggle('show-translation', Boolean(settings.lyricsTranslate));
      refs.fsLyricsBody.classList.toggle('show-romanize-sub', romanMode === 'sub');
      refs.fsLyricsBody.classList.toggle('has-romanize-primary', romanMode === 'primary');
    }
    if (refs.fsLyricsPanel) {
      refs.fsLyricsPanel.classList.toggle('has-translate-active', Boolean(settings.lyricsTranslate || romanMode !== 'off'));
    }
    const lState = getLyricsState();
    if (lState.synced.length > 0 && isLyricsOpen && isFullscreenOpen) {
      if (!settings.lyricsWordFill) {
        clearActiveWordFill();
      } else {
        syncActiveWordFillForLine(lState.activeIndex, getEffectiveLyricTimeWithOffset());
      }
    }
    const wantTrKey = `${lState.trackKey}|${nextLang}`;
    const needsTranslationData = Boolean(settings.lyricsTranslate || romanMode !== 'off');
    if (needsTranslationData && (lState.synced.length > 0 || lState.plain)) {
      if (lState.translationTrackKey === wantTrKey) {
        if (lState.synced.length > 0) applySyncedTranslationsToDOM();
        else if (lState.plain) renderPlainLyricsContent();
      }
      ensureLyricsTranslation();
    } else if (!needsTranslationData) {
      if (lState.synced.length > 0) {
        applySyncedTranslationsToDOM();
      } else if (lState.plain && refs.fsLyricsBody) {
        renderPlainLyricsContent();
      }
    }
    syncTranslationLoadingUI();

    if (langChanged) {
      refreshLanguageUI();
    } else if (refs.settingsDrawer) {
      syncSettingsUI();
    }
    if (!settings.zenMode) exitZenMode();
    if (!settings.hideSidePanel) setSidePanelOpen(false);
    if (vinylUI) vinylUI.syncState();
    refreshPrevCovers();
    syncPiPAppearance();
  }

  function loadSettings() {
    try {
      const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
      if (cached) settings = { ...DEFAULT_SETTINGS, ...JSON.parse(cached) };
    } catch (_err) {
      // ignore localStorage read errors
    }
    applySettings();

    try {
      if (chrome?.storage?.sync) {
        chrome.storage.sync.get(DEFAULT_SETTINGS, (data) => {
          settings = { ...DEFAULT_SETTINGS, ...data };
          try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)); } catch (_e) { /* ignore */ }
          applySettings();
        });
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'sync') {
            let changed = false;
            for (const [k, v] of Object.entries(changes)) {
              if (k in DEFAULT_SETTINGS) {
                settings[k] = v.newValue;
                changed = true;
              }
            }
            if (changed) {
              try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)); } catch (_e) { /* ignore */ }
              applySettings();
            }
          } else if (area === 'local') {
            if (changes[BOOKMARKS_KEY]) {
              bookmarksMap = changes[BOOKMARKS_KEY].newValue || {};
              renderBookmarksAndPins();
            }
            if (changes[POSITIONS_KEY]) {
              positionsMap = changes[POSITIONS_KEY].newValue || {};
            }
          }
        });
      }
    } catch (_err) {
      // ignore storage errors
    }
  }

  function getRomanizeMode() {
    if (settings.lyricsRomanizeMode === 'off' || settings.lyricsRomanizeMode === 'sub' || settings.lyricsRomanizeMode === 'primary') {
      return settings.lyricsRomanizeMode;
    }
    return settings.lyricsRomanizePrimary ? 'primary' : 'off';
  }

  function syncRomanizeButtonUI() {
    const mode = getRomanizeMode();
    if (refs.fsLyricsRomanizeBtn) {
      refs.fsLyricsRomanizeBtn.classList.toggle('active', mode !== 'off');
      refs.fsLyricsRomanizeBtn.classList.toggle('is-romanize-sub', mode === 'sub');
      refs.fsLyricsRomanizeBtn.classList.toggle('is-romanize-primary', mode === 'primary');
      refs.fsLyricsRomanizeBtn.title = mode === 'primary'
        ? t('lyrics.romanizeTooltipPrimary')
        : (mode === 'sub' ? t('lyrics.romanizeTooltipSub') : t('lyrics.romanizeTooltipOff'));
    }
    if (refs.fsLyricsRomanizeLabel) {
      refs.fsLyricsRomanizeLabel.textContent = mode === 'primary'
        ? t('lyrics.romanizeBtnPrimary')
        : (mode === 'sub' ? t('lyrics.romanizeBtnSub') : t('lyrics.romanizeBtn'));
    }
  }

  function saveSettings(patch) {
    const normalizedPatch = { ...patch };
    if ('lyricsRomanizeMode' in normalizedPatch) {
      normalizedPatch.lyricsRomanizePrimary = normalizedPatch.lyricsRomanizeMode === 'primary';
    } else if ('lyricsRomanizePrimary' in normalizedPatch) {
      normalizedPatch.lyricsRomanizeMode = normalizedPatch.lyricsRomanizePrimary ? 'primary' : 'off';
    }
    settings = { ...settings, ...normalizedPatch };
    try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)); } catch (_err) { /* ignore */ }
    applySettings();
    try {
      if (chrome?.storage?.sync) chrome.storage.sync.set(settings);
    } catch (_err) {
      // ignore
    }
  }

  function replaceSettings(nextSettings) {
    settings = { ...DEFAULT_SETTINGS, ...nextSettings };
    try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)); } catch (_err) { /* ignore */ }
    applySettings();
    try {
      if (chrome?.storage?.sync) chrome.storage.sync.set(settings);
    } catch (_err) {
      // ignore
    }
  }

  function loadLocalData() {
    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.get({ [BOOKMARKS_KEY]: {}, [POSITIONS_KEY]: {} }, (data) => {
          bookmarksMap = (data && data[BOOKMARKS_KEY]) || {};
          positionsMap = (data && data[POSITIONS_KEY]) || {};
          renderBookmarksAndPins();
        });
      }
    } catch (_err) {
      bookmarksMap = {};
      positionsMap = {};
    }
  }

  function persistBookmarks() {
    try {
      if (chrome?.storage?.local) chrome.storage.local.set({ [BOOKMARKS_KEY]: bookmarksMap });
    } catch (_err) { /* ignore */ }
  }

  function persistPositions() {
    const keys = Object.keys(positionsMap);
    if (keys.length > MAX_POSITIONS) {
      keys.sort((a, b) => Number(positionsMap[a]?.updatedAt || 0) - Number(positionsMap[b]?.updatedAt || 0));
      for (let i = 0; i < keys.length - MAX_POSITIONS; i += 1) {
        delete positionsMap[keys[i]];
      }
    }
    try {
      if (chrome?.storage?.local) chrome.storage.local.set({ [POSITIONS_KEY]: positionsMap });
    } catch (_err) { /* ignore */ }
  }

  function deleteSavedPosition(trackKey) {
    if (!trackKey || !(trackKey in positionsMap)) return;
    delete positionsMap[trackKey];
    persistPositions();
  }

  /* ---------- YouTube Music Live State Helpers ---------- */

  function getVideo() {
    return document.querySelector('video.video-stream') || document.querySelector('video');
  }

  function syncPageBridge(force = false) {
    const now = Date.now();
    if (!force && now - lastBridgeSyncAt < BRIDGE_SYNC_THROTTLE_MS) return;
    lastBridgeSyncAt = now;
    try {
      document.dispatchEvent(new CustomEvent('aura:sync-meta'));
    } catch (_err) {
      // ignore
    }
  }

  const PLAYER_CLOCK_THROTTLE_MS = 150;

  function readPlayerClock(force = false) {
    const now = performance.now();
    if (force || now - lastPlayerClockAt >= PLAYER_CLOCK_THROTTLE_MS) {
      lastPlayerClockAt = now;
      try {
        document.dispatchEvent(new Event('aura:read-time'));
      } catch (_err) {
        // ignore
      }
      const root = document.documentElement;
      if (root) {
        const rawPt = root.getAttribute('data-aura-pt');
        const rawPd = root.getAttribute('data-aura-pd');
        const rawPts = root.getAttribute('data-aura-pts');
        const pv = (root.getAttribute('data-aura-pv') || '').trim();
        const pt = rawPt !== null && rawPt !== '' ? Number(rawPt) : NaN;
        const pd = rawPd !== null && rawPd !== '' ? Number(rawPd) : NaN;
        const pts = rawPts !== null && rawPts !== '' ? Number(rawPts) : 0;
        const isFresh = pts > 0 && (Date.now() - pts) < 3000;
        lastPlayerClock = {
          time: isFresh && Number.isFinite(pt) && pt >= 0 ? pt : NaN,
          duration: isFresh && Number.isFinite(pd) && pd > 0 ? pd : NaN,
          videoId: VIDEO_ID_RE.test(pv) ? pv : ''
        };
      }
    }
    return lastPlayerClock;
  }

  const VOLUME_READ_THROTTLE_MS = 120;

  function readPlayerVolume(force = false) {
    const now = performance.now();
    if (force || now - lastPlayerVolumeAt >= VOLUME_READ_THROTTLE_MS) {
      lastPlayerVolumeAt = now;
      try {
        document.dispatchEvent(new Event(VOLUME_READ_EVENT));
      } catch (_err) {
        // ignore
      }
      const root = document.documentElement;
      if (root) {
        const rawVol = root.getAttribute('data-aura-pvol');
        const rawMuted = root.getAttribute('data-aura-pmuted');
        const rawTs = root.getAttribute('data-aura-pvol-ts');
        const pvol = rawVol !== null && rawVol !== '' ? Number(rawVol) : NaN;
        const ts = rawTs !== null && rawTs !== '' ? Number(rawTs) : 0;
        const isFresh = ts > 0 && (Date.now() - ts) < 5000;
        if (isFresh && Number.isFinite(pvol)) {
          const vol = Math.round(Math.max(0, Math.min(100, pvol)));
          const muted = rawMuted === '1';
          if (vol > 0) lastNonZeroVolume = vol;
          lastPlayerVolume = { volume: vol, muted, fromPlayer: true };
          return lastPlayerVolume;
        }
      }
      const video = getVideo();
      const vol = video ? Math.round(Math.max(0, Math.min(100, (video.volume || 0) * 100))) : lastPlayerVolume.volume;
      const muted = video ? Boolean(video.muted) : lastPlayerVolume.muted;
      if (vol > 0) lastNonZeroVolume = vol;
      lastPlayerVolume = { volume: vol, muted, fromPlayer: false };
    }
    return lastPlayerVolume;
  }

  function dispatchVolumeCommand(cmd) {
    const root = document.documentElement;
    if (!root) return false;
    try {
      root.setAttribute(VOLUME_CMD_ATTR, JSON.stringify(cmd));
    } catch (_err) {
      return false;
    }
    auraApplyingVolume = true;
    try {
      document.dispatchEvent(new Event(VOLUME_SET_EVENT));
    } catch (_err) {
      return false;
    } finally {
      auraApplyingVolume = false;
    }
    return root.getAttribute(VOLUME_OK_ATTR) === '1';
  }

  function setPlayerVolume(volPercent, { unmute = true, manual = true } = {}) {
    const target = Math.round(Math.max(0, Math.min(100, Number(volPercent))));
    if (!Number.isFinite(target)) return;
    if (target > 0) lastNonZeroVolume = target;
    if (manual && playbackTools) playbackTools.onManualVolume(target);
    const ok = dispatchVolumeCommand({ action: 'set', volume: target, unmute: Boolean(unmute && target > 0) });
    if (!ok) {
      const video = getVideo();
      if (video) {
        video.volume = target / 100;
        if (target > 0 && unmute) video.muted = false;
      }
    }
    readPlayerVolume(true);
    updatePlaybackUI();
  }

  function togglePlayerMute() {
    const cur = readPlayerVolume(true);
    const currentlyMuted = cur.muted || cur.volume === 0;
    if (!currentlyMuted && cur.volume > 0) lastNonZeroVolume = cur.volume;
    if (playbackTools) playbackTools.onManualVolume();
    if (currentlyMuted) {
      const fallback = Math.max(1, Math.min(100, lastNonZeroVolume || 50));
      const ok = dispatchVolumeCommand({ action: 'mute', muted: false, fallbackVolume: fallback });
      if (!ok) {
        const video = getVideo();
        if (video) {
          video.muted = false;
          if (video.volume === 0) video.volume = fallback / 100;
        }
      }
    } else {
      const ok = dispatchVolumeCommand({ action: 'mute', muted: true });
      if (!ok) {
        const video = getVideo();
        if (video) video.muted = true;
      }
    }
    readPlayerVolume(true);
    updatePlaybackUI();
  }

  function restorePlayerVolume(volPercent, muted) {
    const target = Math.round(Math.max(0, Math.min(100, Number(volPercent))));
    const ok = dispatchVolumeCommand({ action: 'restore', volume: target, muted: Boolean(muted) });
    if (!ok) {
      const video = getVideo();
      if (video) {
        if (Number.isFinite(target)) video.volume = target / 100;
        video.muted = Boolean(muted);
      }
    }
    readPlayerVolume(true);
    updatePlaybackUI();
  }

  function getTrackPlaybackTime(video, forceClock = false) {
    const v = video || getVideo();
    const rawCurr = v ? (v.currentTime || 0) : 0;
    const clock = readPlayerClock(forceClock);
    const guardActive = Boolean(lyricsUI && lyricsUI.getTrackSwitchGuard && lyricsUI.getTrackSwitchGuard().active);
    const curVid = currentTrack && currentTrack.videoId ? currentTrack.videoId : '';
    if (guardActive && clock.videoId && curVid && clock.videoId !== curVid) {
      return NaN;
    }
    if (Number.isFinite(clock.time)) {
      const est = rawCurr - playerTimeOffset;
      if (forceClock || !Number.isFinite(est) || Math.abs(est - clock.time) > 0.28) {
        playerTimeOffset = rawCurr - clock.time;
      }
      return Math.max(0, rawCurr - playerTimeOffset);
    }
    return rawCurr;
  }

  function getTrackDuration(video) {
    const v = video || getVideo();
    const clock = readPlayerClock(false);
    const guardActive = Boolean(lyricsUI && lyricsUI.getTrackSwitchGuard && lyricsUI.getTrackSwitchGuard().active);
    const curVid = currentTrack && currentTrack.videoId ? currentTrack.videoId : '';
    if (guardActive && clock.videoId && curVid && clock.videoId !== curVid) {
      return 0;
    }
    if (Number.isFinite(clock.duration) && clock.duration > 0) {
      return clock.duration;
    }
    return v && Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
  }

  function playTrackViaBridge(videoId, playlistId = '') {
    const vid = String(videoId || '').trim();
    const plId = typeof playlistId === 'string' ? playlistId.trim() : '';
    if (!VIDEO_ID_RE.test(vid)) return false;
    exitEmptyPlayerMode(false);
    try {
      const cmd = { videoId: vid, ts: Date.now() };
      if (plId) cmd.playlistId = plId;
      document.documentElement.setAttribute(PLAY_CMD_ATTR, JSON.stringify(cmd));
      document.dispatchEvent(new Event(PLAY_TRACK_EVENT));
    } catch (_err) {
      return false;
    }
    setTimeout(() => {
      syncPageBridge(true);
      scheduleFastTrackSync();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }, 250);
    setTimeout(() => {
      syncPageBridge(true);
      scheduleFastTrackSync();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }, 800);
    setTimeout(() => {
      syncPageBridge(true);
      scheduleFastTrackSync();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }, 1450);
    return true;
  }

  function makeTextKey(title, artist) {
    if (Covers && typeof Covers.makeCanonicalKey === 'function') {
      return Covers.makeCanonicalKey(title, artist, '');
    }
    const normTitle = String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const primaryArtist = String(artist || '').split(/[•·]/)[0].toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normTitle && !primaryArtist) return '';
    return `txt:${normTitle}__${primaryArtist}`;
  }

  function makeCanonicalKey(title, artist, videoId = '') {
    if (Covers && typeof Covers.makeCanonicalKey === 'function') {
      return Covers.makeCanonicalKey(title, artist, videoId);
    }
    const vid = String(videoId || '').trim();
    if (VIDEO_ID_RE.test(vid)) return `vid:${vid}`;
    return makeTextKey(title, artist);
  }

  function isSameTrack(a, b) {
    if (!a || !b) return false;
    const vidA = typeof a.videoId === 'string' && VIDEO_ID_RE.test(a.videoId.trim()) ? a.videoId.trim() : '';
    const vidB = typeof b.videoId === 'string' && VIDEO_ID_RE.test(b.videoId.trim()) ? b.videoId.trim() : '';
    if (vidA && vidB) return vidA === vidB;
    if (a.canonicalKey && b.canonicalKey && a.canonicalKey === b.canonicalKey) return true;
    const tkA = a.textKey || makeTextKey(a.title, a.artist);
    const tkB = b.textKey || makeTextKey(b.title, b.artist);
    if (tkA && tkB && tkA === tkB) return true;
    return Boolean(a.trackKey && b.trackKey && a.trackKey === b.trackKey);
  }

  function pickRicherArtist(a, b) {
    const aa = String(a || '').trim();
    const bb = String(b || '').trim();
    if (!aa) return bb;
    if (!bb) return aa;
    const aRich = /[•·]/.test(aa);
    const bRich = /[•·]/.test(bb);
    if (bRich && !aRich) return bb;
    if (aRich && !bRich) return aa;
    const aPrimary = aa.split(/[•·]/)[0].toLowerCase().trim();
    const bPrimary = bb.split(/[•·]/)[0].toLowerCase().trim();
    if (aPrimary && bPrimary && aPrimary === bPrimary && bb.length > aa.length) {
      return bb;
    }
    return aa;
  }

  function mergeHistoryEntry(newer, older) {
    const title = (newer && newer.title) || (older && older.title) || '';
    const artist = pickRicherArtist(newer && newer.artist, older && older.artist);
    const rawVidN = newer && typeof newer.videoId === 'string' ? newer.videoId.trim() : '';
    const rawVidO = older && typeof older.videoId === 'string' ? older.videoId.trim() : '';
    const videoId = VIDEO_ID_RE.test(rawVidN) ? rawVidN : (VIDEO_ID_RE.test(rawVidO) ? rawVidO : '');
    const artUrl = sanitizeArtUrl(newer && newer.artUrl) || sanitizeArtUrl(older && older.artUrl) || '';
    const thumbArtUrl = artUrl
      ? resizeArtUrl(artUrl, 'thumb')
      : (sanitizeArtUrl(newer && newer.thumbArtUrl) || sanitizeArtUrl(older && older.thumbArtUrl) || '');
    const textKey = makeTextKey(title, artist);
    const canonicalKey = makeCanonicalKey(title, artist, videoId);
    const trackKey = `${title}__${artist}`.slice(0, 140);
    return { title, artist, videoId, artUrl, thumbArtUrl, textKey, canonicalKey, trackKey };
  }

  function savePlayedHistory() {
    try {
      const compact = playedHistory.slice(0, MAX_PLAYED_HISTORY).map((h) => ({
        title: h.title || '',
        artist: h.artist || '',
        artUrl: sanitizeArtUrl(h.artUrl) || '',
        videoId: (typeof h.videoId === 'string' && VIDEO_ID_RE.test(h.videoId.trim())) ? h.videoId.trim() : '',
        canonicalKey: h.canonicalKey || makeCanonicalKey(h.title, h.artist, h.videoId),
        textKey: h.textKey || makeTextKey(h.title, h.artist),
        trackKey: h.trackKey || `${h.title || ''}__${h.artist || ''}`.slice(0, 140)
      }));
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(compact));
    } catch (_err) {
      // ignore sessionStorage errors
    }
  }

  function loadPlayedHistory() {
    try {
      const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const deduped = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const title = String(item.title || '').trim();
        if (isEmptyTrackTitle(title)) continue;
        const clean = mergeHistoryEntry(item, null);
        const idx = deduped.findIndex((x) => isSameTrack(x, clean));
        if (idx >= 0) {
          deduped[idx] = mergeHistoryEntry(deduped[idx], clean);
        } else {
          deduped.push(clean);
        }
        if (clean.artUrl && Covers && typeof Covers.rememberTrackArt === 'function') {
          Covers.rememberTrackArt(clean.videoId, clean.canonicalKey, clean.artUrl);
          if (clean.textKey && clean.textKey !== clean.canonicalKey) {
            Covers.rememberTrackArt('', clean.textKey, clean.artUrl);
          }
        }
      }
      playedHistory = deduped.slice(0, MAX_PLAYED_HISTORY);
    } catch (_err) {
      // ignore
    }
  }

  function pushToPlayedHistory(track) {
    if (!track || isEmptyTrackTitle(track.title)) return;
    let candidate = mergeHistoryEntry(track, null);
    const existing = playedHistory.find((x) => isSameTrack(x, candidate));
    if (existing) {
      candidate = mergeHistoryEntry(candidate, existing);
    }
    playedHistory = [
      candidate,
      ...playedHistory.filter((x) => !isSameTrack(x, candidate))
    ].slice(0, MAX_PLAYED_HISTORY);
    savePlayedHistory();
  }

  function findVideoIdInDomQueueByTextKey(textKey) {
    if (!textKey) return '';
    syncPageBridge(true);
    const nodes = document.querySelectorAll(
      'ytmusic-player-queue #contents ytmusic-player-queue-item, ytmusic-player-page ytmusic-player-queue-item'
    );
    for (const node of nodes) {
      const vid = (node.getAttribute('data-aura-vid') || '').trim();
      if (!VIDEO_ID_RE.test(vid)) continue;
      const titleNode = node.querySelector('.song-title');
      const bylineNode = node.querySelector('.byline');
      const title = (titleNode && titleNode.textContent && titleNode.textContent.trim()) || '';
      const artist = (bylineNode && bylineNode.textContent && bylineNode.textContent.replace(/\s+/g, ' ').trim()) || '';
      if (makeTextKey(title, artist) === textKey) return vid;
    }
    return '';
  }

  function sanitizeArtUrl(rawUrl, imgEl = null) {
    if (Covers) return Covers.sanitizeArtUrl(rawUrl, imgEl);
    if (imgEl && !imgEl.getAttribute('src')) return '';
    const u = imgEl ? imgEl.getAttribute('src') : rawUrl;
    if (!u || typeof u !== 'string') return '';
    const trimmed = u.trim();
    if (!trimmed || trimmed.startsWith('data:')) return '';
    return trimmed;
  }

  function getArtBaseKey(url) {
    if (Covers) return Covers.getArtBaseKey(url);
    if (!url) return '';
    return url.replace(/=w\d+-h\d+[^?#]*/, '');
  }

  function resizeArtUrl(url, roleOrSize) {
    if (Covers) return Covers.resizeArtUrl(url, roleOrSize);
    if (!url) return '';
    const size = typeof roleOrSize === 'number' ? roleOrSize : 544;
    if (url.includes('googleusercontent.com') && /=w\d+-h\d+/.test(url)) {
      return url.replace(/=w\d+-h\d+[^?#]*/, `=w${size}-h${size}-l90-rj`);
    }
    return url;
  }

  function scheduleQueuePreload() {
    if (preloadTimer) clearTimeout(preloadTimer);
    if (!isFullscreenOpen && !(PiP && PiP.isOpen())) return;
    preloadTimer = setTimeout(() => {
      preloadTimer = null;
      if (!isFullscreenOpen && !(PiP && PiP.isOpen())) return;
      const role = isFullscreenOpen ? 'full' : 'pip';
      const { prev, next } = readQueueData();
      const targets = [
        ...next.slice(0, 2),
        ...prev.slice(0, 1)
      ];
      for (const item of targets) {
        if (!item) continue;
        if (Covers) {
          const chain = Covers.buildFallbackChain(item.art, role, item.videoId);
          if (chain.length > 0) Covers.preloadUrl(chain[0], { priority: false });
        } else if (item.art) {
          const img = new Image();
          img.decoding = 'async';
          img.referrerPolicy = 'no-referrer';
          img.src = resizeArtUrl(item.art, role === 'full' ? 800 : 544);
        }
      }
    }, 180);
  }

  function getTrackInfo() {
    syncPageBridge(false);

    const bar = document.querySelector('ytmusic-player-bar');
    const titleEl = document.querySelector('ytmusic-player-bar .title.style-scope.ytmusic-player-bar');
    const bylineEl = document.querySelector('ytmusic-player-bar .byline.style-scope.ytmusic-player-bar');
    const barImg = document.querySelector('ytmusic-player-bar img.image');
    const songImg = document.querySelector('#song-image img');
    const ms = navigator.mediaSession && navigator.mediaSession.metadata;

    const title = (titleEl && titleEl.textContent && titleEl.textContent.trim())
      || (ms && ms.title)
      || t('common.noTrack');
    const artist = (bylineEl && bylineEl.textContent && bylineEl.textContent.replace(/\s+/g, ' ').trim())
      || (ms && ms.artist)
      || '';
    const msTitleMatches = Boolean(
      ms && ms.title && title && ms.title.trim().toLowerCase() === title.trim().toLowerCase()
    );
    const album = (msTitleMatches && ms && ms.album) || '';

    let videoId = (bar && bar.getAttribute('data-aura-vid')) || '';
    if (!VIDEO_ID_RE.test(videoId.trim())) {
      videoId = '';
      const selectedItem = document.querySelector('ytmusic-player-queue-item[selected]');
      if (selectedItem) {
        const selVid = (selectedItem.getAttribute('data-aura-vid') || '').trim();
        if (VIDEO_ID_RE.test(selVid)) videoId = selVid;
      }
    }
    if (!videoId && location.pathname === '/watch') {
      try {
        const urlVid = (new URLSearchParams(location.search).get('v') || '').trim();
        if (VIDEO_ID_RE.test(urlVid)) videoId = urlVid;
      } catch (_err) {
        videoId = '';
      }
    }
    videoId = String(videoId || '').trim();

    const textKey = makeTextKey(title, artist);
    const canonicalKey = makeCanonicalKey(title, artist, videoId);

    const bridgeUrl = sanitizeArtUrl(bar && bar.getAttribute('data-aura-art'));
    const barUrl = sanitizeArtUrl(null, barImg);
    const songUrl = sanitizeArtUrl(null, songImg);
    const msRaw = (ms && Array.isArray(ms.artwork) && ms.artwork.length > 0)
      ? ms.artwork[ms.artwork.length - 1].src
      : '';
    const msUrl = sanitizeArtUrl(msRaw);

    let rawArt = '';
    if (barUrl) {
      const barBase = getArtBaseKey(barUrl);
      if (songUrl && getArtBaseKey(songUrl) === barBase && songImg.complete && songImg.naturalWidth > 0) {
        rawArt = songUrl;
      } else if (bridgeUrl && getArtBaseKey(bridgeUrl) === barBase) {
        rawArt = bridgeUrl;
      } else if (msUrl && getArtBaseKey(msUrl) === barBase) {
        rawArt = msUrl;
      } else {
        rawArt = barUrl;
      }
    } else {
      rawArt = bridgeUrl || songUrl || msUrl || '';
    }

    if (!rawArt && Covers) {
      rawArt = Covers.lookupCachedArt(videoId, canonicalKey) || Covers.lookupCachedArt('', textKey) || '';
      if (!rawArt && videoId && typeof Covers.getYtImgFallback === 'function') {
        rawArt = Covers.getYtImgFallback(videoId, 'thumb');
      }
    }

    if (rawArt && !isEmptyTrackTitle(title) && Covers) {
      Covers.rememberTrackArt(videoId, canonicalKey, rawArt);
      if (textKey && textKey !== canonicalKey) {
        Covers.rememberTrackArt('', textKey, rawArt);
      }
    }

    const hiResArtUrl = resizeArtUrl(rawArt, 'full');
    const pipArtUrl = resizeArtUrl(rawArt, 'pip');
    const thumbArtUrl = resizeArtUrl(rawArt, 'thumb');
    const bgArtUrl = resizeArtUrl(rawArt, 'bg');
    const colorArtUrl = resizeArtUrl(rawArt, 'color');
    const artBaseKey = getArtBaseKey(rawArt);
    const trackKey = `${title}__${artist}`.slice(0, 140);

    return {
      title,
      artist,
      album,
      videoId,
      canonicalKey,
      textKey,
      artUrl: rawArt,
      hiResArtUrl,
      pipArtUrl,
      thumbArtUrl,
      bgArtUrl,
      colorArtUrl,
      artBaseKey,
      trackKey
    };
  }

  function getLikeStatus() {
    const likeHost = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer');
    return likeHost ? (likeHost.getAttribute('like-status') || '') : '';
  }

  function getShuffleActive() {
    const bar = document.querySelector('ytmusic-player-bar');
    if (bar && bar.hasAttribute('shuffle')) return true;
    const shuffleEl = document.querySelector('ytmusic-player-bar .shuffle');
    if (!shuffleEl) return false;
    if (shuffleEl.getAttribute('aria-pressed') === 'true') return true;
    if (shuffleEl.classList.contains('active') || shuffleEl.hasAttribute('active')) return true;
    const innerBtn = shuffleEl.querySelector('button');
    if (innerBtn && innerBtn.getAttribute('aria-pressed') === 'true') return true;
    return false;
  }

  function getRepeatMode() {
    const bar = document.querySelector('ytmusic-player-bar');
    if (bar) {
      const attr = bar.getAttribute('repeat-mode');
      if (attr) return attr;
    }
    const repeatEl = document.querySelector('ytmusic-player-bar .repeat');
    if (repeatEl) {
      const label = (repeatEl.getAttribute('aria-label') || repeatEl.getAttribute('title') || '').toLowerCase();
      if (label.includes('один') || label.includes('one') || label.includes('single')) return 'ONE';
      if (label.includes('все') || label.includes('all')) return 'ALL';
    }
    return 'NONE';
  }

  function seekTo(seconds) {
    const video = getVideo();
    const dur = getTrackDuration(video);
    if (!video || !Number.isFinite(dur) || dur <= 0) return;
    const target = Math.max(0, Math.min(dur - 0.1, seconds));
    const prevSec = getTrackPlaybackTime(video, false);
    const delta = target - (Number.isFinite(prevSec) ? prevSec : (video.currentTime || 0));
    if (vinylUI && Math.abs(delta) >= 1.2) {
      vinylUI.onSeek(delta);
    }
    if (Math.abs(playerTimeOffset) > 0.5) {
      try {
        document.documentElement.setAttribute('data-aura-seek-sec', target.toFixed(3));
        document.dispatchEvent(new Event('aura:seek-to'));
      } catch (_err) {
        video.currentTime = target + playerTimeOffset;
      }
    } else {
      video.currentTime = target;
    }
    readPlayerClock(true);
    updatePlaybackUI();
  }

  function seekBy(delta) {
    const video = getVideo();
    if (!video) return;
    const curr = getTrackPlaybackTime(video, false);
    seekTo((Number.isFinite(curr) ? curr : (video.currentTime || 0)) + delta);
  }

  function clickNative(selectors) {
    for (const sel of selectors) {
      const node = document.querySelector(sel);
      if (node) {
        node.click();
        return true;
      }
    }
    return false;
  }

  let shufflePulseTimer = null;
  function triggerShuffle() {
    try {
      document.dispatchEvent(new Event(SHUFFLE_EVENT));
    } catch (_err) {
      clickNative([
        'ytmusic-player-bar .shuffle button',
        'ytmusic-player-bar tp-yt-paper-icon-button.shuffle',
        'ytmusic-player-bar .shuffle'
      ]);
    }
    if (refs.fsShuffleBtn) {
      refs.fsShuffleBtn.classList.add('active');
      if (shufflePulseTimer) clearTimeout(shufflePulseTimer);
      shufflePulseTimer = setTimeout(() => {
        shufflePulseTimer = null;
        if (refs.fsShuffleBtn) refs.fsShuffleBtn.classList.toggle('active', getShuffleActive());
      }, 650);
    }
    showToast(t('fs.shuffledToast'));
    setTimeout(() => {
      syncPageBridge(true);
      updatePlaybackUI();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }, 220);
    setTimeout(() => {
      syncPageBridge(true);
      updatePlaybackUI();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }, 650);
  }

  /* ---------- Quick Bookmark Helper ---------- */

  function addBookmarkAtCurrent(customLabel = '') {
    const video = getVideo();
    if (!video || !currentTrack.trackKey || isEmptyTrackTitle(currentTrack.title)) return null;
    const time = Math.max(0, Math.floor(video.currentTime || 0));
    const label = customLabel.trim() || t('moment.bmDefaultLabel', { time: formatTime(time) });
    const list = bookmarksMap[currentTrack.trackKey] ? [...bookmarksMap[currentTrack.trackKey]] : [];
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time,
      label
    };
    list.push(entry);
    list.sort((a, b) => a.time - b.time);
    bookmarksMap[currentTrack.trackKey] = list;
    persistBookmarks();
    renderBookmarksAndPins();
    return entry;
  }

  function deleteBookmark(trackKey, id) {
    if (!trackKey || !bookmarksMap[trackKey]) return;
    bookmarksMap[trackKey] = bookmarksMap[trackKey].filter((item) => item.id !== id);
    if (bookmarksMap[trackKey].length === 0) delete bookmarksMap[trackKey];
    persistBookmarks();
    renderBookmarksAndPins();
  }

  /* ---------- A–B Loop & Sleep Timer Delegated to AuraPlaybackTools ---------- */

  function getABState() {
    return playbackTools ? playbackTools.getAB() : { a: null, b: null, enabled: false };
  }

  function getSleepState() {
    return playbackTools
      ? playbackTools.getSleep()
      : { mode: null, endAt: 0, fading: false, fadeStartVideoVol: null, savedPlayerVol: null, savedPlayerMuted: false, fadeCancelledByUser: false };
  }

  function resetABLoop(silent = false) {
    if (playbackTools) playbackTools.resetAB(silent);
  }

  function setABPoint(which) {
    if (playbackTools) playbackTools.setABPoint(which);
  }

  function toggleABEnabled() {
    if (playbackTools) playbackTools.toggleAB();
  }

  function tickABLoop() {
    if (playbackTools) playbackTools.tickAB();
  }

  function cancelSleepTimer(silent = false) {
    if (playbackTools) playbackTools.cancelSleep(silent);
  }

  function startSleepTimerMinutes(minutes) {
    if (playbackTools) playbackTools.startSleepMinutes(minutes);
  }

  function startSleepEndOfTrack() {
    if (playbackTools) playbackTools.startSleepEndOfTrack();
  }

  function finishSleepTimer() {
    if (playbackTools) playbackTools.finishSleep();
  }

  /* ---------- Long-Track Resume (>= 15 min) ---------- */

  function checkLongTrackResume(video) {
    if (!settings.rememberLongPos || !video) return;
    if (!currentTrack.trackKey || isEmptyTrackTitle(currentTrack.title)) return;
    const dur = video.duration;
    if (!Number.isFinite(dur) || dur < LONG_TRACK_MIN_SEC) return;
    if (resumedForTrackKey === currentTrack.trackKey) return;

    const saved = positionsMap[currentTrack.trackKey];
    if (!saved || !Number.isFinite(saved.time) || !Number.isFinite(saved.duration)) return;
    if (Math.abs(dur - saved.duration) >= 5) return;
    if (saved.time <= 15 || saved.time >= dur - 30) return;

    resumedForTrackKey = currentTrack.trackKey;
    const resumeAt = saved.time;
    const key = currentTrack.trackKey;
    seekTo(resumeAt);
    showToast(t('fs.resumedToast', { time: formatTime(resumeAt) }), {
      duration: 6000,
      actionLabel: t('fs.resumedAction'),
      onAction: () => {
        seekTo(0);
        deleteSavedPosition(key);
      }
    });
  }

  function maybeSaveLongTrackPosition(video) {
    if (!settings.rememberLongPos || !video || video.paused) return;
    if (!currentTrack.trackKey || isEmptyTrackTitle(currentTrack.title)) return;
    const dur = video.duration;
    if (!Number.isFinite(dur) || dur < LONG_TRACK_MIN_SEC) return;

    const now = Date.now();
    if (now - lastPositionSaveAt < 5000) return;
    lastPositionSaveAt = now;

    const curr = video.currentTime || 0;
    if (dur - curr <= 30) {
      deleteSavedPosition(currentTrack.trackKey);
    } else if (curr > 15) {
      positionsMap[currentTrack.trackKey] = {
        time: Math.floor(curr),
        duration: Math.floor(dur),
        updatedAt: now
      };
      persistPositions();
    }
  }

  /* ---------- Dynamic Color Extraction (delegated to AuraUtils) ---------- */

  function applyAccentPalette(palette) {
    if (!palette) return;
    accentState = palette;
    const root = document.documentElement;
    root.style.setProperty('--aura-accent', palette.c1);
    root.style.setProperty('--aura-accent-2', palette.c2);
    root.style.setProperty('--aura-accent-3', palette.c3);
    root.style.setProperty('--aura-accent-rgb', palette.rgb1);
    root.style.setProperty('--aura-accent-2-rgb', palette.rgb2);
    root.style.setProperty('--aura-accent-3-rgb', palette.rgb3);
    if (palette.vinyl) {
      root.style.setProperty('--aura-vinyl-base-rgb', palette.vinyl.base);
      root.style.setProperty('--aura-vinyl-swirl-1-rgb', palette.vinyl.swirl1);
      root.style.setProperty('--aura-vinyl-swirl-2-rgb', palette.vinyl.swirl2);
      root.style.setProperty('--aura-vinyl-swirl-3-rgb', palette.vinyl.swirl3);
      root.style.setProperty('--aura-vinyl-rim-rgb', palette.vinyl.rim);
      if (vinylUI) vinylUI.deferPaletteCommit(palette.vinyl);
    }
    syncPiPAppearance();
  }

  function applyFallbackPalette(seedStr) {
    if (Utils) applyAccentPalette(Utils.computeFallbackPalette(seedStr));
  }

  function extractAccentColors(imgUrl, trackKey, rawUrl = '', videoId = '') {
    colorReqId += 1;
    const reqId = colorReqId;
    const candidates = Covers
      ? Covers.buildFallbackChain(rawUrl || imgUrl, 'color', videoId)
      : [imgUrl].filter(Boolean);
    if (!Utils || candidates.length === 0) {
      applyFallbackPalette(trackKey);
      return;
    }
    Utils.extractPaletteFromCandidates(candidates, trackKey, () => reqId !== colorReqId)
      .then((palette) => {
        if (palette && reqId === colorReqId) applyAccentPalette(palette);
      });
  }

  /* ---------- Build UI Layers ---------- */

  function buildAmbientBackground() {
    const layerA = el('div', { className: 'aura-bg-layer active' });
    const layerB = el('div', { className: 'aura-bg-layer' });
    const orbs = createBgOrbLayers();
    const auroras = createBgAuroraLayers();
    const vignette = el('div', { className: 'aura-bg-vignette' });
    const noise = el('div', { className: 'aura-bg-noise' });
    const root = el('div', { id: 'aura-ambient-bg' }, layerA, layerB, ...orbs, ...auroras, vignette, noise);
    refs.bgLayers = [layerA, layerB];
    refs.ambientBg = root;
    document.body.insertBefore(root, document.body.firstChild);
  }

  function bakeBlurredBgVariants(sourceUrl, blurPx, eco) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.onload = () => {
        try {
          const size = 256;
          if (!bgBakeCanvas) {
            bgBakeCanvas = document.createElement('canvas');
            bgBakeCanvas.width = size;
            bgBakeCanvas.height = size;
          }
          const ctx = bgBakeCanvas.getContext('2d', { alpha: false });
          if (!ctx || typeof ctx.filter !== 'string') {
            resolve(null);
            return;
          }
          // Center-crop source (removes black letterbox bars on 16:9 ytimg thumbnails)
          const iw = img.naturalWidth || size;
          const ih = img.naturalHeight || size;
          const isWideThumb = iw > ih * 1.25;
          const cropSide = isWideThumb ? Math.round(ih * 0.76) : Math.min(iw, ih);
          const sx = Math.max(0, Math.round((iw - cropSide) / 2));
          const sy = Math.max(0, Math.round((ih - cropSide) / 2));

          const renderPass = (rawBlur, sat, bright, contrast) => {
            const scaledBlur = Math.max(2, Math.min(18, Math.round(rawBlur * 0.11)));
            const pad = Math.ceil(scaledBlur * 1.5);
            ctx.filter = 'none';
            ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);
            ctx.filter = `blur(${scaledBlur}px) saturate(${sat}) brightness(${bright}) contrast(${contrast})`;
            ctx.drawImage(img, sx, sy, cropSide, cropSide, -pad, -pad, size + pad * 2, size + pad * 2);
            ctx.filter = 'none';
            return bgBakeCanvas.toDataURL('image/jpeg', 0.9);
          };
          const mainBlur = eco ? Math.min(blurPx, 36) : blurPx;
          const mainDataUrl = renderPass(mainBlur, eco ? 1.35 : 1.55, 0.62, 1.08);
          const fsDataUrl = renderPass(mainBlur + 8, eco ? 1.4 : 1.6, 0.58, 1.08);
          resolve({ mainDataUrl, fsDataUrl, blurUsed: mainBlur });
        } catch (_err) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = sourceUrl;
    });
  }

  function applyBgLayerContent(layer, cssUrl, preblurred) {
    if (!layer) return;
    layer.classList.toggle('is-preblurred', Boolean(preblurred));
    layer.style.backgroundImage = cssUrl;
  }

  function rebakeCurrentBackground(resolvedUrl) {
    if (!resolvedUrl || !refs.bgLayers) return;
    const reqId = bgReqId;
    const blurPx = Math.max(20, Math.min(120, Number(settings.blurIntensity) || 72));
    const eco = Boolean(settings.ecoMode);
    bakeBlurredBgVariants(resolvedUrl, blurPx, eco).then((baked) => {
      if (reqId !== bgReqId || !baked || !refs.bgLayers) return;
      lastBakedBlur = baked.blurUsed;
      const mainCss = `url("${baked.mainDataUrl}")`;
      const fsCss = `url("${baked.fsDataUrl}")`;
      applyBgLayerContent(refs.bgLayers[activeBgIndex], mainCss, true);
      if (refs.fsBgLayers) {
        applyBgLayerContent(refs.fsBgLayers[activeFsBgIndex], fsCss, true);
      }
    });
  }

  function updateBackgroundArt(url, rawUrl = '', videoId = '') {
    if (!refs.bgLayers) return;
    const candidates = Covers
      ? Covers.buildFallbackChain(rawUrl || url, 'bg', videoId)
      : [sanitizeArtUrl(url)].filter(Boolean);
    if (candidates.length === 0) return;
    const key = getArtBaseKey(candidates[0]) || candidates[0];
    if (!key || key === lastArtForBg) return;
    lastArtForBg = key;

    bgReqId += 1;
    const reqId = bgReqId;

    const commitBg = (resolvedUrl) => {
      if (reqId !== bgReqId || !resolvedUrl || !refs.bgLayers) return;
      lastBgResolvedUrl = resolvedUrl;
      const blurPx = Math.max(20, Math.min(120, Number(settings.blurIntensity) || 72));
      const eco = Boolean(settings.ecoMode);

      const applyLayers = (mainCssUrl, fsCssUrl, preblurred) => {
        if (reqId !== bgReqId || !refs.bgLayers) return;
        const nextIdx = activeBgIndex === 0 ? 1 : 0;
        const nextLayer = refs.bgLayers[nextIdx];
        const currLayer = refs.bgLayers[activeBgIndex];
        applyBgLayerContent(nextLayer, mainCssUrl, preblurred);
        nextLayer.classList.add('active');
        currLayer.classList.remove('active');
        activeBgIndex = nextIdx;

        if (refs.fsBgLayers) {
          const nextFsIdx = activeFsBgIndex === 0 ? 1 : 0;
          const nextFsLayer = refs.fsBgLayers[nextFsIdx];
          const currFsLayer = refs.fsBgLayers[activeFsBgIndex];
          applyBgLayerContent(nextFsLayer, fsCssUrl, preblurred);
          nextFsLayer.classList.add('active');
          currFsLayer.classList.remove('active');
          activeFsBgIndex = nextFsIdx;
        }
      };

      bakeBlurredBgVariants(resolvedUrl, blurPx, eco).then((baked) => {
        if (reqId !== bgReqId) return;
        if (baked && baked.mainDataUrl) {
          lastBakedBlur = baked.blurUsed;
          applyLayers(`url("${baked.mainDataUrl}")`, `url("${baked.fsDataUrl}")`, true);
        } else {
          lastBakedBlur = -1;
          const fallbackCss = `url("${resolvedUrl.replace(/"/g, '\\"')}")`;
          applyLayers(fallbackCss, fallbackCss, false);
        }
      });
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

  /* ---------- Fullscreen Overlay ---------- */

  function setFullscreenCover(trackInfo) {
    if (!refs.fsCoverLayers || !refs.fsCoverWrap) return;
    const info = trackInfo || {};
    const wrap = refs.fsCoverWrap;
    const rawArt = sanitizeArtUrl(info.artUrl || info.hiResArtUrl || '');
    const videoId = info.videoId || '';
    const candidates = Covers
      ? Covers.buildFallbackChain(rawArt, 'full', videoId)
      : [info.hiResArtUrl || rawArt].filter(Boolean);
    const previewUrl = sanitizeArtUrl(info.pipArtUrl || info.thumbArtUrl || rawArt);

    if (refs.fsCoverFallback && Covers) {
      Covers.applyFallbackGradient(refs.fsCoverFallback, info.title || info.canonicalKey || 'aura');
    }

    const coverKey = `${info.canonicalKey || ''}|${candidates[0] || ''}`;
    if (coverKey === lastFsCoverKey && (wrap.classList.contains('is-error') || wrap.classList.contains('is-loaded'))) {
      return;
    }
    lastFsCoverKey = coverKey;

    fsCoverReqId += 1;
    const reqId = fsCoverReqId;
    if (fsCoverGraceTimer) {
      clearTimeout(fsCoverGraceTimer);
      fsCoverGraceTimer = null;
    }

    const showErrorFallback = () => {
      if (vinylUI) vinylUI.cancelSwap();
      for (const layer of refs.fsCoverLayers) {
        layer.classList.remove('active', 'entering');
        layer.removeAttribute('src');
      }
      if (refs.fsVinylLabelImg) {
        refs.fsVinylLabelImg.classList.remove('has-art');
        refs.fsVinylLabelImg.removeAttribute('src');
      }
      wrap.classList.remove('is-loading', 'is-loaded');
      wrap.classList.add('is-error');
    };

    if (candidates.length === 0) {
      showErrorFallback();
      return;
    }

    const now = Date.now();
    const isRapid = lastFsCoverSwitchAt > 0 && (now - lastFsCoverSwitchAt < RAPID_SKIP_MS);
    lastFsCoverSwitchAt = now;
    const currLayer = refs.fsCoverLayers[activeFsCoverIndex];
    const hasCurrentSrc = Boolean(currLayer && currLayer.getAttribute('src') && currLayer.classList.contains('active'));
    const useInstant = !settings.animations || isRapid || !hasCurrentSrc;

    const commitCover = (url, instant, isSilentUpgrade) => {
      if (!refs.fsCoverLayers || !refs.fsCoverWrap || !url) return;
      const doCommit = () => {
        if (!refs.fsCoverLayers || !refs.fsCoverWrap) return;
        const nextIdx = activeFsCoverIndex === 0 ? 1 : 0;
        const nextImg = refs.fsCoverLayers[nextIdx];
        const currImg = refs.fsCoverLayers[activeFsCoverIndex];

        wrap.classList.remove('is-loading', 'is-error');
        wrap.classList.add('is-loaded');
        if (refs.fsVinylLabelImg) {
          refs.fsVinylLabelImg.setAttribute('src', url);
          refs.fsVinylLabelImg.classList.add('has-art');
        }

        if (instant || isSilentUpgrade) {
          wrap.classList.add('instant');
          nextImg.classList.remove('entering');
          nextImg.setAttribute('src', url);
          nextImg.classList.add('active');
          currImg.classList.remove('active', 'entering');
          activeFsCoverIndex = nextIdx;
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
        activeFsCoverIndex = nextIdx;
      };

      if (vinylUI && !isSilentUpgrade && !instant && vinylUI.isHoldingSwapCommit()) {
        vinylUI.deferCoverCommit(doCommit);
      } else {
        doCommit();
      }
    };

    const primaryUrl = candidates[0];
    if (Covers && Covers.isUrlReady(primaryUrl)) {
      commitCover(primaryUrl, useInstant, false);
      return;
    }

    if (!hasCurrentSrc) {
      wrap.classList.add('is-loading');
      wrap.classList.remove('is-error');
    }

    let previewShown = false;
    if (previewUrl && previewUrl !== primaryUrl && (!Covers || Covers.isUrlReady(previewUrl))) {
      fsCoverGraceTimer = setTimeout(() => {
        fsCoverGraceTimer = null;
        if (reqId !== fsCoverReqId) return;
        previewShown = true;
        commitCover(previewUrl, useInstant, false);
      }, COVER_GRACE_MS);
    } else if (previewUrl && previewUrl !== primaryUrl) {
      fsCoverGraceTimer = setTimeout(() => {
        fsCoverGraceTimer = null;
        if (reqId !== fsCoverReqId) return;
        if (Covers) {
          Covers.preloadUrl(previewUrl, { priority: true }).then((ok) => {
            if (!ok || reqId !== fsCoverReqId) return;
            previewShown = true;
            commitCover(previewUrl, useInstant, false);
          });
        }
      }, COVER_GRACE_MS);
    }

    if (Covers) {
      Covers.loadWithFallback(candidates, { priority: true }).then((res) => {
        if (fsCoverGraceTimer) {
          clearTimeout(fsCoverGraceTimer);
          fsCoverGraceTimer = null;
        }
        if (reqId !== fsCoverReqId) return;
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

  function buildFullscreenOverlay() {
    const fsBgLayerA = el('div', { className: 'aura-fs-bg-layer active' });
    const fsBgLayerB = el('div', { className: 'aura-fs-bg-layer' });
    const fsOrbs = createBgOrbLayers();
    const fsAuroras = createBgAuroraLayers();
    const fsBgWrap = el('div', { className: 'aura-fs-bg-wrap' }, fsBgLayerA, fsBgLayerB, ...fsOrbs, ...fsAuroras);
    const fsVignette = el('div', { className: 'aura-fs-vignette' });
    const fsNoise = el('div', { className: 'aura-bg-noise aura-fs-noise' });

    const secUnit = t('common.secUnit');
    const fsAbBadge = el('button', {
      type: 'button',
      className: 'aura-live-badge aura-live-ab',
      title: t('fs.openAbSettings'),
      onClick: () => {
        setMomentTab('bookmarks');
        toggleMomentPopover(true);
      }
    });
    const fsSleepBadge = el('button', {
      type: 'button',
      className: 'aura-live-badge aura-live-sleep',
      title: t('fs.openSleepTimer'),
      onClick: () => {
        setMomentTab('sleep');
        toggleMomentPopover(true);
      }
    });

    const lyricsToggleLabel = el('span', { textContent: t('fs.lyricsBtn') });
    const lyricsToggleBtn = el('button', {
      type: 'button',
      className: 'aura-fs-pill-btn',
      title: t('fs.lyricsTooltip'),
      onClick: () => toggleLyricsPanel()
    }, ICONS.lyrics(15), lyricsToggleLabel);

    const clearTrackBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn aura-fs-eject-btn',
      title: t('fs.clearTrackTooltip'),
      onClick: () => enterEmptyPlayerMode()
    }, ICONS.eject ? ICONS.eject(15) : '⏏');

    const pipBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: t('fs.pipTooltip'),
      onClick: () => PiP && PiP.toggle()
    }, ICONS.pip(15));

    const nativeFsBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: t('fs.nativeFsTooltip'),
      onClick: () => toggleNativeFullscreen()
    }, ICONS.expand(16));

    const settingsBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: t('fs.settingsTooltip'),
      onClick: () => toggleSettingsDrawer()
    }, ICONS.sparkles(16));

    const closeBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: settings.playerFirstMode ? t('fs.openRegularYtm') : t('common.closeEsc'),
      onClick: () => closeFullscreen()
    }, ICONS.close(17));

    const topBar = el('div', { className: 'aura-fs-topbar' },
      el('div', { className: 'aura-fs-brand-group' },
        el('div', { className: 'aura-fs-brand' },
          el('span', { className: 'aura-fs-brand-dot' }),
          el('span', { textContent: 'YT Music Aura' })
        ),
        fsAbBadge,
        fsSleepBadge
      ),
      el('div', { className: 'aura-fs-top-actions' },
        lyricsToggleBtn,
        clearTrackBtn,
        pipBtn,
        nativeFsBtn,
        settingsBtn,
        closeBtn
      )
    );

    const coverA = el('img', {
      className: 'aura-fs-cover',
      alt: t('common.coverAlt'),
      decoding: 'async',
      referrerpolicy: 'no-referrer',
      onClick: () => clickNative(['ytmusic-player-bar #play-pause-button'])
    });
    const coverB = el('img', {
      className: 'aura-fs-cover',
      alt: t('common.coverAlt'),
      decoding: 'async',
      referrerpolicy: 'no-referrer',
      onClick: () => clickNative(['ytmusic-player-bar #play-pause-button'])
    });
    const fsCoverFallback = Covers
      ? Covers.createFallbackNode(document, '', 56)
      : el('div', { className: 'aura-cover-fallback' });

    // Lyrics Panel with header (source badge + offset controls)
    const lyricsSourceBadge = el('span', { className: 'aura-lyrics-source', textContent: t('lyrics.sourceDefault') });
    const lyricsOffsetValue = el('button', {
      type: 'button',
      className: 'aura-lyrics-offset-val',
      title: t('lyrics.offsetResetTooltip'),
      textContent: `0.0${secUnit}`,
      onClick: () => {
        if (!Lyrics || !currentTrack.trackKey) return;
        Lyrics.resetOffset(currentTrack.trackKey);
        updateLyricsOffsetLabel();
        updateActiveLyricLine(true);
        showToast(t('lyrics.offsetResetToast'));
      }
    });
    const lyricsOffsetMinusBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-offset-btn',
      textContent: `-0.5${secUnit}`,
      title: t('lyrics.offsetMinusTooltip'),
      onClick: () => adjustLyricsOffset(-0.5)
    });
    const lyricsOffsetPlusBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-offset-btn',
      textContent: `+0.5${secUnit}`,
      title: t('lyrics.offsetPlusTooltip'),
      onClick: () => adjustLyricsOffset(0.5)
    });
    const lyricsOffsetControls = el('div', { className: 'aura-lyrics-offset' },
      lyricsOffsetMinusBtn,
      lyricsOffsetValue,
      lyricsOffsetPlusBtn
    );
    const lyricsTranslateLabel = el('span', { textContent: t('lyrics.translateBtn') });
    const lyricsTranslateBtn = el('button', {
      type: 'button',
      className: `aura-lyrics-translate-btn${settings.lyricsTranslate ? ' active' : ''}`,
      title: t('lyrics.translateTooltip'),
      onClick: () => {
        const next = !settings.lyricsTranslate;
        saveSettings({ lyricsTranslate: next });
        if (next) ensureLyricsTranslation({ userTriggered: true });
      }
    }, ICONS.translate(13), lyricsTranslateLabel);
    const initRomanMode = getRomanizeMode();
    const lyricsRomanizeLabel = el('span', {
      textContent: initRomanMode === 'primary'
        ? t('lyrics.romanizeBtnPrimary')
        : (initRomanMode === 'sub' ? t('lyrics.romanizeBtnSub') : t('lyrics.romanizeBtn'))
    });
    const lyricsRomanizeBtn = el('button', {
      type: 'button',
      className: `aura-lyrics-translate-btn aura-lyrics-romanize-btn${initRomanMode !== 'off' ? ' active' : ''}${initRomanMode === 'sub' ? ' is-romanize-sub' : ''}${initRomanMode === 'primary' ? ' is-romanize-primary' : ''}`,
      title: initRomanMode === 'primary'
        ? t('lyrics.romanizeTooltipPrimary')
        : (initRomanMode === 'sub' ? t('lyrics.romanizeTooltipSub') : t('lyrics.romanizeTooltipOff')),
      onClick: () => {
        const cur = getRomanizeMode();
        const next = cur === 'off' ? 'sub' : (cur === 'sub' ? 'primary' : 'off');
        saveSettings({ lyricsRomanizeMode: next, lyricsRomanizePrimary: next === 'primary' });
        if (next !== 'off') ensureLyricsTranslation({ userTriggered: true });
      }
    }, ICONS.romanize ? ICONS.romanize(13) : 'Aa', lyricsRomanizeLabel);
    const lyricsManualLabel = el('span', { textContent: t('lyrics.manualSearchBtn') });
    const lyricsManualBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-translate-btn aura-lyrics-manual-btn',
      title: t('lyrics.manualSearchTooltip'),
      onClick: () => {
        if (lyricsUI && lyricsUI.toggleManualSearch) lyricsUI.toggleManualSearch();
      }
    }, ICONS.search ? ICONS.search(13) : '⌕', lyricsManualLabel);
    const lyricsRefreshBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-offset-btn aura-lyrics-refresh-btn',
      title: t('lyrics.refreshTooltip'),
      onClick: () => {
        loadLyricsForCurrentTrack(true);
        showToast(t('lyrics.refreshToast'));
      }
    }, ICONS.refresh ? ICONS.refresh(13) : '↻');
    const lyricsHeader = el('div', { className: 'aura-fs-lyrics-header' }, lyricsSourceBadge, lyricsOffsetControls, lyricsTranslateBtn, lyricsRomanizeBtn, lyricsManualBtn, lyricsRefreshBtn);

    const lyricsSearchInput = el('input', {
      type: 'text',
      className: 'aura-lyrics-search-input',
      placeholder: t('lyrics.manualSearchPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false'
    });
    lyricsSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (lyricsUI && lyricsUI.runManualSearch) lyricsUI.runManualSearch(lyricsSearchInput.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (lyricsUI && lyricsUI.closeManualSearch) lyricsUI.closeManualSearch();
      }
    });
    const lyricsSearchSubmit = el('button', {
      type: 'button',
      className: 'aura-lyrics-search-submit',
      textContent: t('lyrics.manualSearchSubmit'),
      onClick: () => {
        if (lyricsUI && lyricsUI.runManualSearch) lyricsUI.runManualSearch(lyricsSearchInput.value);
      }
    });
    const lyricsSearchClose = el('button', {
      type: 'button',
      className: 'aura-lyrics-search-close',
      title: t('common.closeEsc'),
      onClick: () => {
        if (lyricsUI && lyricsUI.closeManualSearch) lyricsUI.closeManualSearch();
      }
    }, ICONS.close ? ICONS.close(14) : '✕');
    const lyricsSearchBoundLabel = el('span', { className: 'aura-lyrics-search-bound-label', textContent: t('lyrics.manualSearchBound') });
    const lyricsSearchResetBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-search-reset-btn',
      textContent: t('lyrics.manualSearchReset'),
      onClick: () => {
        if (lyricsUI && lyricsUI.resetManualLyrics) lyricsUI.resetManualLyrics();
      }
    });
    const lyricsSearchChips = el('div', { className: 'aura-lyrics-search-chips' });
    const lyricsSearchBoundBar = el('div', { className: 'aura-lyrics-search-bound-bar' }, lyricsSearchBoundLabel, lyricsSearchResetBtn);
    const lyricsSearchStatus = el('div', { className: 'aura-lyrics-search-status' });
    const lyricsSearchResults = el('div', { className: 'aura-lyrics-search-results' });
    const lyricsSearchDrawer = el('div', { className: 'aura-lyrics-search-drawer' },
      el('div', { className: 'aura-lyrics-search-row' }, lyricsSearchInput, lyricsSearchSubmit, lyricsSearchClose),
      lyricsSearchChips,
      lyricsSearchBoundBar,
      lyricsSearchStatus,
      lyricsSearchResults
    );

    const lyricsScroll = el('div', { className: 'aura-fs-lyrics-scroll' });
    lyricsScroll.addEventListener('wheel', () => {
      if (getLyricsState().synced.length > 0) enterManualLyricsScroll();
    }, { passive: true });
    lyricsScroll.addEventListener('touchstart', () => {
      if (getLyricsState().synced.length > 0) enterManualLyricsScroll();
    }, { passive: true });

    const lyricsBody = el('div', { className: 'aura-fs-lyrics-text' });
    const lyricsRetryBtn = el('button', {
      type: 'button',
      className: 'aura-primary-btn',
      textContent: t('lyrics.retrySearch'),
      onClick: () => loadLyricsForCurrentTrack(true)
    });
    const lyricsEmptyManualBtn = el('button', {
      type: 'button',
      className: 'aura-fs-pill-btn aura-lyrics-empty-manual-btn',
      textContent: t('lyrics.manualSearchBtn'),
      onClick: () => {
        if (lyricsUI && lyricsUI.openManualSearch) lyricsUI.openManualSearch();
      }
    });
    const lyricsEmpty = el('div', { className: 'aura-fs-lyrics-empty' },
      el('div', { className: 'aura-fs-lyrics-empty-msg', textContent: t('lyrics.notFound') }),
      el('div', { className: 'aura-fs-lyrics-empty-actions' }, lyricsRetryBtn, lyricsEmptyManualBtn)
    );
    lyricsScroll.appendChild(lyricsBody);
    lyricsScroll.appendChild(lyricsEmpty);

    const lyricsResyncBtn = el('button', {
      type: 'button',
      className: 'aura-lyrics-resync-btn',
      textContent: t('lyrics.resyncBtn'),
      title: t('lyrics.resyncTooltip'),
      onClick: () => {
        exitManualLyricsScroll(true);
      }
    });

    const lyricsPanel = el('div', { className: 'aura-fs-lyrics' }, lyricsHeader, lyricsSearchDrawer, lyricsScroll, lyricsResyncBtn);

    if (lyricsUI) {
      const spring = lyricsUI.createLyricsSpringEngine(lyricsScroll, lyricsBody, {
        anchorRatio: 0.37,
        stiffness: 115,
        damping: 21,
        canAnimate: () => Boolean(settings.animations && !settings.ecoMode)
      });
      lyricsUI.setLyricsSpring(spring);
    }

    if (typeof ResizeObserver !== 'undefined') {
      lyricsResizeObserver = new ResizeObserver(() => {
        const lState = getLyricsState();
        const manual = lyricsUI ? lyricsUI.isManualScroll() : false;
        if (!isFullscreenOpen || !isLyricsOpen || manual || lState.synced.length === 0) return;
        if (lyricsResizeRaf !== null) return;
        lyricsResizeRaf = requestAnimationFrame(() => {
          lyricsResizeRaf = null;
          const spring = getLyricsSpring();
          const curState = getLyricsState();
          const curManual = lyricsUI ? lyricsUI.isManualScroll() : false;
          if (spring && !curManual && isFullscreenOpen && isLyricsOpen) {
            if (curState.activeIndex >= 0) {
              spring.scrollToLine(curState.activeIndex, { immediate: Boolean(curState.needsInitialSnap), wave: false });
            } else {
              spring.scrollToTop({ immediate: true });
            }
            curState.needsInitialSnap = false;
          }
        });
      });
      lyricsResizeObserver.observe(lyricsScroll);
    }

    const fsSleeveBack = el('div', { className: 'aura-fs-sleeve-back', 'aria-hidden': 'true' });
    const fsVinylLabelImg = el('img', { className: 'aura-fs-vinyl-label-img', alt: '', decoding: 'async' });
    const fsVinylDisc = el('div', { className: 'aura-fs-vinyl-disc' },
      el('div', { className: 'aura-fs-vinyl-label' }, fsVinylLabelImg)
    );
    const fsVinylRim = el('div', { className: 'aura-fs-vinyl-rim' });
    const fsVinylSheen = el('div', { className: 'aura-fs-vinyl-sheen' });
    const fsVinyl = el('div', { className: 'aura-fs-vinyl', 'aria-hidden': 'true' },
      fsVinylDisc,
      fsVinylRim,
      fsVinylSheen
    );
    const fsTonearmArm = el('div', { className: 'aura-fs-tonearm-arm' },
      el('div', { className: 'aura-fs-tonearm-counterweight' }),
      el('div', { className: 'aura-fs-tonearm-rod' }),
      el('div', { className: 'aura-fs-tonearm-head' })
    );
    const fsTonearm = el('div', {
      className: 'aura-fs-tonearm',
      role: 'button',
      tabindex: '0',
      title: t('common.playPauseSpace'),
      'aria-label': t('common.playPauseSpace')
    },
      el('div', { className: 'aura-fs-tonearm-pivot' }),
      fsTonearmArm
    );
    const fsEmptyTitleEl = el('div', { className: 'aura-empty-title', textContent: t('fs.emptyTitle') });
    const fsEmptySubEl = el('div', { className: 'aura-empty-sub', textContent: t('fs.emptySub') });
    const fsEmptySearchLabel = el('span', { textContent: t('fs.searchTracks') });
    const fsEmptyAlbumsLabel = el('span', { textContent: t('fs.myAlbums') });
    const fsEmptyHomeLabel = el('span', { textContent: t('fs.home') });
    const fsEmptyPlayer = el('div', { className: 'aura-fs-empty-player' },
      el('div', { className: 'aura-empty-deck', 'aria-hidden': 'true' },
        el('div', { className: 'aura-empty-platter' },
          el('div', { className: 'aura-empty-grooves' }),
          el('div', { className: 'aura-empty-spindle' })
        ),
        el('div', { className: 'aura-empty-arm' })
      ),
      fsEmptyTitleEl,
      fsEmptySubEl,
      el('div', { className: 'aura-empty-actions' },
        el('button', {
          type: 'button',
          className: 'aura-fs-pill-btn aura-empty-action-btn',
          onClick: (e) => {
            e.stopPropagation();
            openSearchBar(true);
          }
        }, ICONS.search ? ICONS.search(14) : '⌕', fsEmptySearchLabel),
        el('button', {
          type: 'button',
          className: 'aura-fs-pill-btn aura-empty-action-btn',
          onClick: (e) => {
            e.stopPropagation();
            openUserAlbumsBar();
          }
        }, ICONS.album ? ICONS.album(14) : '◎', fsEmptyAlbumsLabel),
        el('button', {
          type: 'button',
          className: 'aura-fs-pill-btn aura-empty-action-btn',
          onClick: (e) => {
            e.stopPropagation();
            openHomeDrawer();
          }
        }, ICONS.sparkles ? ICONS.sparkles(14) : '✦', fsEmptyHomeLabel)
      )
    );

    const fsSleeveSheen = el('div', { className: 'aura-fs-sleeve-sheen', 'aria-hidden': 'true' });
    const fsCoverMedia = el('div', { className: 'aura-fs-cover-media' }, fsCoverFallback, coverA, coverB, fsSleeveSheen);
    const fsCoverWrap = el('div', { className: 'aura-fs-cover-wrap is-error' }, fsSleeveBack, fsVinyl, fsCoverMedia, fsTonearm, fsEmptyPlayer);
    const prevCoversScatter = el('div', {
      id: 'aura-fs-prev-scatter',
      className: 'aura-fs-prev-scatter',
      role: 'region',
      'aria-label': t('fs.prevCoversAria')
    });
    const stage = el('div', { className: 'aura-fs-stage' },
      prevCoversScatter,
      fsCoverWrap,
      lyricsPanel
    );

    // Edge-hover Queue Drawers
    const queuePrevHeading = el('div', { className: 'aura-queue-heading', textContent: t('fs.queuePrevHeading') });
    const queuePrevSubtitle = el('div', { className: 'aura-queue-subtitle', textContent: t('fs.queuePrevSub') });
    const queuePrevList = el('div', { className: 'aura-queue-list' });
    const queuePrevDrawer = el('div', { id: 'aura-fs-queue-prev', className: 'aura-fs-edge-drawer left' },
      el('div', { className: 'aura-queue-header' },
        queuePrevHeading,
        queuePrevSubtitle
      ),
      queuePrevList
    );

    const queueNextHeading = el('div', { className: 'aura-queue-heading', textContent: t('fs.queueNextHeading') });
    const queueNextSubtitle = el('div', { className: 'aura-queue-subtitle', textContent: t('fs.queueNextSub') });
    const queueNextList = el('div', { className: 'aura-queue-list' });
    const queueNextDrawer = el('div', { id: 'aura-fs-queue-next', className: 'aura-fs-edge-drawer right' },
      el('div', { className: 'aura-queue-header' },
        queueNextHeading,
        queueNextSubtitle
      ),
      queueNextList
    );

    const discoverBar = discoverUI ? discoverUI.buildBar() : null;
    const searchBar = discoverUI ? discoverUI.buildSearchBar() : null;
    const homeDrawer = discoverUI ? discoverUI.buildHomeDrawer() : null;

    const edgeLeftTopZone = el('div', { className: 'aura-fs-edge-zone left-top', title: t('fs.edgeDiscoverTooltip') },
      el('div', { className: 'aura-fs-edge-indicator aura-fs-edge-indicator-discover', textContent: '‹' })
    );
    const edgeLeftSearchZone = el('div', { className: 'aura-fs-edge-zone left-search', title: t('fs.edgeSearchTooltip') },
      el('div', { className: 'aura-fs-edge-indicator aura-fs-edge-indicator-search' },
        ICONS.search ? ICONS.search(12) : '⌕'
      )
    );
    const edgeLeftBottomZone = el('div', { className: 'aura-fs-edge-zone left-bottom', title: t('fs.edgePrevTooltip') },
      el('div', { className: 'aura-fs-edge-indicator', textContent: '‹' })
    );
    const edgeRightTopZone = el('div', { className: 'aura-fs-edge-zone right-top', title: t('fs.edgeHomeTooltip') },
      el('div', { className: 'aura-fs-edge-indicator aura-fs-edge-indicator-home', textContent: '›' })
    );
    const edgeRightZone = el('div', { className: 'aura-fs-edge-zone right-bottom', title: t('fs.edgeNextTooltip') },
      el('div', { className: 'aura-fs-edge-indicator', textContent: '›' })
    );

    edgeLeftTopZone.addEventListener('mouseenter', () => scheduleEdgeHoverOpen(isDiscoverBarOpen, () => openDiscoverBar()));
    edgeLeftTopZone.addEventListener('mouseleave', () => {
      clearEdgeHoverOpenTimer();
      scheduleCloseDiscoverBar();
    });
    edgeLeftTopZone.addEventListener('click', (e) => {
      e.stopPropagation();
      clearEdgeHoverOpenTimer();
      openDiscoverBar();
    });

    edgeLeftSearchZone.addEventListener('mouseenter', () => scheduleEdgeHoverOpen(isSearchBarOpen, () => openSearchBar(false)));
    edgeLeftSearchZone.addEventListener('mouseleave', () => {
      clearEdgeHoverOpenTimer();
      scheduleCloseSearchBar();
    });
    edgeLeftSearchZone.addEventListener('click', (e) => {
      e.stopPropagation();
      clearEdgeHoverOpenTimer();
      openSearchBar(true);
    });

    edgeRightTopZone.addEventListener('mouseenter', () => scheduleEdgeHoverOpen(isHomeDrawerOpen, () => openHomeDrawer()));
    edgeRightTopZone.addEventListener('mouseleave', () => {
      clearEdgeHoverOpenTimer();
      scheduleCloseHomeDrawer();
    });
    edgeRightTopZone.addEventListener('click', (e) => {
      e.stopPropagation();
      clearEdgeHoverOpenTimer();
      openHomeDrawer();
    });

    edgeLeftBottomZone.addEventListener('mouseenter', () => scheduleEdgeHoverOpen(() => Boolean(queuesUI && queuesUI.getActiveEdgeDrawer() === 'prev'), () => openEdgeDrawer('prev')));
    edgeLeftBottomZone.addEventListener('mouseleave', () => {
      clearEdgeHoverOpenTimer();
      scheduleCloseEdgeDrawer('prev');
    });
    edgeLeftBottomZone.addEventListener('click', (e) => {
      e.stopPropagation();
      clearEdgeHoverOpenTimer();
      openEdgeDrawer('prev');
    });
    queuePrevDrawer.addEventListener('mouseenter', () => {
      clearEdgeHoverOpenTimer();
      openEdgeDrawer('prev');
    });
    queuePrevDrawer.addEventListener('mouseleave', () => scheduleCloseEdgeDrawer('prev'));

    edgeRightZone.addEventListener('mouseenter', () => scheduleEdgeHoverOpen(() => Boolean(queuesUI && queuesUI.getActiveEdgeDrawer() === 'next'), () => openEdgeDrawer('next')));
    edgeRightZone.addEventListener('mouseleave', () => {
      clearEdgeHoverOpenTimer();
      scheduleCloseEdgeDrawer('next');
    });
    edgeRightZone.addEventListener('click', (e) => {
      e.stopPropagation();
      clearEdgeHoverOpenTimer();
      openEdgeDrawer('next');
    });
    queueNextDrawer.addEventListener('mouseenter', () => {
      clearEdgeHoverOpenTimer();
      openEdgeDrawer('next');
    });
    queueNextDrawer.addEventListener('mouseleave', () => scheduleCloseEdgeDrawer('next'));

    document.documentElement.addEventListener('mouseleave', clearEdgeHoverOpenTimer);
    window.addEventListener('blur', clearEdgeHoverOpenTimer);

    const titleEl = el('div', { className: 'aura-fs-title', textContent: t('common.noTrack') });
    const artistEl = el('div', { className: 'aura-fs-artist', textContent: '' });

    const dislikeBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: t('common.dislike'),
      onClick: () => clickNative([
        'ytmusic-player-bar ytmusic-like-button-renderer #button-shape-dislike button',
        'ytmusic-player-bar tp-yt-paper-icon-button.dislike'
      ])
    }, ICONS.dislike(16));

    const likeBtn = el('button', {
      type: 'button',
      className: 'aura-icon-btn',
      title: t('common.like'),
      onClick: () => clickNative([
        'ytmusic-player-bar ytmusic-like-button-renderer #button-shape-like button',
        'ytmusic-player-bar tp-yt-paper-icon-button.like'
      ])
    }, ICONS.like(16));

    const metaRow = el('div', { className: 'aura-fs-meta-row' },
      el('div', { className: 'aura-fs-meta' }, titleEl, artistEl),
      el('div', { className: 'aura-fs-like-group' }, dislikeBtn, likeBtn)
    );

    const fsScrubber = createScrubber({ isVisible: () => isFullscreenOpen });
    const currTimeEl = el('span', { textContent: '0:00' });
    const durTimeEl = el('span', { textContent: '0:00' });
    const timeRow = el('div', { className: 'aura-fs-time-row' }, currTimeEl, durTimeEl);

    const shuffleBtn = el('button', {
      type: 'button',
      className: 'aura-fs-ctrl-btn',
      title: t('common.shuffle'),
      onClick: () => {
        triggerShuffle();
      }
    }, ICONS.shuffle(16));

    const stepBackBtn = el('button', {
      type: 'button',
      className: 'aura-fs-step-btn',
      textContent: `-10${secUnit}`,
      onClick: () => seekBy(-10)
    });

    const stepFwdBtn = el('button', {
      type: 'button',
      className: 'aura-fs-step-btn',
      textContent: `+10${secUnit}`,
      onClick: () => seekBy(10)
    });

    const prevBtn = el('button', {
      type: 'button',
      className: 'aura-fs-ctrl-btn',
      title: t('common.prev'),
      onClick: () => {
        markNavDirection(-1);
        clickNative(['ytmusic-player-bar .previous-button']);
        setTimeout(scheduleFastTrackSync, 60);
      }
    }, ICONS.prev(19));

    const playBtn = el('button', {
      type: 'button',
      className: 'aura-fs-play-btn',
      title: t('common.playPauseSpace'),
      onClick: () => clickNative(['ytmusic-player-bar #play-pause-button'])
    }, ICONS.play(26));

    const nextBtn = el('button', {
      type: 'button',
      className: 'aura-fs-ctrl-btn',
      title: t('common.next'),
      onClick: () => {
        markNavDirection(1);
        clickNative(['ytmusic-player-bar .next-button']);
        setTimeout(scheduleFastTrackSync, 60);
      }
    }, ICONS.next(19));

    const repeatBtn = el('button', {
      type: 'button',
      className: 'aura-fs-ctrl-btn',
      title: t('common.repeat'),
      onClick: () => {
        clickNative(['ytmusic-player-bar .repeat']);
        setTimeout(updatePlaybackUI, 120);
      }
    }, ICONS.repeat(16));

    const momentsLabel = el('span', { textContent: t('fs.momentsBtn') });
    const momentsBtn = el('button', {
      type: 'button',
      className: 'aura-fs-pill-btn',
      title: t('fs.momentsTooltip'),
      onClick: () => toggleMomentPopover()
    }, ICONS.clock(15), momentsLabel);

    const muteBtn = el('button', {
      type: 'button',
      className: 'aura-fs-ctrl-btn',
      title: t('common.volume'),
      onClick: () => togglePlayerMute()
    }, ICONS.volume(16));

    const volSlider = el('input', {
      type: 'range',
      className: 'aura-range',
      min: 0,
      max: 100,
      step: 1,
      value: '100',
      onInput: () => setPlayerVolume(Number(volSlider.value), { unmute: true, manual: true })
    });
    volSlider.addEventListener('pointerdown', () => { isDraggingVolSlider = true; });
    const endVolSliderDrag = () => { isDraggingVolSlider = false; };
    volSlider.addEventListener('pointerup', endVolSliderDrag);
    volSlider.addEventListener('pointercancel', endVolSliderDrag);
    volSlider.addEventListener('change', endVolSliderDrag);
    volSlider.addEventListener('blur', endVolSliderDrag);

    const controlsRow = el('div', { className: 'aura-fs-controls-row' },
      el('div', { className: 'aura-fs-left-controls' }, shuffleBtn, repeatBtn, stepBackBtn),
      el('div', { className: 'aura-fs-center-controls' }, prevBtn, playBtn, nextBtn),
      el('div', { className: 'aura-fs-right-controls' }, stepFwdBtn, momentsBtn, el('div', { className: 'aura-vol-wrap' }, muteBtn, volSlider))
    );

    const dockGlint = el('div', { className: 'aura-glint-layer' });
    const dock = el('div', { className: 'aura-fs-dock' }, dockGlint, metaRow, fsScrubber.root, timeRow, controlsRow);
    attachGlassGlint(dock, dockGlint);

    const prevGlint = el('div', { className: 'aura-glint-layer' });
    queuePrevDrawer.insertBefore(prevGlint, queuePrevDrawer.firstChild);
    attachGlassGlint(queuePrevDrawer, prevGlint);

    const nextGlint = el('div', { className: 'aura-glint-layer' });
    queueNextDrawer.insertBefore(nextGlint, queueNextDrawer.firstChild);
    attachGlassGlint(queueNextDrawer, nextGlint);

    // Track hover on interactive UI bars to prevent Zen mode while using them
    for (const interactive of [topBar, dock, lyricsPanel, prevCoversScatter]) {
      interactive.addEventListener('mouseenter', () => {
        hoveringInteractiveFS = true;
        exitZenMode();
      });
      interactive.addEventListener('mouseleave', () => {
        hoveringInteractiveFS = false;
        resetZenIdle();
      });
    }

    const root = el('div', { id: 'aura-fullscreen' },
      fsBgWrap,
      fsVignette,
      fsNoise,
      topBar,
      discoverBar,
      searchBar,
      homeDrawer,
      stage,
      dock,
      edgeLeftTopZone,
      edgeLeftSearchZone,
      edgeLeftBottomZone,
      edgeRightTopZone,
      edgeRightZone,
      queuePrevDrawer,
      queueNextDrawer
    );

    root.addEventListener('mousemove', resetZenIdle, { passive: true });
    root.addEventListener('pointerdown', (e) => {
      resetZenIdle();
      if (isSearchBarOpen() && e.target && e.target.closest && !e.target.closest('#aura-fs-search-bar, .aura-fs-edge-zone.left-search, .aura-empty-action-btn')) {
        closeSearchBar();
      }
      if (isHomeDrawerOpen() && e.target && e.target.closest && !e.target.closest('#aura-fs-home-drawer, .aura-fs-edge-zone.right-top, .aura-empty-action-btn')) {
        closeHomeDrawer();
      }
    }, { passive: true });
    root.addEventListener('wheel', resetZenIdle, { passive: true });

    refs.fullscreen = root;
    refs.fsBgWrap = fsBgWrap;
    refs.fsBgLayers = [fsBgLayerA, fsBgLayerB];
    refs.fsStage = stage;
    refs.prevCoversScatter = prevCoversScatter;
    refs.fsCoverWrap = fsCoverWrap;
    refs.fsCoverMedia = fsCoverMedia;
    refs.fsSleeveBack = fsSleeveBack;
    refs.fsVinyl = fsVinyl;
    refs.fsVinylDisc = fsVinylDisc;
    refs.fsVinylSheen = fsVinylSheen;
    refs.fsVinylLabelImg = fsVinylLabelImg;
    refs.fsTonearm = fsTonearm;
    refs.fsTonearmArm = fsTonearmArm;

    vinylUI = VinylMod ? VinylMod.create({
      fullscreen: root,
      coverWrap: fsCoverWrap,
      coverMedia: fsCoverMedia,
      vinyl: fsVinyl,
      vinylDisc: fsVinylDisc,
      vinylSheen: fsVinylSheen,
      tonearm: fsTonearm,
      tonearmArm: fsTonearmArm,
      sleeveBack: fsSleeveBack,
      getSettings: () => settings,
      isFullscreenOpen: () => isFullscreenOpen,
      isPlaying: () => {
        const video = getVideo();
        return Boolean(video && !video.paused && !video.ended);
      },
      getProgress: () => {
        const video = getVideo();
        if (!video) return 0;
        const dur = getTrackDuration(video);
        if (!Number.isFinite(dur) || dur <= 0) return 0;
        const curr = getTrackPlaybackTime(video, false);
        return Math.max(0, Math.min(1, (Number.isFinite(curr) ? curr : 0) / dur));
      },
      getPlaybackRate: () => {
        const video = getVideo();
        return video ? (video.playbackRate || 1) : 1;
      },
      onTogglePlay: () => clickNative(['ytmusic-player-bar #play-pause-button'])
    }) : null;
    refs.fsEmptyPlayer = fsEmptyPlayer;
    refs.fsEmptyTitleEl = fsEmptyTitleEl;
    refs.fsEmptySubEl = fsEmptySubEl;
    refs.fsEmptySearchLabel = fsEmptySearchLabel;
    refs.fsEmptyAlbumsLabel = fsEmptyAlbumsLabel;
    refs.fsEmptyHomeLabel = fsEmptyHomeLabel;
    refs.fsCoverFallback = fsCoverFallback;
    refs.fsAbBadge = fsAbBadge;
    refs.fsSleepBadge = fsSleepBadge;
    refs.fsLyricsToggleBtn = lyricsToggleBtn;
    refs.fsLyricsToggleLabel = lyricsToggleLabel;
    refs.fsClearTrackBtn = clearTrackBtn;
    refs.fsPipBtn = pipBtn;
    refs.fsSettingsBtn = settingsBtn;
    refs.fsCloseBtn = closeBtn;
    refs.fsNativeBtn = nativeFsBtn;
    refs.fsCoverLayers = [coverA, coverB];
    refs.fsLyricsPanel = lyricsPanel;
    refs.fsLyricsSource = lyricsSourceBadge;
    refs.fsLyricsOffsetWrap = lyricsOffsetControls;
    refs.fsLyricsOffsetMinusBtn = lyricsOffsetMinusBtn;
    refs.fsLyricsOffsetPlusBtn = lyricsOffsetPlusBtn;
    refs.fsLyricsOffsetVal = lyricsOffsetValue;
    refs.fsLyricsTranslateBtn = lyricsTranslateBtn;
    refs.fsLyricsTranslateLabel = lyricsTranslateLabel;
    refs.fsLyricsRomanizeBtn = lyricsRomanizeBtn;
    refs.fsLyricsRomanizeLabel = lyricsRomanizeLabel;
    refs.fsLyricsManualBtn = lyricsManualBtn;
    refs.fsLyricsManualLabel = lyricsManualLabel;
    refs.fsLyricsRefreshBtn = lyricsRefreshBtn;
    refs.fsLyricsRetryBtn = lyricsRetryBtn;
    refs.fsLyricsEmptyManualBtn = lyricsEmptyManualBtn;
    refs.fsLyricsSearchDrawer = lyricsSearchDrawer;
    refs.fsLyricsSearchInput = lyricsSearchInput;
    refs.fsLyricsSearchSubmit = lyricsSearchSubmit;
    refs.fsLyricsSearchClose = lyricsSearchClose;
    refs.fsLyricsSearchChips = lyricsSearchChips;
    refs.fsLyricsSearchBoundBar = lyricsSearchBoundBar;
    refs.fsLyricsSearchBoundLabel = lyricsSearchBoundLabel;
    refs.fsLyricsSearchResetBtn = lyricsSearchResetBtn;
    refs.fsLyricsSearchStatus = lyricsSearchStatus;
    refs.fsLyricsSearchResults = lyricsSearchResults;
    refs.fsLyricsScroll = lyricsScroll;
    refs.fsLyricsBody = lyricsBody;
    refs.fsLyricsResyncBtn = lyricsResyncBtn;
    refs.fsLyricsEmpty = lyricsEmpty;
    refs.fsLyricsEmptyMsg = lyricsEmpty.querySelector('.aura-fs-lyrics-empty-msg');
    refs.queuePrevDrawer = queuePrevDrawer;
    refs.queueNextDrawer = queueNextDrawer;
    refs.queuePrevHeading = queuePrevHeading;
    refs.queuePrevSubtitle = queuePrevSubtitle;
    refs.queuePrevList = queuePrevList;
    refs.queueNextHeading = queueNextHeading;
    refs.queueNextSubtitle = queueNextSubtitle;
    refs.queueNextList = queueNextList;
    refs.edgeLeftTopZone = edgeLeftTopZone;
    refs.edgeLeftSearchZone = edgeLeftSearchZone;
    refs.edgeLeftBottomZone = edgeLeftBottomZone;
    refs.edgeRightTopZone = edgeRightTopZone;
    refs.edgeRightZone = edgeRightZone;
    refs.fsTitle = titleEl;
    refs.fsArtist = artistEl;
    refs.fsLikeBtn = likeBtn;
    refs.fsDislikeBtn = dislikeBtn;
    refs.fsCurrTime = currTimeEl;
    refs.fsDurTime = durTimeEl;
    refs.fsStepBackBtn = stepBackBtn;
    refs.fsStepFwdBtn = stepFwdBtn;
    refs.fsPrevBtn = prevBtn;
    refs.fsPlayBtn = playBtn;
    refs.fsNextBtn = nextBtn;
    refs.fsShuffleBtn = shuffleBtn;
    refs.fsRepeatBtn = repeatBtn;
    refs.fsMomentsBtn = momentsBtn;
    refs.fsMomentsLabel = momentsLabel;
    refs.fsMuteBtn = muteBtn;
    refs.fsVolSlider = volSlider;

    document.body.appendChild(root);
    updateABUI();
    updateSleepUI();
  }

  /* ---------- Zen Mode ---------- */

  function exitZenMode() {
    if (refs.fullscreen) refs.fullscreen.classList.remove('zen-mode');
  }

  function resetZenIdle() {
    exitZenMode();
    if (zenIdleTimer) clearTimeout(zenIdleTimer);
    if (!settings.zenMode || !isFullscreenOpen) return;
    zenIdleTimer = setTimeout(() => {
      const video = getVideo();
      const playing = Boolean(video && !video.paused && !video.ended);
      const popoverOpen = refs.momentPopover.classList.contains('open') || refs.settingsDrawer.classList.contains('open');
      if (settings.zenMode && isFullscreenOpen && playing && !popoverOpen && !hoveringInteractiveFS && !getActiveEdgeDrawer()) {
        refs.fullscreen.classList.add('zen-mode');
      }
    }, ZEN_IDLE_MS);
  }

  /* ---------- Popover & Fullscreen Toggles ---------- */

  function toggleMomentPopover(force) {
    const next = typeof force === 'boolean' ? force : !refs.momentPopover.classList.contains('open');
    refs.momentPopover.classList.toggle('open', next);
    if (next) {
      setSidePanelOpen(false);
      refs.settingsDrawer.classList.remove('open');
      renderBookmarksAndPins();
      updateABUI();
      updateSleepUI();
      exitZenMode();
    } else {
      resetZenIdle();
    }
    if (refs.barMomentsBtn) refs.barMomentsBtn.classList.toggle('active', next);
    if (refs.fsMomentsBtn) refs.fsMomentsBtn.classList.toggle('active', next);
    if (refs.barSettingsBtn) refs.barSettingsBtn.classList.remove('active');
    syncRafLoop();
  }

  function toggleSettingsDrawer(force) {
    const next = typeof force === 'boolean' ? force : !refs.settingsDrawer.classList.contains('open');
    refs.settingsDrawer.classList.toggle('open', next);
    if (next) {
      setSidePanelOpen(false);
      refs.momentPopover.classList.remove('open');
      syncSettingsUI();
      exitZenMode();
    } else {
      resetZenIdle();
    }
    if (refs.barSettingsBtn) refs.barSettingsBtn.classList.toggle('active', next);
    if (refs.barMomentsBtn) refs.barMomentsBtn.classList.remove('active');
    if (refs.fsMomentsBtn) refs.fsMomentsBtn.classList.remove('active');
  }

  function toggleLyricsPanel(force) {
    const next = typeof force === 'boolean' ? force : !isLyricsOpen;
    if (next === isLyricsOpen) return;
    const lState = getLyricsState();
    const spring = getLyricsSpring();

    const shouldAnimate = canAnimateLyrics() && isFullscreenOpen && Boolean(refs.fsCoverWrap && refs.fsStage && refs.fsLyricsPanel);
    if (!shouldAnimate) {
      resetLyricsClosingState();
      resetCoverFlip();
      clearLyricsReveal();
      isLyricsOpen = next;
      refs.fullscreen.classList.toggle('show-lyrics', isLyricsOpen);
      refs.fsLyricsToggleBtn.classList.toggle('active', isLyricsOpen);
      if (isLyricsOpen) {
        exitManualLyricsScroll(false);
        if (!isLyricsTrackCurrent(lState, currentTrack) || lState.source === 'none') {
          loadLyricsForCurrentTrack(false);
        } else {
          lState.needsInitialSnap = true;
          renderLyricsPanel();
          updateActiveLyricLine(true, true);
        }
      } else if (spring) {
        spring.stop();
      }
      scheduleBarTabsSync();
      resetZenIdle();
      return;
    }

    const firstCoverRect = refs.fsCoverWrap.getBoundingClientRect();

    if (next) {
      resetLyricsClosingState();
      resetCoverFlip();
      clearLyricsReveal();
      exitManualLyricsScroll(false);
      isLyricsOpen = true;
      if (lyricsUI) lyricsUI.setLastLyricsOpenAt(performance.now());
      refs.fsCoverWrap.style.transition = 'none';
      refs.fullscreen.classList.add('show-lyrics');
      refs.fsLyricsToggleBtn.classList.add('active');
      startCoverFlip(firstCoverRect, 540);
      if (!isLyricsTrackCurrent(lState, currentTrack) || lState.source === 'none') {
        loadLyricsForCurrentTrack(false);
      } else {
        lState.needsInitialSnap = true;
        renderLyricsPanel();
        updateActiveLyricLine(true, true);
        playLyricsReveal(130);
      }
    } else {
      const stageRect = refs.fsStage.getBoundingClientRect();
      const panelRect = refs.fsLyricsPanel.getBoundingClientRect();
      resetLyricsClosingState();
      resetCoverFlip();
      clearLyricsReveal();
      isLyricsOpen = false;
      if (spring) spring.stop();
      refs.fsLyricsPanel.style.position = 'absolute';
      refs.fsLyricsPanel.style.top = `${panelRect.top - stageRect.top}px`;
      refs.fsLyricsPanel.style.left = `${panelRect.left - stageRect.left}px`;
      refs.fsLyricsPanel.style.width = `${panelRect.width}px`;
      refs.fsLyricsPanel.style.height = `${panelRect.height}px`;
      refs.fsCoverWrap.style.transition = 'none';
      refs.fullscreen.classList.remove('show-lyrics');
      refs.fullscreen.classList.add('closing-lyrics');
      refs.fsLyricsToggleBtn.classList.remove('active');
      startCoverFlip(firstCoverRect, 540);
      const closeRaf = requestAnimationFrame(() => {
        if (!refs.fsLyricsPanel) return;
        void refs.fsLyricsPanel.offsetWidth;
        refs.fsLyricsPanel.classList.add('is-closing-out');
      });
      const closeTimer = setTimeout(resetLyricsClosingState, 260);
      if (lyricsUI) lyricsUI.setCloseHandles(closeRaf, closeTimer);
    }

    scheduleBarTabsSync();
    resetZenIdle();
  }

  function toggleNativeFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }

  function isEmptyPlayerActive() {
    const hasReal = Boolean(currentTrack && !isEmptyTrackTitle(currentTrack.title));
    return isEmptyPlayerMode || !hasReal;
  }

  function applyEmptyPlayerUI(active) {
    if (refs.fullscreen) {
      refs.fullscreen.classList.toggle('is-empty-player', Boolean(active));
    }
    if (refs.fsClearTrackBtn) {
      refs.fsClearTrackBtn.classList.toggle('is-disabled', Boolean(active));
    }
    if (active) {
      if (refs.fsTitle) refs.fsTitle.textContent = t('fs.emptyPlayerTitle');
      if (refs.fsArtist) refs.fsArtist.textContent = t('fs.emptyPlayerSub');
      if (refs.fsCurrTime) refs.fsCurrTime.textContent = '0:00';
      if (refs.fsDurTime) refs.fsDurTime.textContent = '0:00';
      for (const sc of scrubbers) sc.setProgress(0);
      if (refs.fsBgLayers) {
        refs.fsBgLayers.forEach((layer) => { layer.style.backgroundImage = ''; });
      }
      applyFallbackPalette('aura-empty-player');
    }
  }

  function enterEmptyPlayerMode() {
    if (isEmptyPlayerActive()) {
      showToast(t('fs.emptyAlreadyToast'));
      return;
    }
    const video = getVideo();
    if (video) {
      try {
        video.pause();
        video.currentTime = 0;
      } catch (_err) {
        // ignore
      }
    }
    if (currentTrack && !isEmptyTrackTitle(currentTrack.title)) {
      pushToPlayedHistory(currentTrack);
    }
    isEmptyPlayerMode = true;
    clearedVideoId = (currentTrack && currentTrack.videoId) || '';
    clearedTrackKey = (currentTrack && currentTrack.trackKey) || '';
    if (isLyricsOpen) {
      isLyricsOpen = false;
      if (refs.fullscreen) refs.fullscreen.classList.remove('show-lyrics', 'lyrics-open');
      if (refs.fsLyricsToggleBtn) refs.fsLyricsToggleBtn.classList.remove('active');
    }
    resetABLoop(true);
    if (vinylUI) vinylUI.cancelSwap();
    applyEmptyPlayerUI(true);
    refreshPrevCovers();
    updatePlaybackUI();
    showToast(t('fs.clearedTrackToast'));
  }

  function exitEmptyPlayerMode(resync = true) {
    if (!isEmptyPlayerMode) return;
    isEmptyPlayerMode = false;
    clearedVideoId = '';
    clearedTrackKey = '';
    applyEmptyPlayerUI(false);
    if (resync) syncTrackInfo(true);
  }

  function openFullscreen() {
    if (isFullscreenOpen && refs.fullscreen && refs.fullscreen.classList.contains('open') && refs.fullscreen.isConnected) return;
    if (refs.fullscreen && !refs.fullscreen.isConnected) {
      document.body.appendChild(refs.fullscreen);
    }
    try { setSidePanelOpen(false); } catch (_err) { /* ignore */ }
    isFullscreenOpen = true;
    try { exitManualLyricsScroll(false); } catch (_err) { /* ignore */ }
    document.documentElement.classList.add('aura-overlay-open', 'aura-fs-open');
    if (refs.fullscreen) refs.fullscreen.classList.add('open');
    try {
      syncTrackInfo(true);
      applyEmptyPlayerUI(isEmptyPlayerActive());
      refreshPrevCovers();
      setTimeout(() => {
        if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
      }, 700);
      scheduleQueuePreload();
      readPlayerVolume(true);
      updatePlaybackUI();
      renderBookmarksAndPins();
      const lState = getLyricsState();
      if (isLyricsOpen && !isEmptyPlayerActive()) {
        if (!isLyricsTrackCurrent(lState, currentTrack) || lState.source === 'none') {
          loadLyricsForCurrentTrack(false);
        } else {
          lState.needsInitialSnap = true;
          renderLyricsPanel();
          if (lState.synced.length > 0) {
            updateActiveLyricLine(true, true);
          }
        }
      }
      resetZenIdle();
      scheduleBarTabsSync();
      syncRafLoop();
      if (Visualizer) Visualizer.sync();
      if (vinylUI) vinylUI.syncState();
    } catch (_err) {
      // Keep fullscreen open even if a secondary sync step fails
    }
  }

  function closeFullscreen() {
    if (!isFullscreenOpen) return;
    isFullscreenOpen = false;
    clearEdgeHoverOpenTimer();
    if (queuesUI) queuesUI.closeAllEdgeDrawers();
    closeDiscoverBar();
    closeSearchBar();
    closeHomeDrawer();
    exitZenMode();
    if (zenIdleTimer) {
      clearTimeout(zenIdleTimer);
      zenIdleTimer = null;
    }
    const spring = getLyricsSpring();
    if (spring) spring.stop();
    exitManualLyricsScroll(false);
    resetLyricsClosingState();
    resetCoverFlip();
    clearLyricsReveal();
    if (vinylUI) vinylUI.cancelSwap();
    document.documentElement.classList.remove('aura-overlay-open', 'aura-fs-open');
    refs.fullscreen.classList.remove('open');
    toggleMomentPopover(false);
    toggleSettingsDrawer(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    scheduleBarTabsSync();
    syncRafLoop();
    if (Visualizer) Visualizer.sync();
    if (vinylUI) vinylUI.syncState();
  }

  /* ---------- Player Bar Controls Injection ---------- */

  function ensureBarControls() {
    if (!refs.barControls) {
      const abBadge = el('button', {
        type: 'button',
        className: 'aura-live-badge aura-live-ab',
        title: t('fs.openAbLoop'),
        onClick: (e) => {
          e.stopPropagation();
          setMomentTab('bookmarks');
          toggleMomentPopover(true);
        }
      });

      const sleepBadge = el('button', {
        type: 'button',
        className: 'aura-live-badge aura-live-sleep',
        title: t('fs.openSleepTimer'),
        onClick: (e) => {
          e.stopPropagation();
          setMomentTab('sleep');
          toggleMomentPopover(true);
        }
      });

      const momentsBtn = el('button', {
        type: 'button',
        className: 'aura-bar-btn aura-bar-btn-moments',
        title: t('fs.barMomentsTooltip'),
        onClick: (e) => {
          e.stopPropagation();
          toggleMomentPopover();
        }
      }, ICONS.clock(16));

      const pipBtn = el('button', {
        type: 'button',
        className: 'aura-bar-btn aura-bar-btn-pip',
        title: t('fs.pipTooltip'),
        onClick: (e) => {
          e.stopPropagation();
          if (PiP) PiP.toggle();
        }
      }, ICONS.pip(15));

      const fsBtn = el('button', {
        type: 'button',
        className: 'aura-bar-btn aura-bar-btn-fs',
        title: t('fs.barFsTooltip'),
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openFullscreen();
        }
      }, ICONS.expand(16));

      const settingsBtn = el('button', {
        type: 'button',
        className: 'aura-bar-btn aura-bar-btn-settings',
        title: t('fs.barSettingsTooltip'),
        onClick: (e) => {
          e.stopPropagation();
          toggleSettingsDrawer();
        }
      }, ICONS.sparkles(16));

      refs.barAbBadge = abBadge;
      refs.barSleepBadge = sleepBadge;
      refs.barMomentsBtn = momentsBtn;
      refs.barPipBtn = pipBtn;
      refs.barFsBtn = fsBtn;
      refs.barSettingsBtn = settingsBtn;
      refs.barControls = el('div', { id: 'aura-bar-controls' }, abBadge, sleepBadge, momentsBtn, pipBtn, fsBtn, settingsBtn);
    }

    const rightControls = document.querySelector('ytmusic-player-bar #right-controls, ytmusic-player-bar .right-controls');
    if (rightControls) {
      refs.barControls.classList.remove('aura-fallback-pos');
      if (refs.barControls.parentElement !== rightControls) {
        rightControls.insertBefore(refs.barControls, rightControls.firstChild);
      }
    } else if (!refs.barControls.parentElement) {
      refs.barControls.classList.add('aura-fallback-pos');
      document.body.appendChild(refs.barControls);
    }
    attachPlayerBarObserver();
  }

  /* ---------- Fast Track Detection ---------- */

  function scheduleFastTrackSync() {
    if (fastSyncScheduled) return;
    fastSyncScheduled = true;
    requestAnimationFrame(() => {
      fastSyncScheduled = false;
      syncTrackInfo(false);
    });
  }

  function attachPlayerBarObserver() {
    const bar = document.querySelector('ytmusic-player-bar');
    if (!bar || bar === observedPlayerBar) return;
    if (barObserver) {
      barObserver.disconnect();
      barObserver = null;
    }
    observedPlayerBar = bar;
    barObserver = new MutationObserver((mutations) => {
      const onlyAura = mutations.every((m) => {
        const node = m.target && m.target.nodeType === 1 ? m.target : (m.target && m.target.parentElement);
        return Boolean(node && node.closest && node.closest('#aura-bar-controls, #aura-bar-tabs, #aura-native-bar-overlay'));
      });
      if (onlyAura) return;
      scheduleFastTrackSync();
    });
    barObserver.observe(bar, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['src', 'title']
    });
  }

  /* ---------- Track & Playback Sync ---------- */

  function syncTrackInfo(force) {
    const info = getTrackInfo();
    const isRealTrack = !isEmptyTrackTitle(info.title);
    const video = getVideo();
    const isPlayingNow = Boolean(video && !video.paused && !video.ended);

    if (isEmptyPlayerMode) {
      const matchesCleared = isRealTrack && (
        (clearedVideoId && info.videoId && info.videoId === clearedVideoId)
        || (clearedTrackKey && info.trackKey === clearedTrackKey)
      );
      if (!isRealTrack || (matchesCleared && !isPlayingNow)) {
        applyEmptyPlayerUI(true);
        return;
      }
      isEmptyPlayerMode = false;
      clearedVideoId = '';
      clearedTrackKey = '';
      applyEmptyPlayerUI(false);
    }

    const prevTrack = currentTrack;
    const prevWasReal = !isEmptyTrackTitle(prevTrack.title);
    const sameAsCurrent = prevWasReal && isRealTrack && isSameTrack(prevTrack, info);

    const changed = force
      || !sameAsCurrent
      || info.trackKey !== currentTrack.trackKey
      || info.canonicalKey !== currentTrack.canonicalKey
      || info.artBaseKey !== currentTrack.artBaseKey
      || Boolean(info.videoId && info.videoId !== currentTrack.videoId)
      || Boolean(info.artist && info.artist !== currentTrack.artist);
    if (!changed) {
      applyEmptyPlayerUI(!isRealTrack);
      if (isRealTrack && currentTrack.trackKey && (isLyricsOpen || (PiP && PiP.isOpen()))) {
        const lState = getLyricsState();
        if (!isLyricsTrackCurrent(lState, currentTrack)) {
          loadLyricsForCurrentTrack(false);
        }
      }
      return;
    }

    const canonicalSwitched = isRealTrack && (!prevWasReal || !sameAsCurrent);
    const titleChanged = Boolean(prevWasReal && isRealTrack && info.title && prevTrack.title && info.title !== prevTrack.title);
    const now = Date.now();

    if (canonicalSwitched && prevWasReal) {
      const stayedLongEnough = currentTrackEnteredAt > 0 && (now - currentTrackEnteredAt >= HISTORY_MIN_STAY_MS);
      if (stayedLongEnough || prevTrack.artUrl || prevTrack.videoId) {
        const toArchive = { ...prevTrack };
        if (!toArchive.videoId) {
          const recoveredVid = findVideoIdInDomQueueByTextKey(toArchive.textKey || makeTextKey(toArchive.title, toArchive.artist));
          if (recoveredVid) {
            toArchive.videoId = recoveredVid;
            toArchive.canonicalKey = makeCanonicalKey(toArchive.title, toArchive.artist, recoveredVid);
          }
        }
        pushToPlayedHistory(toArchive);
      }

      // End-of-track sleep timer triggers on real track transition
      if (getSleepState().mode === 'end-of-track') {
        finishSleepTimer();
      }
      currentTrackEnteredAt = now;
      currentTrack = info;
    } else if (isRealTrack && titleChanged) {
      // videoId switched before DOM title updated: replace stale title/artist/art cleanly
      const mergedVideoId = info.videoId || prevTrack.videoId || '';
      currentTrack = {
        ...info,
        videoId: mergedVideoId,
        canonicalKey: makeCanonicalKey(info.title, info.artist, mergedVideoId)
      };
    } else if (isRealTrack) {
      // Same track finishing load: enrich in place without losing already-known metadata
      const mergedArtist = pickRicherArtist(info.artist, prevTrack.artist);
      const mergedVideoId = info.videoId || prevTrack.videoId || '';
      const mergedArtUrl = info.artUrl || prevTrack.artUrl || '';
      const mergedTextKey = info.textKey || prevTrack.textKey || makeTextKey(info.title, mergedArtist);
      const mergedCanonicalKey = makeCanonicalKey(info.title, mergedArtist, mergedVideoId);
      const mergedTrackKey = `${info.title}__${mergedArtist}`.slice(0, 140);
      currentTrack = {
        ...info,
        artist: mergedArtist,
        videoId: mergedVideoId,
        textKey: mergedTextKey,
        canonicalKey: mergedCanonicalKey,
        trackKey: mergedTrackKey,
        artUrl: mergedArtUrl,
        hiResArtUrl: mergedArtUrl ? resizeArtUrl(mergedArtUrl, 'full') : '',
        pipArtUrl: mergedArtUrl ? resizeArtUrl(mergedArtUrl, 'pip') : '',
        thumbArtUrl: mergedArtUrl ? resizeArtUrl(mergedArtUrl, 'thumb') : '',
        bgArtUrl: mergedArtUrl ? resizeArtUrl(mergedArtUrl, 'bg') : '',
        colorArtUrl: mergedArtUrl ? resizeArtUrl(mergedArtUrl, 'color') : '',
        artBaseKey: getArtBaseKey(mergedArtUrl)
      };

      const existingIdx = playedHistory.findIndex((x) => isSameTrack(x, currentTrack));
      if (existingIdx >= 0) {
        const merged = mergeHistoryEntry(currentTrack, playedHistory[existingIdx]);
        const changedHist = merged.artist !== playedHistory[existingIdx].artist
          || merged.videoId !== playedHistory[existingIdx].videoId
          || merged.artUrl !== playedHistory[existingIdx].artUrl;
        if (changedHist) {
          playedHistory[existingIdx] = merged;
          savePlayedHistory();
        }
      }
    } else {
      currentTrack = info;
    }

    const activeInfo = currentTrack;

    if (!isRealTrack) {
      applyEmptyPlayerUI(true);
      return;
    }
    applyEmptyPlayerUI(false);

    if (refs.momentTrackSubtitle) {
      refs.momentTrackSubtitle.textContent = activeInfo.artist ? `${activeInfo.title} — ${activeInfo.artist}` : activeInfo.title;
    }
    if (refs.fsTitle) refs.fsTitle.textContent = activeInfo.title;
    if (refs.fsArtist) refs.fsArtist.textContent = activeInfo.artist;
    if (canonicalSwitched && isFullscreenOpen && settings.animations && !settings.ecoMode) {
      const swapNodes = [refs.fsTitle, refs.fsArtist].filter(Boolean);
      swapNodes.forEach((n) => n.classList.remove('aura-track-swap'));
      requestAnimationFrame(() => {
        swapNodes.forEach((n) => n.classList.add('aura-track-swap'));
      });
      if (vinylUI && settings.vinylMode) {
        const swapDir = (Date.now() - pendingNavAt < 2600) ? pendingNavDir : 1;
        pendingNavAt = 0;
        vinylUI.beginTrackSwap(swapDir);
      }
    }
    setFullscreenCover(activeInfo);
    if (activeInfo.bgArtUrl || activeInfo.artUrl || activeInfo.videoId) {
      updateBackgroundArt(activeInfo.bgArtUrl || activeInfo.artUrl, activeInfo.artUrl, activeInfo.videoId);
    }

    if (activeInfo.artBaseKey && activeInfo.artBaseKey !== lastArtForColor) {
      lastArtForColor = activeInfo.artBaseKey;
      extractAccentColors(activeInfo.colorArtUrl || activeInfo.artUrl, activeInfo.trackKey, activeInfo.artUrl, activeInfo.videoId);
    } else if (!activeInfo.artBaseKey && (canonicalSwitched || force)) {
      if (activeInfo.videoId) {
        extractAccentColors('', activeInfo.trackKey, '', activeInfo.videoId);
      } else {
        applyFallbackPalette(activeInfo.trackKey);
      }
    }

    const hiResReady = Boolean(activeInfo.hiResArtUrl && Covers && Covers.isUrlReady(activeInfo.hiResArtUrl));
    if (PiP) PiP.syncTrack({ ...currentTrack, hiResReady });

    if (canonicalSwitched || force) {
      scheduleQueuePreload();
    }

    const trackKeyChanged = Boolean(activeInfo.trackKey && activeInfo.trackKey !== (prevTrack.trackKey || ''));
    const needsTrackReset = canonicalSwitched || titleChanged;
    const awaitingTitleAfterVideoSwitch = Boolean(
      canonicalSwitched
      && prevWasReal
      && activeInfo.videoId
      && prevTrack.videoId
      && activeInfo.videoId !== prevTrack.videoId
      && activeInfo.trackKey === prevTrack.trackKey
    );

    if (needsTrackReset) {
      playerTimeOffset = 0;
      readPlayerClock(true);
      if (prevWasReal && prevTrack.trackKey) {
        markTrackSwitchGuard(getVideo(), activeInfo.videoId);
      }
      exitManualLyricsScroll(false);
      const spring = getLyricsSpring();
      if (spring) spring.reset();
      if (refs.fsLyricsScroll) refs.fsLyricsScroll.scrollTop = 0;
      resumedForTrackKey = '';
      lastPositionSaveAt = 0;
      resetABLoop(true);
      renderBookmarksAndPins();
      syncBarTabs();
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
      if (discoverUI) discoverUI.onTrackChanged(currentTrack);

      const lyricsVisible = Boolean(isLyricsOpen || (PiP && PiP.isOpen()));
      if (awaitingTitleAfterVideoSwitch) {
        // videoId already switched, but player bar title/artist still show the previous track
        if (lyricsUI) {
          lyricsUI.resetState(activeInfo.trackKey, activeInfo.canonicalKey, {
            loading: lyricsVisible,
            render: lyricsVisible
          });
        }
        setTimeout(scheduleFastTrackSync, 140);
      } else if (lyricsVisible) {
        loadLyricsForCurrentTrack(false);
      } else if (lyricsUI) {
        lyricsUI.resetState(activeInfo.trackKey, activeInfo.canonicalKey);
      }
    } else {
      if (isLyricsOpen || (PiP && PiP.isOpen())) {
        const lState = getLyricsState();
        if (activeInfo.trackKey && !isLyricsTrackCurrent(lState, activeInfo)) {
          loadLyricsForCurrentTrack(false);
        }
      } else if (lyricsUI && trackKeyChanged) {
        lyricsUI.resetState(activeInfo.trackKey, activeInfo.canonicalKey);
      }
      if (getActiveEdgeDrawer()) refreshEdgeQueues();
      else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
    }
  }

  function updatePlaybackUI() {
    const video = getVideo();
    attachVideoListeners(video);

    const playing = Boolean(video && !video.paused && !video.ended);
    if (isEmptyPlayerMode && playing) {
      exitEmptyPlayerMode(true);
    }
    const emptyNow = isEmptyPlayerActive() && !playing;
    const calCurr = emptyNow ? 0 : getTrackPlaybackTime(video, false);
    const curr = emptyNow ? 0 : (Number.isFinite(calCurr) ? calCurr : 0);
    const dur = emptyNow ? 0 : getTrackDuration(video);
    const pct = dur > 0 ? Math.min(100, (curr / dur) * 100) : 0;
    const rate = video ? (video.playbackRate || 1) : 1;

    for (const sc of scrubbers) sc.setProgress(pct);

    if (refs.momentTimeText) refs.momentTimeText.textContent = `${formatTime(curr)} / ${formatTime(dur)}`;
    if (refs.momentPctPill) refs.momentPctPill.textContent = `${Math.round(pct)}%`;

    if (refs.segButtons) {
      let activeIdx = 0;
      for (let i = 0; i < refs.segButtons.length; i += 1) {
        const entry = refs.segButtons[i];
        entry.sub.textContent = dur > 0 ? formatTime(dur * entry.seg.pct) : '0:00';
        if (dur > 0 && curr / dur >= entry.seg.pct - 0.01) activeIdx = i;
      }
      refs.segButtons.forEach((entry, i) => {
        entry.btn.classList.toggle('active', dur > 0 && i === activeIdx);
      });
    }

    if (refs.speedButtons) {
      refs.speedButtons.forEach((btn) => {
        btn.classList.toggle('active', Math.abs(Number(btn.dataset.speed) - rate) < 0.01);
      });
    }

    if (refs.fullscreen) refs.fullscreen.classList.toggle('playing', playing);
    if (vinylUI) vinylUI.syncState();
    if (refs.fsCurrTime) refs.fsCurrTime.textContent = formatTime(curr);
    if (refs.fsDurTime) refs.fsDurTime.textContent = formatTime(dur);

    if (refs.fsPlayBtn) {
      const wantState = playing ? 'pause' : 'play';
      if (refs.fsPlayBtn.dataset.state !== wantState) {
        refs.fsPlayBtn.dataset.state = wantState;
        clearChildren(refs.fsPlayBtn);
        refs.fsPlayBtn.appendChild(playing ? ICONS.pause(24) : ICONS.play(26));
      }
    }

    if (refs.fsMuteBtn) {
      const vState = readPlayerVolume(false);
      const isMuted = vState.muted || vState.volume === 0;
      const wantMute = isMuted ? 'muted' : 'unmuted';
      if (refs.fsMuteBtn.dataset.state !== wantMute) {
        refs.fsMuteBtn.dataset.state = wantMute;
        clearChildren(refs.fsMuteBtn);
        refs.fsMuteBtn.appendChild(isMuted ? ICONS.mute(16) : ICONS.volume(16));
      }
      if (refs.fsVolSlider && !isDraggingVolSlider && !getSleepState().fading) {
        const displayVal = String(isMuted ? 0 : vState.volume);
        if (refs.fsVolSlider.value !== displayVal) {
          refs.fsVolSlider.value = displayVal;
        }
      }
    }

    const likeStatus = getLikeStatus();
    if (refs.fsLikeBtn) {
      refs.fsLikeBtn.classList.toggle('active', likeStatus === 'LIKE');
      refs.fsDislikeBtn.classList.toggle('active', likeStatus === 'DISLIKE');
    }

    if (refs.fsShuffleBtn && !shufflePulseTimer) {
      refs.fsShuffleBtn.classList.toggle('active', getShuffleActive());
    }

    if (refs.fsRepeatBtn) {
      const repeatMode = getRepeatMode();
      refs.fsRepeatBtn.classList.toggle('active', repeatMode && repeatMode !== 'NONE');
      refs.fsRepeatBtn.classList.toggle('repeat-one', repeatMode === 'ONE');
    }

    if (refs.fsNativeBtn) {
      const isNat = Boolean(document.fullscreenElement);
      const want = isNat ? 'shrink' : 'expand';
      if (refs.fsNativeBtn.dataset.state !== want) {
        refs.fsNativeBtn.dataset.state = want;
        clearChildren(refs.fsNativeBtn);
        refs.fsNativeBtn.appendChild(isNat ? ICONS.shrink(16) : ICONS.expand(16));
      }
    }

    if (PiP && PiP.isOpen()) {
      PiP.syncPlayback({
        playing,
        currentTime: curr,
        duration: dur,
        liked: likeStatus === 'LIKE'
      });
    }

    updateActiveLyricLine(false);
    checkLongTrackResume(video);
    maybeSaveLongTrackPosition(video);
  }

  /* ---------- Event-Driven Video Listeners + 60fps RAF ---------- */

  function onVideoEvent(e) {
    if (e.type === 'ended' && playbackTools) {
      playbackTools.onVideoEnded();
    }
    if (e.type === 'volumechange' && !getSleepState().fading) {
      readPlayerVolume(true);
    }
    if (e.type === 'seeked') {
      readPlayerClock(true);
      clearTrackSwitchGuard();
    }
    if (e.type === 'loadedmetadata' || e.type === 'playing' || e.type === 'loadstart' || e.type === 'emptied') {
      readPlayerClock(true);
    }
    if ((e.type === 'emptied' || e.type === 'loadstart') && e.target) {
      const t = getTrackPlaybackTime(e.target, false);
      if (Number.isFinite(t) && t <= 3) {
        clearTrackSwitchGuard();
      }
    }
    const guard = lyricsUI ? lyricsUI.getTrackSwitchGuard() : { active: false };
    const lState = getLyricsState();
    let hadGuardOnMeta = false;
    if (e.type === 'loadedmetadata' && guard.active && e.target) {
      const t = getTrackPlaybackTime(e.target, true);
      if (Number.isFinite(t) && (t <= 3 || (guard.prevTime > 3 && t < guard.prevTime - 1.5))) {
        clearTrackSwitchGuard();
        lState.needsInitialSnap = true;
        hadGuardOnMeta = true;
      }
    }
    if (e.type === 'loadstart' || e.type === 'loadedmetadata' || e.type === 'playing' || e.type === 'emptied') {
      scheduleFastTrackSync();
      if (e.type === 'loadstart') setTimeout(scheduleFastTrackSync, 100);
    }
    tickABLoop();
    updatePlaybackUI();
    if (hadGuardOnMeta && isFullscreenOpen && isLyricsOpen && lState.synced.length > 0) {
      updateActiveLyricLine(true, true);
    }
    syncRafLoop();
    if (Visualizer) Visualizer.sync();
    if (vinylUI) vinylUI.syncState();
    if (e.type === 'loadedmetadata') {
      renderBookmarksAndPins();
    }
    if (e.type === 'pause') exitZenMode();
    if (e.type === 'play') resetZenIdle();
  }

  const VIDEO_EVENTS = ['play', 'pause', 'ended', 'timeupdate', 'seeking', 'seeked', 'ratechange', 'volumechange', 'loadedmetadata', 'loadstart', 'emptied', 'playing'];

  function attachVideoListeners(video) {
    if (video === boundVideo) return;
    if (boundVideo) {
      for (const evt of VIDEO_EVENTS) boundVideo.removeEventListener(evt, onVideoEvent);
    }
    boundVideo = video;
    if (boundVideo) {
      for (const evt of VIDEO_EVENTS) boundVideo.addEventListener(evt, onVideoEvent);
    }
  }

  function updatePlaybackFast() {
    const video = (boundVideo && boundVideo.isConnected) ? boundVideo : getVideo();
    if (!video) return;

    const calCurr = getTrackPlaybackTime(video, false);
    const curr = Number.isFinite(calCurr) ? calCurr : 0;
    const dur = getTrackDuration(video);
    const pct = dur > 0 ? Math.min(100, (curr / dur) * 100) : 0;

    for (const sc of scrubbers) sc.setProgress(pct);

    const currStr = formatTime(curr);
    const durStr = formatTime(dur);
    const momentTimeStr = `${currStr} / ${durStr}`;
    if (refs.momentTimeText && momentTimeStr !== fastTextCache.momentTime) {
      fastTextCache.momentTime = momentTimeStr;
      refs.momentTimeText.textContent = momentTimeStr;
    }
    const momentPctStr = `${Math.round(pct)}%`;
    if (refs.momentPctPill && momentPctStr !== fastTextCache.momentPct) {
      fastTextCache.momentPct = momentPctStr;
      refs.momentPctPill.textContent = momentPctStr;
    }
    if (refs.fsCurrTime && currStr !== fastTextCache.fsCurr) {
      fastTextCache.fsCurr = currStr;
      refs.fsCurrTime.textContent = currStr;
    }
    if (refs.fsDurTime && durStr !== fastTextCache.fsDur) {
      fastTextCache.fsDur = durStr;
      refs.fsDurTime.textContent = durStr;
    }

    tickABLoop();
    if (Lyrics && getLyricsState().synced.length > 0) {
      const offset = Lyrics.getOffset(currentTrack.trackKey);
      const effectiveCurr = getEffectiveLyricsTime(video);
      const effectiveLyricTime = effectiveCurr - offset;
      updateActiveLyricLine(false, false);
      updateInterludeDots(effectiveCurr, offset);
      if (settings.lyricsWordFill && isFullscreenOpen && isLyricsOpen) {
        applyWordFillValues(effectiveLyricTime);
      }
      if (PiP && PiP.isOpen() && PiP.syncLyricsTime) {
        PiP.syncLyricsTime(effectiveLyricTime);
      }
    }

    if (PiP && PiP.isOpen()) {
      PiP.syncPlayback({
        playing: !video.paused && !video.ended,
        currentTime: curr,
        duration: dur
      });
    }
  }

  function rafStep(ts) {
    rafId = null;
    const video = (boundVideo && boundVideo.isConnected) ? boundVideo : getVideo();
    const playing = Boolean(video && !video.paused && !video.ended);
    const pipOpen = Boolean(PiP && PiP.isOpen());
    const popoverOpen = Boolean(refs.momentPopover && refs.momentPopover.classList.contains('open'));
    const surfaceVisible = (isFullscreenOpen || popoverOpen || pipOpen) && (!document.hidden || pipOpen);

    if (!playing || !surfaceVisible) return;

    const now = ts || performance.now();
    if (now - lastFastTickAt >= FAST_TICK_INTERVAL_MS) {
      lastFastTickAt = now;
      updatePlaybackFast();
    }
    rafId = requestAnimationFrame(rafStep);
  }

  function syncRafLoop() {
    const video = getVideo();
    const playing = Boolean(video && !video.paused && !video.ended);
    const pipOpen = Boolean(PiP && PiP.isOpen());
    const popoverOpen = Boolean(refs.momentPopover && refs.momentPopover.classList.contains('open'));
    const shouldRun = playing && (isFullscreenOpen || popoverOpen || pipOpen) && (!document.hidden || pipOpen);

    if (shouldRun && rafId === null) {
      lastFastTickAt = 0;
      rafId = requestAnimationFrame(rafStep);
    } else if (!shouldRun && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  /* ---------- Global Event Listeners ---------- */

  function shouldBlockNativePlayerBarToggle(rawTarget) {
    const target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
    if (!target || typeof target.closest !== 'function') return false;
    const bar = target.closest('ytmusic-player-bar');
    if (!bar) return false;

    // Always block clicks/taps on the track title itself
    if (target.closest('.title')) return true;

    // Preserve all native interactive controls, artist/album links, sliders, cover art, and Aura pills
    if (target.closest(
      'a, button, input, select, textarea, ' +
      'tp-yt-paper-icon-button, tp-yt-paper-slider, yt-button-shape, yt-icon-button, ' +
      'ytmusic-like-button-renderer, ytmusic-menu-renderer, ytmusic-toggle-button-renderer, ' +
      '#progress-bar, #volume-slider, #expand-volume-slider, ' +
      '.left-controls-buttons, .right-controls-buttons, .middle-controls-buttons, ' +
      '.toggle-player-page-button, .thumbnail-image-wrapper, img.image, ' +
      '#aura-bar-controls, #aura-bar-tabs, #aura-native-bar-overlay'
    )) {
      return false;
    }

    // Block non-interactive areas of the bar (.content-info-wrapper, .subtitle, .middle-controls, empty space)
    return true;
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const rawTarget = e.target;
      const target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
      if (target && target.closest && target.closest('#aura-fullscreen')) return;

      if (target && target.closest && target.closest('.aura-bar-btn-fs')) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        openFullscreen();
        return;
      }

      const hit = target && target.closest && target.closest(
        'ytmusic-player-bar .thumbnail-image-wrapper, ytmusic-player-bar img.image, ytmusic-player #song-image, #song-image img'
      );
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        openFullscreen();
        return;
      }

      if (e.isTrusted && settings.playerFirstMode && target && target.closest && target.closest('ytmusic-player-bar .toggle-player-page-button')) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        openFullscreen();
        return;
      }

      if (target && target.closest && target.closest('ytmusic-player-bar .content-info-wrapper') && !target.closest('a')) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        openFullscreen();
        return;
      }

      if (
        refs.momentPopover.classList.contains('open') &&
        !e.target.closest('#aura-moment-popover') &&
        !e.target.closest('#aura-bar-controls') &&
        !e.target.closest('.aura-fs-pill-btn') &&
        !e.target.closest('.aura-live-badge')
      ) {
        toggleMomentPopover(false);
      }
      if (
        refs.settingsDrawer.classList.contains('open') &&
        !e.target.closest('#aura-settings-drawer') &&
        !e.target.closest('#aura-bar-controls') &&
        !e.target.closest('.aura-fs-top-actions')
      ) {
        toggleSettingsDrawer(false);
      }
      if (
        isSidePanelOpen() &&
        !e.target.closest('#side-panel') &&
        !e.target.closest('div.side-panel') &&
        !e.target.closest('#aura-bar-tabs') &&
        !e.target.closest('ytmusic-player-bar') &&
        !e.target.closest('ytmusic-popup-container') &&
        !e.target.closest('tp-yt-iron-dropdown') &&
        !e.target.closest('tp-yt-paper-dialog')
      ) {
        setSidePanelOpen(false);
      }

      if (shouldBlockNativePlayerBarToggle(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }
    }, true);

    for (const evtName of ['tap', 'dblclick']) {
      document.addEventListener(evtName, (e) => {
        if (shouldBlockNativePlayerBarToggle(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      }, true);
    }

    document.addEventListener(VOLUME_SYNCED_EVENT, () => {
      if (!auraApplyingVolume && playbackTools && getSleepState().fading) {
        playbackTools.onManualVolume();
      }
      readPlayerVolume(true);
      updatePlaybackUI();
    });
    document.addEventListener('fullscreenchange', () => updatePlaybackUI());
    document.addEventListener('visibilitychange', () => {
      syncRafLoop();
      if (Visualizer) Visualizer.sync();
    });
    window.addEventListener('yt-navigate-finish', () => {
      ensureBarControls();
      ensureBarTabs();
      ensureNativeBarOverlay();
      attachPlayerBarObserver();
      scheduleFastTrackSync();
      setTimeout(() => {
        ensureBarControls();
        syncTrackInfo(false);
        if (getActiveEdgeDrawer()) refreshEdgeQueues();
        else if (isFullscreenOpen && settings.previousTrackCovers) refreshPrevCovers();
      }, 350);
    });
    window.addEventListener('resize', () => {
      if (!isSidePanelOpen() || sidePanelResizeRaf !== null) return;
      sidePanelResizeRaf = requestAnimationFrame(() => {
        sidePanelResizeRaf = null;
        if (isSidePanelOpen()) positionSidePanel();
      });
    }, { passive: true });

    // Keyboard shortcuts when Fullscreen is open
    document.addEventListener('keydown', (e) => {
      const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || (document.activeElement && document.activeElement.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
        if (isFullscreenOpen) {
          e.preventDefault();
          openSearchBar(true);
          return;
        }
      }

      if (e.key === 'Escape') {
        if (lyricsUI && lyricsUI.isManualSearchOpen && lyricsUI.isManualSearchOpen()) {
          lyricsUI.closeManualSearch();
          return;
        }
        if (isHomeDrawerOpen()) {
          closeHomeDrawer();
          return;
        }
        if (isSearchBarOpen()) {
          closeSearchBar();
          return;
        }
        if (isDiscoverBarOpen()) {
          closeDiscoverBar();
          return;
        }
        if (refs.momentPopover.classList.contains('open')) {
          toggleMomentPopover(false);
          return;
        }
        if (refs.settingsDrawer.classList.contains('open')) {
          toggleSettingsDrawer(false);
          return;
        }
        if (isSidePanelOpen()) {
          setSidePanelOpen(false);
          return;
        }
        if (isFullscreenOpen && !settings.playerFirstMode) closeFullscreen();
        return;
      }

      if (!isFullscreenOpen || inInput) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      resetZenIdle();
      if (e.key === '/') {
        e.preventDefault();
        openSearchBar(true);
      } else if (e.code === 'Space') {
        if (e.repeat) return;
        e.preventDefault();
        clickNative(['ytmusic-player-bar #play-pause-button']);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const vState = readPlayerVolume(true);
        const delta = e.code === 'ArrowUp' ? 5 : -5;
        let nextVol;
        if (delta > 0) {
          const base = vState.muted && vState.volume === 0 ? 0 : vState.volume;
          nextVol = Math.min(100, base + delta);
        } else {
          const base = vState.muted ? 0 : vState.volume;
          nextVol = Math.max(0, base + delta);
        }
        setPlayerVolume(nextVol, { unmute: delta > 0, manual: true });
      } else if (e.code === 'KeyL') {
        if (e.repeat) return;
        e.preventDefault();
        toggleLyricsPanel();
      } else if (e.code === 'KeyM') {
        if (e.repeat) return;
        e.preventDefault();
        toggleMomentPopover();
      } else if (e.code === 'KeyF') {
        if (e.repeat) return;
        e.preventDefault();
        toggleNativeFullscreen();
      } else if (e.code === 'KeyT') {
        if (e.repeat) return;
        e.preventDefault();
        const nextTr = !settings.lyricsTranslate;
        saveSettings({ lyricsTranslate: nextTr });
        showToast(nextTr ? t('fs.translateOnToast') : t('fs.translateOffToast'));
      } else if (e.code === 'KeyB') {
        if (e.repeat) return;
        e.preventDefault();
        const entry = addBookmarkAtCurrent('');
        if (entry) showToast(t('moment.bmSavedToast', { time: formatTime(entry.time) }));
      }
    });
  }

  /* ---------- PiP Wiring ---------- */

  function initPiP() {
    if (!PiP) return;
    PiP.init({
      onPlayPause: () => clickNative(['ytmusic-player-bar #play-pause-button']),
      onPrev: () => {
        markNavDirection(-1);
        clickNative(['ytmusic-player-bar .previous-button']);
        setTimeout(scheduleFastTrackSync, 60);
      },
      onNext: () => {
        markNavDirection(1);
        clickNative(['ytmusic-player-bar .next-button']);
        setTimeout(scheduleFastTrackSync, 60);
      },
      onLike: () => clickNative([
        'ytmusic-player-bar ytmusic-like-button-renderer #button-shape-like button',
        'ytmusic-player-bar tp-yt-paper-icon-button.like'
      ]),
      onSeek: (sec) => seekTo(sec),
      onFocusMain: () => {
        try { window.focus(); } catch (_err) { /* ignore */ }
      },
      onToast: (msg) => showToast(msg),
      onStateChange: (open) => {
        if (refs.barPipBtn) refs.barPipBtn.classList.toggle('active', open);
        if (refs.fsPipBtn) refs.fsPipBtn.classList.toggle('active', open);
        if (open) {
          syncPiPAppearance();
          const hiResReady = Boolean(currentTrack.hiResArtUrl && Covers && Covers.isUrlReady(currentTrack.hiResArtUrl));
          PiP.syncTrack({ ...currentTrack, hiResReady });
          scheduleQueuePreload();
          renderBookmarksAndPins();
          const lState = getLyricsState();
          if (lState.trackKey !== currentTrack.trackKey || lState.source === 'none') {
            loadLyricsForCurrentTrack(false);
          } else {
            PiP.syncLyrics(lyricsUI.getPiPLinesPayload ? lyricsUI.getPiPLinesPayload() : {
              lines: lState.synced,
              activeIndex: lState.activeIndex,
              hasSynced: lState.synced.length > 0
            });
          }
          updatePlaybackUI();
        }
        syncRafLoop();
        if (Visualizer) Visualizer.sync();
      }
    });
  }

  /* ---------- Initialization ---------- */

  function init() {
    if (!document.body) {
      setTimeout(init, 100);
      return;
    }

    if (PlaybackTools) {
      playbackTools = PlaybackTools.create({
        getVideo,
        getPlayerVolume: () => readPlayerVolume(true),
        restorePlayerVolume,
        showToast,
        formatTime,
        sleepFadeSec: SLEEP_FADE_SEC,
        onABChange: () => {
          updateABUI();
          renderBookmarksAndPins();
        },
        onSleepChange: () => updateSleepUI()
      });
    }

    if (QueuesMod) {
      queuesUI = QueuesMod.create({
        refs,
        getSettings: () => settings,
        syncPageBridge,
        makeTextKey,
        makeCanonicalKey,
        sanitizeArtUrl,
        getCurrentTrack: () => currentTrack,
        getPlayedHistory: () => playedHistory,
        isSameTrack,
        pickRicherArtist,
        scheduleFastTrackSync,
        playTrackViaBridge,
        onSelectPrevTrack: () => markNavDirection(-1),
        showToast,
        isFullscreenOpen: () => isFullscreenOpen,
        isEmptyPlayerActive,
        exitEmptyPlayer: (resync) => exitEmptyPlayerMode(resync),
        resetZenIdle,
        closeDiscoverBar: () => {
          closeDiscoverBar();
          closeSearchBar();
          closeHomeDrawer();
        }
      });
    }

    if (DiscoverMod) {
      discoverUI = DiscoverMod.create({
        refs,
        getCurrentTrack: () => currentTrack,
        isEmptyPlayer: isEmptyPlayerActive,
        exitEmptyPlayer: () => exitEmptyPlayerMode(false),
        playTrackViaBridge,
        refreshEdgeQueues,
        showToast,
        isFullscreenOpen: () => isFullscreenOpen,
        resetZenIdle,
        attachGlassGlint,
        closeOtherEdgeDrawers: () => queuesUI && queuesUI.closeAllEdgeDrawers()
      });
    }

    if (PopoversMod) {
      popoversUI = PopoversMod.create({
        refs,
        scrubbers,
        getVideo,
        getCurrentTrack: () => currentTrack,
        getBookmarksMap: () => bookmarksMap,
        deleteBookmark,
        getSettings: () => settings,
        getDefaultSettings: () => DEFAULT_SETTINGS,
        saveSettings,
        replaceSettings,
        getABState,
        getSleepState,
        setABPoint,
        toggleABEnabled,
        resetABLoop,
        startSleepTimerMinutes,
        startSleepEndOfTrack,
        cancelSleepTimer,
        addBookmarkAtCurrent,
        seekTo,
        seekBy,
        updatePlaybackUI,
        toggleMomentPopover,
        toggleSettingsDrawer,
        createScrubber,
        attachGlassGlint,
        showToast
      });
    }

    if (LyricsUIMod) {
      lyricsUI = LyricsUIMod.create({
        refs,
        getSettings: () => settings,
        getCurrentTrack: () => currentTrack,
        getVideo,
        getActiveVideo: () => ((boundVideo && boundVideo.isConnected) ? boundVideo : getVideo()),
        readPlayerClock,
        getTrackPlaybackTime,
        getTrackDuration,
        isFullscreenOpen: () => isFullscreenOpen,
        isLyricsOpen: () => isLyricsOpen,
        isSidePanelOpen,
        seekTo,
        showToast
      });
    }

    if (SidePanelMod) {
      sidePanelUI = SidePanelMod.create({
        refs,
        getSettings: () => settings,
        getCurrentTrack: () => currentTrack,
        isFullscreenOpen: () => isFullscreenOpen,
        isLyricsOpen: () => isLyricsOpen,
        attachGlassGlint,
        toggleMomentPopover,
        toggleSettingsDrawer,
        clickNative,
        openFullscreen,
        closeFullscreen,
        toggleLyricsPanel
      });
    }

    if (Lyrics) Lyrics.loadCache();
    loadSettings();
    buildToastContainer();
    buildAmbientBackground();
    buildMomentPopover();
    buildSettingsDrawer();
    buildFullscreenOverlay();
    ensureBarControls();
    ensureBarTabs();
    ensureNativeBarOverlay();
    loadLocalData();
    loadPlayedHistory();
    refreshPrevCovers();
    initPiP();

    if (Visualizer) {
      Visualizer.init({
        getVideo,
        isPipOpen: () => Boolean(PiP && PiP.isOpen()),
        getTargets: () => {
          if (isFullscreenOpen) {
            return [refs.fsBgWrap, refs.fsCoverWrap];
          }
          return [refs.ambientBg];
        },
        onFrame: (beat, mid) => {
          if (vinylUI) vinylUI.setAudioLevel(beat, mid);
          if (PiP && PiP.isOpen() && PiP.syncAudioLevel) {
            PiP.syncAudioLevel(beat, mid);
          }
        }
      });
      Visualizer.configure({
        enabled: Boolean(settings.audioReactive),
        dynamicBg: Boolean(settings.dynamicBg),
        animations: Boolean(settings.animations),
        ecoMode: Boolean(settings.ecoMode)
      });
    }

    bindEvents();

    syncTrackInfo(true);
    updatePlaybackUI();
    syncRafLoop();
    attachPlayerBarObserver();

    if (settings.playerFirstMode) {
      openFullscreen();
    }

    if (window.__AuraPreloader && typeof window.__AuraPreloader.dismiss === 'function') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.__AuraPreloader.dismiss();
        });
      });
    }

    let barTimer = null;
    const AURA_ROOT_SEL = '#aura-preloader, #aura-fullscreen, #aura-moment-popover, #aura-settings-drawer, #aura-toast-container, #aura-ambient-bg, #aura-bar-controls, #aura-bar-tabs';
    const observer = new MutationObserver((mutations) => {
      if (barTimer) return;
      if (document.hidden && !(PiP && PiP.isOpen())) return;
      let hasExternalMutation = false;
      for (let i = 0; i < mutations.length; i += 1) {
        const t = mutations[i].target;
        const node = t && t.nodeType === 1 ? t : (t && t.parentElement);
        if (!node || !node.closest || !node.closest(AURA_ROOT_SEL)) {
          hasExternalMutation = true;
          break;
        }
      }
      if (!hasExternalMutation) return;
      barTimer = setTimeout(() => {
        barTimer = null;
        ensureBarControls();
        ensureBarTabs();
        ensureNativeBarOverlay();
        attachPlayerBarObserver();
        syncTrackInfo(false);
      }, 750);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // Relaxed safety interval (event listeners + RAF drive smooth 60fps updates)
    setInterval(() => {
      if (document.hidden && !(PiP && PiP.isOpen()) && !getSleepState().mode) return;
      syncTrackInfo(false);
      updatePlaybackUI();
      syncRafLoop();
    }, 1500);
  }

  init();
})();
