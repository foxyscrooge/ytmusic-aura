(() => {
  'use strict';

  if (window.__AuraLyricsUI) return;

  const Utils = window.__AuraUtils;
  const Lyrics = window.__AuraLyrics || null;
  const PiP = window.__AuraPiP || null;
  if (!Utils) return;
  const { el, clearChildren, formatTime, formatOffset } = Utils;

  function create(ctx) {
    let lyricsState = {
      trackKey: '',
      canonicalKey: '',
      synced: [],
      plain: '',
      source: 'none',
      isMashup: false,
      isManual: false,
      loading: false,
      activeIndex: -1,
      renderedKey: '',
      needsInitialSnap: false,
      translationTrackKey: '',
      translationLoading: false,
      translatingTranslate: false,
      translatingRomanize: false,
      hasTranslations: false,
      hasRomanized: false,
      translations: [],
      romanized: [],
      lang: ''
    };

    let lyricsLoadSeq = 0;
    let translationReqSeq = 0;
    let pendingTranslateErrorToast = false;
    let manualSearchOpen = false;
    let manualSearchSeq = 0;
    let manualPickSeq = 0;
    let manualSearchPicking = false;

    const SOURCE_LABELS = {
      lrclib: 'LRCLIB',
      lastwave: 'Lastwave',
      karalyr: 'Karalyr',
      netease: 'NetEase',
      lyricsovh: 'Lyrics.ovh',
      dom: 'YouTube Music'
    };

    function getSourceDisplayName(source) {
      return SOURCE_LABELS[source] || (source ? String(source) : '');
    }
    let isManualLyricsScroll = false;
    let lyricsManualTimer = null;
    let lyricsSpring = null;
    let nativeLyricsPollTimer = null;
    let activeWordState = { lineIdx: -1, node: null, mainEl: null, words: [], spans: [], lastPcts: [], text: '' };
    let trackSwitchGuard = { active: false, switchedAt: 0, prevSrc: '', prevTime: 0, expectedVideoId: '' };
    let coverFlipTimer = null;
    let coverFlipRaf = null;
    let lyricsCloseTimer = null;
    let lyricsCloseRaf = null;
    let lyricsRevealTimer = null;
    let lastLyricsOpenAt = 0;
    let lastInterludeIdx = -1;
    let domLyricsOwnerKey = '';
    let domLyricsOwnerText = '';
    let staleDomLyricsText = '';
    let lastObservedTrackKey = '';

    function noteTrackChangedForDom(trackKey) {
      if (!trackKey || trackKey === lastObservedTrackKey) return;
      lastObservedTrackKey = trackKey;
      const rawDom = Lyrics && Lyrics.readRawLyricsDOM ? Lyrics.readRawLyricsDOM() : '';
      if (trackKey === domLyricsOwnerKey && domLyricsOwnerText) {
        staleDomLyricsText = '';
      } else if (rawDom) {
        staleDomLyricsText = rawDom;
      } else if (domLyricsOwnerText) {
        staleDomLyricsText = domLyricsOwnerText;
      }
    }

    function getState() {
      return lyricsState;
    }

    function resetState(trackKey, canonicalKey = '', options = {}) {
      lyricsLoadSeq += 1;
      translationReqSeq += 1;
      pendingTranslateErrorToast = false;
      if (manualSearchOpen) closeManualSearch();
      if (nativeLyricsPollTimer) {
        clearInterval(nativeLyricsPollTimer);
        nativeLyricsPollTimer = null;
      }
      noteTrackChangedForDom(trackKey);
      lyricsState = {
        trackKey: trackKey || '',
        canonicalKey: canonicalKey || trackKey || '',
        synced: [],
        plain: '',
        source: 'none',
        isMashup: false,
        isManual: false,
        loading: Boolean(options && options.loading),
        activeIndex: -1,
        renderedKey: '',
        needsInitialSnap: true,
        translationTrackKey: '',
        translationLoading: false,
        translatingTranslate: false,
        translatingRomanize: false,
        hasTranslations: false,
        hasRomanized: false,
        translations: [],
        romanized: [],
        lang: ''
      };
      syncTranslationLoadingUI();
      if (options && options.render) {
        renderLyricsPanel();
        if (PiP) PiP.syncLyrics({ lines: [], activeIndex: -1, hasSynced: false });
      }
    }

    function setLastLyricsOpenAt(ts) {
      lastLyricsOpenAt = ts;
    }

    function setLyricsSpring(spring) {
      lyricsSpring = spring;
    }

    function getLyricsSpring() {
      return lyricsSpring;
    }

    function isManualScroll() {
      return isManualLyricsScroll;
    }

    function getTrackSwitchGuard() {
      return trackSwitchGuard;
    }

    function createLyricsSpringEngine(scrollEl, bodyEl, options = {}) {
      const anchorRatio = typeof options.anchorRatio === 'number' ? options.anchorRatio : 0.37;
      const stiffness = typeof options.stiffness === 'number' ? options.stiffness : 115;
      const damping = typeof options.damping === 'number' ? options.damping : 21;
      const canAnimate = typeof options.canAnimate === 'function' ? options.canAnimate : () => true;

      let raf = null;
      let lastTs = 0;
      let pos = 0;
      let vel = 0;
      let target = 0;
      let lastIdx = -1;
      let cachedMaxScroll = 0;
      const lineStates = new Map();

      function clearLineOffsets() {
        for (const node of lineStates.keys()) {
          node.style.translate = '';
        }
        lineStates.clear();
      }

      function stop() {
        if (raf !== null) {
          cancelAnimationFrame(raf);
          raf = null;
        }
        lastTs = 0;
      }

      function computeTarget(idx) {
        const nodes = bodyEl && bodyEl.children;
        if (!scrollEl || !nodes || idx < 0 || idx >= nodes.length) return null;
        const node = nodes[idx];
        const clientH = scrollEl.clientHeight;
        cachedMaxScroll = Math.max(0, scrollEl.scrollHeight - clientH);
        const effectiveAnchor = clientH > 0 && clientH < 240 ? Math.max(anchorRatio, 0.46) : anchorRatio;
        const raw = node.offsetTop - clientH * effectiveAnchor + node.offsetHeight / 2;
        return Math.max(0, Math.min(cachedMaxScroll, raw));
      }

      function step(ts) {
        raf = null;
        if (!scrollEl || !bodyEl) {
          clearLineOffsets();
          return;
        }
        const now = ts || performance.now();
        const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
        lastTs = now;

        const acc = stiffness * (target - pos) - damping * vel;
        vel += acc * dt;
        pos += vel * dt;
        const maxScroll = cachedMaxScroll;
        if (pos < 0) { pos = 0; if (vel < 0) vel = 0; }
        else if (pos > maxScroll) { pos = maxScroll; if (vel > 0) vel = 0; }
        scrollEl.scrollTop = pos;

        let linesBusy = false;
        for (const [node, st] of lineStates.entries()) {
          if (!node.isConnected) {
            lineStates.delete(node);
            continue;
          }
          if (now < st.wakeAt) {
            const lag = Math.max(-28, Math.min(28, pos - st.pos));
            node.style.translate = `0 ${lag.toFixed(2)}px`;
            linesBusy = true;
            continue;
          }
          const lAcc = stiffness * (target - st.pos) - damping * st.vel;
          st.vel += lAcc * dt;
          st.pos += st.vel * dt;
          const dist = Math.abs(target - st.pos);
          if (dist < 0.4 && Math.abs(st.vel) < 2.2) {
            st.pos = target;
            st.vel = 0;
            node.style.translate = '';
            lineStates.delete(node);
          } else {
            const lag = Math.max(-28, Math.min(28, pos - st.pos));
            node.style.translate = `0 ${lag.toFixed(2)}px`;
            linesBusy = true;
          }
        }

        const containerDone = Math.abs(target - pos) < 0.35 && Math.abs(vel) < 2;
        if (containerDone && !linesBusy) {
          pos = target;
          vel = 0;
          scrollEl.scrollTop = target;
          clearLineOffsets();
          lastTs = 0;
          return;
        }

        raf = requestAnimationFrame(step);
      }

      function scrollToLine(idx, opts = {}) {
        const nextTarget = computeTarget(idx);
        if (nextTarget === null) return;
        lastIdx = idx;
        const immediate = Boolean(opts.immediate);
        const useWave = Boolean(opts.wave) && canAnimate();

        if (raf === null) {
          pos = scrollEl.scrollTop;
          vel = 0;
        }
        target = nextTarget;

        const jumpDist = Math.abs(target - pos);
        if (immediate || !canAnimate()) {
          stop();
          clearLineOffsets();
          pos = target;
          vel = 0;
          scrollEl.scrollTop = target;
          return;
        }

        if (!useWave || jumpDist > scrollEl.clientHeight * 0.85) {
          clearLineOffsets();
        } else {
          const nodes = bodyEl.children;
          const now = performance.now();
          const dir = target >= pos ? 1 : -1;
          const from = Math.max(0, idx - 5);
          const to = Math.min(nodes.length - 1, idx + 8);
          for (let i = from; i <= to; i += 1) {
            const node = nodes[i];
            const delta = (i - idx) * dir;
            const rank = Math.abs(i - idx);
            let delay = 0;
            if (i !== idx) {
              delay = delta > 0 ? rank * 34 : rank * 22;
              if (delay > 220) delay = 220;
            }
            const existing = lineStates.get(node);
            if (existing) {
              existing.wakeAt = now + delay;
            } else {
              lineStates.set(node, { pos, vel: 0, wakeAt: now + delay });
            }
          }
        }

        if (raf === null) {
          lastTs = 0;
          raf = requestAnimationFrame(step);
        }
      }

      function scrollToTop(opts = {}) {
        lastIdx = -1;
        target = 0;
        const immediate = Boolean(opts.immediate);
        if (immediate || !canAnimate()) {
          stop();
          clearLineOffsets();
          pos = 0;
          vel = 0;
          if (scrollEl) scrollEl.scrollTop = 0;
          return;
        }
        if (raf === null && scrollEl) {
          pos = scrollEl.scrollTop;
          vel = 0;
        }
        clearLineOffsets();
        if (raf === null) {
          lastTs = 0;
          raf = requestAnimationFrame(step);
        }
      }

      function reset() {
        stop();
        clearLineOffsets();
        lastIdx = -1;
        pos = 0;
        vel = 0;
        target = 0;
        if (scrollEl) scrollEl.scrollTop = 0;
      }

      function cancelForManualScroll() {
        stop();
        clearLineOffsets();
        if (scrollEl) {
          pos = scrollEl.scrollTop;
          target = pos;
        }
        vel = 0;
      }

      function recenter(immediate = false) {
        if (lastIdx >= 0) {
          scrollToLine(lastIdx, { immediate, wave: false });
        } else {
          scrollToTop({ immediate: true });
        }
      }

      return { scrollToLine, scrollToTop, reset, cancelForManualScroll, recenter, stop, clearLineOffsets };
    }

    function markTrackSwitchGuard(video, expectedVideoId = '') {
      const rawTime = ctx.getTrackPlaybackTime
        ? ctx.getTrackPlaybackTime(video, false)
        : (video ? (video.currentTime || 0) : 0);
      const prevTime = Number.isFinite(rawTime) ? rawTime : (video ? (video.currentTime || 0) : 0);
      const prevSrc = video ? (video.currentSrc || video.src || '') : '';
      const expVid = String(expectedVideoId || (ctx.getCurrentTrack && ctx.getCurrentTrack().videoId) || '').trim();
      const clock = ctx.readPlayerClock ? ctx.readPlayerClock(true) : null;
      const vidMismatch = Boolean(expVid && clock && clock.videoId && clock.videoId !== expVid);
      if (prevTime > 3 || vidMismatch) {
        trackSwitchGuard = {
          active: true,
          switchedAt: performance.now(),
          prevSrc,
          prevTime,
          expectedVideoId: expVid
        };
      } else {
        trackSwitchGuard.active = false;
      }
    }

    function clearTrackSwitchGuard() {
      trackSwitchGuard.active = false;
    }

    function getEffectiveLyricsTime(video) {
      if (!video) return 0;
      const currentTrack = ctx.getCurrentTrack();
      const clock = ctx.readPlayerClock ? ctx.readPlayerClock(false) : null;
      const calibrated = ctx.getTrackPlaybackTime ? ctx.getTrackPlaybackTime(video, false) : null;
      const curr = Number.isFinite(calibrated) ? calibrated : (video.currentTime || 0);
      if (!trackSwitchGuard.active) return curr;

      const elapsed = performance.now() - trackSwitchGuard.switchedAt;
      const vidMismatch = Boolean(clock && clock.videoId && currentTrack.videoId && clock.videoId !== currentTrack.videoId);
      if (vidMismatch && elapsed < 2500) {
        return 0;
      }

      const vidMatches = Boolean(clock && clock.videoId && currentTrack.videoId && clock.videoId === currentTrack.videoId);
      const timeReset = curr <= 3 || (trackSwitchGuard.prevTime > 3 && curr < trackSwitchGuard.prevTime - 1.5);
      const stillNearOldTime = trackSwitchGuard.prevTime > 3 && curr > 3 && Math.abs(curr - trackSwitchGuard.prevTime) < 2.5;
      const timedOut = elapsed > 3500;

      if (timeReset) {
        clearTrackSwitchGuard();
        return curr;
      }
      if (vidMatches && !stillNearOldTime && elapsed > 250) {
        clearTrackSwitchGuard();
        return curr;
      }
      if (timedOut) {
        clearTrackSwitchGuard();
        return curr;
      }
      return 0;
    }

    function enterManualLyricsScroll() {
      if (!isManualLyricsScroll) {
        isManualLyricsScroll = true;
        if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.add('is-manual-scroll');
        if (lyricsSpring) lyricsSpring.cancelForManualScroll();
      }
      if (lyricsManualTimer) clearTimeout(lyricsManualTimer);
      lyricsManualTimer = setTimeout(() => {
        exitManualLyricsScroll(true);
      }, 5000);
    }

    function exitManualLyricsScroll(shouldResync = false) {
      if (lyricsManualTimer) {
        clearTimeout(lyricsManualTimer);
        lyricsManualTimer = null;
      }
      isManualLyricsScroll = false;
      if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.remove('is-manual-scroll');
      if (shouldResync && ctx.isFullscreenOpen() && ctx.isLyricsOpen() && lyricsState.synced.length > 0 && lyricsSpring) {
        if (lyricsState.activeIndex >= 0) {
          lyricsSpring.scrollToLine(lyricsState.activeIndex, { immediate: false, wave: true });
        } else {
          lyricsSpring.scrollToTop({ immediate: false });
        }
      }
    }

    function resetInterludeDots(lineEl) {
      if (!lineEl || !lineEl.classList.contains('is-interlude')) return;
      const dots = lineEl.children;
      for (let d = 0; d < dots.length; d += 1) {
        dots[d].style.setProperty('--dot-lit', '0.28');
      }
    }

    function updateInterludeDots(curr, offset) {
      const lines = lyricsState.synced;
      const activeIdx = lyricsState.activeIndex;
      if (!Array.isArray(lines) || lines.length === 0) return;

      const line = activeIdx >= 0 ? lines[activeIdx] : null;
      if (!line || !line.isInterlude) {
        if (lastInterludeIdx >= 0) {
          const prevNode = ctx.refs.fsLyricsBody && ctx.refs.fsLyricsBody.children[lastInterludeIdx];
          resetInterludeDots(prevNode);
          lastInterludeIdx = -1;
          if (PiP && PiP.isOpen() && PiP.syncInterludeProgress) PiP.syncInterludeProgress(0);
        }
        return;
      }

      if (lastInterludeIdx !== activeIdx) {
        if (lastInterludeIdx >= 0) {
          const prevNode = ctx.refs.fsLyricsBody && ctx.refs.fsLyricsBody.children[lastInterludeIdx];
          resetInterludeDots(prevNode);
        }
        lastInterludeIdx = activeIdx;
      }

      const adjusted = (Number(curr) || 0) - (Number(offset) || 0);
      const dur = Math.max(0.5, (Number.isFinite(line.endTime) ? line.endTime : line.time + 5) - line.time);
      const progress = Math.max(0, Math.min(1, (adjusted - line.time) / dur));

      const node = ctx.refs.fsLyricsBody && ctx.refs.fsLyricsBody.children[activeIdx];
      if (node && node.classList.contains('is-interlude')) {
        const dots = node.children;
        for (let d = 0; d < dots.length; d += 1) {
          const segStart = d / 3;
          const local = Math.max(0, Math.min(1, (progress - segStart) * 3));
          const lit = 0.28 + local * 0.72;
          dots[d].style.setProperty('--dot-lit', lit.toFixed(3));
        }
      }

      if (PiP && PiP.isOpen() && PiP.syncInterludeProgress) {
        PiP.syncInterludeProgress(progress);
      }
    }

    function adjustLyricsOffset(delta) {
      const currentTrack = ctx.getCurrentTrack();
      if (!Lyrics || !currentTrack.trackKey) return;
      const next = Lyrics.getOffset(currentTrack.trackKey) + delta;
      Lyrics.setOffset(currentTrack.trackKey, next);
      updateLyricsOffsetLabel();
      updateActiveLyricLine(true, false);
    }

    function updateLyricsOffsetLabel() {
      const currentTrack = ctx.getCurrentTrack();
      if (!ctx.refs.fsLyricsOffsetVal || !Lyrics) return;
      const off = Lyrics.getOffset(currentTrack.trackKey);
      ctx.refs.fsLyricsOffsetVal.textContent = formatOffset(off);
    }

    function canAnimateLyrics() {
      const s = ctx.getSettings();
      if (!s.animations || s.ecoMode) return false;
      try {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      } catch (_err) { /* ignore */ }
      return true;
    }

    function resetCoverFlip() {
      if (coverFlipTimer !== null) {
        clearTimeout(coverFlipTimer);
        coverFlipTimer = null;
      }
      if (coverFlipRaf !== null) {
        cancelAnimationFrame(coverFlipRaf);
        coverFlipRaf = null;
      }
      if (ctx.refs.fsCoverWrap) {
        ctx.refs.fsCoverWrap.classList.remove('is-flipping');
        ctx.refs.fsCoverWrap.style.transition = '';
        ctx.refs.fsCoverWrap.style.translate = '';
        ctx.refs.fsCoverWrap.style.scale = '';
      }
    }

    function resetLyricsClosingState() {
      if (lyricsCloseTimer !== null) {
        clearTimeout(lyricsCloseTimer);
        lyricsCloseTimer = null;
      }
      if (lyricsCloseRaf !== null) {
        cancelAnimationFrame(lyricsCloseRaf);
        lyricsCloseRaf = null;
      }
      if (ctx.refs.fullscreen) ctx.refs.fullscreen.classList.remove('closing-lyrics');
      if (ctx.refs.fsLyricsPanel) {
        ctx.refs.fsLyricsPanel.classList.remove('is-closing-out');
        ctx.refs.fsLyricsPanel.style.position = '';
        ctx.refs.fsLyricsPanel.style.top = '';
        ctx.refs.fsLyricsPanel.style.left = '';
        ctx.refs.fsLyricsPanel.style.width = '';
        ctx.refs.fsLyricsPanel.style.height = '';
      }
    }

    function setCloseHandles(raf, timer) {
      lyricsCloseRaf = raf;
      lyricsCloseTimer = timer;
    }

    function clearLyricsReveal() {
      if (lyricsRevealTimer !== null) {
        clearTimeout(lyricsRevealTimer);
        lyricsRevealTimer = null;
      }
      if (ctx.refs.fsLyricsScroll) {
        ctx.refs.fsLyricsScroll.classList.remove('is-panel-revealing');
        ctx.refs.fsLyricsScroll.style.removeProperty('--aura-panel-delay');
      }
      if (ctx.refs.fsLyricsBody) {
        ctx.refs.fsLyricsBody.classList.remove('is-revealing');
        ctx.refs.fsLyricsBody.style.removeProperty('--aura-reveal-delay');
        const lines = ctx.refs.fsLyricsBody.querySelectorAll('.aura-lyric-line.is-revealing');
        for (let i = 0; i < lines.length; i += 1) {
          lines[i].classList.remove('is-revealing');
          lines[i].style.removeProperty('--aura-reveal-delay');
        }
      }
      if (ctx.refs.fsLyricsEmpty) {
        ctx.refs.fsLyricsEmpty.classList.remove('is-revealing');
        ctx.refs.fsLyricsEmpty.style.removeProperty('--aura-reveal-delay');
      }
    }

    function playLyricsReveal(baseDelay = 20) {
      if (!canAnimateLyrics() || !ctx.isFullscreenOpen() || !ctx.isLyricsOpen() || !ctx.refs.fsLyricsPanel || !ctx.refs.fsLyricsScroll) return;
      clearLyricsReveal();
      void ctx.refs.fsLyricsScroll.offsetWidth;

      const panelDelay = Math.max(0, Math.round(baseDelay - 35));
      ctx.refs.fsLyricsScroll.style.setProperty('--aura-panel-delay', `${panelDelay}ms`);
      ctx.refs.fsLyricsScroll.classList.add('is-panel-revealing');

      if (lyricsState.synced.length > 0 && ctx.refs.fsLyricsBody && ctx.refs.fsLyricsBody.classList.contains('is-synced')) {
        const nodes = ctx.refs.fsLyricsBody.children;
        const scrollTop = ctx.refs.fsLyricsScroll.scrollTop;
        const viewH = ctx.refs.fsLyricsScroll.clientHeight;
        let rank = 0;

        if (viewH > 0) {
          const minY = scrollTop - 120;
          const maxY = scrollTop + viewH + 160;
          for (let i = 0; i < nodes.length; i += 1) {
            const node = nodes[i];
            const top = node.offsetTop;
            const bottom = top + node.offsetHeight;
            if (bottom >= minY && top <= maxY) {
              const delay = Math.round(baseDelay + Math.min(320, rank * 38));
              node.style.setProperty('--aura-reveal-delay', `${delay}ms`);
              node.classList.add('is-revealing');
              rank += 1;
            }
          }
        } else {
          const activeIdx = Math.max(0, lyricsState.activeIndex);
          const from = Math.max(0, activeIdx - 4);
          const to = Math.min(nodes.length - 1, activeIdx + 7);
          for (let i = from; i <= to; i += 1) {
            const node = nodes[i];
            const delay = Math.round(baseDelay + Math.min(320, rank * 38));
            node.style.setProperty('--aura-reveal-delay', `${delay}ms`);
            node.classList.add('is-revealing');
            rank += 1;
          }
        }

        const maxDelay = Math.min(320, Math.max(0, rank - 1) * 38);
        lyricsRevealTimer = setTimeout(clearLyricsReveal, Math.round(baseDelay + maxDelay + 520));
        return;
      }

      if (Boolean(lyricsState.plain) && ctx.refs.fsLyricsBody) {
        ctx.refs.fsLyricsBody.style.setProperty('--aura-reveal-delay', `${Math.round(baseDelay)}ms`);
        ctx.refs.fsLyricsBody.classList.add('is-revealing');
        lyricsRevealTimer = setTimeout(clearLyricsReveal, Math.round(baseDelay + 500));
        return;
      }

      if (ctx.refs.fsLyricsEmpty) {
        ctx.refs.fsLyricsEmpty.style.setProperty('--aura-reveal-delay', `${Math.round(baseDelay)}ms`);
        ctx.refs.fsLyricsEmpty.classList.add('is-revealing');
        lyricsRevealTimer = setTimeout(clearLyricsReveal, Math.round(baseDelay + 400));
      }
    }

    function startCoverFlip(firstRect, durationMs = 540) {
      if (!ctx.refs.fsCoverWrap) return;
      const lastRect = ctx.refs.fsCoverWrap.getBoundingClientRect();
      if (firstRect.width <= 0 || lastRect.width <= 0 || lastRect.height <= 0) {
        ctx.refs.fsCoverWrap.style.transition = '';
        return;
      }

      const dx = (firstRect.left + firstRect.width / 2) - (lastRect.left + lastRect.width / 2);
      const dy = (firstRect.top + firstRect.height / 2) - (lastRect.top + lastRect.height / 2);
      const sx = firstRect.width / lastRect.width;
      const sy = firstRect.height / lastRect.height;

      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002) {
        ctx.refs.fsCoverWrap.style.transition = '';
        return;
      }

      ctx.refs.fsCoverWrap.style.translate = `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
      ctx.refs.fsCoverWrap.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
      void ctx.refs.fsCoverWrap.offsetWidth;

      coverFlipRaf = requestAnimationFrame(() => {
        coverFlipRaf = null;
        if (!ctx.refs.fsCoverWrap) return;
        ctx.refs.fsCoverWrap.style.transition = '';
        ctx.refs.fsCoverWrap.classList.add('is-flipping');
        ctx.refs.fsCoverWrap.style.translate = '0px 0px';
        ctx.refs.fsCoverWrap.style.scale = '1 1';
        coverFlipTimer = setTimeout(resetCoverFlip, durationMs + 60);
      });
    }

    function getEffectiveLyricTimeWithOffset() {
      const video = ctx.getActiveVideo();
      const offset = Lyrics ? Lyrics.getOffset(ctx.getCurrentTrack().trackKey) : 0;
      return getEffectiveLyricsTime(video) - offset;
    }

    function clearActiveWordFill() {
      if (activeWordState.mainEl && activeWordState.mainEl.isConnected) {
        if (activeWordState.text) activeWordState.mainEl.textContent = activeWordState.text;
      }
      if (activeWordState.node && activeWordState.node.isConnected) {
        activeWordState.node.classList.remove('has-word-fill');
      }
      activeWordState = { lineIdx: -1, node: null, mainEl: null, words: [], spans: [], lastPcts: [], text: '' };
    }

    function applyWordFillValues(effectiveLyricTime) {
      if (!Lyrics || !ctx.getSettings().lyricsWordFill) return;
      const { spans, words, lastPcts } = activeWordState;
      if (!spans.length || !words.length) return;
      const t = Number(effectiveLyricTime) || 0;
      for (let i = 0; i < spans.length; i += 1) {
        const fill = Lyrics.getWordFill(words[i], t);
        const pct = Math.max(0, Math.min(100, Math.round(fill * 50) * 2));
        if (pct === lastPcts[i]) continue;
        lastPcts[i] = pct;
        const span = spans[i];
        if (pct >= 100) {
          span.classList.add('done');
          span.style.setProperty('--w', '100%');
        } else {
          span.classList.remove('done');
          span.style.setProperty('--w', `${pct}%`);
        }
      }
    }

    function getCurrentLangTag() {
      return window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
    }

    function isTranslationReadyForCurrentLang() {
      const expectedKey = `${lyricsState.trackKey}|${getCurrentLangTag()}`;
      return Boolean(lyricsState.trackKey && lyricsState.translationTrackKey === expectedKey);
    }

    function getPrimaryRomanizedLine(idx) {
      if (!isTranslationReadyForCurrentLang()) return '';
      const rm = lyricsState.romanized || [];
      const raw = rm[idx] || '';
      if (!raw) return '';
      const langTag = getCurrentLangTag();
      return Lyrics && typeof Lyrics.formatRomanization === 'function'
        ? Lyrics.formatRomanization(raw, lyricsState.lang, langTag)
        : raw;
    }

    function getRomanizeMode() {
      const s = ctx.getSettings();
      if (s.lyricsRomanizeMode === 'off' || s.lyricsRomanizeMode === 'sub' || s.lyricsRomanizeMode === 'primary') {
        return s.lyricsRomanizeMode;
      }
      return s.lyricsRomanizePrimary ? 'primary' : 'off';
    }

    function getDisplayLineText(idx, fallbackText) {
      if (getRomanizeMode() === 'primary') {
        const roman = getPrimaryRomanizedLine(idx);
        if (roman) return roman;
      }
      return fallbackText;
    }

    function getPiPLinesPayload() {
      const hasSynced = lyricsState.synced.length > 0;
      const langTag = getCurrentLangTag();
      const usePrimaryRoman = Boolean(
        hasSynced
        && getRomanizeMode() === 'primary'
        && isTranslationReadyForCurrentLang()
        && Array.isArray(lyricsState.romanized)
        && lyricsState.romanized.some(Boolean)
      );
      const lines = usePrimaryRoman
        ? lyricsState.synced.map((line, idx) => {
          if (line.isInterlude) return line;
          const displayText = getDisplayLineText(idx, line.text);
          if (!displayText || displayText === line.text) return line;
          return { ...line, text: displayText, origText: line.text, overrideText: displayText };
        })
        : lyricsState.synced;
      const renderTag = `${lyricsState.trackKey}|${langTag}|${usePrimaryRoman ? 'rm1' : 'rm0'}`;
      return {
        lines,
        activeIndex: lyricsState.activeIndex,
        hasSynced,
        renderTag
      };
    }

    function syncPiPLyricsIfOpen() {
      if (!PiP || !PiP.isOpen()) return;
      PiP.syncLyrics(getPiPLinesPayload());
      if (lyricsState.synced.length > 0 && PiP.syncLyricsTime) {
        PiP.syncLyricsTime(getEffectiveLyricTimeWithOffset());
      }
    }

    function syncActiveWordFillForLine(activeIdx, effectiveLyricTime) {
      if (!ctx.getSettings().lyricsWordFill || !Lyrics || !ctx.refs.fsLyricsBody || !ctx.refs.fsLyricsBody.classList.contains('is-synced')) {
        clearActiveWordFill();
        return;
      }
      const line = activeIdx >= 0 ? lyricsState.synced[activeIdx] : null;
      const node = activeIdx >= 0 ? ctx.refs.fsLyricsBody.children[activeIdx] : null;
      if (!line || line.isInterlude || !node) {
        clearActiveWordFill();
        return;
      }
      const displayText = getDisplayLineText(activeIdx, line.text);
      if (activeWordState.lineIdx === activeIdx && activeWordState.node === node && activeWordState.text === displayText) {
        applyWordFillValues(effectiveLyricTime);
        return;
      }
      clearActiveWordFill();
      const mainEl = node.querySelector('.aura-lyric-main');
      if (!mainEl) return;
      const words = Lyrics.getWordTimings(line, displayText !== line.text ? displayText : null);
      if (!Array.isArray(words) || words.length === 0) return;

      clearChildren(mainEl);
      const spans = [];
      const lastPcts = [];
      for (let i = 0; i < words.length; i += 1) {
        const raw = String(words[i].text || '');
        const m = raw.match(/^(.*?)(\s*)$/);
        const main = m ? m[1] : raw;
        const ws = m ? m[2] : '';
        const span = document.createElement('span');
        span.className = 'aura-lyric-word';
        span.style.setProperty('--w', '0%');
        span.textContent = main || raw;
        mainEl.appendChild(span);
        if (ws) mainEl.appendChild(document.createTextNode(ws));
        spans.push(span);
        lastPcts.push(-1);
      }
      node.classList.add('has-word-fill');
      activeWordState = { lineIdx: activeIdx, node, mainEl, words, spans, lastPcts, text: displayText };
      applyWordFillValues(effectiveLyricTime);
    }

    function applySyncedTranslationsToDOM() {
      if (!ctx.refs.fsLyricsBody || !ctx.refs.fsLyricsBody.classList.contains('is-synced')) return;
      const settings = ctx.getSettings();
      const romanMode = getRomanizeMode();
      ctx.refs.fsLyricsBody.classList.toggle('show-translation', Boolean(settings.lyricsTranslate));
      ctx.refs.fsLyricsBody.classList.toggle('show-romanize-sub', romanMode === 'sub');
      ctx.refs.fsLyricsBody.classList.toggle('has-romanize-primary', romanMode === 'primary');
      const hasReadyData = isTranslationReadyForCurrentLang();
      const nodes = ctx.refs.fsLyricsBody.children;
      const tr = hasReadyData ? (lyricsState.translations || []) : [];
      const rm = hasReadyData ? (lyricsState.romanized || []) : [];
      let activeMainChanged = false;
      for (let i = 0; i < nodes.length && i < lyricsState.synced.length; i += 1) {
        const node = nodes[i];
        const line = lyricsState.synced[i];
        if (node.classList.contains('is-interlude') || !line) continue;
        const displayText = getDisplayLineText(i, line.text);
        const isReplaced = displayText !== line.text;
        const mainEl = node.querySelector('.aura-lyric-main');
        if (mainEl) {
          if (activeWordState.lineIdx === i && activeWordState.node === node) {
            if (activeWordState.text !== displayText) activeMainChanged = true;
          } else if (mainEl.textContent !== displayText) {
            mainEl.textContent = displayText;
          }
        }
        let trEl = node.querySelector('.aura-lyric-trans');
        let rmEl = node.querySelector('.aura-lyric-roman');
        // Primary mode swaps romanization to main and puts original below; sub mode shows romanization below; off hides it
        const formattedRm = rm[i] ? getPrimaryRomanizedLine(i) : '';
        const rTxt = isReplaced ? line.text : (romanMode === 'sub' ? formattedRm : '');
        if (rTxt) {
          if (!rmEl) {
            rmEl = el('span', { className: 'aura-lyric-roman', dir: 'auto', textContent: rTxt });
            if (trEl) node.insertBefore(rmEl, trEl);
            else node.appendChild(rmEl);
          } else if (rmEl.textContent !== rTxt) {
            rmEl.textContent = rTxt;
          }
        } else if (rmEl) {
          rmEl.remove();
        }
        const tTxt = settings.lyricsTranslate ? (tr[i] || '') : '';
        if (tTxt) {
          if (!trEl) {
            trEl = el('span', { className: 'aura-lyric-trans', dir: 'auto', textContent: tTxt });
            node.appendChild(trEl);
          } else if (trEl.textContent !== tTxt) {
            trEl.textContent = tTxt;
          }
        } else if (trEl) {
          trEl.remove();
        }
      }
      if (activeMainChanged || (settings.lyricsWordFill && lyricsState.activeIndex >= 0 && activeWordState.lineIdx === lyricsState.activeIndex && activeWordState.text !== getDisplayLineText(lyricsState.activeIndex, lyricsState.synced[lyricsState.activeIndex]?.text || ''))) {
        syncActiveWordFillForLine(lyricsState.activeIndex, getEffectiveLyricTimeWithOffset());
      }
      syncPiPLyricsIfOpen();
    }

    function renderPlainLyricsContent() {
      if (!ctx.refs.fsLyricsBody || !lyricsState.plain) return;
      const settings = ctx.getSettings();
      const romanMode = getRomanizeMode();
      const ready = isTranslationReadyForCurrentLang();
      const hasAnyTr = Boolean(lyricsState.translations && lyricsState.translations.some(Boolean));
      const hasAnyRm = Boolean(lyricsState.romanized && lyricsState.romanized.some(Boolean));
      const useTr = Boolean(settings.lyricsTranslate && ready && hasAnyTr);
      const useSubRm = Boolean(romanMode === 'sub' && ready && hasAnyRm);
      const usePrimaryRm = Boolean(romanMode === 'primary' && ready && hasAnyRm);
      clearChildren(ctx.refs.fsLyricsBody);
      if (!useTr && !useSubRm && !usePrimaryRm) {
        ctx.refs.fsLyricsBody.textContent = lyricsState.plain;
        ctx.refs.fsLyricsBody.classList.remove('show-translation', 'show-romanize-sub', 'has-romanize-primary');
        return;
      }
      const rawLines = lyricsState.plain.split(/\r?\n/);
      const tr = lyricsState.translations || [];
      const rm = lyricsState.romanized || [];
      ctx.refs.fsLyricsBody.classList.toggle('show-translation', useTr);
      ctx.refs.fsLyricsBody.classList.toggle('show-romanize-sub', useSubRm);
      ctx.refs.fsLyricsBody.classList.toggle('has-romanize-primary', usePrimaryRm);
      for (let i = 0; i < rawLines.length; i += 1) {
        const txt = rawLines[i];
        if (!txt.trim()) {
          ctx.refs.fsLyricsBody.appendChild(el('div', { className: 'aura-plain-gap' }));
          continue;
        }
        const displayText = getDisplayLineText(i, txt);
        const isReplaced = displayText !== txt;
        const lineDiv = el('div', { className: 'aura-plain-line', dir: 'auto' },
          el('div', { className: 'aura-lyric-main', textContent: displayText })
        );
        const formattedRm = rm[i] ? getPrimaryRomanizedLine(i) : '';
        const subLineText = isReplaced ? txt : (useSubRm ? formattedRm : '');
        if (subLineText) lineDiv.appendChild(el('div', { className: 'aura-lyric-roman', textContent: subLineText }));
        if (useTr && tr[i]) lineDiv.appendChild(el('div', { className: 'aura-lyric-trans', textContent: tr[i] }));
        ctx.refs.fsLyricsBody.appendChild(lineDiv);
      }
    }

    function syncTranslationLoadingUI() {
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const settings = ctx.getSettings();
      const romanMode = getRomanizeMode();
      const trBusy = Boolean(lyricsState.translatingTranslate && settings.lyricsTranslate);
      const rmBusy = Boolean(lyricsState.translatingRomanize && romanMode !== 'off');
      lyricsState.translationLoading = Boolean(lyricsState.translatingTranslate || lyricsState.translatingRomanize);

      if (ctx.refs.fsLyricsPanel) {
        ctx.refs.fsLyricsPanel.classList.toggle('is-translating', trBusy || rmBusy);
      }
      if (ctx.refs.fsLyricsTranslateBtn) {
        ctx.refs.fsLyricsTranslateBtn.classList.toggle('is-loading', trBusy);
        if (trBusy) ctx.refs.fsLyricsTranslateBtn.setAttribute('aria-busy', 'true');
        else ctx.refs.fsLyricsTranslateBtn.removeAttribute('aria-busy');
      }
      if (ctx.refs.fsLyricsTranslateLabel) {
        ctx.refs.fsLyricsTranslateLabel.textContent = trBusy ? tr('lyrics.translateLoading') : tr('lyrics.translateBtn');
      }
      if (ctx.refs.fsLyricsRomanizeBtn) {
        ctx.refs.fsLyricsRomanizeBtn.classList.toggle('is-loading', rmBusy);
        if (rmBusy) ctx.refs.fsLyricsRomanizeBtn.setAttribute('aria-busy', 'true');
        else ctx.refs.fsLyricsRomanizeBtn.removeAttribute('aria-busy');
      }
      if (ctx.refs.fsLyricsRomanizeLabel) {
        ctx.refs.fsLyricsRomanizeLabel.textContent = rmBusy
          ? tr('lyrics.romanizeLoading')
          : (romanMode === 'primary'
            ? tr('lyrics.romanizeBtnPrimary')
            : (romanMode === 'sub' ? tr('lyrics.romanizeBtnSub') : tr('lyrics.romanizeBtn')));
      }
    }

    async function ensureLyricsTranslation(options = {}) {
      const settings = ctx.getSettings();
      const wantTr = Boolean(settings.lyricsTranslate);
      const wantRm = getRomanizeMode() !== 'off';
      if (!Lyrics || (!wantTr && !wantRm)) return;
      const wantKey = lyricsState.trackKey;
      const targetLang = getCurrentLangTag();
      const translationCacheKey = `${wantKey}|${targetLang}`;
      if (!wantKey || lyricsState.loading) return;
      const hasSynced = lyricsState.synced.length > 0;
      const hasPlain = Boolean(lyricsState.plain);
      if (!hasSynced && !hasPlain) return;

      const sameKey = lyricsState.translationTrackKey === translationCacheKey;
      const needTr = wantTr && !(sameKey && lyricsState.hasTranslations) && !lyricsState.translatingTranslate;
      const needRm = wantRm && !(sameKey && lyricsState.hasRomanized) && !lyricsState.translatingRomanize;
      if (!needTr && !needRm) {
        if (options && options.userTriggered && (lyricsState.translatingTranslate || lyricsState.translatingRomanize)) {
          pendingTranslateErrorToast = true;
        }
        return;
      }

      const texts = hasSynced
        ? lyricsState.synced.map((l) => (l.isInterlude ? '' : l.text))
        : lyricsState.plain.split(/\r?\n/);

      const mySeq = translationReqSeq;
      if (options && options.userTriggered) pendingTranslateErrorToast = true;
      if (needTr) lyricsState.translatingTranslate = true;
      if (needRm) lyricsState.translatingRomanize = true;
      syncTranslationLoadingUI();

      let res = null;
      try {
        res = await Lyrics.translateLines(wantKey, texts, targetLang, {
          needTranslate: needTr,
          needRomanize: needRm
        });
      } finally {
        if (mySeq === translationReqSeq && lyricsState.trackKey === wantKey) {
          if (needTr) lyricsState.translatingTranslate = false;
          if (needRm) lyricsState.translatingRomanize = false;
          syncTranslationLoadingUI();
        }
      }

      if (mySeq !== translationReqSeq || lyricsState.trackKey !== wantKey) return;
      const shouldToastError = pendingTranslateErrorToast;
      pendingTranslateErrorToast = false;
      if (!res || !res.ok) {
        if (shouldToastError && ctx.showToast) {
          const I18n = window.__AuraI18n;
          ctx.showToast(I18n ? I18n.t('lyrics.translateError') : 'Could not translate lyrics right now');
        }
        return;
      }

      const prevSameKey = lyricsState.translationTrackKey === translationCacheKey;
      lyricsState.translationTrackKey = translationCacheKey;
      lyricsState.translations = Array.isArray(res.translations)
        ? res.translations
        : (prevSameKey ? lyricsState.translations : []);
      lyricsState.romanized = Array.isArray(res.romanized)
        ? res.romanized
        : (prevSameKey ? lyricsState.romanized : []);
      lyricsState.hasTranslations = Boolean(
        res.hasTranslations || (prevSameKey && lyricsState.hasTranslations)
      );
      lyricsState.hasRomanized = Boolean(
        res.hasRomanized || (prevSameKey && lyricsState.hasRomanized)
      );
      lyricsState.lang = res.lang || (prevSameKey ? lyricsState.lang : '');

      if (hasSynced) {
        applySyncedTranslationsToDOM();
        if (lyricsSpring && !isManualLyricsScroll && ctx.isFullscreenOpen() && ctx.isLyricsOpen() && lyricsState.activeIndex >= 0) {
          lyricsSpring.scrollToLine(lyricsState.activeIndex, { immediate: false, wave: false });
        }
      } else if (hasPlain) {
        renderPlainLyricsContent();
      }
      syncTranslationLoadingUI();
    }

    function renderLyricsPanel() {
      if (!ctx.refs.fsLyricsBody || !ctx.refs.fsLyricsEmpty) return;

      const settings = ctx.getSettings();
      const hasSynced = lyricsState.synced.length > 0;
      const hasPlain = Boolean(lyricsState.plain);

      if (ctx.refs.fsLyricsPanel) {
        ctx.refs.fsLyricsPanel.classList.toggle('is-loading', Boolean(lyricsState.loading));
        ctx.refs.fsLyricsPanel.classList.toggle('has-translate-active', Boolean(settings.lyricsTranslate || getRomanizeMode() !== 'off'));
      }
      syncTranslationLoadingUI();
      if (ctx.refs.fsLyricsTranslateBtn) {
        ctx.refs.fsLyricsTranslateBtn.classList.toggle('active', Boolean(settings.lyricsTranslate));
        ctx.refs.fsLyricsTranslateBtn.style.display = (hasSynced || hasPlain) ? 'inline-flex' : 'none';
      }
      if (ctx.refs.fsLyricsRomanizeBtn) {
        const romanMode = getRomanizeMode();
        ctx.refs.fsLyricsRomanizeBtn.classList.toggle('active', romanMode !== 'off');
        ctx.refs.fsLyricsRomanizeBtn.classList.toggle('is-romanize-sub', romanMode === 'sub');
        ctx.refs.fsLyricsRomanizeBtn.classList.toggle('is-romanize-primary', romanMode === 'primary');
        ctx.refs.fsLyricsRomanizeBtn.style.display = (hasSynced || hasPlain) ? 'inline-flex' : 'none';
      }
      if (ctx.refs.fsLyricsManualBtn) {
        ctx.refs.fsLyricsManualBtn.classList.toggle('has-manual-binding', Boolean(lyricsState.isManual));
        ctx.refs.fsLyricsManualBtn.classList.toggle('active', Boolean(manualSearchOpen));
      }
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const langTag = I18n ? I18n.getLang() : 'en';
      const expectedTranslationKey = `${lyricsState.trackKey}|${langTag}`;
      if (ctx.refs.fsLyricsSource) {
        if (lyricsState.loading) {
          ctx.refs.fsLyricsSource.textContent = tr('lyrics.sourceLoading');
        } else if (lyricsState.source && lyricsState.source !== 'none') {
          const providerName = getSourceDisplayName(lyricsState.source);
          let suffix = '';
          if (lyricsState.isManual) {
            suffix = hasSynced
              ? `${tr('lyrics.sourceSyncedSuffix')} · ${tr('lyrics.sourceManualSuffix')}`
              : tr('lyrics.sourceManualSuffix');
          } else if (lyricsState.isMashup) {
            suffix = hasSynced
              ? `${tr('lyrics.sourceSyncedSuffix')} · ${tr('lyrics.sourceMashupSuffix')}`
              : tr('lyrics.sourceMashupSuffix');
          } else if (hasSynced) {
            suffix = tr('lyrics.sourceSyncedSuffix');
          }
          ctx.refs.fsLyricsSource.textContent = suffix ? `${providerName} · ${suffix}` : providerName;
        } else {
          ctx.refs.fsLyricsSource.textContent = tr('lyrics.sourceFull');
        }
      }
      if (ctx.refs.fsLyricsOffsetWrap) {
        ctx.refs.fsLyricsOffsetWrap.style.display = hasSynced ? 'inline-flex' : 'none';
      }
      updateLyricsOffsetLabel();
      updateManualBoundBar();

      const renderKey = `${langTag}|${lyricsState.trackKey}|${lyricsState.loading}|${lyricsState.source}|${lyricsState.isMashup}|${lyricsState.isManual}|${lyricsState.synced.length}|${lyricsState.plain.slice(0, 32)}`;
      if (renderKey === lyricsState.renderedKey) return;
      lyricsState.renderedKey = renderKey;

      if (lyricsSpring) lyricsSpring.reset();
      clearActiveWordFill();
      exitManualLyricsScroll(false);
      lastInterludeIdx = -1;
      clearChildren(ctx.refs.fsLyricsBody);
      if (ctx.refs.fsLyricsScroll) ctx.refs.fsLyricsScroll.scrollTop = 0;

      if (lyricsState.loading && !hasSynced && !hasPlain) {
        ctx.refs.fsLyricsBody.style.display = 'none';
        ctx.refs.fsLyricsEmpty.style.display = 'flex';
        if (ctx.refs.fsLyricsEmptyMsg) ctx.refs.fsLyricsEmptyMsg.textContent = tr('lyrics.searching');
        if (ctx.isFullscreenOpen() && ctx.isLyricsOpen()) {
          const remainingDelay = Math.max(20, 130 - (performance.now() - lastLyricsOpenAt));
          playLyricsReveal(remainingDelay);
        }
        return;
      }

      if (hasSynced) {
        ctx.refs.fsLyricsBody.style.display = 'flex';
        ctx.refs.fsLyricsBody.classList.add('is-synced');
        const romanMode = getRomanizeMode();
        ctx.refs.fsLyricsBody.classList.toggle('show-translation', Boolean(settings.lyricsTranslate));
        ctx.refs.fsLyricsBody.classList.toggle('show-romanize-sub', romanMode === 'sub');
        ctx.refs.fsLyricsBody.classList.toggle('has-romanize-primary', romanMode === 'primary');
        ctx.refs.fsLyricsEmpty.style.display = 'none';
        lyricsState.synced.forEach((line, idx) => {
          if (line.isInterlude) {
            const dotBtn = el('button', {
              type: 'button',
              className: 'aura-lyric-line is-interlude upcoming',
              dataset: { idx: String(idx), dist: '4' },
              'aria-label': tr('lyrics.interludeAria'),
              title: tr('lyrics.jumpTo', { time: formatTime(line.time) }),
              onClick: () => {
                exitManualLyricsScroll(false);
                ctx.seekTo(line.time);
              }
            },
            el('span', { className: 'aura-interlude-dot' }),
            el('span', { className: 'aura-interlude-dot' }),
            el('span', { className: 'aura-interlude-dot' }));
            ctx.refs.fsLyricsBody.appendChild(dotBtn);
          } else {
            const lineBtn = el('button', {
              type: 'button',
              className: 'aura-lyric-line upcoming',
              dir: 'auto',
              dataset: { idx: String(idx), dist: '4' },
              title: tr('lyrics.jumpTo', { time: formatTime(line.time) }),
              onClick: () => {
                exitManualLyricsScroll(false);
                ctx.seekTo(line.time);
              }
            },
            el('span', { className: 'aura-lyric-main', textContent: getDisplayLineText(idx, line.text) }));
            ctx.refs.fsLyricsBody.appendChild(lineBtn);
          }
        });
        if (lyricsState.translationTrackKey === expectedTranslationKey) {
          applySyncedTranslationsToDOM();
        }
        if (settings.lyricsTranslate || getRomanizeMode() !== 'off') {
          ensureLyricsTranslation();
        }
        lyricsState.activeIndex = -2;
        lyricsState.needsInitialSnap = true;
        updateActiveLyricLine(true, true);
        if (ctx.isFullscreenOpen() && ctx.isLyricsOpen()) {
          const remainingDelay = Math.max(20, 130 - (performance.now() - lastLyricsOpenAt));
          playLyricsReveal(remainingDelay);
        }
        return;
      }

      if (hasPlain) {
        ctx.refs.fsLyricsBody.style.display = 'block';
        ctx.refs.fsLyricsBody.classList.remove('is-synced');
        ctx.refs.fsLyricsEmpty.style.display = 'none';
        renderPlainLyricsContent();
        if (settings.lyricsTranslate || getRomanizeMode() !== 'off') {
          ensureLyricsTranslation();
        }
        if (ctx.refs.fsLyricsScroll) ctx.refs.fsLyricsScroll.scrollTop = 0;
        if (ctx.isFullscreenOpen() && ctx.isLyricsOpen()) {
          const remainingDelay = Math.max(20, 130 - (performance.now() - lastLyricsOpenAt));
          playLyricsReveal(remainingDelay);
        }
        return;
      }

      ctx.refs.fsLyricsBody.style.display = 'none';
      ctx.refs.fsLyricsBody.classList.remove('is-synced', 'show-translation', 'show-romanize-sub', 'has-romanize-primary');
      ctx.refs.fsLyricsEmpty.style.display = 'flex';
      if (ctx.refs.fsLyricsEmptyMsg) ctx.refs.fsLyricsEmptyMsg.textContent = tr('lyrics.notFound');
      if (ctx.isFullscreenOpen() && ctx.isLyricsOpen()) {
        const remainingDelay = Math.max(20, 130 - (performance.now() - lastLyricsOpenAt));
        playLyricsReveal(remainingDelay);
      }
    }

    function updateActiveLyricLine(forceScroll = false, immediate = false) {
      if (!Lyrics || lyricsState.synced.length === 0) return;
      const currentTrack = ctx.getCurrentTrack();
      if (currentTrack.trackKey && lyricsState.trackKey && lyricsState.trackKey !== currentTrack.trackKey) return;
      if (currentTrack.canonicalKey && lyricsState.canonicalKey && lyricsState.canonicalKey !== currentTrack.canonicalKey) return;
      const video = ctx.getActiveVideo();
      const curr = getEffectiveLyricsTime(video);
      const offset = Lyrics.getOffset(currentTrack.trackKey);
      const effectiveLyricTime = curr - offset;
      const activeIdx = Lyrics.getActiveIndex(lyricsState.synced, curr, offset);

      const mustSnapNow = Boolean(lyricsState.needsInitialSnap && ctx.isLyricsOpen() && ctx.isFullscreenOpen());
      if (activeIdx === lyricsState.activeIndex && !forceScroll && !mustSnapNow) return;
      const shouldSnap = immediate || lyricsState.needsInitialSnap;
      lyricsState.activeIndex = activeIdx;

      if (ctx.refs.fsLyricsBody && ctx.refs.fsLyricsBody.classList.contains('is-synced')) {
        const nodes = ctx.refs.fsLyricsBody.children;
        for (let i = 0; i < nodes.length; i += 1) {
          const n = nodes[i];
          const isActive = i === activeIdx;
          const isPast = activeIdx >= 0 && i < activeIdx;
          n.classList.toggle('active', isActive);
          n.classList.toggle('past', isPast);
          n.classList.toggle('upcoming', activeIdx < 0 || i > activeIdx);
          const dist = activeIdx >= 0 ? Math.min(4, Math.abs(i - activeIdx)) : Math.min(4, i);
          n.dataset.dist = String(dist);
        }

        syncActiveWordFillForLine(activeIdx, effectiveLyricTime);

        if (ctx.isLyricsOpen() && ctx.isFullscreenOpen() && !isManualLyricsScroll && lyricsSpring) {
          if (activeIdx >= 0 && nodes[activeIdx]) {
            lyricsSpring.scrollToLine(activeIdx, { immediate: shouldSnap, wave: !shouldSnap });
            lyricsState.needsInitialSnap = false;
          } else if (activeIdx < 0) {
            lyricsSpring.scrollToTop({ immediate: shouldSnap });
            lyricsState.needsInitialSnap = false;
          }
        }
      }

      updateInterludeDots(curr, offset);

      if (PiP && PiP.isOpen()) {
        PiP.syncLyrics(getPiPLinesPayload());
        if (PiP.syncLyricsTime) PiP.syncLyricsTime(effectiveLyricTime);
      }
    }

    function tryTriggerNativeLyricsBackground(expectedKey, expectedCanonical = '', expectedSeq = lyricsLoadSeq) {
      if (ctx.isSidePanelOpen() || !Lyrics) return;
      if (nativeLyricsPollTimer) {
        clearInterval(nativeLyricsPollTimer);
        nativeLyricsPollTimer = null;
      }
      const cur = ctx.getCurrentTrack();
      const wantKey = expectedKey || cur.trackKey;
      const wantCanonical = expectedCanonical || cur.canonicalKey || wantKey;
      if (!wantKey) return;
      const lyricsTab = Lyrics.findNativeLyricsTab ? Lyrics.findNativeLyricsTab() : null;
      if (lyricsTab && Lyrics.isNativeLyricsTabEnabled && Lyrics.isNativeLyricsTabEnabled(lyricsTab)) {
        lyricsTab.click();
        let tries = 0;
        nativeLyricsPollTimer = setInterval(() => {
          tries += 1;
          const latest = ctx.getCurrentTrack();
          const trackMismatch = latest.trackKey !== wantKey
            || (latest.canonicalKey && wantCanonical && latest.canonicalKey !== wantCanonical);
          if (expectedSeq !== lyricsLoadSeq || trackMismatch || lyricsState.synced.length > 0 || ctx.isSidePanelOpen()) {
            clearInterval(nativeLyricsPollTimer);
            nativeLyricsPollTimer = null;
            return;
          }
          const domPlain = Lyrics.extractLyricsFromDOM({
            requireSelected: true,
            staleText: staleDomLyricsText
          });
          if (domPlain) {
            clearInterval(nativeLyricsPollTimer);
            nativeLyricsPollTimer = null;
            domLyricsOwnerKey = wantKey;
            domLyricsOwnerText = domPlain;
            staleDomLyricsText = '';
            lyricsState = {
              ...lyricsState,
              trackKey: wantKey,
              canonicalKey: wantCanonical,
              synced: [],
              plain: domPlain,
              source: 'dom',
              loading: false,
              activeIndex: -1,
              renderedKey: '',
              needsInitialSnap: true
            };
            renderLyricsPanel();
          } else if (tries >= 8) {
            clearInterval(nativeLyricsPollTimer);
            nativeLyricsPollTimer = null;
          }
        }, 400);
      }
    }

    function getCurrentTrackDuration() {
      const currentTrack = ctx.getCurrentTrack();
      const video = ctx.getVideo();
      const clock = ctx.readPlayerClock ? ctx.readPlayerClock(true) : null;
      const vidMismatch = Boolean(clock && clock.videoId && currentTrack.videoId && clock.videoId !== currentTrack.videoId);
      if (!vidMismatch) {
        if (clock && Number.isFinite(clock.duration) && clock.duration > 0) {
          return clock.duration;
        }
        if (!trackSwitchGuard.active && video && Number.isFinite(video.duration) && video.duration > 0) {
          return video.duration;
        }
      }
      return 0;
    }

    async function loadLyricsForCurrentTrack(force = false) {
      const currentTrack = ctx.getCurrentTrack();
      const isEmpty = window.__AuraI18n ? window.__AuraI18n.isEmptyTrackTitle(currentTrack.title) : (!currentTrack.title || currentTrack.title === 'Трек не выбран' || currentTrack.title === 'No track selected');
      if (!Lyrics || !currentTrack.trackKey || isEmpty) return;
      const wantKey = currentTrack.trackKey;
      const wantCanonical = currentTrack.canonicalKey || wantKey;
      noteTrackChangedForDom(wantKey);
      const duration = getCurrentTrackDuration();

      if (nativeLyricsPollTimer) {
        clearInterval(nativeLyricsPollTimer);
        nativeLyricsPollTimer = null;
      }

      if (!force && lyricsState.trackKey === wantKey && lyricsState.canonicalKey === wantCanonical && (lyricsState.loading || lyricsState.source !== 'none')) {
        renderLyricsPanel();
        return;
      }

      const reqSeq = ++lyricsLoadSeq;
      translationReqSeq += 1;
      pendingTranslateErrorToast = false;
      lyricsState = {
        trackKey: wantKey,
        canonicalKey: wantCanonical,
        synced: [],
        plain: '',
        source: 'none',
        isMashup: false,
        isManual: false,
        loading: true,
        activeIndex: -1,
        renderedKey: '',
        needsInitialSnap: true,
        translationTrackKey: '',
        translationLoading: false,
        translatingTranslate: false,
        translatingRomanize: false,
        hasTranslations: false,
        hasRomanized: false,
        translations: [],
        romanized: [],
        lang: ''
      };
      syncTranslationLoadingUI();
      renderLyricsPanel();
      if (PiP) PiP.syncLyrics({ lines: [], activeIndex: -1, hasSynced: false });

      const res = await Lyrics.fetchLyrics({
        trackKey: wantKey,
        cacheKey: wantCanonical,
        videoId: currentTrack.videoId || '',
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        duration,
        force
      });

      if (reqSeq !== lyricsLoadSeq) return;
      const latestTrack = ctx.getCurrentTrack();
      const latestCanonical = latestTrack.canonicalKey || latestTrack.trackKey;
      if (latestTrack.trackKey !== wantKey || latestCanonical !== wantCanonical) {
        if (lyricsState.trackKey === wantKey && (ctx.isLyricsOpen() || (PiP && PiP.isOpen()))) {
          loadLyricsForCurrentTrack(false);
        }
        return;
      }

      let finalRes = res;
      if (finalRes.source === 'none') {
        const domPlain = Lyrics.extractLyricsFromDOM({
          requireSelected: true,
          staleText: staleDomLyricsText
        });
        if (domPlain) {
          domLyricsOwnerKey = wantKey;
          domLyricsOwnerText = domPlain;
          staleDomLyricsText = '';
          finalRes = { synced: [], plain: domPlain, source: 'dom', isMashup: false, isManual: false };
        } else {
          tryTriggerNativeLyricsBackground(wantKey, wantCanonical, reqSeq);
        }
      }

      if (reqSeq !== lyricsLoadSeq) return;
      lyricsState = {
        trackKey: wantKey,
        canonicalKey: wantCanonical,
        synced: finalRes.synced || [],
        plain: finalRes.plain || '',
        source: finalRes.source || 'none',
        isMashup: Boolean(finalRes.isMashup),
        isManual: Boolean(finalRes.isManual),
        loading: false,
        activeIndex: -1,
        renderedKey: '',
        needsInitialSnap: true,
        translationTrackKey: '',
        translationLoading: false,
        translatingTranslate: false,
        translatingRomanize: false,
        hasTranslations: false,
        hasRomanized: false,
        translations: [],
        romanized: [],
        lang: ''
      };
      renderLyricsPanel();
      if (PiP) {
        PiP.syncLyrics(getPiPLinesPayload());
      }
    }

    /* ---------- Manual Lyrics Search (bound to videoId) ---------- */

    function isManualSearchOpen() {
      return manualSearchOpen;
    }

    function updateManualBoundBar() {
      if (!ctx.refs.fsLyricsSearchBoundBar) return;
      const cur = ctx.getCurrentTrack();
      const wantCanonical = cur.canonicalKey || cur.trackKey || '';
      const hasManual = Boolean(
        lyricsState.isManual || (Lyrics && Lyrics.hasManualLyrics && Lyrics.hasManualLyrics(cur.videoId, wantCanonical))
      );
      ctx.refs.fsLyricsSearchBoundBar.style.display = hasManual ? 'flex' : 'none';
    }

    const UI_MASHUP_RE = /(mashup|мешап|мэшап|remix|ремикс|bootleg|бутлег|slowed|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer|думер|для\s+думеров|8d\s*audio|bass\s*boost|перезалив|reupload|×|\bvs\.?\b|\s[xх]\s|\s\+\s|\s\/\s)/i;
    const UI_MASHUP_SEP_RE = /\s*(?:×|\bvs\.?\b|\s+[xх]\s+|\s+\+\s+|\s+\/\s+|\s+&\s+|\s*,\s*|\s+(?:и|and|und)\s+)\s*/i;
    const UI_ARTIST_SPLIT_RE = /\s*(?:,|;|&|×|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b|\bund\b|\s+и\s+|\by\b|\bet\b|\s+[xх]\s+)\s*/i;

    function splitUiArtists(rawArtist) {
      const src = String(rawArtist || '').trim();
      if (!src) return [];
      const out = [];
      const seen = new Set();
      for (const part of src.split(UI_ARTIST_SPLIT_RE)) {
        const clean = part.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim();
        if (clean.length < 2) continue;
        const k = clean.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(clean);
      }
      return out;
    }
    const UI_QUERY_STOPWORDS = new Set([
      'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'feat', 'prod', 'edit', 'mix', 'version', 'official', 'audio', 'video', 'music', 'song', 'track', 'full',
      'для', 'про', 'под', 'над', 'без', 'или', 'как', 'что', 'это', 'версия', 'песня', 'трек', 'клип', 'текст'
    ]);
    const UI_LEADING_ARTICLES = new Set(['the', 'a', 'an', 'la', 'le', 'les', 'el', 'los', 'las', 'de', 'da', 'do']);

    function stripUiMashupNoise(raw) {
      return String(raw || '')
        .replace(/[\(\[\{][^)\]\}]*(mashup|мешап|мэшап|remix|ремикс|bootleg|slowed|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer|думер|8d|bass\s*boost|official|lyrics?|audio|video|hd|4k|mv|edit|version|версия|перезалив|tiktok|full)[^)\]\}]*[\)\]\}]/gi, ' ')
        .replace(/\b(mashup|remix|bootleg|slowed(\s*\+?\s*reverb)?|reverb|sped\s*up|speed\s*up|nightcore|daycore|doomer(\s*wave)?|8d\s*audio|bass\s*boosted?|reupload|tiktok\s*version|lyric\s*video|lyrics|official\s*(music\s*)?(video|audio))\b/gi, ' ')
        .replace(/(^|[\s\-–—|])(мешап|мэшап|ремикс|бутлег|для\s+думеров|думеров|думерская\s+версия|думер|перезалив|фан[- ]?версия|текст\s+песни|клип|версия)(?=$|[\s\-–—|.,!?])/gi, ' ')
        .replace(/[«»"'""„]/g, ' ')
        .replace(/\s*\|\s*.*$/, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/^[\s\-–—:,+]+|[\s\-–—:,+]+$/g, '')
        .trim();
    }

    function splitUiScriptBoundary(segment) {
      const words = String(segment || '').trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) return null;
      const isCyr = (w) => /[\u0400-\u04ff]/.test(w);
      const isLat = (w) => /[a-zA-Z]/.test(w);
      for (let i = 1; i < words.length; i += 1) {
        const prev = words[i - 1];
        const curr = words[i];
        if ((isLat(prev) && isCyr(curr)) || (isCyr(prev) && isLat(curr))) {
          return { head: words.slice(0, i).join(' '), tail: words.slice(i).join(' ') };
        }
      }
      return null;
    }

    function buildManualQuerySuggestions(track) {
      if (!track) return [];
      const rawTitle = String(track.title || '').trim();
      const rawArtist = String(track.artist || '').trim();
      if (!rawTitle && !rawArtist) return [];

      const out = [];
      const seen = new Set();
      const push = (str) => {
        const s = String(str || '').replace(/\s{2,}/g, ' ').trim();
        if (!s || s.length < 2) return;
        const key = s.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push(s);
      };

      const isMashupLike = UI_MASHUP_RE.test(`${rawTitle} ${rawArtist}`);
      if (isMashupLike) {
        const cleaned = stripUiMashupNoise(rawTitle);
        const parts = cleaned
          .split(UI_MASHUP_SEP_RE)
          .map((p) => p.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim())
          .filter(Boolean);
        const tails = [];

        if (parts.length >= 2) {
          const structuredSplitParts = new Set();

          for (let i = 0; i < parts.length; i += 1) {
            const dashMatch = parts[i].match(/^(.+?)\s+[-–—]\s+(.+)$/);
            if (dashMatch) {
              structuredSplitParts.add(i);
              const dArtist = dashMatch[1].trim();
              const dTitle = dashMatch[2].trim();
              for (let j = 0; j < parts.length; j += 1) {
                if (j !== i && parts[j].split(/\s+/).length <= 3) {
                  push(`${parts[j]} ${dTitle}`);
                }
              }
              push(`${dArtist} ${dTitle}`);
              tails.push(dTitle);
            }
          }

          for (let i = 0; i < parts.length; i += 1) {
            const scriptSplit = splitUiScriptBoundary(parts[i]);
            if (scriptSplit) {
              structuredSplitParts.add(i);
              for (let j = 0; j < parts.length; j += 1) {
                if (j !== i && parts[j].split(/\s+/).length <= 3) {
                  push(`${parts[j]} ${scriptSplit.tail}`);
                }
              }
              push(`${scriptSplit.head} ${scriptSplit.tail}`);
              tails.push(scriptSplit.tail);
            }
          }

          for (let i = 0; i < parts.length; i += 1) {
            if (structuredSplitParts.has(i)) continue;
            const pWords = parts[i].split(/\s+/).filter(Boolean);
            if (pWords.length < 3) continue;
            const tail1 = pWords.slice(-1).join(' ');
            const tail2 = pWords.slice(-2).join(' ');
            const tail1Good = tail1.length >= 3 && !UI_QUERY_STOPWORDS.has(tail1.toLowerCase());
            for (let j = 0; j < parts.length; j += 1) {
              if (j === i) continue;
              if (parts[j].split(/\s+/).length <= 2) {
                if (pWords.length === 3 && tail1Good) {
                  push(`${parts[j]} ${tail1}`);
                  push(`${parts[j]} ${tail2}`);
                } else {
                  push(`${parts[j]} ${tail2}`);
                  if (tail1Good) push(`${parts[j]} ${tail1}`);
                }
              }
            }
            if (tail1Good) tails.push(tail1);
            tails.push(tail2);
          }

          for (const t of tails) push(t);
          for (const p of parts) {
            if (p.split(/\s+/).length >= 2) push(p);
          }
          if (out.length === 0) push(parts.join(' '));
        } else if (cleaned) {
          const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
          if (dashMatch) {
            push(`${dashMatch[1]} ${dashMatch[2]}`);
            tails.push(dashMatch[2].trim());
          }
          const scriptSplit = splitUiScriptBoundary(cleaned);
          if (scriptSplit) {
            const headWords = scriptSplit.head.split(/\s+/).filter(Boolean);
            if (headWords.length >= 2) {
              const firstChunk = (UI_LEADING_ARTICLES.has(headWords[0].toLowerCase()) && headWords.length >= 3)
                ? headWords.slice(0, 2).join(' ')
                : headWords[0];
              push(`${firstChunk} ${scriptSplit.tail}`);
              if (headWords.length >= 3) push(`${headWords.slice(-2).join(' ')} ${scriptSplit.tail}`);
            }
            push(`${scriptSplit.head} ${scriptSplit.tail}`);
            tails.push(scriptSplit.tail);
          }
          const words = cleaned.split(/\s+/).filter(Boolean);
          if (words.length >= 3) {
            const firstIsArticle = UI_LEADING_ARTICLES.has(words[0].toLowerCase());
            const first1 = firstIsArticle ? words.slice(0, 2).join(' ') : words[0];
            const last1 = words[words.length - 1];
            const last2 = words.slice(-2).join(' ');
            if (last1.length >= 3 && !UI_QUERY_STOPWORDS.has(last1.toLowerCase())) {
              push(`${first1} ${last1}`);
            }
            if (words.length >= 4) {
              push(`${first1} ${last2}`);
              push(last2);
            }
          }
          push(cleaned);
          for (const t of tails) push(t);
        }
        return out.slice(0, 4);
      }

      if (Lyrics && Lyrics.cleanTrackQuery) {
        const cleaned = Lyrics.cleanTrackQuery(rawTitle, rawArtist, track.album || '');
        const artists = splitUiArtists(cleaned.artist);
        if (artists.length >= 2 && cleaned.title) {
          push(`${artists[0]} ${cleaned.title}`);
          push(cleaned.title);
          push(`${artists[1]} ${cleaned.title}`);
          push([cleaned.artist, cleaned.title].filter(Boolean).join(' '));
        } else {
          push([cleaned.artist, cleaned.title].filter(Boolean).join(' '));
          if (cleaned.title) push(cleaned.title);
        }
        if (rawTitle && rawTitle.toLowerCase() !== cleaned.title.toLowerCase()) {
          push(stripUiMashupNoise(rawTitle));
        }
      } else {
        const artists = splitUiArtists(rawArtist);
        if (artists.length >= 2 && rawTitle) {
          push(`${artists[0]} ${rawTitle}`);
          push(rawTitle);
          push(`${artists[1]} ${rawTitle}`);
        } else {
          push([rawArtist, rawTitle].filter(Boolean).join(' '));
          if (rawTitle) push(rawTitle);
        }
      }
      return out.slice(0, 4);
    }

    function buildSuggestedManualQuery(track) {
      const suggestions = buildManualQuerySuggestions(track);
      return suggestions[0] || '';
    }

    function syncActiveManualChip(activeQuery) {
      const container = ctx.refs.fsLyricsSearchChips;
      if (!container) return;
      const norm = String(activeQuery || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const chips = container.children;
      for (let i = 0; i < chips.length; i += 1) {
        const chip = chips[i];
        const q = String(chip.dataset.query || '').replace(/\s+/g, ' ').trim().toLowerCase();
        chip.classList.toggle('is-active', Boolean(norm && q === norm));
      }
    }

    function renderManualSearchChips(suggestions, activeQuery = '') {
      const container = ctx.refs.fsLyricsSearchChips;
      if (!container) return;
      clearChildren(container);
      const list = Array.isArray(suggestions) ? suggestions.slice(0, 4) : [];
      if (list.length < 2) {
        container.style.display = 'none';
        return;
      }
      container.style.display = 'flex';
      const frag = document.createDocumentFragment();
      for (const q of list) {
        const chip = el('button', {
          type: 'button',
          className: 'aura-lyrics-search-chip',
          dataset: { query: q },
          title: q,
          textContent: q,
          onClick: () => {
            if (ctx.refs.fsLyricsSearchInput) ctx.refs.fsLyricsSearchInput.value = q;
            syncActiveManualChip(q);
            runManualSearch(q);
          }
        });
        frag.appendChild(chip);
      }
      container.appendChild(frag);
      syncActiveManualChip(activeQuery);
    }

    function setManualSearchStatus(text, isVisible = true) {
      if (!ctx.refs.fsLyricsSearchStatus) return;
      ctx.refs.fsLyricsSearchStatus.textContent = text || '';
      ctx.refs.fsLyricsSearchStatus.style.display = isVisible && text ? 'block' : 'none';
    }

    function openManualSearch() {
      if (!ctx.refs.fsLyricsPanel || !ctx.refs.fsLyricsSearchDrawer) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      manualSearchOpen = true;
      ctx.refs.fsLyricsPanel.classList.add('is-manual-search-open');
      if (ctx.refs.fsLyricsManualBtn) ctx.refs.fsLyricsManualBtn.classList.add('active');
      updateManualBoundBar();

      const cur = ctx.getCurrentTrack();
      const suggestions = buildManualQuerySuggestions(cur);
      const suggested = suggestions[0] || '';
      renderManualSearchChips(suggestions, suggested);
      if (ctx.refs.fsLyricsSearchInput) {
        ctx.refs.fsLyricsSearchInput.value = suggested;
        setTimeout(() => {
          if (ctx.refs.fsLyricsSearchInput && manualSearchOpen) {
            ctx.refs.fsLyricsSearchInput.focus();
            ctx.refs.fsLyricsSearchInput.select();
          }
        }, 40);
      }
      if (ctx.refs.fsLyricsSearchResults) clearChildren(ctx.refs.fsLyricsSearchResults);
      if (suggested) {
        runManualSearch(suggested);
      } else {
        setManualSearchStatus(tr('lyrics.manualSearchPrompt'), true);
      }
    }

    function closeManualSearch() {
      manualSearchOpen = false;
      manualSearchSeq += 1;
      manualPickSeq += 1;
      manualSearchPicking = false;
      if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.remove('is-manual-search-open');
      if (ctx.refs.fsLyricsManualBtn) ctx.refs.fsLyricsManualBtn.classList.remove('active');
    }

    function toggleManualSearch() {
      if (manualSearchOpen) closeManualSearch();
      else openManualSearch();
    }

    async function pickManualCandidate(candidate, rowBtn) {
      if (!Lyrics || manualSearchPicking) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const cur = ctx.getCurrentTrack();
      const wantKey = cur.trackKey || '';
      const wantCanonical = cur.canonicalKey || wantKey;
      const wantVid = cur.videoId || '';
      if (!wantKey && !wantVid) return;

      const pickSeq = ++manualPickSeq;
      manualSearchPicking = true;
      if (rowBtn) rowBtn.classList.add('is-loading');
      setManualSearchStatus(tr('lyrics.manualSearchLoadingPick'), true);

      try {
        const resolved = candidate.needsResolve
          ? await Lyrics.resolveManualCandidate(candidate)
          : {
              ok: true,
              syncedLyrics: candidate.syncedLyrics || '',
              plainLyrics: candidate.plainLyrics || '',
              source: candidate.source || 'lrclib'
            };

        if (pickSeq !== manualPickSeq || !manualSearchOpen) return;

        if (!resolved || !resolved.ok || (!resolved.syncedLyrics && !resolved.plainLyrics)) {
          setManualSearchStatus(tr('lyrics.manualSearchPickFail'), true);
          return;
        }

        const formatted = await Lyrics.setManualLyrics(wantVid, wantCanonical, {
          syncedLyrics: resolved.syncedLyrics || '',
          plainLyrics: resolved.plainLyrics || '',
          source: resolved.source || candidate.source || 'lrclib',
          title: candidate.title || '',
          artist: candidate.artist || '',
          duration: candidate.duration || 0
        });

        const latest = ctx.getCurrentTrack();
        if ((latest.videoId || '') !== wantVid && (latest.trackKey || '') !== wantKey) return;

        lyricsLoadSeq += 1;
        translationReqSeq += 1;
        pendingTranslateErrorToast = false;
        if (nativeLyricsPollTimer) {
          clearInterval(nativeLyricsPollTimer);
          nativeLyricsPollTimer = null;
        }
        lyricsState = {
          trackKey: wantKey,
          canonicalKey: wantCanonical,
          synced: formatted.synced || [],
          plain: formatted.plain || '',
          source: formatted.source || 'lrclib',
          isMashup: false,
          isManual: true,
          loading: false,
          activeIndex: -1,
          renderedKey: '',
          needsInitialSnap: true,
          translationTrackKey: '',
          translationLoading: false,
          translatingTranslate: false,
          translatingRomanize: false,
          hasTranslations: false,
          hasRomanized: false,
          translations: [],
          romanized: [],
          lang: ''
        };
        closeManualSearch();
        renderLyricsPanel();
        if (PiP) {
          PiP.syncLyrics(getPiPLinesPayload());
        }
        if (ctx.showToast) ctx.showToast(tr('lyrics.manualSearchBound'));
      } finally {
        if (pickSeq === manualPickSeq) manualSearchPicking = false;
        if (rowBtn && rowBtn.isConnected) rowBtn.classList.remove('is-loading');
      }
    }

    async function runManualSearch(rawQuery) {
      if (!Lyrics || !ctx.refs.fsLyricsSearchResults) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const query = String(rawQuery || '').trim();
      manualPickSeq += 1;
      manualSearchPicking = false;
      syncActiveManualChip(query);
      clearChildren(ctx.refs.fsLyricsSearchResults);
      if (!query) {
        setManualSearchStatus(tr('lyrics.manualSearchPrompt'), true);
        return;
      }

      const seq = ++manualSearchSeq;
      setManualSearchStatus(tr('lyrics.manualSearching'), true);

      const cur = ctx.getCurrentTrack();
      const res = await Lyrics.searchLyricsManual(query, {
        duration: getCurrentTrackDuration(),
        trackTitle: cur.title || '',
        trackArtist: cur.artist || ''
      });
      if (seq !== manualSearchSeq || !manualSearchOpen) return;

      if (!res || !res.ok) {
        setManualSearchStatus(tr('lyrics.manualSearchError'), true);
        return;
      }

      const items = Array.isArray(res.results) ? res.results : [];
      if (items.length === 0) {
        setManualSearchStatus(tr('lyrics.manualSearchEmpty', { query }), true);
        return;
      }

      setManualSearchStatus('', false);
      const frag = document.createDocumentFragment();
      for (const item of items) {
        const durText = Number(item.duration) > 0 ? formatTime(item.duration) : '';
        const modeLabel = item.hasSynced ? tr('lyrics.tagSynced') : tr('lyrics.tagPlain');
        const sourceName = getSourceDisplayName(item.source);

        const row = el('button', {
          type: 'button',
          className: 'aura-lyrics-search-item',
          onClick: () => pickManualCandidate(item, row)
        },
          el('div', { className: 'aura-lyrics-search-item-main' },
            el('div', { className: 'aura-lyrics-search-item-title', textContent: item.title || '—' }),
            el('div', { className: 'aura-lyrics-search-item-sub', textContent: [item.artist, durText].filter(Boolean).join(' · ') })
          ),
          el('div', { className: 'aura-lyrics-search-item-badges' },
            el('span', { className: `aura-lyrics-search-tag ${item.hasSynced ? 'is-synced' : 'is-plain'}`, textContent: modeLabel }),
            el('span', { className: 'aura-lyrics-search-src', textContent: sourceName })
          )
        );
        frag.appendChild(row);
      }
      ctx.refs.fsLyricsSearchResults.appendChild(frag);
    }

    async function resetManualLyrics() {
      if (!Lyrics) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const cur = ctx.getCurrentTrack();
      const wantCanonical = cur.canonicalKey || cur.trackKey || '';
      await Lyrics.clearManualLyrics(cur.videoId || '', wantCanonical);
      closeManualSearch();
      if (ctx.showToast) ctx.showToast(tr('lyrics.manualSearchResetToast'));
      loadLyricsForCurrentTrack(true);
    }

    return {
      getState,
      resetState,
      setLastLyricsOpenAt,
      setLyricsSpring,
      getLyricsSpring,
      isManualScroll,
      getTrackSwitchGuard,
      createLyricsSpringEngine,
      markTrackSwitchGuard,
      clearTrackSwitchGuard,
      getEffectiveLyricsTime,
      enterManualLyricsScroll,
      exitManualLyricsScroll,
      updateInterludeDots,
      adjustLyricsOffset,
      updateLyricsOffsetLabel,
      canAnimateLyrics,
      resetCoverFlip,
      resetLyricsClosingState,
      setCloseHandles,
      clearLyricsReveal,
      playLyricsReveal,
      startCoverFlip,
      getEffectiveLyricTimeWithOffset,
      clearActiveWordFill,
      applyWordFillValues,
      syncActiveWordFillForLine,
      applySyncedTranslationsToDOM,
      renderPlainLyricsContent,
      syncTranslationLoadingUI,
      ensureLyricsTranslation,
      getPiPLinesPayload,
      renderLyricsPanel,
      updateActiveLyricLine,
      loadLyricsForCurrentTrack,
      isManualSearchOpen,
      openManualSearch,
      closeManualSearch,
      toggleManualSearch,
      runManualSearch,
      resetManualLyrics,
      applyLanguage() {
        lyricsState.renderedKey = '';
        renderLyricsPanel();
      }
    };
  }

  window.__AuraLyricsUI = { create };
})();
