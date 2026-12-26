(() => {
  'use strict';

  if (window.__AuraSidePanel) return;

  const Utils = window.__AuraUtils;
  const Icons = window.__AuraIcons;
  if (!Utils || !Icons) return;
  const { el, clearChildren } = Utils;

  function create(ctx) {
    let isSidePanelOpen = false;
    let wasPlayerPageOpen = false;
    let sidePanelTabsObserver = null;
    let observedSidePanelTabs = null;
    let playerPageObserver = null;
    let observedPlayerPage = null;
    let barTabsSig = '';
    let barTabsSyncScheduled = false;

    function isOpen() {
      return isSidePanelOpen;
    }

    function getSidePanelEl() {
      return document.querySelector('ytmusic-player-page #side-panel, ytmusic-player-page div.side-panel');
    }

    function getNativeSidePanelTabs() {
      let nodes = Array.from(document.querySelectorAll(
        'ytmusic-player-page #side-panel tp-yt-paper-tab, ytmusic-player-page div.side-panel tp-yt-paper-tab'
      ));
      if (nodes.length === 0) {
        nodes = Array.from(document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab'));
      }
      const seen = new Set();
      const result = [];
      for (const tab of nodes) {
        if (seen.has(tab)) continue;
        seen.add(tab);
        const text = (tab.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        result.push(tab);
      }
      return result;
    }

    function isNativeTabDisabled(tab) {
      if (!tab) return true;
      return Boolean(tab.hasAttribute('disabled') || tab.getAttribute('aria-disabled') === 'true');
    }

    function isNativeTabSelected(tab) {
      if (!tab) return false;
      return Boolean(
        tab.hasAttribute('selected')
        || tab.classList.contains('iron-selected')
        || tab.getAttribute('aria-selected') === 'true'
      );
    }

    function formatTabLabel(raw) {
      const clean = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!clean) return '';
      if (clean === clean.toUpperCase() && clean !== clean.toLowerCase()) {
        return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
      }
      return clean;
    }

    function ensureSidePanelHeader() {
      const sidePanel = getSidePanelEl();
      if (!sidePanel) return;
      if (!ctx.refs.sidePanelGlint) {
        ctx.refs.sidePanelGlint = el('div', { className: 'aura-glint-layer' });
      }
      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      if (!ctx.refs.sidePanelHeader) {
        const titleEl = el('div', { className: 'aura-side-panel-title', textContent: tr('side.titleUpNext') });
        const closeBtn = el('button', {
          type: 'button',
          className: 'aura-icon-btn',
          title: tr('common.closeEsc'),
          onClick: (e) => {
            e.stopPropagation();
            setSidePanelOpen(false);
          }
        }, Icons.close(15));
        ctx.refs.sidePanelTitle = titleEl;
        ctx.refs.sidePanelCloseBtn = closeBtn;
        ctx.refs.sidePanelHeader = el('div', { id: 'aura-side-panel-header' }, titleEl, closeBtn);
      }
      if (ctx.refs.sidePanelHeader.parentElement !== sidePanel) {
        sidePanel.insertBefore(ctx.refs.sidePanelHeader, sidePanel.firstChild);
      }
      if (ctx.refs.sidePanelGlint.parentElement !== sidePanel) {
        sidePanel.insertBefore(ctx.refs.sidePanelGlint, sidePanel.firstChild);
      }
      ctx.attachGlassGlint(sidePanel, ctx.refs.sidePanelGlint);
    }

    function positionSidePanel() {
      const sidePanel = getSidePanelEl();
      const page = document.querySelector('ytmusic-player-page');
      const bar = document.querySelector('ytmusic-player-bar');
      if (!sidePanel || !page) return;
      const pageRect = page.getBoundingClientRect();
      if (pageRect.width <= 0 || pageRect.height <= 0) return;

      let guideRight = 0;
      const guideCandidates = [
        document.querySelector('ytmusic-mini-guide-renderer'),
        document.querySelector('tp-yt-app-drawer[opened] #contentContainer')
      ];
      for (const node of guideCandidates) {
        if (!node) continue;
        const st = window.getComputedStyle(node);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
        const r = node.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.right > guideRight) {
          guideRight = r.right;
        }
      }

      const tabsRect = ctx.refs.barTabs ? ctx.refs.barTabs.getBoundingClientRect() : null;
      const tabsLeft = tabsRect && tabsRect.width > 0 ? tabsRect.left : (guideRight + 18);
      const panelW = Math.min(460, Math.max(280, window.innerWidth - 32));
      const desiredViewportLeft = Math.max(guideRight + 14, Math.min(tabsLeft, window.innerWidth - panelW - 16));
      const relLeft = Math.max(14, Math.round(desiredViewportLeft - pageRect.left));

      const barRect = bar ? bar.getBoundingClientRect() : null;
      const barTop = barRect && barRect.height > 0 ? barRect.top : (window.innerHeight - 84);
      const relBottom = Math.max(14, Math.round(pageRect.bottom - barTop + 14));
      const maxH = Math.max(240, Math.round(pageRect.height - relBottom - 16));

      sidePanel.style.setProperty('--aura-sp-left', `${relLeft}px`);
      sidePanel.style.setProperty('--aura-sp-bottom', `${relBottom}px`);
      sidePanel.style.setProperty('--aura-sp-max-h', `${maxH}px`);
    }

    function setSidePanelOpen(open, activeTabEl = null) {
      const next = Boolean(open) && Boolean(ctx.getSettings().hideSidePanel);
      isSidePanelOpen = next;
      document.documentElement.classList.toggle('aura-side-panel-open', next);

      if (next) {
        ensureSidePanelHeader();
        if (ctx.refs.sidePanelTitle) {
          const chosen = activeTabEl || getNativeSidePanelTabs().find((t) => isNativeTabSelected(t));
          const label = chosen ? formatTabLabel(chosen.textContent) : '';
          if (label) ctx.refs.sidePanelTitle.textContent = label;
        }
        positionSidePanel();
        requestAnimationFrame(() => {
          if (isSidePanelOpen) positionSidePanel();
        });
      }

      syncBarTabs();
    }

    function getNativeQueueTab() {
      const nativeTabs = getNativeSidePanelTabs();
      if (nativeTabs.length === 0) return null;
      return nativeTabs.find((t) => /далее|up next|queue|очеред/i.test((t.textContent || '').trim())) || nativeTabs[0];
    }

    function handleQueueTabClick() {
      const queueTab = getNativeQueueTab();
      if (!queueTab || isNativeTabDisabled(queueTab)) return;

      const playerPage = document.querySelector('ytmusic-player-page');
      const playerPageOpen = Boolean(playerPage && playerPage.hasAttribute('player-page-open'));

      if (playerPageOpen && isSidePanelOpen) {
        setSidePanelOpen(false);
        return;
      }

      ctx.toggleMomentPopover(false);
      ctx.toggleSettingsDrawer(false);

      if (!playerPageOpen) {
        ctx.clickNative([
          'ytmusic-player-bar .toggle-player-page-button',
          'ytmusic-player-bar tp-yt-paper-icon-button.toggle-player-page-button'
        ]);
      }

      if (!isNativeTabSelected(queueTab)) {
        queueTab.click();
      }

      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      setSidePanelOpen(true, queueTab);
      if (ctx.refs.sidePanelTitle) ctx.refs.sidePanelTitle.textContent = tr('side.titleQueue');

      setTimeout(() => {
        if (!isSidePanelOpen) return;
        const freshQueue = getNativeQueueTab();
        if (freshQueue && !isNativeTabDisabled(freshQueue) && !isNativeTabSelected(freshQueue)) {
          freshQueue.click();
        }
        if (ctx.refs.sidePanelTitle) ctx.refs.sidePanelTitle.textContent = tr('side.titleQueue');
        positionSidePanel();
        syncBarTabs();
      }, 90);
      if (!playerPageOpen) {
        setTimeout(() => {
          if (isSidePanelOpen) positionSidePanel();
        }, 320);
      }
    }

    function handleAuraLyricsTabClick() {
      ctx.toggleMomentPopover(false);
      ctx.toggleSettingsDrawer(false);
      setSidePanelOpen(false);
      if (ctx.isFullscreenOpen() && ctx.isLyricsOpen()) {
        ctx.closeFullscreen();
        return;
      }
      if (!ctx.isFullscreenOpen()) ctx.openFullscreen();
      if (!ctx.isLyricsOpen()) ctx.toggleLyricsPanel(true);
      scheduleBarTabsSync();
    }

    function scheduleBarTabsSync() {
      if (barTabsSyncScheduled) return;
      barTabsSyncScheduled = true;
      requestAnimationFrame(() => {
        barTabsSyncScheduled = false;
        syncBarTabs();
      });
    }

    function syncBarTabs() {
      if (!ctx.refs.barTabs) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const langTag = I18n ? I18n.getLang() : 'en';
      const queueTab = getNativeQueueTab();
      const queueDisabled = !queueTab || isNativeTabDisabled(queueTab);
      const currentTrack = ctx.getCurrentTrack();
      const hasTrack = Boolean(currentTrack.title && !(I18n ? I18n.isEmptyTrackTitle(currentTrack.title) : (currentTrack.title === 'Трек не выбран' || currentTrack.title === 'No track selected')));
      const queueActive = Boolean(isSidePanelOpen);
      const lyricsActive = Boolean(ctx.isFullscreenOpen() && ctx.isLyricsOpen());

      const sig = `${langTag}|${queueActive ? 1 : 0}|${queueDisabled ? 1 : 0}|${lyricsActive ? 1 : 0}|${hasTrack ? 1 : 0}`;
      if (sig === barTabsSig) return;
      barTabsSig = sig;

      ctx.refs.barTabs.classList.remove('empty');
      clearChildren(ctx.refs.barTabs);

      const queueBtn = el('button', {
        type: 'button',
        className: `aura-bar-tab-btn${queueActive ? ' active' : ''}${queueDisabled ? ' disabled' : ''}`,
        role: 'tab',
        title: tr('side.openQueueTooltip'),
        'aria-selected': String(queueActive),
        disabled: queueDisabled,
        onClick: (e) => {
          e.stopPropagation();
          handleQueueTabClick();
        }
      },
      Icons.queue(14),
      el('span', { className: 'aura-bar-tab-label', textContent: tr('side.queueLabel') }));

      const lyricsBtn = el('button', {
        type: 'button',
        className: `aura-bar-tab-btn${lyricsActive ? ' active' : ''}${!hasTrack ? ' disabled' : ''}`,
        role: 'tab',
        title: tr('side.openLyricsTooltip'),
        'aria-selected': String(lyricsActive),
        disabled: !hasTrack,
        onClick: (e) => {
          e.stopPropagation();
          handleAuraLyricsTabClick();
        }
      },
      Icons.lyrics(14),
      el('span', { className: 'aura-bar-tab-label', textContent: tr('side.lyricsLabel') }));

      ctx.refs.barTabs.appendChild(queueBtn);
      ctx.refs.barTabs.appendChild(lyricsBtn);

      if (isSidePanelOpen && ctx.refs.sidePanelTitle) {
        ctx.refs.sidePanelTitle.textContent = tr('side.titleQueue');
      }
    }

    function attachSidePanelObservers() {
      const playerPage = document.querySelector('ytmusic-player-page');
      if (playerPage && playerPage !== observedPlayerPage) {
        if (playerPageObserver) {
          playerPageObserver.disconnect();
          playerPageObserver = null;
        }
        observedPlayerPage = playerPage;
        wasPlayerPageOpen = playerPage.hasAttribute('player-page-open');
        playerPageObserver = new MutationObserver(() => {
          const openNow = playerPage.hasAttribute('player-page-open');
          if (wasPlayerPageOpen && !openNow && isSidePanelOpen) {
            setSidePanelOpen(false);
          }
          if (playerPage.hasAttribute('player-fullscreened') && isSidePanelOpen) {
            setSidePanelOpen(false);
          }
          wasPlayerPageOpen = openNow;
          scheduleBarTabsSync();
        });
        playerPageObserver.observe(playerPage, {
          attributes: true,
          attributeFilter: ['player-page-open', 'player-fullscreened']
        });
      }

      const tabsEl = document.querySelector(
        'ytmusic-player-page #side-panel tp-yt-paper-tabs, ytmusic-player-page div.side-panel tp-yt-paper-tabs'
      );
      if (tabsEl && tabsEl !== observedSidePanelTabs) {
        if (sidePanelTabsObserver) {
          sidePanelTabsObserver.disconnect();
          sidePanelTabsObserver = null;
        }
        observedSidePanelTabs = tabsEl;
        sidePanelTabsObserver = new MutationObserver(() => {
          scheduleBarTabsSync();
        });
        sidePanelTabsObserver.observe(tabsEl, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['selected', 'aria-selected', 'disabled', 'aria-disabled', 'class']
        });
      }
    }

    function ensureBarTabs() {
      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      if (!ctx.refs.barTabs) {
        ctx.refs.barTabs = el('div', {
          id: 'aura-bar-tabs',
          className: 'empty',
          role: 'tablist',
          'aria-label': tr('side.tabsAria')
        });
      }
      const leftControls = document.querySelector('ytmusic-player-bar .left-controls, ytmusic-player-bar #left-controls');
      if (leftControls && ctx.refs.barTabs.parentElement !== leftControls) {
        leftControls.appendChild(ctx.refs.barTabs);
      }
      ensureSidePanelHeader();
      attachSidePanelObservers();
      syncBarTabs();
    }

    function applyLanguage() {
      const tr = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);
      if (ctx.refs.barTabs) ctx.refs.barTabs.setAttribute('aria-label', tr('side.tabsAria'));
      if (ctx.refs.sidePanelCloseBtn) ctx.refs.sidePanelCloseBtn.title = tr('common.closeEsc');
      if (ctx.refs.sidePanelTitle) {
        ctx.refs.sidePanelTitle.textContent = isSidePanelOpen ? tr('side.titleQueue') : tr('side.titleUpNext');
      }
      barTabsSig = '';
      syncBarTabs();
    }

    return {
      isOpen,
      positionSidePanel,
      setSidePanelOpen,
      scheduleBarTabsSync,
      syncBarTabs,
      ensureBarTabs,
      applyLanguage
    };
  }

  window.__AuraSidePanel = { create };
})();
