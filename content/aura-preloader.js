(() => {
  'use strict';

  if (window !== window.top || window.__AuraPreloader) return;

  const SETTINGS_CACHE_KEY = 'ytmusic_aura_settings_v1';
  const HARD_TIMEOUT_MS = 6000;
  const POST_LOAD_TIMEOUT_MS = 2500;
  const HIDE_CLEANUP_MS = 420;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const root = document.documentElement;
  if (!root) return;

  let ecoMode = false;
  let animationsEnabled = true;
  let language = 'en';

  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        ecoMode = Boolean(parsed.ecoMode);
        if ('animations' in parsed) {
          animationsEnabled = Boolean(parsed.animations);
        }
        if (parsed.language === 'ru') {
          language = 'ru';
        }
      }
    }
  } catch (_err) {
    // ignore storage access errors at document_start
  }

  root.classList.add('aura-booting');
  if (ecoMode) root.classList.add('aura-boot-eco');
  if (!animationsEnabled) root.classList.add('aura-boot-no-anim');

  function buildPreloaderElement() {
    const overlay = document.createElement('div');
    overlay.id = 'aura-preloader';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', language === 'ru' ? 'Загрузка YT Music Aura' : 'Loading YT Music Aura');

    const glow = document.createElement('div');
    glow.className = 'aura-preloader-glow';
    glow.setAttribute('aria-hidden', 'true');

    const card = document.createElement('div');
    card.className = 'aura-preloader-card';

    const logo = document.createElement('div');
    logo.className = 'aura-preloader-logo';
    logo.setAttribute('aria-hidden', 'true');

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');

    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '8.5');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '2');

    const play = document.createElementNS(SVG_NS, 'path');
    play.setAttribute('d', 'M10.2 8.8L15.6 12L10.2 15.2V8.8Z');
    play.setAttribute('fill', 'currentColor');

    svg.appendChild(circle);
    svg.appendChild(play);
    logo.appendChild(svg);

    const title = document.createElement('div');
    title.className = 'aura-preloader-title';
    title.textContent = 'YT Music Aura';

    const bar = document.createElement('div');
    bar.className = 'aura-preloader-bar';
    bar.setAttribute('aria-hidden', 'true');

    const barFill = document.createElement('div');
    barFill.className = 'aura-preloader-bar-fill';
    bar.appendChild(barFill);

    card.appendChild(logo);
    card.appendChild(title);
    card.appendChild(bar);

    overlay.appendChild(glow);
    overlay.appendChild(card);

    return overlay;
  }

  let overlayEl = buildPreloaderElement();
  root.appendChild(overlayEl);

  let dismissed = false;
  let hardTimer = null;
  let postLoadTimer = null;
  let cleanupTimer = null;

  function clearTimers() {
    if (hardTimer) {
      clearTimeout(hardTimer);
      hardTimer = null;
    }
    if (postLoadTimer) {
      clearTimeout(postLoadTimer);
      postLoadTimer = null;
    }
  }

  function removeOverlayNode() {
    if (cleanupTimer) {
      clearTimeout(cleanupTimer);
      cleanupTimer = null;
    }
    if (overlayEl && overlayEl.parentNode) {
      overlayEl.parentNode.removeChild(overlayEl);
    }
    overlayEl = null;
  }

  function dismiss(options) {
    if (dismissed) return;
    dismissed = true;
    clearTimers();

    root.classList.remove('aura-booting', 'aura-boot-eco', 'aura-boot-no-anim');

    if (!overlayEl) return;

    const immediate = Boolean(options && options.immediate);
    if (immediate) {
      removeOverlayNode();
      return;
    }

    const onEnd = (event) => {
      if (event.target === overlayEl && event.propertyName === 'opacity') {
        overlayEl.removeEventListener('transitionend', onEnd);
        removeOverlayNode();
      }
    };
    overlayEl.addEventListener('transitionend', onEnd);
    overlayEl.classList.add('is-hiding');
    cleanupTimer = setTimeout(() => {
      if (overlayEl) overlayEl.removeEventListener('transitionend', onEnd);
      removeOverlayNode();
    }, HIDE_CLEANUP_MS);
  }

  hardTimer = setTimeout(() => dismiss(), HARD_TIMEOUT_MS);

  window.addEventListener('load', () => {
    if (dismissed || postLoadTimer) return;
    postLoadTimer = setTimeout(() => dismiss(), POST_LOAD_TIMEOUT_MS);
  }, { once: true });

  window.__AuraPreloader = {
    dismiss,
    isActive: () => !dismissed
  };
})();
