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
      translations: [],
      romanized: [],
      lang: ''
    };

    let lyricsLoadSeq = 0;
    let manualSearchOpen = false;
    let manualSearchSeq = 0;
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
        translations: [],
        romanized: [],
        lang: ''
      };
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
        const raw = node.offsetTop - clientH * anchorRatio + node.offsetHeight / 2;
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
      if (activeWordState.lineIdx === activeIdx && activeWordState.node === node) {
        applyWordFillValues(effectiveLyricTime);
        return;
      }
      clearActiveWordFill();
      const mainEl = node.querySelector('.aura-lyric-main');
      if (!mainEl) return;
      const words = Lyrics.getWordTimings(line);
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
      activeWordState = { lineIdx: activeIdx, node, mainEl, words, spans, lastPcts, text: line.text };
      applyWordFillValues(effectiveLyricTime);
    }

    function applySyncedTranslationsToDOM() {
      if (!ctx.refs.fsLyricsBody || !ctx.refs.fsLyricsBody.classList.contains('is-synced')) return;
      ctx.refs.fsLyricsBody.classList.toggle('show-translation', Boolean(ctx.getSettings().lyricsTranslate));
      const langTag = window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
      const expectedTranslationKey = `${lyricsState.trackKey}|${langTag}`;
      if (lyricsState.translationTrackKey !== expectedTranslationKey) return;
      const nodes = ctx.refs.fsLyricsBody.children;
      const tr = lyricsState.translations || [];
      const rm = lyricsState.romanized || [];
      for (let i = 0; i < nodes.length && i < lyricsState.synced.length; i += 1) {
        const node = nodes[i];
        if (node.classList.contains('is-interlude')) continue;
        let rmEl = node.querySelector('.aura-lyric-roman');
        const rTxt = rm[i] || '';
        if (rTxt) {
          if (!rmEl) {
            rmEl = el('span', { className: 'aura-lyric-roman', dir: 'auto', textContent: rTxt });
            node.appendChild(rmEl);
          } else if (rmEl.textContent !== rTxt) {
            rmEl.textContent = rTxt;
          }
        } else if (rmEl) {
          rmEl.remove();
        }
        let trEl = node.querySelector('.aura-lyric-trans');
        const tTxt = tr[i] || '';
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
    }

    function renderPlainLyricsContent() {
      if (!ctx.refs.fsLyricsBody || !lyricsState.plain) return;
      const langTag = window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
      const expectedTranslationKey = `${lyricsState.trackKey}|${langTag}`;
      const hasTr = Boolean(
        ctx.getSettings().lyricsTranslate
        && lyricsState.translationTrackKey === expectedTranslationKey
        && ((lyricsState.translations && lyricsState.translations.some(Boolean)) || (lyricsState.romanized && lyricsState.romanized.some(Boolean)))
      );
      clearChildren(ctx.refs.fsLyricsBody);
      if (!hasTr) {
        ctx.refs.fsLyricsBody.textContent = lyricsState.plain;
        ctx.refs.fsLyricsBody.classList.remove('show-translation');
        return;
      }
      const rawLines = lyricsState.plain.split(/\r?\n/);
      const tr = lyricsState.translations || [];
      const rm = lyricsState.romanized || [];
      ctx.refs.fsLyricsBody.classList.add('show-translation');
      for (let i = 0; i < rawLines.length; i += 1) {
        const txt = rawLines[i];
        if (!txt.trim()) {
          ctx.refs.fsLyricsBody.appendChild(el('div', { className: 'aura-plain-gap' }));
          continue;
        }
        const lineDiv = el('div', { className: 'aura-plain-line', dir: 'auto' },
          el('div', { className: 'aura-lyric-main', textContent: txt })
        );
        if (rm[i]) lineDiv.appendChild(el('div', { className: 'aura-lyric-roman', textContent: rm[i] }));
        if (tr[i]) lineDiv.appendChild(el('div', { className: 'aura-lyric-trans', textContent: tr[i] }));
        ctx.refs.fsLyricsBody.appendChild(lineDiv);
      }
    }

    async function ensureLyricsTranslation() {
      if (!Lyrics || !ctx.getSettings().lyricsTranslate) return;
      const wantKey = lyricsState.trackKey;
      const targetLang = window.__AuraI18n ? window.__AuraI18n.getLang() : 'en';
      const translationCacheKey = `${wantKey}|${targetLang}`;
      if (!wantKey || lyricsState.loading) return;
      const hasSynced = lyricsState.synced.length > 0;
      const hasPlain = Boolean(lyricsState.plain);
      if (!hasSynced && !hasPlain) return;
      if (lyricsState.translationTrackKey === translationCacheKey || lyricsState.translationLoading) return;

      const texts = hasSynced
        ? lyricsState.synced.map((l) => (l.isInterlude ? '' : l.text))
        : lyricsState.plain.split(/\r?\n/);

      lyricsState.translationLoading = true;
      if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.add('is-translating');

      const res = await Lyrics.translateLines(wantKey, texts, targetLang);

      if (lyricsState.trackKey !== wantKey) return;
      lyricsState.translationLoading = false;
      if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.remove('is-translating');

      if (!res || !res.ok) return;
      lyricsState.translationTrackKey = translationCacheKey;
      lyricsState.translations = Array.isArray(res.translations) ? res.translations : [];
      lyricsState.romanized = Array.isArray(res.romanized) ? res.romanized : [];
      lyricsState.lang = res.lang || '';

      if (hasSynced) {
        applySyncedTranslationsToDOM();
        if (lyricsSpring && !isManualLyricsScroll && ctx.isFullscreenOpen() && ctx.isLyricsOpen() && lyricsState.activeIndex >= 0) {
          lyricsSpring.scrollToLine(lyricsState.activeIndex, { immediate: false, wave: false });
        }
      } else if (hasPlain) {
        renderPlainLyricsContent();
      }
    }

    function renderLyricsPanel() {
      if (!ctx.refs.fsLyricsBody || !ctx.refs.fsLyricsEmpty) return;

      const settings = ctx.getSettings();
      const hasSynced = lyricsState.synced.length > 0;
      const hasPlain = Boolean(lyricsState.plain);

      if (ctx.refs.fsLyricsPanel) {
        ctx.refs.fsLyricsPanel.classList.toggle('is-loading', Boolean(lyricsState.loading));
        ctx.refs.fsLyricsPanel.classList.toggle('has-translate-active', Boolean(settings.lyricsTranslate));
      }
      if (ctx.refs.fsLyricsTranslateBtn) {
        ctx.refs.fsLyricsTranslateBtn.classList.toggle('active', Boolean(settings.lyricsTranslate));
        ctx.refs.fsLyricsTranslateBtn.style.display = (hasSynced || hasPlain) ? 'inline-flex' : 'none';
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
            suffix = tr('lyrics.sourceMashupSuffix');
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
        ctx.refs.fsLyricsBody.classList.toggle('show-translation', Boolean(settings.lyricsTranslate));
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
            el('span', { className: 'aura-lyric-main', textContent: line.text }));
            ctx.refs.fsLyricsBody.appendChild(lineBtn);
          }
        });
        if (lyricsState.translationTrackKey === expectedTranslationKey) {
          applySyncedTranslationsToDOM();
        } else if (settings.lyricsTranslate) {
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
        if (settings.lyricsTranslate && lyricsState.translationTrackKey !== expectedTranslationKey) {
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
      ctx.refs.fsLyricsBody.classList.remove('is-synced', 'show-translation');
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
        PiP.syncLyrics({
          lines: lyricsState.synced,
          activeIndex: activeIdx,
          hasSynced: true
        });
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

    async function loadLyricsForCurrentTrack(force = false) {
      const currentTrack = ctx.getCurrentTrack();
      const isEmpty = window.__AuraI18n ? window.__AuraI18n.isEmptyTrackTitle(currentTrack.title) : (!currentTrack.title || currentTrack.title === 'Трек не выбран' || currentTrack.title === 'No track selected');
      if (!Lyrics || !currentTrack.trackKey || isEmpty) return;
      const wantKey = currentTrack.trackKey;
      const wantCanonical = currentTrack.canonicalKey || wantKey;
      noteTrackChangedForDom(wantKey);
      const video = ctx.getVideo();
      const clock = ctx.readPlayerClock ? ctx.readPlayerClock(true) : null;
      const vidMismatch = Boolean(clock && clock.videoId && currentTrack.videoId && clock.videoId !== currentTrack.videoId);
      let duration = 0;
      if (!vidMismatch) {
        if (clock && Number.isFinite(clock.duration) && clock.duration > 0) {
          duration = clock.duration;
        } else if (!trackSwitchGuard.active && video && Number.isFinite(video.duration) && video.duration > 0) {
          duration = video.duration;
        }
      }

      if (nativeLyricsPollTimer) {
        clearInterval(nativeLyricsPollTimer);
        nativeLyricsPollTimer = null;
      }

      if (!force && lyricsState.trackKey === wantKey && lyricsState.canonicalKey === wantCanonical && (lyricsState.loading || lyricsState.source !== 'none')) {
        renderLyricsPanel();
        return;
      }

      const reqSeq = ++lyricsLoadSeq;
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
        translations: [],
        romanized: [],
        lang: ''
      };
      if (ctx.refs.fsLyricsPanel) ctx.refs.fsLyricsPanel.classList.remove('is-translating');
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
        translations: [],
        romanized: [],
        lang: ''
      };
      renderLyricsPanel();
      if (PiP) {
        PiP.syncLyrics({
          lines: lyricsState.synced,
          activeIndex: lyricsState.activeIndex,
          hasSynced: lyricsState.synced.length > 0
        });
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

    function buildSuggestedManualQuery(track) {
      if (!track) return '';
      const rawTitle = String(track.title || '').trim();
      const rawArtist = String(track.artist || '').trim();
      const isMashupLike = /(mashup|мешап|мэшап|remix|ремикс|slowed|reverb|sped\s*up|nightcore|doomer|думер|×|\bvs\.?\b)/i.test(`${rawTitle} ${rawArtist}`);
      if (isMashupLike) {
        return rawTitle
          .replace(/\b(mashup|remix|slowed|reverb|sped\s*up|nightcore|doomer)\b/gi, ' ')
          .replace(/(^|[\s\-–—])(мешап|мэшап|ремикс|для\s+думеров|думеров|думер)(?=$|[\s\-–—])/gi, ' ')
          .replace(/[×]/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
      }
      if (Lyrics && Lyrics.cleanTrackQuery) {
        const cleaned = Lyrics.cleanTrackQuery(rawTitle, rawArtist, track.album || '');
        return [cleaned.artist, cleaned.title].filter(Boolean).join(' ').trim();
      }
      return [rawArtist, rawTitle].filter(Boolean).join(' ').trim();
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
      const suggested = buildSuggestedManualQuery(cur);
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
          translations: [],
          romanized: [],
          lang: ''
        };
        closeManualSearch();
        renderLyricsPanel();
        if (PiP) {
          PiP.syncLyrics({
            lines: lyricsState.synced,
            activeIndex: lyricsState.activeIndex,
            hasSynced: lyricsState.synced.length > 0
          });
        }
        if (ctx.showToast) ctx.showToast(tr('lyrics.manualSearchBound'));
      } finally {
        manualSearchPicking = false;
        if (rowBtn && rowBtn.isConnected) rowBtn.classList.remove('is-loading');
      }
    }

    async function runManualSearch(rawQuery) {
      if (!Lyrics || !ctx.refs.fsLyricsSearchResults) return;
      const I18n = window.__AuraI18n;
      const tr = (key, vars) => (I18n ? I18n.t(key, vars) : key);
      const query = String(rawQuery || '').trim();
      clearChildren(ctx.refs.fsLyricsSearchResults);
      if (!query) {
        setManualSearchStatus(tr('lyrics.manualSearchPrompt'), true);
        return;
      }

      const seq = ++manualSearchSeq;
      setManualSearchStatus(tr('lyrics.manualSearching'), true);

      const res = await Lyrics.searchLyricsManual(query);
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
      ensureLyricsTranslation,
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
