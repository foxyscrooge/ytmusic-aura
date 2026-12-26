(() => {
  'use strict';

  if (window.__AuraDomUI) return;

  const Utils = window.__AuraUtils;
  if (!Utils) return;
  const { el, formatTime } = Utils;

  function createToastManager() {
    let container = null;

    function buildToastContainer() {
      container = el('div', { id: 'aura-toast-container' });
      document.body.appendChild(container);
      return container;
    }

    function showToast(message, options = {}) {
      if (!container) return;
      const { duration = 2600, actionLabel = '', onAction = null } = options;

      const toast = el('div', { className: 'aura-toast' },
        el('span', { className: 'aura-toast-text', textContent: message })
      );

      let removed = false;
      const dismiss = () => {
        if (removed) return;
        removed = true;
        toast.classList.remove('open');
        setTimeout(() => {
          if (toast.parentElement) toast.parentElement.removeChild(toast);
        }, 240);
      };

      if (actionLabel && typeof onAction === 'function') {
        toast.appendChild(el('button', {
          type: 'button',
          className: 'aura-toast-action',
          textContent: actionLabel,
          onClick: () => {
            onAction();
            dismiss();
          }
        }));
      }

      container.appendChild(toast);
      while (container.children.length > 3) {
        container.removeChild(container.firstChild);
      }
      requestAnimationFrame(() => toast.classList.add('open'));
      setTimeout(dismiss, duration);
    }

    return { buildToastContainer, showToast };
  }

  function createScrubber({ getVideo, seekTo, scrubbers, isVisible }) {
    const abBar = el('div', { className: 'aura-scrubber-ab' });
    const fill = el('div', { className: 'aura-scrubber-fill' });
    const pins = el('div', { className: 'aura-scrubber-pins' });
    const thumb = el('div', { className: 'aura-scrubber-thumb' });
    const tooltip = el('div', { className: 'aura-scrubber-tooltip', textContent: '0:00' });
    const track = el('div', { className: 'aura-scrubber-track' }, abBar, fill, pins, thumb);
    const root = el('div', { className: 'aura-scrubber' }, track, tooltip);

    let dragging = false;
    let lastRenderedPct = -1;

    function applyPct(pct, force = false) {
      const clamped = Math.max(0, Math.min(100, pct));
      const quantized = Math.round(clamped * 20) / 20;
      if (!force && quantized === lastRenderedPct) return;
      lastRenderedPct = quantized;
      fill.style.width = `${quantized}%`;
      thumb.style.left = `${quantized}%`;
    }

    function ratioFromEvent(e) {
      const rect = root.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    }

    function updateHover(e) {
      const video = getVideo();
      const dur = video && Number.isFinite(video.duration) ? video.duration : 0;
      const r = ratioFromEvent(e);
      tooltip.style.left = `${r * 100}%`;
      tooltip.textContent = formatTime(r * dur);
      return { r, dur };
    }

    root.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('aura-pin-marker')) return;
      dragging = true;
      root.classList.add('dragging');
      try { root.setPointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
      const { r, dur } = updateHover(e);
      if (dur > 0) {
        applyPct(r * 100, true);
        seekTo(r * dur);
      }
    });

    root.addEventListener('pointermove', (e) => {
      const { r, dur } = updateHover(e);
      if (dragging && dur > 0) {
        applyPct(r * 100, true);
        seekTo(r * dur);
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      root.classList.remove('dragging');
      try { root.releasePointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
    };
    root.addEventListener('pointerup', endDrag);
    root.addEventListener('pointercancel', endDrag);

    const api = {
      root,
      pins,
      abBar,
      setProgress(pct) {
        if (dragging) return;
        if (typeof isVisible === 'function' && !isVisible()) return;
        applyPct(pct, false);
      }
    };
    if (Array.isArray(scrubbers)) scrubbers.push(api);
    return api;
  }

  function createBgOrbLayers() {
    return [
      el('div', { className: 'aura-bg-orb aura-bg-orb-1' }),
      el('div', { className: 'aura-bg-orb aura-bg-orb-2' }),
      el('div', { className: 'aura-bg-orb aura-bg-orb-3' })
    ];
  }

  function createBgAuroraLayers() {
    return [
      el('div', { className: 'aura-bg-aurora aura-bg-aurora-1' }),
      el('div', { className: 'aura-bg-aurora aura-bg-aurora-2' })
    ];
  }

  function createGlassGlint(getSettings) {
    const glintBound = new WeakSet();

    return function attachGlassGlint(surface, glintTarget = null) {
      if (!surface || glintBound.has(surface)) return;
      glintBound.add(surface);

      const target = glintTarget || surface;
      const activeCls = glintTarget ? 'glint-active' : 'aura-glint-active';
      let raf = null;
      let lastX = 0;
      let lastY = 0;
      let cachedRect = null;

      const flush = () => {
        raf = null;
        const rect = cachedRect || surface.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        target.style.setProperty('--glint-x', `${Math.round(lastX - rect.left)}px`);
        target.style.setProperty('--glint-y', `${Math.round(lastY - rect.top)}px`);
        target.classList.add(activeCls);
      };

      surface.addEventListener('pointerenter', () => {
        cachedRect = surface.getBoundingClientRect();
      }, { passive: true });

      surface.addEventListener('pointermove', (e) => {
        const s = getSettings();
        const spec = Number(s.specularIntensity);
        if (s.ecoMode || !s.animations || !s.glassPanels || (Number.isFinite(spec) && spec <= 0)) {
          target.classList.remove(activeCls);
          return;
        }
        lastX = e.clientX;
        lastY = e.clientY;
        if (raf === null) raf = requestAnimationFrame(flush);
      }, { passive: true });

      const clear = () => {
        cachedRect = null;
        if (raf !== null) {
          cancelAnimationFrame(raf);
          raf = null;
        }
        target.classList.remove(activeCls);
      };
      surface.addEventListener('pointerleave', clear, { passive: true });
      surface.addEventListener('pointercancel', clear, { passive: true });
    };
  }

  window.__AuraDomUI = {
    createToastManager,
    createScrubber,
    createBgOrbLayers,
    createBgAuroraLayers,
    createGlassGlint
  };
})();
