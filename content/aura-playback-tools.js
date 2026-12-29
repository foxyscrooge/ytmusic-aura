(() => {
  'use strict';

  if (window.__AuraPlaybackTools) return;

  const t = (key, vars) => (window.__AuraI18n ? window.__AuraI18n.t(key, vars) : key);

  function create(opts = {}) {
    const {
      getVideo = () => null,
      getPlayerVolume = null,
      restorePlayerVolume = null,
      showToast = () => {},
      formatTime = (s) => String(Math.floor(s || 0)),
      sleepFadeSec = 10,
      onABChange = () => {},
      onSleepChange = () => {}
    } = opts;

    let abLoop = { a: null, b: null, enabled: false };
    let sleepTimer = {
      mode: null, // null | 'countdown' | 'end-of-track'
      endAt: 0,
      fading: false,
      fadeStartVideoVol: null,
      savedPlayerVol: null,
      savedPlayerMuted: false,
      fadeCancelledByUser: false
    };
    let activeControlTimer = null;

    function ensureControlTimer() {
      const needed = Boolean(
        sleepTimer.mode === 'countdown' ||
        sleepTimer.mode === 'end-of-track' ||
        (abLoop.enabled && abLoop.a !== null && abLoop.b !== null)
      );
      if (needed && !activeControlTimer) {
        activeControlTimer = setInterval(() => {
          tickAB();
          tickSleep();
        }, 250);
      } else if (!needed && activeControlTimer) {
        clearInterval(activeControlTimer);
        activeControlTimer = null;
      }
    }

    /* ---------- A–B Loop ---------- */

    function getAB() {
      return abLoop;
    }

    function resetAB(silent = false) {
      const hadAny = abLoop.a !== null || abLoop.b !== null || abLoop.enabled;
      abLoop = { a: null, b: null, enabled: false };
      ensureControlTimer();
      onABChange(abLoop);
      if (!silent && hadAny) showToast(t('tools.abReset'));
    }

    function setABPoint(which) {
      const video = getVideo();
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const cur = Math.max(0, Math.min(video.duration, video.currentTime || 0));
      if (which === 'a') {
        abLoop.a = cur;
        if (abLoop.b !== null && abLoop.b <= abLoop.a) {
          abLoop.b = null;
          abLoop.enabled = false;
        }
        showToast(t('tools.abSetA', { time: formatTime(abLoop.a) }));
      } else {
        if (abLoop.a === null) {
          abLoop.a = 0;
          abLoop.b = cur;
        } else if (cur < abLoop.a) {
          abLoop.b = abLoop.a;
          abLoop.a = cur;
        } else {
          abLoop.b = cur;
        }
        if (abLoop.b - abLoop.a < 0.5) {
          showToast(t('tools.abTooShort'));
          abLoop.enabled = false;
        } else {
          abLoop.enabled = true;
          showToast(t('tools.abRange', { a: formatTime(abLoop.a), b: formatTime(abLoop.b) }));
        }
      }
      ensureControlTimer();
      onABChange(abLoop);
    }

    function toggleAB() {
      if (abLoop.a === null || abLoop.b === null || abLoop.b <= abLoop.a) {
        showToast(t('tools.abNeedBoth'));
        return;
      }
      abLoop.enabled = !abLoop.enabled;
      ensureControlTimer();
      onABChange(abLoop);
      showToast(abLoop.enabled ? t('tools.abEnabled') : t('tools.abPaused'));
    }

    function tickAB() {
      if (!abLoop.enabled || abLoop.a === null || abLoop.b === null || abLoop.b <= abLoop.a) return;
      const video = getVideo();
      if (!video || video.paused) return;
      if (video.currentTime >= abLoop.b) {
        video.currentTime = abLoop.a;
      }
    }

    /* ---------- Sleep Timer ---------- */

    function getSleep() {
      return sleepTimer;
    }

    function createEmptySleepState() {
      return {
        mode: null,
        endAt: 0,
        fading: false,
        fadeStartVideoVol: null,
        savedPlayerVol: null,
        savedPlayerMuted: false,
        fadeCancelledByUser: false
      };
    }

    function restoreSleepVolume() {
      const shouldRestore = Boolean(
        sleepTimer.fading &&
        !sleepTimer.fadeCancelledByUser &&
        (sleepTimer.savedPlayerVol !== null || sleepTimer.fadeStartVideoVol !== null)
      );
      if (shouldRestore) {
        if (typeof restorePlayerVolume === 'function' && sleepTimer.savedPlayerVol !== null) {
          restorePlayerVolume(sleepTimer.savedPlayerVol, sleepTimer.savedPlayerMuted);
        } else {
          const video = getVideo();
          if (video && sleepTimer.fadeStartVideoVol !== null) {
            video.volume = Math.max(0, Math.min(1, sleepTimer.fadeStartVideoVol));
          }
        }
      }
      sleepTimer.fading = false;
      sleepTimer.fadeStartVideoVol = null;
      sleepTimer.savedPlayerVol = null;
      sleepTimer.savedPlayerMuted = false;
      sleepTimer.fadeCancelledByUser = false;
    }

    function cancelSleep(silent = false) {
      if (!sleepTimer.mode) return;
      restoreSleepVolume();
      sleepTimer = createEmptySleepState();
      ensureControlTimer();
      onSleepChange(sleepTimer);
      if (!silent) showToast(t('tools.sleepCancelled'));
    }

    function startSleepMinutes(minutes) {
      const mins = Number(minutes);
      if (!Number.isFinite(mins) || mins <= 0 || mins > 720) {
        showToast(t('tools.sleepInvalid'));
        return;
      }
      restoreSleepVolume();
      sleepTimer = {
        ...createEmptySleepState(),
        mode: 'countdown',
        endAt: Date.now() + mins * 60 * 1000
      };
      ensureControlTimer();
      onSleepChange(sleepTimer);
      showToast(t('tools.sleepStarted', { mins: Math.round(mins) }));
    }

    function startSleepEndOfTrack() {
      restoreSleepVolume();
      sleepTimer = {
        ...createEmptySleepState(),
        mode: 'end-of-track',
        endAt: 0
      };
      ensureControlTimer();
      onSleepChange(sleepTimer);
      showToast(t('tools.sleepEndStarted'));
    }

    function finishSleep() {
      const video = getVideo();
      const shouldRestore = Boolean(
        sleepTimer.fading &&
        !sleepTimer.fadeCancelledByUser &&
        (sleepTimer.savedPlayerVol !== null || sleepTimer.fadeStartVideoVol !== null)
      );
      const restoreVol = sleepTimer.savedPlayerVol;
      const restoreMuted = sleepTimer.savedPlayerMuted;
      const restoreRawVol = sleepTimer.fadeStartVideoVol;
      sleepTimer = createEmptySleepState();
      if (video) {
        video.pause();
        if (shouldRestore) {
          setTimeout(() => {
            if (typeof restorePlayerVolume === 'function' && restoreVol !== null) {
              restorePlayerVolume(restoreVol, restoreMuted);
            } else {
              const v = getVideo();
              if (v && restoreRawVol !== null) {
                v.volume = Math.max(0, Math.min(1, restoreRawVol));
              }
            }
          }, 150);
        }
      }
      ensureControlTimer();
      onSleepChange(sleepTimer);
      showToast(t('tools.sleepFinished'), { duration: 4200 });
    }

    function applySleepFade(video, factor) {
      if (sleepTimer.fadeCancelledByUser) return;
      if (!sleepTimer.fading) {
        const pVol = typeof getPlayerVolume === 'function' ? getPlayerVolume() : null;
        sleepTimer.savedPlayerVol = pVol && Number.isFinite(pVol.volume) ? pVol.volume : null;
        sleepTimer.savedPlayerMuted = Boolean(pVol && pVol.muted);
        sleepTimer.fadeStartVideoVol = video.muted ? 0 : Math.max(0, Math.min(1, Number(video.volume) || 0));
        sleepTimer.fading = true;
      }
      if (!sleepTimer.savedPlayerMuted && sleepTimer.fadeStartVideoVol > 0) {
        video.volume = Math.max(0, Math.min(1, sleepTimer.fadeStartVideoVol * factor));
      }
    }

    function tickSleep() {
      if (!sleepTimer.mode) return;
      const video = getVideo();
      if (sleepTimer.mode === 'countdown') {
        const remMs = sleepTimer.endAt - Date.now();
        const remSec = remMs / 1000;
        if (remSec <= 0) {
          finishSleep();
          return;
        }
        if (remSec <= sleepFadeSec && video && !video.paused) {
          const factor = Math.max(0, Math.min(1, remSec / sleepFadeSec));
          applySleepFade(video, factor);
        }
        onSleepChange(sleepTimer);
      } else if (sleepTimer.mode === 'end-of-track') {
        if (!video || video.paused || !Number.isFinite(video.duration) || video.duration <= 2) return;
        const remSec = video.duration - (video.currentTime || 0);
        if (remSec <= 0.35) {
          finishSleep();
          return;
        }
        const eotFadeSec = 1.8;
        if (remSec <= eotFadeSec) {
          const factor = Math.max(0, Math.min(1, remSec / eotFadeSec));
          applySleepFade(video, factor);
        }
      }
    }

    function onVideoEnded() {
      if (sleepTimer.mode === 'end-of-track') {
        finishSleep();
      }
    }

    function onManualVolume() {
      if ((sleepTimer.mode === 'countdown' || sleepTimer.mode === 'end-of-track') && sleepTimer.fading) {
        sleepTimer.fadeCancelledByUser = true;
        sleepTimer.fading = false;
        sleepTimer.fadeStartVideoVol = null;
        sleepTimer.savedPlayerVol = null;
        sleepTimer.savedPlayerMuted = false;
        onSleepChange(sleepTimer);
      }
    }

    return {
      getAB,
      resetAB,
      setABPoint,
      toggleAB,
      tickAB,
      getSleep,
      cancelSleep,
      startSleepMinutes,
      startSleepEndOfTrack,
      finishSleep,
      tickSleep,
      onVideoEnded,
      onManualVolume
    };
  }

  window.__AuraPlaybackTools = { create };
})();
