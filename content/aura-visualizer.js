(() => {
  'use strict';

  if (window.__AuraVisualizer) return;

  const FFT_SIZE = 256;
  const FRAME_INTERVAL_MS = 32; // ~30fps, plenty smooth for CSS transitions
  const ZERO_SIGNAL_FALLBACK_MS = 1800;

  let getVideoFn = () => null;
  let isPipOpenFn = () => false;
  let getTargetsFn = null;
  let onFrameFn = null;
  let lastTargetSet = [];

  let enabled = true;
  let dynamicBg = true;
  let animations = true;
  let ecoMode = false;

  let userUnlocked = false;
  let gestureBound = false;
  let audioCtx = null;
  let analyser = null;
  let freqData = null;
  let sourceNode = null;
  let attachedVideo = null;
  let attachedStream = null;
  let streamAddTrackHandler = null;
  let captureFailedForVideo = new WeakSet();

  let rafId = null;
  let lastFrameAt = 0;
  let lastNonZeroAt = 0;
  let smoothBeat = 0;
  let smoothMid = 0;
  let lastWrittenBeat = -1;
  let lastWrittenMid = -1;
  let isLiveClassOn = false;

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_err) {
      return false;
    }
  }

  function resolveTargets() {
    if (typeof getTargetsFn === 'function') {
      try {
        const list = getTargetsFn();
        if (Array.isArray(list) && list.length > 0) {
          return list.filter((el) => el && el.style);
        }
      } catch (_err) { /* ignore */ }
    }
    return [document.documentElement];
  }

  function sameTargets(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function writeLevels(beat, mid, live) {
    const b = Math.max(0, Math.min(1, Number(beat) || 0));
    const m = Math.max(0, Math.min(1, Number(mid) || 0));
    const qb = Math.round(b * 200) / 200;
    const qm = Math.round(m * 200) / 200;
    const targets = resolveTargets();
    const targetsChanged = !sameTargets(targets, lastTargetSet);
    if (targetsChanged) {
      for (let i = 0; i < lastTargetSet.length; i += 1) {
        const prev = lastTargetSet[i];
        if (prev && prev.style && !targets.includes(prev)) {
          prev.style.setProperty('--aura-beat', '0');
          prev.style.setProperty('--aura-mid', '0');
        }
      }
      lastTargetSet = targets;
    }
    if (qb !== lastWrittenBeat || targetsChanged) {
      lastWrittenBeat = qb;
      const val = qb.toFixed(3);
      for (let i = 0; i < targets.length; i += 1) {
        targets[i].style.setProperty('--aura-beat', val);
      }
    }
    if (qm !== lastWrittenMid || targetsChanged) {
      lastWrittenMid = qm;
      const val = qm.toFixed(3);
      for (let i = 0; i < targets.length; i += 1) {
        targets[i].style.setProperty('--aura-mid', val);
      }
    }
    const wantLive = Boolean(live);
    if (wantLive !== isLiveClassOn) {
      isLiveClassOn = wantLive;
      document.documentElement.classList.toggle('aura-audio-live', wantLive);
    }
    if (onFrameFn) {
      try { onFrameFn(qb, qm); } catch (_err) { /* ignore */ }
    }
  }

  function detachSource() {
    if (attachedStream && streamAddTrackHandler) {
      try { attachedStream.removeEventListener('addtrack', streamAddTrackHandler); } catch (_err) { /* ignore */ }
    }
    streamAddTrackHandler = null;
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_err) { /* ignore */ }
      sourceNode = null;
    }
    attachedStream = null;
    attachedVideo = null;
    lastNonZeroAt = 0;
  }

  function ensureAudioContext() {
    if (!userUnlocked) return false;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    if (!audioCtx) {
      try {
        audioCtx = new Ctx();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = FFT_SIZE;
        analyser.smoothingTimeConstant = 0.72;
        freqData = new Uint8Array(analyser.frequencyBinCount);
      } catch (_err) {
        audioCtx = null;
        analyser = null;
        freqData = null;
        return false;
      }
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume().catch(() => {}); } catch (_err) { /* ignore */ }
    }
    return true;
  }

  function hasLiveAudioTrack(stream) {
    if (!stream || typeof stream.getAudioTracks !== 'function') return false;
    const tracks = stream.getAudioTracks();
    return tracks.some((t) => t && t.readyState === 'live');
  }

  function attachVideoTap(video) {
    if (!video || !audioCtx || !analyser) return false;
    if (attachedVideo === video && hasLiveAudioTrack(attachedStream)) {
      return Boolean(sourceNode);
    }

    const captureFn = typeof video.captureStream === 'function'
      ? () => video.captureStream()
      : (typeof video.mozCaptureStream === 'function' ? () => video.mozCaptureStream() : null);

    if (!captureFn || captureFailedForVideo.has(video)) {
      return false;
    }

    detachSource();

    let stream = null;
    try {
      // Non-invasive tap: NEVER use createMediaElementSource and NEVER connect to destination
      stream = captureFn();
    } catch (_err) {
      captureFailedForVideo.add(video);
      return false;
    }

    if (!stream) return false;

    const connectIfReady = () => {
      if (!audioCtx || !analyser || !stream) return false;
      if (!hasLiveAudioTrack(stream)) return false;
      if (sourceNode) {
        try { sourceNode.disconnect(); } catch (_err) { /* ignore */ }
        sourceNode = null;
      }
      try {
        sourceNode = audioCtx.createMediaStreamSource(stream);
        sourceNode.connect(analyser);
        return true;
      } catch (_err) {
        sourceNode = null;
        return false;
      }
    };

    attachedVideo = video;
    attachedStream = stream;

    if (!connectIfReady()) {
      streamAddTrackHandler = () => {
        connectIfReady();
      };
      try { stream.addEventListener('addtrack', streamAddTrackHandler); } catch (_err) { /* ignore */ }
      return false;
    }

    return true;
  }

  function sampleEnergy(video, now) {
    const volScale = video.muted ? 0 : Math.min(1, Math.pow(Math.max(0, video.volume || 0), 0.5));
    if (volScale <= 0.01) {
      return { beat: 0, mid: 0, valid: true };
    }

    let rawBeat = 0;
    let rawMid = 0;
    let gotRealSignal = false;

    if (userUnlocked && ensureAudioContext() && attachVideoTap(video) && analyser && freqData) {
      try {
        analyser.getByteFrequencyData(freqData);
        const binHz = (audioCtx.sampleRate || 48000) / analyser.fftSize;
        const bassStart = Math.max(1, Math.floor(40 / binHz));
        const bassEnd = Math.min(freqData.length - 2, Math.max(bassStart + 1, Math.ceil(170 / binHz)));
        const midStart = Math.min(freqData.length - 1, bassEnd + 1);
        const midEnd = Math.min(freqData.length - 1, Math.max(midStart + 1, Math.ceil(850 / binHz)));

        let bassSum = 0;
        let bassCount = 0;
        let anyNonZero = false;
        for (let i = bassStart; i <= bassEnd; i += 1) {
          const v = freqData[i];
          if (v > 0) anyNonZero = true;
          bassSum += v;
          bassCount += 1;
        }
        let midSum = 0;
        let midCount = 0;
        for (let i = midStart; i <= midEnd; i += 1) {
          const v = freqData[i];
          if (v > 0) anyNonZero = true;
          midSum += v;
          midCount += 1;
        }

        if (anyNonZero) {
          gotRealSignal = true;
          lastNonZeroAt = now;
          const bassNorm = bassCount > 0 ? (bassSum / (bassCount * 255)) : 0;
          const midNorm = midCount > 0 ? (midSum / (midCount * 255)) : 0;
          rawBeat = Math.max(0, Math.min(1, (bassNorm - 0.18) / 0.72));
          rawMid = Math.max(0, Math.min(1, (midNorm - 0.16) / 0.68));
        }
      } catch (_err) {
        gotRealSignal = false;
      }
    }

    if (!gotRealSignal) {
      if (lastNonZeroAt === 0) lastNonZeroAt = now;
      // If DRM / EME or captureStream produces silence while playing, gently breathe
      if (now - lastNonZeroAt > ZERO_SIGNAL_FALLBACK_MS || !userUnlocked || captureFailedForVideo.has(video)) {
        const t = now / 1000;
        rawBeat = 0.16 + 0.12 * Math.pow(Math.sin(t * 2.1), 2);
        rawMid = 0.14 + 0.09 * Math.pow(Math.sin(t * 1.45 + 1.1), 2);
      } else {
        rawBeat = 0;
        rawMid = 0;
      }
    }

    return { beat: rawBeat * volScale, mid: rawMid * volScale, valid: true };
  }

  function shouldRun() {
    if (!enabled || !dynamicBg || !animations || ecoMode || prefersReducedMotion()) return false;
    const pipOpen = Boolean(isPipOpenFn());
    if (document.hidden && !pipOpen) return false;
    const video = getVideoFn();
    return Boolean(video && !video.paused && !video.ended);
  }

  function cancelLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function step(ts) {
    rafId = null;
    const now = ts || performance.now();

    if (!shouldRun()) {
      // Smoothly decay down to zero when paused/stopped
      smoothBeat *= 0.78;
      smoothMid *= 0.78;
      if (smoothBeat < 0.008 && smoothMid < 0.008) {
        smoothBeat = 0;
        smoothMid = 0;
        writeLevels(0, 0, false);
        return;
      }
      writeLevels(smoothBeat, smoothMid, true);
      rafId = requestAnimationFrame(step);
      return;
    }

    if (now - lastFrameAt >= FRAME_INTERVAL_MS) {
      lastFrameAt = now;
      const video = getVideoFn();
      if (video) {
        const { beat, mid } = sampleEnergy(video, now);
        const beatCoeff = beat > smoothBeat ? 0.34 : 0.085;
        const midCoeff = mid > smoothMid ? 0.3 : 0.08;
        smoothBeat += (beat - smoothBeat) * beatCoeff;
        smoothMid += (mid - smoothMid) * midCoeff;
        writeLevels(smoothBeat, smoothMid, true);
      }
    }

    rafId = requestAnimationFrame(step);
  }

  function sync() {
    if (shouldRun()) {
      if (rafId === null) {
        lastFrameAt = 0;
        rafId = requestAnimationFrame(step);
      }
    } else if (smoothBeat > 0 || smoothMid > 0 || isLiveClassOn) {
      if (rafId === null) {
        rafId = requestAnimationFrame(step);
      }
    }
  }

  function stop() {
    cancelLoop();
    smoothBeat = 0;
    smoothMid = 0;
    lastNonZeroAt = 0;
    writeLevels(0, 0, false);
  }

  function onUserGesture() {
    userUnlocked = true;
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume().catch(() => {}); } catch (_err) { /* ignore */ }
    }
    if (shouldRun()) sync();
  }

  function bindGestures() {
    if (gestureBound) return;
    gestureBound = true;
    window.addEventListener('pointerdown', onUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onUserGesture, { capture: true, passive: true });
  }

  function configure(cfg = {}) {
    if (typeof cfg.enabled === 'boolean') enabled = cfg.enabled;
    if (typeof cfg.dynamicBg === 'boolean') dynamicBg = cfg.dynamicBg;
    if (typeof cfg.animations === 'boolean') animations = cfg.animations;
    if (typeof cfg.ecoMode === 'boolean') ecoMode = cfg.ecoMode;
    const active = Boolean(enabled && dynamicBg && animations && !ecoMode);
    document.documentElement.classList.toggle('aura-audio-reactive', active);
    if (!active) {
      stop();
    } else {
      sync();
    }
  }

  function init(opts = {}) {
    if (typeof opts.getVideo === 'function') getVideoFn = opts.getVideo;
    if (typeof opts.isPipOpen === 'function') isPipOpenFn = opts.isPipOpen;
    if (typeof opts.getTargets === 'function') getTargetsFn = opts.getTargets;
    if (typeof opts.onFrame === 'function') onFrameFn = opts.onFrame;
    bindGestures();
    document.documentElement.classList.toggle('aura-audio-reactive', Boolean(enabled && dynamicBg && animations && !ecoMode));
    sync();
  }

  window.__AuraVisualizer = {
    init,
    configure,
    sync,
    stop
  };
})();
