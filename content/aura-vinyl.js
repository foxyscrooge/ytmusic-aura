(() => {
  'use strict';

  if (window.__AuraVinyl) return;

  const BASE_OMEGA = 26; // deg/s at 1.0x playbackRate
  const ARM_REST_DEG = -11;
  const ARM_OUTER_DEG = 12.5;
  const ARM_INNER_DEG = 25.5;

  function clamp(val, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_err) {
      return false;
    }
  }

  function create(deps = {}) {
    const {
      coverWrap = null,
      vinylDisc = null,
      tonearm = null,
      tonearmArm = null,
      getSettings = () => ({}),
      isFullscreenOpen = () => false,
      isPlaying = () => false,
      getProgress = () => 0,
      getPlaybackRate = () => 1,
      onTogglePlay = () => {}
    } = deps;

    let rafId = null;
    let lastTs = 0;

    // Disc rotation physics
    let discAngle = 0;
    let omega = 0;
    let seekImpulse = 0;
    let lastAppliedDiscAngle = NaN;

    // Tonearm kinematics
    let armAngle = ARM_REST_DEG;
    let armVel = 0;
    let armLift = 1;
    let playLeadInUntil = 0;
    let seekLiftUntil = 0;
    let wasPlaying = false;
    let lastAppliedArmDeg = NaN;
    let lastSeated = false;

    // Audio-reactive subtle groove energy
    let currentBeat = 0;
    let currentMid = 0;

    // Track swap choreography state machine
    let swapPhase = 'idle'; // 'idle' | 'retract' | 'commit' | 'emerge'
    let isRetracted = false;
    let isSwapLifted = false;
    let swapTimers = [];
    let pendingCoverCommit = null;
    let pendingVinylPalette = null;
    let lastAppliedVinylPalette = null;

    function isAnimated() {
      const s = getSettings();
      return Boolean(s.vinylMode && s.animations && !s.ecoMode && !prefersReducedMotion());
    }

    function isErrorState() {
      return Boolean(coverWrap && coverWrap.classList.contains('is-error'));
    }

    function writeVinylPaletteInline(vinylPalette) {
      if (!coverWrap || !vinylPalette) return;
      lastAppliedVinylPalette = vinylPalette;
      const st = coverWrap.style;
      if (vinylPalette.base) st.setProperty('--aura-vinyl-base-rgb', vinylPalette.base);
      if (vinylPalette.swirl1) st.setProperty('--aura-vinyl-swirl-1-rgb', vinylPalette.swirl1);
      if (vinylPalette.swirl2) st.setProperty('--aura-vinyl-swirl-2-rgb', vinylPalette.swirl2);
      if (vinylPalette.swirl3) st.setProperty('--aura-vinyl-swirl-3-rgb', vinylPalette.swirl3);
      if (vinylPalette.rim) st.setProperty('--aura-vinyl-rim-rgb', vinylPalette.rim);
    }

    function snapshotCurrentVinylPaletteInline() {
      if (!coverWrap) return;
      const rootStyle = getComputedStyle(document.documentElement);
      const st = coverWrap.style;
      const keys = [
        '--aura-vinyl-base-rgb',
        '--aura-vinyl-swirl-1-rgb',
        '--aura-vinyl-swirl-2-rgb',
        '--aura-vinyl-swirl-3-rgb',
        '--aura-vinyl-rim-rgb'
      ];
      for (const k of keys) {
        if (!st.getPropertyValue(k).trim()) {
          const val = (lastAppliedVinylPalette && lastAppliedVinylPalette[
            k === '--aura-vinyl-base-rgb' ? 'base'
              : k === '--aura-vinyl-swirl-1-rgb' ? 'swirl1'
                : k === '--aura-vinyl-swirl-2-rgb' ? 'swirl2'
                  : k === '--aura-vinyl-swirl-3-rgb' ? 'swirl3'
                    : 'rim'
          ]) || rootStyle.getPropertyValue(k).trim();
          if (val) st.setProperty(k, val);
        }
      }
    }

    function clearSwapTimers() {
      for (const id of swapTimers) clearTimeout(id);
      swapTimers = [];
    }

    function flushPendingCommits() {
      if (pendingVinylPalette) {
        const p = pendingVinylPalette;
        pendingVinylPalette = null;
        writeVinylPaletteInline(p);
      }
      if (typeof pendingCoverCommit === 'function') {
        const fn = pendingCoverCommit;
        pendingCoverCommit = null;
        try { fn(); } catch (_err) { /* ignore */ }
      }
    }

    function applyDiscTransform(force = false) {
      if (!vinylDisc) return;
      const q = Math.round(discAngle * 100) / 100;
      if (!force && q === lastAppliedDiscAngle) return;
      lastAppliedDiscAngle = q;
      vinylDisc.style.transform = `rotate(${q.toFixed(2)}deg)`;
    }

    function applyArmTransform(deg, seated, force = false) {
      if (tonearmArm) {
        const qd = Math.round(deg * 100) / 100;
        if (force || qd !== lastAppliedArmDeg) {
          lastAppliedArmDeg = qd;
          tonearmArm.style.transform = `rotate(${qd.toFixed(2)}deg) translateZ(0)`;
        }
      }
      if (tonearm && (force || seated !== lastSeated)) {
        lastSeated = seated;
        tonearm.classList.toggle('is-seated', seated);
      }
    }

    function applyStaticState() {
      const playing = Boolean(isPlaying() && !isErrorState() && isFullscreenOpen());
      const prog = clamp(getProgress(), 0, 1);
      omega = 0;
      seekImpulse = 0;
      armVel = 0;
      armAngle = playing ? (ARM_OUTER_DEG + prog * (ARM_INNER_DEG - ARM_OUTER_DEG)) : ARM_REST_DEG;
      armLift = playing ? 0 : 1;
      applyDiscTransform(true);
      applyArmTransform(armAngle, playing, true);
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = 0;
    }

    function wakeLoop() {
      if (!isFullscreenOpen() || document.hidden || !isAnimated()) {
        stopLoop();
        applyStaticState();
        return;
      }
      if (rafId === null) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    }

    function step(ts) {
      rafId = null;
      if (!isFullscreenOpen() || document.hidden || !isAnimated()) {
        lastTs = 0;
        applyStaticState();
        return;
      }

      const now = ts || performance.now();
      const dt = lastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : (1 / 60);
      lastTs = now;

      const playing = Boolean(isPlaying());
      const err = isErrorState();
      const rate = clamp(getPlaybackRate(), 0.25, 2.5);
      const prog = clamp(getProgress(), 0, 1);

      if (playing && !wasPlaying && swapPhase === 'idle' && !err) {
        playLeadInUntil = now + 220;
      }
      wasPlaying = playing;

      // 1. Disc angular velocity with motor spin-up & coast-down inertia
      const targetOmega = (playing && !isRetracted && !err) ? (BASE_OMEGA * rate) : 0;
      const tau = targetOmega > omega ? 0.26 : 0.42;
      omega += (targetOmega - omega) * (1 - Math.exp(-dt / tau));
      if (Math.abs(targetOmega) === 0 && Math.abs(omega) < 0.05) omega = 0;

      // Seek impulse exponential decay
      seekImpulse *= Math.exp(-dt / 0.18);
      if (Math.abs(seekImpulse) < 0.1) seekImpulse = 0;

      if (omega !== 0 || seekImpulse !== 0) {
        discAngle = (discAngle + (omega + seekImpulse) * dt) % 360000;
        applyDiscTransform(false);
      }

      // 2. Tonearm spring-damper kinematics + subtle groove micro-tremor
      const holdingForPlayLeadIn = playing && now < playLeadInUntil && !isSwapLifted && !err;
      const armWantsPlay = playing && !isSwapLifted && !err && !holdingForPlayLeadIn;
      const targetArmDeg = armWantsPlay
        ? (ARM_OUTER_DEG + prog * (ARM_INNER_DEG - ARM_OUTER_DEG))
        : ARM_REST_DEG;

      let armLiftTarget = 1;
      if (armWantsPlay) {
        if (now < seekLiftUntil) {
          armLiftTarget = 0.7;
        } else if (Math.abs(armAngle - targetArmDeg) < 1.2) {
          armLiftTarget = 0;
        } else {
          armLiftTarget = 0.42;
        }
      }

      const stiffness = armWantsPlay && armLiftTarget === 0 ? 78 : 95;
      const damping = armWantsPlay && armLiftTarget === 0 ? 14.5 : 19.5;
      const armAcc = (targetArmDeg - armAngle) * stiffness - armVel * damping;
      armVel += armAcc * dt;
      armAngle += armVel * dt;

      if (Math.abs(targetArmDeg - armAngle) < 0.02 && Math.abs(armVel) < 0.04) {
        armAngle = targetArmDeg;
        armVel = 0;
      }

      armLift += (armLiftTarget - armLift) * (1 - Math.exp(-dt / (armLiftTarget < armLift ? 0.11 : 0.08)));
      if (Math.abs(armLiftTarget - armLift) < 0.008) armLift = armLiftTarget;

      const isSeated = armLift < 0.22 && armWantsPlay;
      let tremor = 0;
      if (isSeated && omega > 5) {
        const tSec = now / 1000;
        tremor = (Math.sin(tSec * 9.4) * 0.13 + Math.sin(tSec * 15.1) * 0.07) * (0.7 + currentMid * 0.8);
      }
      applyArmTransform(armAngle + tremor, isSeated, false);

      // Decide whether to keep running or sleep cleanly
      const discSettled = !playing && omega === 0 && seekImpulse === 0;
      const armSettled = !armWantsPlay && armAngle === ARM_REST_DEG && armVel === 0 && armLift === 1;
      const swapSettled = swapPhase === 'idle';

      if (discSettled && armSettled && swapSettled) {
        lastTs = 0;
        return;
      }

      rafId = requestAnimationFrame(step);
    }

    function cancelSwap() {
      clearSwapTimers();
      swapPhase = 'idle';
      isRetracted = false;
      isSwapLifted = false;
      if (coverWrap) {
        coverWrap.classList.remove('aura-vinyl-swap-retract', 'aura-vinyl-swap-nudge');
        delete coverWrap.dataset.swapDir;
      }
      flushPendingCommits();
      syncState();
    }

    function beginTrackSwap(direction = 1) {
      if (!coverWrap || !isAnimated() || !isFullscreenOpen()) {
        flushPendingCommits();
        return false;
      }

      const dir = direction < 0 ? 'prev' : 'next';
      const wasSwapping = swapPhase !== 'idle';

      clearSwapTimers();
      if (wasSwapping) {
        // Rapid skip: flush previous pending commit immediately and do a snappy re-emerge
        flushPendingCommits();
        snapshotCurrentVinylPaletteInline();
        swapPhase = 'retract';
        isRetracted = true;
        isSwapLifted = true;
        coverWrap.dataset.swapDir = dir;
        coverWrap.classList.add('aura-vinyl-swap-retract');
        coverWrap.classList.remove('aura-vinyl-swap-nudge');

        swapTimers.push(setTimeout(() => {
          swapPhase = 'commit';
          void coverWrap.offsetWidth;
          coverWrap.classList.add('aura-vinyl-swap-nudge');
          flushPendingCommits();
          discAngle = (discAngle - 24) % 360000;
          applyDiscTransform(true);
        }, 140));

        swapTimers.push(setTimeout(() => {
          swapPhase = 'emerge';
          coverWrap.classList.remove('aura-vinyl-swap-retract');
          isRetracted = false;
          wakeLoop();
        }, 280));

        swapTimers.push(setTimeout(() => {
          isSwapLifted = false;
          wakeLoop();
        }, 500));

        swapTimers.push(setTimeout(() => {
          coverWrap.classList.remove('aura-vinyl-swap-nudge');
          swapPhase = 'idle';
          wakeLoop();
        }, 720));

        wakeLoop();
        return true;
      }

      snapshotCurrentVinylPaletteInline();
      swapPhase = 'retract';
      isRetracted = true;
      isSwapLifted = true;
      coverWrap.dataset.swapDir = dir;
      coverWrap.classList.remove('aura-vinyl-swap-nudge');
      coverWrap.classList.add('aura-vinyl-swap-retract');

      // Phase 2: Mid-pocket commit (disc is fully tucked inside sleeve)
      swapTimers.push(setTimeout(() => {
        swapPhase = 'commit';
        void coverWrap.offsetWidth;
        coverWrap.classList.add('aura-vinyl-swap-nudge');
        flushPendingCommits();
        discAngle = (discAngle - 24) % 360000;
        applyDiscTransform(true);
      }, 430));

      // Phase 3: New colored vinyl glides out & spins up
      swapTimers.push(setTimeout(() => {
        swapPhase = 'emerge';
        coverWrap.classList.remove('aura-vinyl-swap-retract');
        isRetracted = false;
        wakeLoop();
      }, 620));

      // Tonearm lowers onto the outer lead-in groove
      swapTimers.push(setTimeout(() => {
        isSwapLifted = false;
        wakeLoop();
      }, 860));

      swapTimers.push(setTimeout(() => {
        coverWrap.classList.remove('aura-vinyl-swap-nudge');
        swapPhase = 'idle';
        wakeLoop();
      }, 1180));

      wakeLoop();
      return true;
    }

    function isHoldingSwapCommit() {
      return swapPhase === 'retract';
    }

    function deferCoverCommit(fn) {
      if (typeof fn !== 'function') return;
      if (isHoldingSwapCommit()) {
        pendingCoverCommit = fn;
      } else {
        fn();
      }
    }

    function deferPaletteCommit(vinylPalette) {
      if (!vinylPalette) return;
      if (isHoldingSwapCommit()) {
        pendingVinylPalette = vinylPalette;
      } else {
        writeVinylPaletteInline(vinylPalette);
      }
    }

    function onSeek(deltaSec) {
      const d = Number(deltaSec) || 0;
      if (Math.abs(d) < 1.2) return;
      if (swapPhase !== 'idle' || !isFullscreenOpen() || !isAnimated()) return;
      const mag = d > 0
        ? clamp(Math.sqrt(d) * 14, 18, 85)
        : -clamp(Math.sqrt(-d) * 16, 22, 95);
      seekImpulse = clamp(seekImpulse + mag, -110, 110);
      seekLiftUntil = performance.now() + 260;
      wakeLoop();
    }

    function setAudioLevel(beat, mid) {
      currentBeat = clamp(beat, 0, 1);
      currentMid = clamp(mid, 0, 1);
    }

    function syncState() {
      if (!isAnimated()) {
        if (swapPhase !== 'idle') {
          clearSwapTimers();
          swapPhase = 'idle';
          isRetracted = false;
          isSwapLifted = false;
          if (coverWrap) {
            coverWrap.classList.remove('aura-vinyl-swap-retract', 'aura-vinyl-swap-nudge');
            delete coverWrap.dataset.swapDir;
          }
          flushPendingCommits();
        }
        stopLoop();
        applyStaticState();
        return;
      }
      if (!isFullscreenOpen() || document.hidden) {
        stopLoop();
        return;
      }
      wakeLoop();
    }

    function resetForReducedMotion() {
      cancelSwap();
      stopLoop();
      applyStaticState();
    }

    // Bind clickable tonearm (Play/Pause)
    function onTonearmClick(e) {
      if (!isFullscreenOpen() || isErrorState()) return;
      e.stopPropagation();
      e.preventDefault();
      onTogglePlay();
    }

    function onTonearmKeydown(e) {
      if (!isFullscreenOpen() || isErrorState()) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
        e.preventDefault();
        onTogglePlay();
      }
    }

    if (tonearm) {
      tonearm.addEventListener('click', onTonearmClick);
      tonearm.addEventListener('keydown', onTonearmKeydown);
    }

    function onVisibilityChange() {
      syncState();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Initialize static starting pose
    applyStaticState();

    function destroy() {
      clearSwapTimers();
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (tonearm) {
        tonearm.removeEventListener('click', onTonearmClick);
        tonearm.removeEventListener('keydown', onTonearmKeydown);
      }
    }

    return {
      beginTrackSwap,
      isHoldingSwapCommit,
      deferCoverCommit,
      deferPaletteCommit,
      cancelSwap,
      onSeek,
      setAudioLevel,
      syncState,
      resetForReducedMotion,
      destroy
    };
  }

  window.__AuraVinyl = { create };
})();
