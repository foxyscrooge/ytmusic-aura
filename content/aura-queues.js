(() => {
  'use strict';

  if (window.__AuraQueues) return;

  const Utils = window.__AuraUtils;
  const Covers = window.__AuraCovers || null;
  const Icons = window.__AuraIcons || null;
  if (!Utils) return;
  const { el, clearChildren } = Utils;

  const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
  const EDGE_LEAVE_DELAY_MS = 220;
  const MAX_PREV_COVERS = 6;

  function create(ctx) {
    let activeEdgeDrawer = null; // null | 'prev' | 'next'
    const edgeLeaveTimers = { prev: null, next: null };

    function getActiveEdgeDrawer() {
      return activeEdgeDrawer;
    }

    function clearEdgeTimers() {
      if (edgeLeaveTimers.prev) {
        clearTimeout(edgeLeaveTimers.prev);
        edgeLeaveTimers.prev = null;
      }
      if (edgeLeaveTimers.next) {
        clearTimeout(edgeLeaveTimers.next);
        edgeLeaveTimers.next = null;
      }
    }

    function closeAllEdgeDrawers() {
      clearEdgeTimers();
      if (ctx.refs.queuePrevDrawer) ctx.refs.queuePrevDrawer.classList.remove('open');
      if (ctx.refs.queueNextDrawer) ctx.refs.queueNextDrawer.classList.remove('open');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('prev-drawer-open');
      activeEdgeDrawer = null;
    }

    function readQueueData() {
      ctx.syncPageBridge(false);

      const rawItems = Array.from(document.querySelectorAll(
        'ytmusic-player-queue #contents ytmusic-player-queue-item, ytmusic-player-page ytmusic-player-queue-item'
      ));
      const seen = new Set();
      const items = [];
      const queueByVid = new Map();
      const queueByTextKey = new Map();

      for (const node of rawItems) {
        if (seen.has(node)) continue;
        seen.add(node);
        const titleNode = node.querySelector('.song-title');
        const bylineNode = node.querySelector('.byline');
        const durNode = node.querySelector('.duration');
        const imgNode = node.querySelector('img');
        const title = (titleNode && titleNode.textContent && titleNode.textContent.trim()) || '';
        if (!title) continue;
        const artist = (bylineNode && bylineNode.textContent && bylineNode.textContent.replace(/\s+/g, ' ').trim()) || '';
        const rawVid = (node.getAttribute('data-aura-vid') || '').trim();
        const videoId = VIDEO_ID_RE.test(rawVid) ? rawVid : '';
        const textKey = ctx.makeTextKey(title, artist);
        const canonicalKey = ctx.makeCanonicalKey(title, artist, videoId);

        let art = ctx.sanitizeArtUrl(node.getAttribute('data-aura-art'))
          || ctx.sanitizeArtUrl(null, imgNode);
        if (!art && Covers) {
          art = Covers.lookupCachedArt(videoId, canonicalKey) || Covers.lookupCachedArt('', textKey) || '';
          if (!art && videoId && typeof Covers.getYtImgFallback === 'function') {
            art = Covers.getYtImgFallback(videoId, 'thumb');
          }
        }
        if (art && Covers) {
          Covers.rememberTrackArt(videoId, canonicalKey, art);
          if (textKey && textKey !== canonicalKey) {
            Covers.rememberTrackArt('', textKey, art);
          }
        }

        const item = {
          node,
          title,
          artist,
          videoId,
          textKey,
          canonicalKey,
          duration: (durNode && durNode.textContent && durNode.textContent.trim()) || '',
          art,
          selected: node.hasAttribute('selected')
        };
        items.push(item);
        if (videoId && !queueByVid.has(videoId)) queueByVid.set(videoId, item);
        if (textKey && !queueByTextKey.has(textKey)) queueByTextKey.set(textKey, item);
      }

      const selIdx = items.findIndex((x) => x.selected);
      let queuePrev = [];
      let next = [];

      if (selIdx >= 0) {
        queuePrev = items.slice(0, selIdx).reverse();
        next = items.slice(selIdx + 1, selIdx + 41);
      } else {
        next = items.slice(0, 40);
      }

      const currentTrack = ctx.getCurrentTrack();
      const playedHistory = ctx.getPlayedHistory();
      const emptyPlayer = Boolean(ctx.isEmptyPlayerActive && ctx.isEmptyPlayerActive());
      const prev = [...queuePrev];
      const seenVids = new Set();
      const seenTextKeys = new Set();

      if (!emptyPlayer) {
        if (currentTrack.videoId && VIDEO_ID_RE.test(currentTrack.videoId)) {
          seenVids.add(currentTrack.videoId);
        }
        const currTextKey = currentTrack.textKey || ctx.makeTextKey(currentTrack.title, currentTrack.artist);
        if (currTextKey) seenTextKeys.add(currTextKey);
      }

      for (const qItem of queuePrev) {
        if (qItem.videoId) seenVids.add(qItem.videoId);
        if (qItem.textKey) seenTextKeys.add(qItem.textKey);
      }

      if (playedHistory.length > 0 && prev.length < 30) {
        for (const h of playedHistory) {
          if (prev.length >= 30) break;
          const hVid = (typeof h.videoId === 'string' && VIDEO_ID_RE.test(h.videoId.trim())) ? h.videoId.trim() : '';
          const hTextKey = h.textKey || ctx.makeTextKey(h.title, h.artist);
          if (hVid && seenVids.has(hVid)) continue;
          if (hTextKey && seenTextKeys.has(hTextKey)) continue;
          if (!emptyPlayer && ctx.isSameTrack(h, currentTrack)) continue;

          const matchedQueueItem = (hVid && queueByVid.get(hVid)) || (hTextKey && queueByTextKey.get(hTextKey)) || null;
          const resolvedVid = hVid || (matchedQueueItem ? matchedQueueItem.videoId : '');
          const resolvedCanonical = ctx.makeCanonicalKey(h.title, h.artist, resolvedVid);
          let resolvedArt = ctx.sanitizeArtUrl(h.artUrl || h.thumbArtUrl) || (matchedQueueItem ? matchedQueueItem.art : '') || '';
          if (!resolvedArt && Covers) {
            resolvedArt = Covers.lookupCachedArt(resolvedVid, resolvedCanonical) || Covers.lookupCachedArt('', hTextKey) || '';
            if (!resolvedArt && resolvedVid && typeof Covers.getYtImgFallback === 'function') {
              resolvedArt = Covers.getYtImgFallback(resolvedVid, 'thumb');
            }
          }

          prev.push({
            node: matchedQueueItem ? matchedQueueItem.node : null,
            title: h.title,
            artist: matchedQueueItem ? ctx.pickRicherArtist(h.artist, matchedQueueItem.artist) : h.artist,
            videoId: resolvedVid,
            textKey: hTextKey,
            canonicalKey: resolvedCanonical,
            duration: matchedQueueItem ? matchedQueueItem.duration : '',
            art: resolvedArt,
            selected: false
          });

          if (resolvedVid) seenVids.add(resolvedVid);
          if (hTextKey) seenTextKeys.add(hTextKey);
        }
      }

      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      let prevSubtitle = tr('queue.subEarlier');
      if (queuePrev.length > 0 && prev.length > queuePrev.length) {
        prevSubtitle = tr('queue.subMixed');
      } else if (queuePrev.length === 0 && prev.length > 0) {
        prevSubtitle = tr('queue.subHistory');
      }

      return { prev, next, prevSubtitle };
    }

    function findLiveQueueNodeForItem(item) {
      if (!item) return null;
      ctx.syncPageBridge(true);
      const nodes = document.querySelectorAll(
        'ytmusic-player-queue #contents ytmusic-player-queue-item, ytmusic-player-page ytmusic-player-queue-item'
      );
      const wantVid = (item.videoId && VIDEO_ID_RE.test(item.videoId)) ? item.videoId.trim() : '';
      const wantTextKey = item.textKey || ctx.makeTextKey(item.title, item.artist);
      let textMatch = null;
      for (const node of nodes) {
        const nodeVid = (node.getAttribute('data-aura-vid') || '').trim();
        if (wantVid && nodeVid === wantVid) return node;
        if (!textMatch && wantTextKey) {
          const titleNode = node.querySelector('.song-title');
          const bylineNode = node.querySelector('.byline');
          const t = (titleNode && titleNode.textContent && titleNode.textContent.trim()) || '';
          const a = (bylineNode && bylineNode.textContent && bylineNode.textContent.replace(/\s+/g, ' ').trim()) || '';
          if (ctx.makeTextKey(t, a) === wantTextKey) textMatch = node;
        }
      }
      return textMatch;
    }

    function playQueueItem(item) {
      if (!item) return;
      if (ctx.exitEmptyPlayer) ctx.exitEmptyPlayer(false);
      if (item.node && item.node.isConnected) {
        const playTarget = item.node.querySelector('ytmusic-play-button-renderer') || item.node;
        playTarget.click();
        setTimeout(() => {
          ctx.scheduleFastTrackSync();
          refreshEdgeQueues();
          refreshPrevCovers();
        }, 250);
        return;
      }

      const liveNode = findLiveQueueNodeForItem(item);
      if (liveNode) {
        const playTarget = liveNode.querySelector('ytmusic-play-button-renderer') || liveNode;
        playTarget.click();
        setTimeout(() => {
          ctx.scheduleFastTrackSync();
          refreshEdgeQueues();
          refreshPrevCovers();
        }, 250);
        return;
      }

      if (item.videoId && VIDEO_ID_RE.test(item.videoId)) {
        if (ctx.playTrackViaBridge(item.videoId)) return;
      }

      ctx.showToast(window.__AuraI18n ? window.__AuraI18n.t('queue.cannotPlayToast') : 'Could not identify track to play');
    }

    function populateQueueDrawer(container, list, emptyMsg) {
      if (!container) return;
      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      const langTag = window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
      if (!list || list.length === 0) {
        const emptySig = `__empty__:${langTag}`;
        if (container.__auraListSig === emptySig) return;
        container.__auraListSig = emptySig;
        container.__auraRowMap = new Map();
        clearChildren(container);
        container.appendChild(el('div', { className: 'aura-queue-empty', textContent: emptyMsg }));
        return;
      }

      const isItemPlayable = (item) => Boolean(
        (item.node && item.node.isConnected) ||
        (item.videoId && VIDEO_ID_RE.test(item.videoId))
      );

      const sig = `${langTag}\x1e` + list
        .map((item) => `${item.canonicalKey || item.title}\x1f${item.title}\x1f${item.artist}\x1f${item.duration}\x1f${item.art}\x1f${item.videoId}\x1f${isItemPlayable(item) ? 1 : 0}`)
        .join('\x1e');
      if (sig === container.__auraListSig) return;
      const wasEmpty = typeof container.__auraListSig === 'string' && container.__auraListSig.startsWith('__empty__');
      container.__auraListSig = sig;
      if (wasEmpty) clearChildren(container);

      const oldMap = container.__auraRowMap instanceof Map ? container.__auraRowMap : new Map();
      const newMap = new Map();
      const occCounts = new Map();
      const orderedRows = [];

      for (const item of list) {
        const baseKey = item.canonicalKey || item.textKey || `${item.title}__${item.artist}`;
        const occ = occCounts.get(baseKey) || 0;
        occCounts.set(baseKey, occ + 1);
        const rowKey = `${baseKey}::${occ}`;
        const canPlay = isItemPlayable(item);

        let row = oldMap.get(rowKey);
        if (row) {
          oldMap.delete(rowKey);
          row.__auraItem = item;
          const wantClass = `aura-queue-item${canPlay ? '' : ' is-unavailable'}`;
          if (row.className !== wantClass) row.className = wantClass;
          row.title = canPlay ? tr('common.play') : tr('queue.cannotPlayTitle');
          if (row.__auraTitleEl.textContent !== item.title) row.__auraTitleEl.textContent = item.title;
          if (row.__auraArtistEl.textContent !== item.artist) row.__auraArtistEl.textContent = item.artist;
          if (item.duration) {
            if (!row.__auraDurEl) {
              row.__auraDurEl = el('span', { className: 'aura-queue-dur', textContent: item.duration });
              row.appendChild(row.__auraDurEl);
            } else if (row.__auraDurEl.textContent !== item.duration) {
              row.__auraDurEl.textContent = item.duration;
            }
          } else if (row.__auraDurEl && row.__auraDurEl.parentElement === row) {
            row.removeChild(row.__auraDurEl);
            row.__auraDurEl = null;
          }
          if (Covers && row.__auraThumbWrap) {
            Covers.updateQueueThumb(row.__auraThumbWrap, item);
          }
        } else {
          const thumbWrap = Covers
            ? Covers.createQueueThumb(item, document)
            : el('div', { className: 'aura-queue-thumb-wrap is-error' });
          const titleEl = el('div', { className: 'aura-queue-title', textContent: item.title });
          const artistEl = el('div', { className: 'aura-queue-artist', textContent: item.artist });
          const durEl = item.duration ? el('span', { className: 'aura-queue-dur', textContent: item.duration }) : null;

          row = el('div', {
            className: `aura-queue-item${canPlay ? '' : ' is-unavailable'}`,
            title: canPlay ? tr('common.play') : tr('queue.cannotPlayTitle')
          },
          thumbWrap,
          el('div', { className: 'aura-queue-meta' }, titleEl, artistEl),
          durEl);

          row.__auraItem = item;
          row.__auraThumbWrap = thumbWrap;
          row.__auraTitleEl = titleEl;
          row.__auraArtistEl = artistEl;
          row.__auraDurEl = durEl;
          row.addEventListener('click', () => {
            const targetItem = row.__auraItem;
            if (!targetItem || !isItemPlayable(targetItem)) return;
            playQueueItem(targetItem);
          });
        }

        newMap.set(rowKey, row);
        orderedRows.push(row);
      }

      for (const staleRow of oldMap.values()) {
        if (staleRow.parentElement === container) container.removeChild(staleRow);
      }

      for (let i = 0; i < orderedRows.length; i += 1) {
        const want = orderedRows[i];
        if (container.children[i] !== want) {
          container.insertBefore(want, container.children[i] || null);
        }
      }

      container.__auraRowMap = newMap;
    }

    function populatePrevCoversScatter(container, prevList) {
      if (!container) return;
      const s = ctx.getSettings ? ctx.getSettings() : null;
      if (s && !s.previousTrackCovers) {
        container.classList.remove('has-items');
        if (container.__auraListSig) {
          container.__auraListSig = '';
          container.__auraCardMap = new Map();
          clearChildren(container);
        }
        return;
      }

      const items = (prevList || []).slice(0, MAX_PREV_COVERS);
      container.classList.toggle('has-items', items.length > 0);

      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      const langTag = window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
      const isItemPlayable = (item) => Boolean(
        (item.node && item.node.isConnected) ||
        (item.videoId && VIDEO_ID_RE.test(item.videoId))
      );

      if (items.length === 0) {
        const emptySig = `__empty__:${langTag}`;
        if (container.__auraListSig === emptySig) return;
        container.__auraListSig = emptySig;
        container.__auraCardMap = new Map();
        clearChildren(container);
        return;
      }

      const sig = `${langTag}\x1e` + items
        .map((item) => `${item.canonicalKey || item.title}\x1f${item.title}\x1f${item.artist}\x1f${item.art}\x1f${item.videoId}\x1f${isItemPlayable(item) ? 1 : 0}`)
        .join('\x1e');
      if (sig === container.__auraListSig) return;
      const wasEmpty = typeof container.__auraListSig === 'string' && container.__auraListSig.startsWith('__empty__');
      container.__auraListSig = sig;
      if (wasEmpty) clearChildren(container);

      const oldMap = container.__auraCardMap instanceof Map ? container.__auraCardMap : new Map();
      const newMap = new Map();
      const occCounts = new Map();
      const enteringCards = [];
      const canAnimate = !s || (Boolean(s.animations) && !s.ecoMode);

      for (let slotIdx = 0; slotIdx < items.length; slotIdx += 1) {
        const item = items[slotIdx];
        const baseKey = item.canonicalKey || item.textKey || `${item.title}__${item.artist}`;
        const occ = occCounts.get(baseKey) || 0;
        occCounts.set(baseKey, occ + 1);
        const cardKey = `${baseKey}::${occ}`;
        const canPlay = isItemPlayable(item);
        const labelText = canPlay
          ? tr('fs.prevCoverPlayTooltip', { title: item.title })
          : tr('queue.cannotPlayTitle');

        let card = oldMap.get(cardKey);
        if (card) {
          oldMap.delete(cardKey);
          card.__auraItem = item;
          card.dataset.slot = String(slotIdx);
          const wantClass = `aura-prev-vinyl-card${canPlay ? '' : ' is-unavailable'}`;
          if (card.className !== wantClass) card.className = wantClass;
          card.title = labelText;
          card.setAttribute('aria-label', labelText);
          if (card.__auraTitleEl.textContent !== item.title) card.__auraTitleEl.textContent = item.title;
          if (item.artist) {
            card.__auraArtistEl.style.display = '';
            if (card.__auraArtistEl.textContent !== item.artist) card.__auraArtistEl.textContent = item.artist;
          } else {
            card.__auraArtistEl.textContent = '';
            card.__auraArtistEl.style.display = 'none';
          }
          if (Covers && card.__auraArtWrap) {
            Covers.updateQueueThumb(card.__auraArtWrap, item);
          }
        } else {
          const labelImg = el('img', {
            className: 'aura-prev-vinyl-label-img',
            alt: '',
            decoding: 'async',
            referrerpolicy: 'no-referrer'
          });
          const disc = el('div', { className: 'aura-prev-vinyl-disc', 'aria-hidden': 'true' },
            el('div', { className: 'aura-prev-vinyl-grooves' }),
            el('div', { className: 'aura-prev-vinyl-label' }, labelImg),
            el('div', { className: 'aura-prev-vinyl-sheen' })
          );

          let tintToken = 0;
          const syncLabelImg = (url) => {
            tintToken += 1;
            const myToken = tintToken;
            if (url) {
              if (labelImg.getAttribute('src') !== url) labelImg.setAttribute('src', url);
              labelImg.classList.add('has-art');
              if (Utils && typeof Utils.extractVinylTintForUrl === 'function') {
                const seed = (card && card.__auraItem && (card.__auraItem.canonicalKey || card.__auraItem.title)) || item.title;
                Utils.extractVinylTintForUrl(url, seed).then((tint) => {
                  if (!tint || myToken !== tintToken) return;
                  if (labelImg.getAttribute('src') !== url) return;
                  disc.style.setProperty('--prev-vinyl-base', tint.base);
                  disc.style.setProperty('--prev-vinyl-swirl-1', tint.swirl1);
                  disc.style.setProperty('--prev-vinyl-swirl-2', tint.swirl2);
                  disc.style.setProperty('--prev-vinyl-rim', tint.rim);
                });
              }
            } else {
              labelImg.classList.remove('has-art');
              labelImg.removeAttribute('src');
              disc.style.removeProperty('--prev-vinyl-base');
              disc.style.removeProperty('--prev-vinyl-swirl-1');
              disc.style.removeProperty('--prev-vinyl-swirl-2');
              disc.style.removeProperty('--prev-vinyl-rim');
            }
          };

          const artWrap = Covers
            ? Covers.createQueueThumb(item, document, { role: 'card', onUrlReady: syncLabelImg })
            : el('div', { className: 'aura-queue-thumb-wrap is-error' });
          artWrap.classList.add('aura-prev-vinyl-art');

          const sleeve = el('div', { className: 'aura-prev-vinyl-sleeve' }, artWrap);
          const titleEl = el('span', { className: 'aura-prev-vinyl-title', textContent: item.title });
          const artistEl = el('span', { className: 'aura-prev-vinyl-artist', textContent: item.artist || '' });
          if (!item.artist) artistEl.style.display = 'none';
          const playBadge = el('span', { className: 'aura-prev-vinyl-play' }, Icons ? Icons.play(11) : '▶');
          const pill = el('div', { className: 'aura-prev-vinyl-pill', 'aria-hidden': 'true' },
            playBadge,
            el('span', { className: 'aura-prev-vinyl-meta' }, titleEl, artistEl)
          );

          card = el('button', {
            type: 'button',
            className: `aura-prev-vinyl-card${canPlay ? '' : ' is-unavailable'}`,
            dataset: { slot: String(slotIdx) },
            title: labelText,
            'aria-label': labelText
          }, disc, sleeve, pill);

          card.__auraItem = item;
          card.__auraArtWrap = artWrap;
          card.__auraTitleEl = titleEl;
          card.__auraArtistEl = artistEl;
          card.addEventListener('click', (e) => {
            e.stopPropagation();
            const targetItem = card.__auraItem;
            if (!targetItem || !isItemPlayable(targetItem)) return;
            if (typeof ctx.onSelectPrevTrack === 'function') ctx.onSelectPrevTrack();
            playQueueItem(targetItem);
          });

          if (canAnimate) {
            card.classList.add('is-entering');
            enteringCards.push(card);
          }
          container.appendChild(card);
        }

        newMap.set(cardKey, card);
      }

      for (const staleCard of oldMap.values()) {
        if (staleCard.parentElement === container) container.removeChild(staleCard);
      }

      container.__auraCardMap = newMap;

      if (enteringCards.length > 0) {
        for (const c of enteringCards) void c.offsetWidth;
        requestAnimationFrame(() => {
          for (const c of enteringCards) c.classList.remove('is-entering');
        });
      }
    }

    function refreshPrevCovers(preloadedPrev = null) {
      const container = ctx.refs.prevCoversScatter;
      if (!container) return;
      const s = ctx.getSettings ? ctx.getSettings() : null;
      if (s && !s.previousTrackCovers) {
        container.classList.remove('has-items');
        if (container.__auraListSig) {
          container.__auraListSig = '';
          container.__auraCardMap = new Map();
          clearChildren(container);
        }
        return;
      }
      const list = Array.isArray(preloadedPrev) ? preloadedPrev : readQueueData().prev;
      populatePrevCoversScatter(container, list);
    }

    function refreshEdgeQueues() {
      if (!ctx.refs.queuePrevList || !ctx.refs.queueNextList) return;
      const { prev, next, prevSubtitle } = readQueueData();
      if (ctx.refs.queuePrevSubtitle) ctx.refs.queuePrevSubtitle.textContent = prevSubtitle;
      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      populateQueueDrawer(ctx.refs.queuePrevList, prev, tr('queue.emptyPrev'));
      populateQueueDrawer(ctx.refs.queueNextList, next, tr('queue.emptyNext'));
      refreshPrevCovers(prev);
    }

    function openEdgeDrawer(side) {
      if (!ctx.isFullscreenOpen()) return;
      if (ctx.closeDiscoverBar) ctx.closeDiscoverBar();
      if (edgeLeaveTimers[side]) {
        clearTimeout(edgeLeaveTimers[side]);
        edgeLeaveTimers[side] = null;
      }
      const other = side === 'prev' ? 'next' : 'prev';
      if (edgeLeaveTimers[other]) {
        clearTimeout(edgeLeaveTimers[other]);
        edgeLeaveTimers[other] = null;
      }
      ctx.refs.queuePrevDrawer.classList.toggle('open', side === 'prev');
      ctx.refs.queueNextDrawer.classList.toggle('open', side === 'next');
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.toggle('prev-drawer-open', side === 'prev');
      activeEdgeDrawer = side;
      refreshEdgeQueues();
      ctx.resetZenIdle();
    }

    function scheduleCloseEdgeDrawer(side) {
      if (edgeLeaveTimers[side]) clearTimeout(edgeLeaveTimers[side]);
      edgeLeaveTimers[side] = setTimeout(() => {
        if (side === 'prev') {
          ctx.refs.queuePrevDrawer.classList.remove('open');
          if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('prev-drawer-open');
        } else {
          ctx.refs.queueNextDrawer.classList.remove('open');
        }
        if (activeEdgeDrawer === side) activeEdgeDrawer = null;
        ctx.resetZenIdle();
      }, EDGE_LEAVE_DELAY_MS);
    }

    return {
      getActiveEdgeDrawer,
      clearEdgeTimers,
      closeAllEdgeDrawers,
      readQueueData,
      refreshEdgeQueues,
      refreshPrevCovers,
      openEdgeDrawer,
      scheduleCloseEdgeDrawer
    };
  }

  window.__AuraQueues = { create };
})();
