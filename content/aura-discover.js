(() => {
  'use strict';

  if (window.__AuraDiscover) return;

  const I18n = window.__AuraI18n || null;
  const Utils = window.__AuraUtils;
  const ICONS = window.__AuraIcons || {};
  if (!Utils) return;
  const { el, clearChildren } = Utils;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const BRIDGE_REQ_SOURCE = 'aura-content';
  const BRIDGE_RES_SOURCE = 'aura-bridge';
  const CLOSE_DELAY_MS = 260;
  const LOAD_MORE_THRESHOLD_PX = 380;
  const MAX_CACHE_ENTRIES = 15;
  const MAX_RELATED_ITEMS = 160;
  const SEARCH_DEBOUNCE_MS = 320;

  function create(ctx) {
    let reqCounter = 0;
    const pendingReqs = new Map();

    // Top-left Discover bar state
    let isOpenState = false;
    let closeTimer = null;
    let mode = 'related'; // 'related' | 'albums' | 'album-detail'
    let activeVideoId = '';

    let relatedItems = [];
    let relatedContinuation = '';
    let relatedHasMore = true;
    let relatedLoading = false;
    let relatedLoadingMore = false;
    let relatedSeedCursor = 0;
    let relatedEmptyAttempts = 0;

    // User library albums state
    let userAlbums = [];
    let userAlbumsLoaded = false;
    let userAlbumsLoading = false;
    let selectedAlbum = null; // { browseId, playlistId, title, subtitle, art }
    let albumItems = [];
    let albumTitle = '';
    let albumPlaylistId = '';
    let albumLoading = false;

    const initCache = new Map(); // videoId -> { items, continuation, hasMore }
    const albumCache = new Map(); // browseId -> { albumTitle, playlistId, items }
    const searchCache = new Map(); // query -> items
    const ratedCache = new Map(); // videoId -> 'LIKE' | 'DISLIKE' | 'INDIFFERENT'

    let barEl = null;
    let relatedTabBtn = null;
    let relatedTabLabel = null;
    let albumTabBtn = null;
    let albumTabLabel = null;
    let radioActionBtn = null;
    let radioActionLabel = null;
    let stripWrapEl = null;
    let stripEl = null;

    // Mid-left Search bar state
    let isSearchOpenState = false;
    let searchCloseTimer = null;
    let searchDebounceTimer = null;
    let searchReqSeq = 0;
    let searchQuery = '';
    let searchItems = [];
    let searchLoading = false;
    let searchBarEl = null;
    let searchInputEl = null;
    let searchClearBtn = null;
    let searchCloseBtnEl = null;
    let searchHeadingEl = null;
    let searchStripWrapEl = null;
    let searchStripEl = null;

    // Top-right Home Feed drawer state
    let isHomeOpenState = false;
    let homeCloseTimer = null;
    let homeLoaded = false;
    let homeLoading = false;
    let homeLoadingMore = false;
    let homeReqSeq = 0;
    let homeActiveParams = '';
    let homeChips = [];
    let homeShelves = [];
    let homeContinuation = '';
    const homeCache = new Map();
    let homeDrawerEl = null;
    let homeRefreshBtnEl = null;
    let homeCloseBtnEl = null;
    let homeHeadingEl = null;
    let homeSubheadingEl = null;
    let homeChipsEl = null;
    let homeBodyEl = null;

    // Bridge RPC listener
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || msg.source !== BRIDGE_RES_SOURCE || !msg.reqId) return;
      const entry = pendingReqs.get(msg.reqId);
      if (!entry) return;
      pendingReqs.delete(msg.reqId);
      clearTimeout(entry.timer);
      if (msg.ok) entry.resolve(msg.data);
      else entry.reject(new Error(msg.error || 'Bridge request failed'));
    });

    function callBridge(type, payload = {}, timeoutMs = 12000) {
      return new Promise((resolve, reject) => {
        reqCounter += 1;
        const reqId = `aura_disc_${Date.now()}_${reqCounter}`;
        const timer = setTimeout(() => {
          pendingReqs.delete(reqId);
          reject(new Error('Bridge request timeout'));
        }, timeoutMs);
        pendingReqs.set(reqId, { resolve, reject, timer });
        window.postMessage({
          source: BRIDGE_REQ_SOURCE,
          reqId,
          type,
          payload
        }, window.location.origin);
      });
    }

    function setCacheEntry(map, key, val) {
      if (!key) return;
      if (map.has(key)) map.delete(key);
      map.set(key, val);
      while (map.size > MAX_CACHE_ENTRIES) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
      }
    }

    function getCurrentVideoId() {
      if (ctx.isEmptyPlayer && ctx.isEmptyPlayer()) return '';
      const track = ctx.getCurrentTrack ? ctx.getCurrentTrack() : null;
      return (track && track.videoId) ? String(track.videoId).trim() : '';
    }

    function attachHorizontalScroll(targetStrip, onScrollCb) {
      targetStrip.addEventListener('wheel', (e) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (delta !== 0) {
          e.preventDefault();
          e.stopPropagation();
          targetStrip.scrollLeft += delta * 1.15;
          if (onScrollCb) onScrollCb();
        }
      }, { passive: false });

      targetStrip.addEventListener('scroll', () => {
        if (onScrollCb) onScrollCb();
      }, { passive: true });

      let isPointerDown = false;
      let startX = 0;
      let startScrollLeft = 0;
      targetStrip.__auraDragged = false;

      targetStrip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('button, input')) return;
        isPointerDown = true;
        targetStrip.__auraDragged = false;
        startX = e.clientX;
        startScrollLeft = targetStrip.scrollLeft;
      });

      targetStrip.addEventListener('pointermove', (e) => {
        if (!isPointerDown) return;
        const dx = e.clientX - startX;
        if (Math.abs(dx) > 6) {
          targetStrip.__auraDragged = true;
          targetStrip.classList.add('is-dragging');
          targetStrip.scrollLeft = startScrollLeft - dx;
          if (onScrollCb) onScrollCb();
        }
      });

      const endDrag = () => {
        if (!isPointerDown) return;
        isPointerDown = false;
        targetStrip.classList.remove('is-dragging');
        setTimeout(() => {
          if (targetStrip) targetStrip.__auraDragged = false;
        }, 40);
      };
      targetStrip.addEventListener('pointerup', endDrag);
      targetStrip.addEventListener('pointercancel', endDrag);
      targetStrip.addEventListener('pointerleave', endDrag);
    }

    function updateFadeMasks() {
      if (!stripEl || !stripWrapEl) return;
      const sl = stripEl.scrollLeft;
      const maxScroll = stripEl.scrollWidth - stripEl.clientWidth;
      stripWrapEl.classList.toggle('has-left-fade', sl > 10);
      const keepRightFade = (mode === 'related' && relatedHasMore && relatedItems.length > 0) || (maxScroll - sl > 8);
      stripWrapEl.classList.toggle('has-right-fade', keepRightFade);
    }

    function updateSearchFadeMasks() {
      if (!searchStripEl || !searchStripWrapEl) return;
      const sl = searchStripEl.scrollLeft;
      const maxScroll = searchStripEl.scrollWidth - searchStripEl.clientWidth;
      searchStripWrapEl.classList.toggle('has-left-fade', sl > 10);
      searchStripWrapEl.classList.toggle('has-right-fade', maxScroll - sl > 8);
    }

    function updateHeaderButtons() {
      if (!relatedTabBtn || !albumTabBtn) return;
      relatedTabBtn.classList.toggle('active', mode === 'related');
      albumTabBtn.style.display = '';
      albumTabBtn.classList.toggle('active', mode === 'albums' || mode === 'album-detail');
      if (albumTabLabel) {
        albumTabLabel.textContent = mode === 'album-detail' ? t('discover.albumsBack') : t('discover.albums');
      }
      if (mode === 'album-detail' && selectedAlbum) {
        albumTabBtn.title = t('discover.albumsBackTooltip', { title: selectedAlbum.title });
      } else {
        albumTabBtn.title = t('discover.albumsTooltip');
      }
    }

    function createSkeletonCards(count = 7) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < count; i += 1) {
        frag.appendChild(el('div', { className: 'aura-discover-card is-skeleton' },
          el('div', { className: 'aura-discover-card-art' }),
          el('div', { className: 'aura-discover-card-title' })
        ));
      }
      return frag;
    }

    function applyCardRating(item, status, likeBtn, dislikeBtn) {
      ratedCache.set(item.videoId, status);
      item.likeStatus = status;
      if (likeBtn) likeBtn.classList.toggle('active', status === 'LIKE');
      if (dislikeBtn) dislikeBtn.classList.toggle('active', status === 'DISLIKE');
    }

    function createTrackCard(item, ownerStrip = stripEl, playlistContextId = '') {
      const currentVid = getCurrentVideoId();
      const isCurrent = Boolean(currentVid && item.videoId === currentVid);
      const effectiveLike = ratedCache.has(item.videoId)
        ? ratedCache.get(item.videoId)
        : (item.likeStatus || 'INDIFFERENT');

      const img = el('img', {
        className: 'aura-discover-card-img',
        alt: '',
        loading: 'lazy',
        decoding: 'async',
        referrerPolicy: 'no-referrer'
      });
      if (item.art) {
        img.src = item.art;
      }
      img.addEventListener('error', () => {
        if (item.videoId && !img.dataset.fallbackTried) {
          img.dataset.fallbackTried = '1';
          img.src = `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
        } else {
          img.style.opacity = '0';
        }
      });

      const queueBtn = el('button', {
        type: 'button',
        className: 'aura-discover-act-btn is-queue',
        title: t('discover.addNextTooltip'),
        onClick: async (e) => {
          e.stopPropagation();
          e.preventDefault();
          queueBtn.classList.add('is-done');
          setTimeout(() => queueBtn.classList.remove('is-done'), 900);
          try {
            await callBridge('discover:queue-next', { videoId: item.videoId });
            ctx.showToast(t('discover.addedNextToast', { title: item.title }));
            if (ctx.refreshEdgeQueues) setTimeout(() => ctx.refreshEdgeQueues(), 450);
          } catch (_err) {
            ctx.showToast(t('discover.addNextFailToast'));
          }
        }
      }, ICONS.plus ? ICONS.plus(13) : '+');

      const likeBtn = el('button', {
        type: 'button',
        className: `aura-discover-act-btn is-like${effectiveLike === 'LIKE' ? ' active' : ''}`,
        title: t('common.like'),
        onClick: async (e) => {
          e.stopPropagation();
          e.preventDefault();
          const prev = ratedCache.has(item.videoId) ? ratedCache.get(item.videoId) : (item.likeStatus || 'INDIFFERENT');
          const next = prev === 'LIKE' ? 'INDIFFERENT' : 'LIKE';
          applyCardRating(item, next, likeBtn, dislikeBtn);
          try {
            await callBridge('discover:rate', { videoId: item.videoId, status: next });
          } catch (_err) {
            applyCardRating(item, prev, likeBtn, dislikeBtn);
            ctx.showToast(t('discover.ratingFailToast'));
          }
        }
      }, ICONS.like ? ICONS.like(12) : '👍');

      const dislikeBtn = el('button', {
        type: 'button',
        className: `aura-discover-act-btn is-dislike${effectiveLike === 'DISLIKE' ? ' active' : ''}`,
        title: t('common.dislike'),
        onClick: async (e) => {
          e.stopPropagation();
          e.preventDefault();
          const prev = ratedCache.has(item.videoId) ? ratedCache.get(item.videoId) : (item.likeStatus || 'INDIFFERENT');
          const next = prev === 'DISLIKE' ? 'INDIFFERENT' : 'DISLIKE';
          applyCardRating(item, next, likeBtn, dislikeBtn);
          try {
            await callBridge('discover:rate', { videoId: item.videoId, status: next });
          } catch (_err) {
            applyCardRating(item, prev, likeBtn, dislikeBtn);
            ctx.showToast(t('discover.ratingFailToast'));
          }
        }
      }, ICONS.dislike ? ICONS.dislike(12) : '👎');

      const actionsOverlay = el('div', { className: 'aura-discover-card-actions' },
        queueBtn,
        likeBtn,
        dislikeBtn
      );

      const artWrap = el('div', { className: 'aura-discover-card-art' },
        img,
        actionsOverlay
      );

      const titleNode = el('div', {
        className: 'aura-discover-card-title',
        textContent: item.title,
        title: item.artist ? `${item.title} — ${item.artist}` : item.title
      });

      const card = el('div', {
        className: `aura-discover-card${isCurrent ? ' is-current' : ''}`,
        'data-vid': item.videoId
      }, artWrap, titleNode);

      card.addEventListener('click', (e) => {
        if (ownerStrip && ownerStrip.__auraDragged) return;
        if (e.target && e.target.closest && e.target.closest('.aura-discover-card-actions')) return;
        if (item.videoId) {
          const plId = playlistContextId || item.playlistId || '';
          ctx.playTrackViaBridge(item.videoId, plId);
        }
      });

      return card;
    }

    function createAlbumCard(album) {
      const img = el('img', {
        className: 'aura-discover-card-img',
        alt: '',
        loading: 'lazy',
        decoding: 'async',
        referrerPolicy: 'no-referrer'
      });
      if (album.art) img.src = album.art;
      img.addEventListener('error', () => {
        img.style.opacity = '0';
      });

      const playAlbumBtn = el('button', {
        type: 'button',
        className: 'aura-discover-act-btn is-play-album',
        title: t('discover.playAlbumTooltip', { title: album.title }),
        onClick: async (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (album.playlistId) {
            if (ctx.exitEmptyPlayer) ctx.exitEmptyPlayer();
            try {
              await callBridge('discover:play-playlist', { playlistId: album.playlistId });
              ctx.showToast(t('discover.playingToast', { title: album.title }));
            } catch (_err) {
              ctx.showToast(t('discover.playAlbumFailToast'));
            }
          } else {
            openAlbumDetail(album, true);
          }
        }
      }, ICONS.play ? ICONS.play(13) : '▶');

      const actionsOverlay = el('div', { className: 'aura-discover-card-actions is-album-actions' },
        playAlbumBtn
      );

      const artWrap = el('div', { className: 'aura-discover-card-art' },
        img,
        actionsOverlay
      );

      const titleNode = el('div', {
        className: 'aura-discover-card-title',
        textContent: album.title,
        title: album.subtitle ? `${album.title} — ${album.subtitle}` : album.title
      });

      const card = el('div', {
        className: 'aura-discover-card is-album',
        'data-bid': album.browseId
      }, artWrap, titleNode);

      card.addEventListener('click', (e) => {
        if (stripEl && stripEl.__auraDragged) return;
        if (e.target && e.target.closest && e.target.closest('.aura-discover-card-actions')) return;
        openAlbumDetail(album, false);
      });

      return card;
    }

    function renderStrip(resetScroll = false) {
      if (!stripEl) return;
      clearChildren(stripEl);

      if (mode === 'related') {
        if (relatedLoading && relatedItems.length === 0) {
          stripEl.appendChild(createSkeletonCards(8));
          updateFadeMasks();
          return;
        }
        if (relatedItems.length === 0) {
          const msg = (ctx.isEmptyPlayer && ctx.isEmptyPlayer())
            ? t('discover.emptyNoTrack')
            : t('discover.emptyNoSimilar');
          stripEl.appendChild(el('div', {
            className: 'aura-discover-empty',
            textContent: msg
          }));
          updateFadeMasks();
          return;
        }
        const frag = document.createDocumentFragment();
        for (let i = 0; i < relatedItems.length; i += 1) {
          frag.appendChild(createTrackCard(relatedItems[i], stripEl));
        }
        if (relatedLoadingMore) {
          frag.appendChild(createSkeletonCards(3));
        }
        stripEl.appendChild(frag);
      } else if (mode === 'albums') {
        if (userAlbumsLoading && userAlbums.length === 0) {
          stripEl.appendChild(createSkeletonCards(8));
          updateFadeMasks();
          return;
        }
        if (userAlbums.length === 0) {
          stripEl.appendChild(el('div', {
            className: 'aura-discover-empty',
            textContent: t('discover.emptyNoAlbums')
          }));
          updateFadeMasks();
          return;
        }
        const frag = document.createDocumentFragment();
        for (let i = 0; i < userAlbums.length; i += 1) {
          frag.appendChild(createAlbumCard(userAlbums[i]));
        }
        stripEl.appendChild(frag);
      } else {
        // mode === 'album-detail'
        if (albumLoading && albumItems.length === 0) {
          stripEl.appendChild(createSkeletonCards(7));
          updateFadeMasks();
          return;
        }
        if (albumItems.length === 0) {
          stripEl.appendChild(el('div', {
            className: 'aura-discover-empty',
            textContent: t('discover.emptyNoAlbumTracks')
          }));
          updateFadeMasks();
          return;
        }
        const frag = document.createDocumentFragment();
        const activePlId = albumPlaylistId || (selectedAlbum && selectedAlbum.playlistId) || '';
        for (let i = 0; i < albumItems.length; i += 1) {
          frag.appendChild(createTrackCard(albumItems[i], stripEl, activePlId));
        }
        stripEl.appendChild(frag);
      }

      if (resetScroll) stripEl.scrollLeft = 0;
      requestAnimationFrame(() => {
        updateFadeMasks();
        maybeLoadMoreRelated();
      });
    }

    function appendRelatedCards(newItems) {
      if (!stripEl || mode !== 'related') return;
      const skeletons = stripEl.querySelectorAll('.aura-discover-card.is-skeleton');
      skeletons.forEach((s) => s.remove());

      const frag = document.createDocumentFragment();
      for (let i = 0; i < newItems.length; i += 1) {
        frag.appendChild(createTrackCard(newItems[i], stripEl));
      }
      stripEl.appendChild(frag);
      requestAnimationFrame(() => {
        updateFadeMasks();
        maybeLoadMoreRelated();
      });
    }

    async function loadInitialForTrack(videoId) {
      if (!videoId) return;
      activeVideoId = videoId;
      relatedSeedCursor = 0;
      relatedEmptyAttempts = 0;

      const cached = initCache.get(videoId);
      if (cached) {
        relatedItems = cached.items.slice();
        relatedContinuation = cached.continuation || '';
        relatedHasMore = cached.hasMore;
        relatedLoading = false;
        relatedLoadingMore = false;
        if (mode === 'related') {
          updateHeaderButtons();
          renderStrip(true);
        }
        return;
      }

      relatedItems = [];
      relatedContinuation = '';
      relatedHasMore = true;
      relatedLoading = true;
      relatedLoadingMore = false;
      if (mode === 'related') {
        updateHeaderButtons();
        renderStrip(true);
      }

      try {
        const res = await callBridge('discover:init', { videoId });
        if (activeVideoId !== videoId) return;
        relatedItems = Array.isArray(res && res.items) ? res.items : [];
        relatedContinuation = (res && res.continuation) || '';
        relatedHasMore = Boolean(res && res.hasMore);
        relatedLoading = false;
        setCacheEntry(initCache, videoId, {
          items: relatedItems.slice(),
          continuation: relatedContinuation,
          hasMore: relatedHasMore
        });
        if (mode === 'related') {
          updateHeaderButtons();
          renderStrip(true);
        }
      } catch (_err) {
        if (activeVideoId !== videoId) return;
        relatedLoading = false;
        relatedHasMore = false;
        if (mode === 'related') {
          updateHeaderButtons();
          renderStrip(true);
        }
      }
    }

    async function loadUserAlbums(force = false) {
      if (userAlbumsLoading) return;
      if (userAlbumsLoaded && !force && userAlbums.length > 0) {
        if (mode === 'albums') renderStrip(true);
        return;
      }

      userAlbumsLoading = true;
      if (mode === 'albums') renderStrip(true);

      try {
        const res = await callBridge('discover:user-albums', {});
        userAlbums = Array.isArray(res && res.items) ? res.items : [];
        userAlbumsLoaded = true;
        userAlbumsLoading = false;
        if (mode === 'albums') renderStrip(true);
      } catch (_err) {
        userAlbumsLoading = false;
        if (mode === 'albums') renderStrip(true);
      }
    }

    async function openAlbumDetail(album, autoPlayFirst = false) {
      if (!album || !album.browseId) return;
      selectedAlbum = album;
      mode = 'album-detail';
      updateHeaderButtons();

      const bid = album.browseId;
      const cached = albumCache.get(bid);
      if (cached) {
        albumTitle = cached.albumTitle || album.title || t('common.albumFallback');
        albumPlaylistId = cached.playlistId || album.playlistId || '';
        if (selectedAlbum && albumPlaylistId && !selectedAlbum.playlistId) {
          selectedAlbum.playlistId = albumPlaylistId;
        }
        albumItems = cached.items.slice();
        albumLoading = false;
        renderStrip(true);
        if (autoPlayFirst && albumItems[0] && albumItems[0].videoId) {
          const plId = albumItems[0].playlistId || albumPlaylistId || '';
          ctx.playTrackViaBridge(albumItems[0].videoId, plId);
        }
        return;
      }

      albumItems = [];
      albumPlaylistId = album.playlistId || '';
      albumLoading = true;
      renderStrip(true);

      try {
        const res = await callBridge('discover:album', { browseId: bid });
        if (!selectedAlbum || selectedAlbum.browseId !== bid) return;
        albumTitle = (res && res.albumTitle) || album.title || t('common.albumFallback');
        albumPlaylistId = (res && res.playlistId) || album.playlistId || '';
        if (selectedAlbum && albumPlaylistId && !selectedAlbum.playlistId) {
          selectedAlbum.playlistId = albumPlaylistId;
        }
        albumItems = Array.isArray(res && res.items) ? res.items : [];
        albumLoading = false;
        setCacheEntry(albumCache, bid, { albumTitle, playlistId: albumPlaylistId, items: albumItems.slice() });
        if (mode === 'album-detail') renderStrip(true);
        if (autoPlayFirst && albumItems[0] && albumItems[0].videoId) {
          const plId = albumItems[0].playlistId || albumPlaylistId || '';
          ctx.playTrackViaBridge(albumItems[0].videoId, plId);
        }
      } catch (_err) {
        if (!selectedAlbum || selectedAlbum.browseId !== bid) return;
        albumLoading = false;
        if (mode === 'album-detail') renderStrip(true);
      }
    }

    async function maybeLoadMoreRelated() {
      if (!isOpenState || mode !== 'related') return;
      if (relatedLoading || relatedLoadingMore || !relatedHasMore) return;
      if (relatedItems.length >= MAX_RELATED_ITEMS) {
        relatedHasMore = false;
        updateFadeMasks();
        return;
      }
      if (!stripEl || !activeVideoId) return;

      const remaining = stripEl.scrollWidth - (stripEl.scrollLeft + stripEl.clientWidth);
      if (remaining > LOAD_MORE_THRESHOLD_PX) return;

      const reqVid = activeVideoId;
      relatedLoadingMore = true;
      stripEl.appendChild(createSkeletonCards(3));
      updateFadeMasks();

      const excludeIds = [activeVideoId, ...relatedItems.map((x) => x.videoId)].filter(Boolean);
      let seedVideoId = activeVideoId;
      if (relatedItems.length > 0) {
        const idx = Math.max(0, relatedItems.length - 1 - (relatedSeedCursor % Math.min(relatedItems.length, 6)));
        seedVideoId = relatedItems[idx].videoId || activeVideoId;
      }

      try {
        const res = await callBridge('discover:more-related', {
          seedVideoId,
          continuation: relatedContinuation,
          excludeIds
        });
        if (activeVideoId !== reqVid) return;

        const incoming = Array.isArray(res && res.items) ? res.items : [];
        relatedContinuation = (res && res.continuation) || '';
        relatedLoadingMore = false;

        if (incoming.length > 0) {
          relatedEmptyAttempts = 0;
          relatedItems.push(...incoming);
          setCacheEntry(initCache, reqVid, {
            items: relatedItems.slice(),
            continuation: relatedContinuation,
            hasMore: relatedHasMore
          });
          appendRelatedCards(incoming);
        } else {
          relatedEmptyAttempts += 1;
          relatedSeedCursor += 1;
          relatedContinuation = '';
          const skeletons = stripEl.querySelectorAll('.aura-discover-card.is-skeleton');
          skeletons.forEach((s) => s.remove());
          if (relatedEmptyAttempts >= 3) {
            relatedHasMore = false;
          }
          updateFadeMasks();
        }
      } catch (_err) {
        if (activeVideoId !== reqVid) return;
        relatedLoadingMore = false;
        const skeletons = stripEl.querySelectorAll('.aura-discover-card.is-skeleton');
        skeletons.forEach((s) => s.remove());
        relatedEmptyAttempts += 1;
        if (relatedEmptyAttempts >= 2) relatedHasMore = false;
        updateFadeMasks();
      }
    }

    function switchMode(nextMode) {
      if (nextMode === 'albums') {
        if (mode === 'album-detail') {
          selectedAlbum = null;
          mode = 'albums';
        } else {
          mode = 'albums';
        }
        updateHeaderButtons();
        loadUserAlbums(false);
        return;
      }

      mode = 'related';
      selectedAlbum = null;
      updateHeaderButtons();
      const vid = getCurrentVideoId();
      if (vid && (vid !== activeVideoId || (relatedItems.length === 0 && !relatedLoading))) {
        loadInitialForTrack(vid);
      } else {
        renderStrip(true);
      }
    }

    async function triggerStartRadio() {
      const vid = getCurrentVideoId();
      if (!vid) {
        ctx.showToast(t('discover.radioNeedTrackToast'));
        return;
      }
      try {
        await callBridge('discover:start-radio', { videoId: vid });
        ctx.showToast(t('discover.radioStartingToast'));
      } catch (_err) {
        ctx.showToast(t('discover.radioFailToast'));
      }
    }

    function clearCloseTimer() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    function open(preferredMode = null) {
      if (!ctx.isFullscreenOpen() || !barEl) return;
      clearCloseTimer();
      closeSearchImmediate();
      closeHomeImmediate();
      if (ctx.closeOtherEdgeDrawers) ctx.closeOtherEdgeDrawers();

      const wasOpen = isOpenState;
      isOpenState = true;
      barEl.classList.add('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.add('discover-open');
      ctx.resetZenIdle();

      const vid = getCurrentVideoId();
      const isEmpty = !vid || (ctx.isEmptyPlayer && ctx.isEmptyPlayer());

      if (preferredMode === 'albums' || (isEmpty && mode === 'related')) {
        mode = 'albums';
        selectedAlbum = null;
        updateHeaderButtons();
        loadUserAlbums(false);
        return;
      }

      updateHeaderButtons();
      if (mode === 'related') {
        if (vid && vid !== activeVideoId) {
          loadInitialForTrack(vid);
        } else if (!wasOpen && vid && relatedItems.length === 0 && !relatedLoading) {
          loadInitialForTrack(vid);
        } else {
          requestAnimationFrame(updateFadeMasks);
        }
      } else if (mode === 'albums' && !userAlbumsLoaded && !userAlbumsLoading) {
        loadUserAlbums(false);
      } else {
        requestAnimationFrame(updateFadeMasks);
      }
    }

    function openUserAlbums() {
      open('albums');
    }

    function closeImmediate() {
      clearCloseTimer();
      if (!isOpenState) return;
      isOpenState = false;
      if (barEl) barEl.classList.remove('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('discover-open');
      ctx.resetZenIdle();
    }

    function scheduleClose() {
      clearCloseTimer();
      closeTimer = setTimeout(() => {
        closeImmediate();
      }, CLOSE_DELAY_MS);
    }

    function isOpen() {
      return isOpenState;
    }

    function onTrackChanged(track) {
      const vid = (track && track.videoId) ? String(track.videoId).trim() : '';
      if (!vid || vid === activeVideoId) return;
      if (isOpenState && mode === 'related') {
        loadInitialForTrack(vid);
      } else {
        activeVideoId = '';
      }
    }

    /* ---------- Mid-Left Track Search Bar ---------- */

    function renderSearchStrip(resetScroll = false) {
      if (!searchStripEl) return;
      clearChildren(searchStripEl);

      if (searchLoading) {
        searchStripEl.appendChild(createSkeletonCards(7));
        updateSearchFadeMasks();
        return;
      }

      if (!searchQuery) {
        searchStripEl.appendChild(el('div', {
          className: 'aura-discover-empty',
          textContent: t('discover.searchPrompt')
        }));
        updateSearchFadeMasks();
        return;
      }

      if (searchItems.length === 0) {
        searchStripEl.appendChild(el('div', {
          className: 'aura-discover-empty',
          textContent: t('discover.searchEmpty', { query: searchQuery })
        }));
        updateSearchFadeMasks();
        return;
      }

      const frag = document.createDocumentFragment();
      for (let i = 0; i < searchItems.length; i += 1) {
        frag.appendChild(createTrackCard(searchItems[i], searchStripEl));
      }
      searchStripEl.appendChild(frag);
      if (resetScroll) searchStripEl.scrollLeft = 0;
      requestAnimationFrame(updateSearchFadeMasks);
    }

    async function executeSearch(rawQuery) {
      const q = String(rawQuery || '').trim();
      searchQuery = q;
      if (searchClearBtn) searchClearBtn.style.display = q ? '' : 'none';

      if (!q) {
        searchLoading = false;
        searchItems = [];
        renderSearchStrip(true);
        return;
      }

      const cached = searchCache.get(q.toLowerCase());
      if (cached) {
        searchLoading = false;
        searchItems = cached.slice();
        renderSearchStrip(true);
        return;
      }

      const seq = ++searchReqSeq;
      searchLoading = true;
      renderSearchStrip(true);

      try {
        const res = await callBridge('discover:search', { query: q });
        if (seq !== searchReqSeq) return;
        searchItems = Array.isArray(res && res.items) ? res.items : [];
        searchLoading = false;
        setCacheEntry(searchCache, q.toLowerCase(), searchItems.slice());
        renderSearchStrip(true);
      } catch (_err) {
        if (seq !== searchReqSeq) return;
        searchLoading = false;
        searchItems = [];
        renderSearchStrip(true);
      }
    }

    function clearSearchCloseTimer() {
      if (searchCloseTimer) {
        clearTimeout(searchCloseTimer);
        searchCloseTimer = null;
      }
    }

    function openSearch(focusInput = false) {
      if (!ctx.isFullscreenOpen() || !searchBarEl) return;
      clearSearchCloseTimer();
      closeImmediate();
      closeHomeImmediate();
      if (ctx.closeOtherEdgeDrawers) ctx.closeOtherEdgeDrawers();

      isSearchOpenState = true;
      searchBarEl.classList.add('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.add('search-open');
      ctx.resetZenIdle();

      if (searchStripEl && searchStripEl.childElementCount === 0) {
        renderSearchStrip(true);
      } else {
        requestAnimationFrame(updateSearchFadeMasks);
      }

      if (focusInput && searchInputEl) {
        setTimeout(() => {
          if (isSearchOpenState && searchInputEl) {
            searchInputEl.focus();
            searchInputEl.select();
          }
        }, 60);
      }
    }

    function closeSearchImmediate() {
      clearSearchCloseTimer();
      if (!isSearchOpenState) return;
      isSearchOpenState = false;
      if (searchBarEl) searchBarEl.classList.remove('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('search-open');
      if (searchInputEl && document.activeElement === searchInputEl) {
        searchInputEl.blur();
      }
      ctx.resetZenIdle();
    }

    function scheduleCloseSearch() {
      clearSearchCloseTimer();
      // Keep open while typing in the search field
      if (searchInputEl && document.activeElement === searchInputEl) return;
      searchCloseTimer = setTimeout(() => {
        if (searchInputEl && document.activeElement === searchInputEl) return;
        closeSearchImmediate();
      }, CLOSE_DELAY_MS + 100);
    }

    function isSearchOpen() {
      return isSearchOpenState;
    }

    function buildBar() {
      relatedTabLabel = el('span', { textContent: t('discover.similar') });
      relatedTabBtn = el('button', {
        type: 'button',
        className: 'aura-discover-chip active',
        title: t('discover.similarTooltip'),
        onClick: () => switchMode('related')
      }, ICONS.sparkles ? ICONS.sparkles(13) : '✦', relatedTabLabel);

      albumTabLabel = el('span', { textContent: t('discover.albums') });
      albumTabBtn = el('button', {
        type: 'button',
        className: 'aura-discover-chip',
        title: t('discover.albumsTooltip'),
        onClick: () => switchMode('albums')
      }, ICONS.album ? ICONS.album(13) : '◎', albumTabLabel);

      radioActionLabel = el('span', { textContent: t('discover.radio') });
      radioActionBtn = el('button', {
        type: 'button',
        className: 'aura-discover-chip is-radio',
        title: t('discover.radioTooltip'),
        onClick: () => triggerStartRadio()
      }, ICONS.radio ? ICONS.radio(13) : '◉', radioActionLabel);

      const controls = el('div', { className: 'aura-discover-controls' },
        relatedTabBtn,
        albumTabBtn,
        radioActionBtn
      );

      stripEl = el('div', { className: 'aura-discover-strip' });
      stripWrapEl = el('div', { className: 'aura-discover-strip-wrap has-right-fade' }, stripEl);
      attachHorizontalScroll(stripEl, () => {
        updateFadeMasks();
        maybeLoadMoreRelated();
      });

      const glint = el('div', { className: 'aura-glint-layer' });
      barEl = el('div', { id: 'aura-fs-discover-bar', className: 'aura-fs-discover-bar' },
        glint,
        controls,
        el('div', { className: 'aura-discover-divider' }),
        stripWrapEl
      );

      barEl.addEventListener('mouseenter', () => open());
      barEl.addEventListener('mouseleave', () => scheduleClose());

      if (ctx.attachGlassGlint) {
        ctx.attachGlassGlint(barEl, glint);
      }

      return barEl;
    }

    function buildSearchBar() {
      searchInputEl = el('input', {
        type: 'text',
        className: 'aura-search-input',
        placeholder: t('discover.searchPlaceholder'),
        autocomplete: 'off',
        spellcheck: false
      });

      searchClearBtn = el('button', {
        type: 'button',
        className: 'aura-search-clear-btn',
        title: t('discover.searchClearTooltip'),
        onClick: () => {
          if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
          searchInputEl.value = '';
          executeSearch('');
          searchInputEl.focus();
        }
      }, ICONS.close ? ICONS.close(13) : '×');
      searchClearBtn.style.display = 'none';

      searchCloseBtnEl = el('button', {
        type: 'button',
        className: 'aura-search-close-btn',
        title: t('discover.searchCloseTooltip'),
        onClick: () => closeSearchImmediate()
      }, ICONS.close ? ICONS.close(14) : '×');

      searchInputEl.addEventListener('input', () => {
        const val = searchInputEl.value;
        if (searchClearBtn) searchClearBtn.style.display = val.trim() ? '' : 'none';
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          executeSearch(val);
        }, SEARCH_DEBOUNCE_MS);
      });

      searchInputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
          executeSearch(searchInputEl.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeSearchImmediate();
        }
      });

      searchInputEl.addEventListener('focus', () => {
        clearSearchCloseTimer();
        ctx.resetZenIdle();
      });

      const inputWrap = el('div', { className: 'aura-search-input-wrap' },
        el('span', { className: 'aura-search-input-icon' }, ICONS.search ? ICONS.search(15) : '⌕'),
        searchInputEl,
        searchClearBtn
      );

      searchHeadingEl = el('span', { className: 'aura-search-heading', textContent: t('discover.searchHeading') });
      const searchLeft = el('div', { className: 'aura-search-controls' },
        el('div', { className: 'aura-search-heading-row' },
          searchHeadingEl,
          searchCloseBtnEl
        ),
        inputWrap
      );

      searchStripEl = el('div', { className: 'aura-discover-strip aura-search-strip' });
      searchStripWrapEl = el('div', { className: 'aura-discover-strip-wrap aura-search-strip-wrap' }, searchStripEl);
      attachHorizontalScroll(searchStripEl, updateSearchFadeMasks);

      const glint = el('div', { className: 'aura-glint-layer' });
      searchBarEl = el('div', { id: 'aura-fs-search-bar', className: 'aura-fs-search-bar' },
        glint,
        searchLeft,
        el('div', { className: 'aura-discover-divider' }),
        searchStripWrapEl
      );

      searchBarEl.addEventListener('mouseenter', () => openSearch(false));
      searchBarEl.addEventListener('mouseleave', () => scheduleCloseSearch());

      if (ctx.attachGlassGlint) {
        ctx.attachGlassGlint(searchBarEl, glint);
      }

      return searchBarEl;
    }

    /* ---------- Top-Right Full Home Feed Drawer ---------- */

    function createHomeSkeleton() {
      const frag = document.createDocumentFragment();
      for (let s = 0; s < 3; s += 1) {
        const row = el('div', { className: 'aura-home-shelf-row' });
        for (let i = 0; i < 6; i += 1) {
          row.appendChild(el('div', { className: 'aura-home-card is-skeleton' },
            el('div', { className: 'aura-home-card-art' }),
            el('div', { className: 'aura-home-card-title' }),
            el('div', { className: 'aura-home-card-sub' })
          ));
        }
        frag.appendChild(el('section', { className: 'aura-home-shelf' },
          el('div', { className: 'aura-home-shelf-header' },
            el('div', { className: 'aura-home-shelf-title is-skeleton-line' })
          ),
          row
        ));
      }
      return frag;
    }

    function createHomeCard(item, rowEl) {
      const currentVid = getCurrentVideoId();
      const isCurrent = Boolean(item.videoId && currentVid && item.videoId === currentVid);
      const isSong = item.kind === 'song' && Boolean(item.videoId);

      const img = el('img', {
        className: 'aura-home-card-img',
        alt: '',
        loading: 'lazy',
        decoding: 'async',
        referrerPolicy: 'no-referrer'
      });
      if (item.art) img.src = item.art;
      img.addEventListener('error', () => {
        if (item.videoId && !img.dataset.fallbackTried) {
          img.dataset.fallbackTried = '1';
          img.src = `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
        } else {
          img.style.opacity = '0';
        }
      });

      let actionsOverlay;
      if (isSong) {
        const effectiveLike = ratedCache.has(item.videoId)
          ? ratedCache.get(item.videoId)
          : (item.likeStatus || 'INDIFFERENT');

        const queueBtn = el('button', {
          type: 'button',
          className: 'aura-discover-act-btn is-queue',
          title: t('discover.addNextTooltip'),
          onClick: async (e) => {
            e.stopPropagation();
            e.preventDefault();
            queueBtn.classList.add('is-done');
            setTimeout(() => queueBtn.classList.remove('is-done'), 900);
            try {
              await callBridge('discover:queue-next', { videoId: item.videoId });
              ctx.showToast(t('discover.addedNextToast', { title: item.title }));
              if (ctx.refreshEdgeQueues) setTimeout(() => ctx.refreshEdgeQueues(), 450);
            } catch (_err) {
              ctx.showToast(t('discover.addNextFailToast'));
            }
          }
        }, ICONS.plus ? ICONS.plus(13) : '+');

        const likeBtn = el('button', {
          type: 'button',
          className: `aura-discover-act-btn is-like${effectiveLike === 'LIKE' ? ' active' : ''}`,
          title: t('common.like'),
          onClick: async (e) => {
            e.stopPropagation();
            e.preventDefault();
            const prev = ratedCache.has(item.videoId) ? ratedCache.get(item.videoId) : (item.likeStatus || 'INDIFFERENT');
            const next = prev === 'LIKE' ? 'INDIFFERENT' : 'LIKE';
            applyCardRating(item, next, likeBtn, dislikeBtn);
            try {
              await callBridge('discover:rate', { videoId: item.videoId, status: next });
            } catch (_err) {
              applyCardRating(item, prev, likeBtn, dislikeBtn);
              ctx.showToast(t('discover.ratingFailToast'));
            }
          }
        }, ICONS.like ? ICONS.like(12) : '👍');

        const dislikeBtn = el('button', {
          type: 'button',
          className: `aura-discover-act-btn is-dislike${effectiveLike === 'DISLIKE' ? ' active' : ''}`,
          title: t('common.dislike'),
          onClick: async (e) => {
            e.stopPropagation();
            e.preventDefault();
            const prev = ratedCache.has(item.videoId) ? ratedCache.get(item.videoId) : (item.likeStatus || 'INDIFFERENT');
            const next = prev === 'DISLIKE' ? 'INDIFFERENT' : 'DISLIKE';
            applyCardRating(item, next, likeBtn, dislikeBtn);
            try {
              await callBridge('discover:rate', { videoId: item.videoId, status: next });
            } catch (_err) {
              applyCardRating(item, prev, likeBtn, dislikeBtn);
              ctx.showToast(t('discover.ratingFailToast'));
            }
          }
        }, ICONS.dislike ? ICONS.dislike(12) : '👎');

        actionsOverlay = el('div', { className: 'aura-home-card-actions' }, queueBtn, likeBtn, dislikeBtn);
      } else {
        const playBadge = el('div', { className: 'aura-home-play-badge', 'aria-hidden': 'true' },
          ICONS.play ? ICONS.play(15) : '▶'
        );
        actionsOverlay = el('div', { className: 'aura-home-card-actions is-collection' }, playBadge);
      }

      const artWrap = el('div', { className: 'aura-home-card-art' }, img, actionsOverlay);
      const titleEl = el('div', {
        className: 'aura-home-card-title',
        textContent: item.title,
        title: item.title
      });
      const subEl = el('div', {
        className: 'aura-home-card-sub',
        textContent: item.subtitle || item.artist || '',
        title: item.subtitle || item.artist || ''
      });

      const card = el('div', {
        className: `aura-home-card${isCurrent ? ' is-current' : ''}${isSong ? ' is-song' : ' is-collection'}`
      }, artWrap, titleEl, subEl);

      card.addEventListener('click', async (e) => {
        if (rowEl && rowEl.__auraDragged) return;
        if (e.target && e.target.closest && e.target.closest('.aura-discover-act-btn')) return;
        if (isSong) {
          ctx.playTrackViaBridge(item.videoId);
          return;
        }
        if (ctx.exitEmptyPlayer) ctx.exitEmptyPlayer();
        try {
          const res = await callBridge('discover:play-playlist', {
            playlistId: item.playlistId || '',
            videoId: item.videoId || '',
            browseId: item.browseId || ''
          });
          if (res && res.ok) {
            ctx.showToast(t('discover.playingToast', { title: item.title }));
          } else {
            ctx.showToast(t('discover.playMixFailToast'));
          }
        } catch (_err) {
          ctx.showToast(t('discover.playMixFailToast'));
        }
      });

      return card;
    }

    function renderHomeChips() {
      if (!homeChipsEl) return;
      clearChildren(homeChipsEl);
      if (!homeChips || homeChips.length === 0) {
        homeChipsEl.style.display = 'none';
        return;
      }
      homeChipsEl.style.display = '';
      const frag = document.createDocumentFragment();
      for (let i = 0; i < homeChips.length; i += 1) {
        const chip = homeChips[i];
        const isActive = Boolean((homeActiveParams && chip.params === homeActiveParams) || (!homeActiveParams && chip.active));
        const btn = el('button', {
          type: 'button',
          className: `aura-home-mood-chip${isActive ? ' active' : ''}`,
          textContent: chip.label,
          onClick: () => {
            const nextParams = isActive ? '' : (chip.params || '');
            loadHomeFeed({ params: nextParams, force: false });
          }
        });
        frag.appendChild(btn);
      }
      homeChipsEl.appendChild(frag);
    }

    function buildShelfElement(shelf) {
      const rowEl = el('div', { className: 'aura-home-shelf-row' });
      const frag = document.createDocumentFragment();
      for (let i = 0; i < shelf.items.length; i += 1) {
        frag.appendChild(createHomeCard(shelf.items[i], rowEl));
      }
      rowEl.appendChild(frag);

      let isPointerDown = false;
      let startX = 0;
      let startScrollLeft = 0;
      rowEl.__auraDragged = false;
      rowEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('button')) return;
        isPointerDown = true;
        rowEl.__auraDragged = false;
        startX = e.clientX;
        startScrollLeft = rowEl.scrollLeft;
      });
      rowEl.addEventListener('pointermove', (e) => {
        if (!isPointerDown) return;
        const dx = e.clientX - startX;
        if (Math.abs(dx) > 6) {
          rowEl.__auraDragged = true;
          rowEl.classList.add('is-dragging');
          rowEl.scrollLeft = startScrollLeft - dx;
        }
      });
      const endDrag = () => {
        if (!isPointerDown) return;
        isPointerDown = false;
        rowEl.classList.remove('is-dragging');
        setTimeout(() => { rowEl.__auraDragged = false; }, 40);
      };
      rowEl.addEventListener('pointerup', endDrag);
      rowEl.addEventListener('pointercancel', endDrag);
      rowEl.addEventListener('pointerleave', endDrag);

      const scrollStep = () => Math.max(280, Math.round(rowEl.clientWidth * 0.72));
      const leftBtn = el('button', {
        type: 'button',
        className: 'aura-home-scroll-btn',
        title: t('discover.scrollLeft'),
        textContent: '‹',
        onClick: () => rowEl.scrollBy({ left: -scrollStep(), behavior: 'smooth' })
      });
      const rightBtn = el('button', {
        type: 'button',
        className: 'aura-home-scroll-btn',
        title: t('discover.scrollRight'),
        textContent: '›',
        onClick: () => rowEl.scrollBy({ left: scrollStep(), behavior: 'smooth' })
      });

      const titleGroup = el('div', { className: 'aura-home-shelf-title-group' },
        shelf.subtitle ? el('div', { className: 'aura-home-shelf-strap', textContent: shelf.subtitle }) : null,
        el('div', { className: 'aura-home-shelf-title', textContent: shelf.title })
      );

      const header = el('div', { className: 'aura-home-shelf-header' },
        titleGroup,
        el('div', { className: 'aura-home-shelf-nav' }, leftBtn, rightBtn)
      );

      return el('section', { className: 'aura-home-shelf' }, header, rowEl);
    }

    function renderHomeBody(resetScroll = false) {
      if (!homeBodyEl) return;
      clearChildren(homeBodyEl);

      if (homeLoading && homeShelves.length === 0) {
        homeBodyEl.appendChild(createHomeSkeleton());
        return;
      }

      if (homeShelves.length === 0) {
        homeBodyEl.appendChild(el('div', { className: 'aura-home-empty' },
          el('div', { textContent: t('discover.homeLoadError') }),
          el('button', {
            type: 'button',
            className: 'aura-fs-pill-btn',
            textContent: t('common.retry'),
            onClick: () => loadHomeFeed({ params: homeActiveParams, force: true })
          })
        ));
        return;
      }

      const frag = document.createDocumentFragment();
      for (let i = 0; i < homeShelves.length; i += 1) {
        frag.appendChild(buildShelfElement(homeShelves[i]));
      }

      if (homeContinuation) {
        const moreBtn = el('button', {
          type: 'button',
          className: 'aura-home-more-btn',
          textContent: homeLoadingMore ? t('discover.homeLoadingMore') : t('discover.homeShowMore'),
          disabled: homeLoadingMore,
          onClick: () => loadMoreHomeShelves()
        });
        frag.appendChild(el('div', { className: 'aura-home-more-wrap' }, moreBtn));
      }

      homeBodyEl.appendChild(frag);
      if (resetScroll) homeBodyEl.scrollTop = 0;
    }

    async function loadHomeFeed({ params = '', force = false } = {}) {
      const key = params || '__default__';
      homeActiveParams = params;

      if (!force && homeCache.has(key)) {
        const cached = homeCache.get(key);
        if (cached.chips && cached.chips.length > 0) homeChips = cached.chips.slice();
        homeShelves = cached.shelves.slice();
        homeContinuation = cached.continuation || '';
        homeLoaded = true;
        homeLoading = false;
        renderHomeChips();
        renderHomeBody(true);
        return;
      }

      const seq = ++homeReqSeq;
      homeLoading = true;
      homeShelves = [];
      homeContinuation = '';
      renderHomeChips();
      renderHomeBody(true);

      try {
        const res = await callBridge('discover:home', { browseId: 'FEmusic_home', params }, 15000);
        if (seq !== homeReqSeq) return;
        const incomingChips = Array.isArray(res && res.chips) ? res.chips : [];
        if (incomingChips.length > 0) {
          homeChips = incomingChips;
        }
        homeShelves = Array.isArray(res && res.shelves) ? res.shelves : [];
        homeContinuation = (res && res.continuation) || '';
        homeLoaded = true;
        homeLoading = false;
        setCacheEntry(homeCache, key, {
          chips: homeChips.slice(),
          shelves: homeShelves.slice(),
          continuation: homeContinuation
        });
        renderHomeChips();
        renderHomeBody(true);
      } catch (_err) {
        if (seq !== homeReqSeq) return;
        homeLoading = false;
        renderHomeBody(true);
      }
    }

    async function loadMoreHomeShelves() {
      if (homeLoadingMore || !homeContinuation) return;
      homeLoadingMore = true;
      renderHomeBody(false);

      const tok = homeContinuation;
      const key = homeActiveParams || '__default__';
      try {
        const res = await callBridge('discover:home', { continuation: tok }, 15000);
        const extra = Array.isArray(res && res.shelves) ? res.shelves : [];
        homeContinuation = (res && res.continuation) || '';
        homeLoadingMore = false;
        if (extra.length > 0) {
          const existingTitles = new Set(homeShelves.map((s) => s.title));
          for (let i = 0; i < extra.length; i += 1) {
            if (!existingTitles.has(extra[i].title)) {
              homeShelves.push(extra[i]);
            }
          }
          setCacheEntry(homeCache, key, {
            chips: homeChips.slice(),
            shelves: homeShelves.slice(),
            continuation: homeContinuation
          });
        }
        renderHomeBody(false);
      } catch (_err) {
        homeLoadingMore = false;
        homeContinuation = '';
        renderHomeBody(false);
      }
    }

    function clearHomeCloseTimer() {
      if (homeCloseTimer) {
        clearTimeout(homeCloseTimer);
        homeCloseTimer = null;
      }
    }

    function openHome() {
      if (!ctx.isFullscreenOpen() || !homeDrawerEl) return;
      clearHomeCloseTimer();
      closeImmediate();
      closeSearchImmediate();
      if (ctx.closeOtherEdgeDrawers) ctx.closeOtherEdgeDrawers();

      isHomeOpenState = true;
      homeDrawerEl.classList.add('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.add('home-open');
      ctx.resetZenIdle();

      if (!homeLoaded && !homeLoading) {
        loadHomeFeed({ params: homeActiveParams, force: false });
      }
    }

    function closeHomeImmediate() {
      clearHomeCloseTimer();
      if (!isHomeOpenState) return;
      isHomeOpenState = false;
      if (homeDrawerEl) homeDrawerEl.classList.remove('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('home-open');
      ctx.resetZenIdle();
    }

    function scheduleCloseHome() {
      clearHomeCloseTimer();
      homeCloseTimer = setTimeout(() => {
        closeHomeImmediate();
      }, CLOSE_DELAY_MS + 100);
    }

    function isHomeOpen() {
      return isHomeOpenState;
    }

    function buildHomeDrawer() {
      homeRefreshBtnEl = el('button', {
        type: 'button',
        className: 'aura-icon-btn',
        title: t('discover.homeRefreshTooltip'),
        onClick: () => {
          loadHomeFeed({ params: homeActiveParams, force: true });
          ctx.showToast(t('discover.homeRefreshToast'));
        }
      }, ICONS.refresh ? ICONS.refresh(15) : '↻');

      homeCloseBtnEl = el('button', {
        type: 'button',
        className: 'aura-icon-btn',
        title: t('common.closeEsc'),
        onClick: () => closeHomeImmediate()
      }, ICONS.close ? ICONS.close(16) : '×');

      homeHeadingEl = el('div', { className: 'aura-home-heading', textContent: t('discover.homeHeading') });
      homeSubheadingEl = el('div', { className: 'aura-home-subheading', textContent: t('discover.homeSubheading') });

      const header = el('div', { className: 'aura-home-header' },
        el('div', { className: 'aura-home-header-titles' },
          homeHeadingEl,
          homeSubheadingEl
        ),
        el('div', { className: 'aura-home-header-actions' }, homeRefreshBtnEl, homeCloseBtnEl)
      );

      homeChipsEl = el('div', { className: 'aura-home-chips' });
      homeBodyEl = el('div', { className: 'aura-home-body' });

      const glint = el('div', { className: 'aura-glint-layer' });
      homeDrawerEl = el('div', { id: 'aura-fs-home-drawer', className: 'aura-fs-home-drawer' },
        glint,
        header,
        homeChipsEl,
        homeBodyEl
      );

      homeDrawerEl.addEventListener('mouseenter', () => openHome());
      homeDrawerEl.addEventListener('mouseleave', () => scheduleCloseHome());

      if (ctx.attachGlassGlint) {
        ctx.attachGlassGlint(homeDrawerEl, glint);
      }

      return homeDrawerEl;
    }

    function applyLanguage() {
      if (relatedTabBtn) relatedTabBtn.title = t('discover.similarTooltip');
      if (relatedTabLabel) relatedTabLabel.textContent = t('discover.similar');
      if (radioActionBtn) radioActionBtn.title = t('discover.radioTooltip');
      if (radioActionLabel) radioActionLabel.textContent = t('discover.radio');
      updateHeaderButtons();
      if (stripEl) renderStrip(false);

      if (searchInputEl) searchInputEl.placeholder = t('discover.searchPlaceholder');
      if (searchClearBtn) searchClearBtn.title = t('discover.searchClearTooltip');
      if (searchCloseBtnEl) searchCloseBtnEl.title = t('discover.searchCloseTooltip');
      if (searchHeadingEl) searchHeadingEl.textContent = t('discover.searchHeading');
      if (searchStripEl) renderSearchStrip(false);

      if (homeRefreshBtnEl) homeRefreshBtnEl.title = t('discover.homeRefreshTooltip');
      if (homeCloseBtnEl) homeCloseBtnEl.title = t('common.closeEsc');
      if (homeHeadingEl) homeHeadingEl.textContent = t('discover.homeHeading');
      if (homeSubheadingEl) homeSubheadingEl.textContent = t('discover.homeSubheading');
      if (homeBodyEl && homeLoaded) renderHomeBody(false);
    }

    return {
      buildBar,
      buildSearchBar,
      buildHomeDrawer,
      open,
      openUserAlbums,
      closeImmediate,
      scheduleClose,
      isOpen,
      openSearch,
      closeSearchImmediate,
      scheduleCloseSearch,
      isSearchOpen,
      openHome,
      closeHomeImmediate,
      scheduleCloseHome,
      isHomeOpen,
      onTrackChanged,
      applyLanguage
    };
  }

  window.__AuraDiscover = { create };
})();
