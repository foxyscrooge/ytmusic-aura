(() => {
  'use strict';

  if (window.__AuraPopovers) return;

  const I18n = window.__AuraI18n || null;
  const Schema = window.__AuraSettingsSchema || null;
  const Utils = window.__AuraUtils;
  const Icons = window.__AuraIcons;
  const PiP = window.__AuraPiP || null;
  if (!Utils || !Icons) return;
  const { el, clearChildren, formatTime, parseTime } = Utils;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const SEGMENTS = [
    { labelKey: 'moment.segStart', pct: 0 },
    { label: '25%', pct: 0.25 },
    { labelKey: 'moment.segMid', pct: 0.5 },
    { label: '75%', pct: 0.75 },
    { labelKey: 'moment.segEnd', pct: 0.9 }
  ];
  const SEEK_STEPS = [-30, -10, -5, 5, 10, 30];
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const SLEEP_PRESETS = [
    { minutes: 15 },
    { minutes: 30 },
    { minutes: 45 },
    { minutes: 60 },
    { endOfTrack: true }
  ];

  function create(ctx) {
    let activeMomentTab = 'seek';
    const ui = {};

    function setMomentTab(tabName) {
      activeMomentTab = tabName;
      if (!ctx.refs.momentTabs || !ctx.refs.momentPanels) return;
      for (const [k, btn] of Object.entries(ctx.refs.momentTabs)) {
        btn.classList.toggle('active', k === tabName);
      }
      for (const [k, panel] of Object.entries(ctx.refs.momentPanels)) {
        panel.classList.toggle('active', k === tabName);
      }
    }

    function getActiveMomentTab() {
      return activeMomentTab;
    }

    function formatSeekStep(step) {
      const unit = t('common.secUnit');
      return step > 0 ? `+${step}${unit}` : `${step}${unit}`;
    }

    function formatSleepPreset(p) {
      return p.endOfTrack ? t('moment.sleepEndOfTrack') : `${p.minutes} ${t('common.minUnit')}`;
    }

    function buildMomentPopover() {
      const momentTitle = el('div', { className: 'aura-popover-title', textContent: t('moment.title') });
      const trackSubtitle = el('div', { className: 'aura-popover-subtitle', textContent: t('common.noTrack') });
      const closeBtn = el('button', {
        type: 'button',
        className: 'aura-icon-btn',
        title: t('common.close'),
        onClick: () => ctx.toggleMomentPopover(false)
      }, Icons.close(15));

      const header = el('div', { className: 'aura-popover-header' },
        el('div', null,
          momentTitle,
          trackSubtitle
        ),
        closeBtn
      );

      const timeText = el('span', { textContent: '0:00 / 0:00' });
      const pctPill = el('span', { className: 'aura-time-pill', textContent: '0%' });
      const summary = el('div', { className: 'aura-time-summary' }, timeText, pctPill);
      const scrubber = ctx.createScrubber({
        isVisible: () => Boolean(ctx.refs.momentPopover && ctx.refs.momentPopover.classList.contains('open'))
      });

      const tabSeekBtn = el('button', {
        type: 'button',
        className: 'aura-tab-btn active',
        textContent: t('moment.tabSeek'),
        onClick: () => setMomentTab('seek')
      });
      const tabBmBtn = el('button', {
        type: 'button',
        className: 'aura-tab-btn',
        textContent: t('moment.tabBookmarks'),
        onClick: () => setMomentTab('bookmarks')
      });
      const tabSleepBtn = el('button', {
        type: 'button',
        className: 'aura-tab-btn',
        textContent: t('moment.tabSleep'),
        onClick: () => setMomentTab('sleep')
      });
      const tabBar = el('div', { className: 'aura-tabs' }, tabSeekBtn, tabBmBtn, tabSleepBtn);

      // Tab 1: Seek
      const segButtons = SEGMENTS.map((seg) => {
        const labelEl = el('span', { textContent: seg.labelKey ? t(seg.labelKey) : seg.label });
        const sub = el('span', { className: 'sub', textContent: '0:00' });
        const btn = el('button', {
          type: 'button',
          className: 'aura-chip-btn',
          onClick: () => {
            const video = ctx.getVideo();
            if (video && Number.isFinite(video.duration)) ctx.seekTo(video.duration * seg.pct);
          }
        }, labelEl, sub);
        return { seg, btn, sub, labelEl };
      });
      const segGrid = el('div', { className: 'aura-segments-grid' }, ...segButtons.map((x) => x.btn));

      const seekStepBtns = SEEK_STEPS.map((step) => ({
        step,
        btn: el('button', {
          type: 'button',
          className: 'aura-chip-btn',
          textContent: formatSeekStep(step),
          onClick: () => ctx.seekBy(step)
        })
      }));
      const seekRow = el('div', { className: 'aura-seek-row' }, ...seekStepBtns.map((x) => x.btn));

      const exactInput = el('input', {
        type: 'text',
        className: 'aura-text-input',
        placeholder: t('moment.exactPlaceholder')
      });
      const doExactJump = () => {
        const parsed = parseTime(exactInput.value);
        if (parsed !== null) {
          ctx.seekTo(parsed);
          exactInput.value = '';
        }
      };
      exactInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doExactJump(); });
      const exactGoBtn = el('button', { type: 'button', className: 'aura-primary-btn', textContent: t('moment.go'), onClick: doExactJump });
      const exactRow = el('div', { className: 'aura-input-row' }, exactInput, exactGoBtn);

      const speedButtons = SPEEDS.map((sp) => el('button', {
        type: 'button',
        className: 'aura-chip-btn',
        textContent: `${sp}×`,
        dataset: { speed: String(sp) },
        onClick: () => {
          const video = ctx.getVideo();
          if (video) {
            video.playbackRate = sp;
            ctx.updatePlaybackUI();
          }
        }
      }));
      const speedRow = el('div', { className: 'aura-speed-row aura-speed-row-6' }, ...speedButtons);

      const seekLabelQuick = el('div', { className: 'aura-section-label', textContent: t('moment.quickJump') });
      const seekLabelStep = el('div', { className: 'aura-section-label', textContent: t('moment.seekStep') });
      const seekLabelExact = el('div', { className: 'aura-section-label', textContent: t('moment.exactTime') });
      const seekLabelSpeed = el('div', { className: 'aura-section-label', textContent: t('moment.playbackSpeed') });

      const panelSeek = el('div', { className: 'aura-tab-panel active' },
        seekLabelQuick,
        segGrid,
        seekLabelStep,
        seekRow,
        seekLabelExact,
        exactRow,
        seekLabelSpeed,
        speedRow
      );

      // Tab 2: Bookmarks & A-B Loop
      const abTitleEl = el('span', { className: 'aura-ab-title', textContent: t('moment.abTitle') });
      const abStatusEl = el('div', { className: 'aura-ab-status', textContent: 'A: —   ·   B: —' });
      const abPointABtn = el('button', { type: 'button', className: 'aura-chip-btn', textContent: t('moment.abPointA'), onClick: () => ctx.setABPoint('a') });
      const abPointBBtn = el('button', { type: 'button', className: 'aura-chip-btn', textContent: t('moment.abPointB'), onClick: () => ctx.setABPoint('b') });
      const abToggleBtn = el('button', {
        type: 'button',
        className: 'aura-chip-btn',
        textContent: t('moment.abEnable'),
        onClick: () => ctx.toggleABEnabled()
      });
      const abResetBtn = el('button', { type: 'button', className: 'aura-chip-btn', textContent: t('common.reset'), onClick: () => ctx.resetABLoop() });
      const abCard = el('div', { className: 'aura-ab-card' },
        el('div', { className: 'aura-ab-header' }, abTitleEl, abStatusEl),
        el('div', { className: 'aura-ab-actions' }, abPointABtn, abPointBBtn, abToggleBtn, abResetBtn)
      );

      const bmLabelInput = el('input', {
        type: 'text',
        className: 'aura-text-input',
        placeholder: t('moment.bmPlaceholder')
      });
      const saveBm = () => {
        const entry = ctx.addBookmarkAtCurrent(bmLabelInput.value);
        if (entry) {
          bmLabelInput.value = '';
          ctx.showToast(t('moment.bmSavedToast', { time: formatTime(entry.time) }));
        }
      };
      bmLabelInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBm(); });
      const bmSaveBtn = el('button', { type: 'button', className: 'aura-primary-btn', textContent: t('moment.bmSaveBtn'), onClick: saveBm });
      const bmRow = el('div', { className: 'aura-input-row' }, bmLabelInput, bmSaveBtn);
      const bmList = el('div', { className: 'aura-bookmarks-list' });
      const bmSectionLabel = el('div', { className: 'aura-section-label', textContent: t('moment.bmSection') });

      const panelBm = el('div', { className: 'aura-tab-panel' },
        abCard,
        bmSectionLabel,
        bmRow,
        bmList
      );

      // Tab 3: Sleep Timer
      const sleepPresetBtns = SLEEP_PRESETS.map((p) => ({
        preset: p,
        btn: el('button', {
          type: 'button',
          className: 'aura-chip-btn',
          textContent: formatSleepPreset(p),
          onClick: () => {
            if (p.endOfTrack) ctx.startSleepEndOfTrack();
            else ctx.startSleepTimerMinutes(p.minutes);
          }
        })
      }));
      const sleepGrid = el('div', { className: 'aura-sleep-grid' }, ...sleepPresetBtns.map((x) => x.btn));

      const sleepInput = el('input', {
        type: 'number',
        className: 'aura-text-input',
        min: 1,
        max: 720,
        placeholder: t('moment.sleepCustomPlaceholder')
      });
      const launchCustomSleep = () => {
        const val = Number(sleepInput.value);
        if (Number.isFinite(val) && val > 0) {
          ctx.startSleepTimerMinutes(val);
          sleepInput.value = '';
        }
      };
      sleepInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') launchCustomSleep(); });
      const sleepStartBtn = el('button', { type: 'button', className: 'aura-primary-btn', textContent: t('moment.sleepStartBtn'), onClick: launchCustomSleep });
      const sleepCustomRow = el('div', { className: 'aura-input-row' }, sleepInput, sleepStartBtn);

      const sleepStatusText = el('div', { className: 'aura-sleep-status-text', textContent: t('moment.sleepInactive') });
      const sleepCancelBtn = el('button', {
        type: 'button',
        className: 'aura-chip-btn aura-sleep-cancel',
        textContent: t('common.cancel'),
        onClick: () => ctx.cancelSleepTimer()
      });
      const sleepStatusBox = el('div', { className: 'aura-sleep-status' }, sleepStatusText, sleepCancelBtn);
      const sleepLabelFade = el('div', { className: 'aura-section-label', textContent: t('moment.sleepFadeSection') });
      const sleepLabelCustom = el('div', { className: 'aura-section-label', textContent: t('moment.sleepCustomSection') });

      const panelSleep = el('div', { className: 'aura-tab-panel' },
        sleepLabelFade,
        sleepGrid,
        sleepLabelCustom,
        sleepCustomRow,
        sleepStatusBox
      );

      Object.assign(ui, {
        momentTitle,
        momentCloseBtn: closeBtn,
        tabSeekBtn,
        tabBmBtn,
        tabSleepBtn,
        segButtons,
        seekStepBtns,
        exactInput,
        exactGoBtn,
        seekLabelQuick,
        seekLabelStep,
        seekLabelExact,
        seekLabelSpeed,
        abTitleEl,
        abPointABtn,
        abPointBBtn,
        abResetBtn,
        bmLabelInput,
        bmSaveBtn,
        bmSectionLabel,
        sleepPresetBtns,
        sleepInput,
        sleepStartBtn,
        sleepCancelBtn,
        sleepLabelFade,
        sleepLabelCustom
      });

      const root = el('div', { id: 'aura-moment-popover', className: 'aura-popover' },
        header,
        summary,
        scrubber.root,
        tabBar,
        panelSeek,
        panelBm,
        panelSleep
      );

      ctx.refs.momentPopover = root;
      ctx.refs.momentTrackSubtitle = trackSubtitle;
      ctx.refs.momentTimeText = timeText;
      ctx.refs.momentPctPill = pctPill;
      ctx.refs.momentTabs = { seek: tabSeekBtn, bookmarks: tabBmBtn, sleep: tabSleepBtn };
      ctx.refs.momentPanels = { seek: panelSeek, bookmarks: panelBm, sleep: panelSleep };
      ctx.refs.segButtons = segButtons;
      ctx.refs.abStatusEl = abStatusEl;
      ctx.refs.abToggleBtn = abToggleBtn;
      ctx.refs.bmList = bmList;
      ctx.refs.speedButtons = speedButtons;
      ctx.refs.sleepStatusBox = sleepStatusBox;
      ctx.refs.sleepStatusText = sleepStatusText;
      ctx.refs.sleepCancelBtn = sleepCancelBtn;

      document.body.appendChild(root);
      ctx.attachGlassGlint(root);
      updateABUI();
      updateSleepUI();
    }

    function updateABUI() {
      const abLoop = ctx.getABState();
      const active = abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a;
      if (ctx.refs.abStatusEl) {
        const aStr = abLoop.a !== null ? formatTime(abLoop.a) : '—';
        const bStr = abLoop.b !== null ? formatTime(abLoop.b) : '—';
        ctx.refs.abStatusEl.textContent = `A: ${aStr}  ·  B: ${bStr}`;
      }
      if (ctx.refs.abToggleBtn) {
        ctx.refs.abToggleBtn.textContent = abLoop.enabled ? t('moment.abPause') : t('moment.abEnable');
        ctx.refs.abToggleBtn.classList.toggle('active', Boolean(abLoop.enabled && active));
      }

      const badges = [ctx.refs.barAbBadge, ctx.refs.fsAbBadge].filter(Boolean);
      for (const badge of badges) {
        if (abLoop.enabled && active) {
          badge.textContent = `A–B ${formatTime(abLoop.a)}–${formatTime(abLoop.b)}`;
          badge.classList.add('visible');
        } else {
          badge.classList.remove('visible');
        }
      }
    }

    function updateSleepUI() {
      const sleepTimer = ctx.getSleepState();
      let label = '';
      if (sleepTimer.mode === 'countdown') {
        const rem = Math.max(0, Math.ceil((sleepTimer.endAt - Date.now()) / 1000));
        label = `🌙 ${formatTime(rem)}`;
        if (ctx.refs.sleepStatusText) {
          ctx.refs.sleepStatusText.textContent = sleepTimer.fading
            ? t('moment.sleepFading', { sec: rem })
            : t('moment.sleepPauseIn', { time: formatTime(rem) });
        }
      } else if (sleepTimer.mode === 'end-of-track') {
        label = t('moment.sleepBadgeEnd');
        if (ctx.refs.sleepStatusText) {
          ctx.refs.sleepStatusText.textContent = t('moment.sleepEndStatus');
        }
      } else if (ctx.refs.sleepStatusText) {
        ctx.refs.sleepStatusText.textContent = t('moment.sleepInactive');
      }

      if (ctx.refs.sleepStatusBox) {
        ctx.refs.sleepStatusBox.classList.toggle('active', Boolean(sleepTimer.mode));
      }
      const badges = [ctx.refs.barSleepBadge, ctx.refs.fsSleepBadge].filter(Boolean);
      for (const badge of badges) {
        if (label) {
          badge.textContent = label;
          badge.classList.add('visible');
        } else {
          badge.classList.remove('visible');
        }
      }
    }

    function ensureNativeBarOverlay() {
      const bar = document.querySelector('ytmusic-player-bar');
      if (!bar) return null;
      if (!ctx.refs.nativeBarOverlay) {
        const ab = el('div', { className: 'aura-native-ab' });
        const pins = el('div', { className: 'aura-native-pins' });
        const overlay = el('div', { id: 'aura-native-bar-overlay' }, ab, pins);
        ctx.refs.nativeBarOverlay = overlay;
        ctx.refs.nativeBarAb = ab;
        ctx.refs.nativeBarPins = pins;
      }
      if (ctx.refs.nativeBarOverlay.parentElement !== bar) {
        bar.appendChild(ctx.refs.nativeBarOverlay);
      }
      if (!ctx.refs.barGlint) {
        ctx.refs.barGlint = el('div', { id: 'aura-bar-glint', className: 'aura-bar-glint' });
      }
      if (ctx.refs.barGlint.parentElement !== bar) {
        bar.insertBefore(ctx.refs.barGlint, bar.firstChild);
      }
      ctx.attachGlassGlint(bar, ctx.refs.barGlint);
      return ctx.refs.nativeBarOverlay;
    }

    function renderBookmarksAndPins() {
      const video = ctx.getVideo();
      const dur = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const currentTrack = ctx.getCurrentTrack();
      const bookmarksMap = ctx.getBookmarksMap();
      const list = (currentTrack.trackKey && bookmarksMap[currentTrack.trackKey]) || [];
      const abLoop = ctx.getABState();
      const hasAB = dur > 0 && abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a;

      for (const sc of ctx.scrubbers) {
        clearChildren(sc.pins);
        if (dur > 0) {
          for (const bm of list) {
            const pct = Math.max(0, Math.min(100, (bm.time / dur) * 100));
            const pin = el('div', {
              className: 'aura-pin-marker',
              title: `${formatTime(bm.time)} — ${bm.label}`,
              onClick: (e) => {
                e.stopPropagation();
                ctx.seekTo(bm.time);
              }
            });
            pin.style.left = `${pct}%`;
            sc.pins.appendChild(pin);
          }
        }
        if (sc.abBar) {
          if (hasAB) {
            const left = Math.max(0, Math.min(100, (abLoop.a / dur) * 100));
            const right = Math.max(0, Math.min(100, (abLoop.b / dur) * 100));
            sc.abBar.style.display = 'block';
            sc.abBar.style.left = `${left}%`;
            sc.abBar.style.width = `${Math.max(0.8, right - left)}%`;
            sc.abBar.style.opacity = abLoop.enabled ? '1' : '0.45';
          } else {
            sc.abBar.style.display = 'none';
          }
        }
      }

      if (ensureNativeBarOverlay() && ctx.refs.nativeBarPins && ctx.refs.nativeBarAb) {
        clearChildren(ctx.refs.nativeBarPins);
        if (dur > 0) {
          for (const bm of list) {
            const pct = Math.max(0, Math.min(100, (bm.time / dur) * 100));
            const pin = el('div', {
              className: 'aura-pin-marker aura-native-pin',
              title: `${formatTime(bm.time)} — ${bm.label}`,
              onClick: (e) => {
                e.stopPropagation();
                ctx.seekTo(bm.time);
              }
            });
            pin.style.left = `${pct}%`;
            ctx.refs.nativeBarPins.appendChild(pin);
          }
        }
        if (hasAB) {
          const left = Math.max(0, Math.min(100, (abLoop.a / dur) * 100));
          const right = Math.max(0, Math.min(100, (abLoop.b / dur) * 100));
          ctx.refs.nativeBarAb.style.display = 'block';
          ctx.refs.nativeBarAb.style.left = `${left}%`;
          ctx.refs.nativeBarAb.style.width = `${Math.max(0.8, right - left)}%`;
          ctx.refs.nativeBarAb.style.opacity = abLoop.enabled ? '1' : '0.45';
        } else {
          ctx.refs.nativeBarAb.style.display = 'none';
        }
      }

      if (PiP) PiP.syncBookmarksAndAB(list, abLoop, dur);

      if (!ctx.refs.bmList) return;
      clearChildren(ctx.refs.bmList);
      if (list.length === 0) {
        ctx.refs.bmList.appendChild(el('div', {
          className: 'aura-bookmark-empty',
          textContent: t('moment.bmEmpty')
        }));
        return;
      }
      for (const bm of list) {
        const delBtn = el('button', {
          type: 'button',
          className: 'aura-bookmark-del',
          title: t('common.delete'),
          textContent: '×',
          onClick: (e) => {
            e.stopPropagation();
            ctx.deleteBookmark(currentTrack.trackKey, bm.id);
          }
        });
        const item = el('div', {
          className: 'aura-bookmark-item',
          onClick: () => ctx.seekTo(bm.time)
        },
        el('div', { className: 'aura-bookmark-left' },
          el('span', { className: 'aura-bookmark-time', textContent: formatTime(bm.time) }),
          el('span', { className: 'aura-bookmark-label', textContent: bm.label })
        ),
        delBtn);
        ctx.refs.bmList.appendChild(item);
      }
    }

    function buildSettingsDrawer() {
      const settings = ctx.getSettings();
      const closeBtn = el('button', {
        type: 'button',
        className: 'aura-icon-btn',
        title: t('common.close'),
        onClick: () => ctx.toggleSettingsDrawer(false)
      }, Icons.close(15));

      const settingsSubtitle = el('div', { className: 'aura-popover-subtitle', textContent: t('settings.subtitle') });
      const header = el('div', { className: 'aura-popover-header' },
        el('div', null,
          el('div', { className: 'aura-popover-title', textContent: 'Liquid Glass' }),
          settingsSubtitle
        ),
        closeBtn
      );

      const langSectionLabel = el('div', { className: 'aura-section-label', textContent: t('lang.sectionTitle') });
      const langBtnEn = el('button', {
        type: 'button',
        className: 'aura-lang-btn',
        dataset: { lang: 'en' },
        textContent: 'English',
        onClick: () => ctx.saveSettings({ language: 'en' })
      });
      const langBtnRu = el('button', {
        type: 'button',
        className: 'aura-lang-btn',
        dataset: { lang: 'ru' },
        textContent: 'Русский',
        onClick: () => ctx.saveSettings({ language: 'ru' })
      });
      const langSwitch = el('div', {
        className: 'aura-lang-switch',
        role: 'group',
        'aria-label': t('lang.sectionTitle')
      }, langBtnEn, langBtnRu);
      const langRow = el('div', { className: 'aura-lang-row' }, langSwitch);

      const slidersSpec = (Schema && Schema.SLIDERS_SPEC) || [
        { key: 'glassOpacity', labelKey: 'slider.glassOpacity', label: 'Glass opacity', min: 20, max: 85, step: 1, unit: '%' },
        { key: 'specularIntensity', labelKey: 'slider.specularIntensity', label: 'Specular glow', min: 0, max: 100, step: 5, unit: '%' },
        { key: 'blurIntensity', labelKey: 'slider.blurIntensity', label: 'Background blur', min: 20, max: 120, step: 2, unit: 'px' }
      ];
      const sliderControls = {};
      const sliderCssMap = {
        glassOpacity: (v) => document.documentElement.style.setProperty('--aura-glass-alpha', (v / 100).toFixed(2)),
        specularIntensity: (v) => document.documentElement.style.setProperty('--aura-specular', (v / 100).toFixed(2)),
        blurIntensity: (v) => document.documentElement.style.setProperty('--aura-blur', `${v}px`)
      };
      const sliderItems = slidersSpec.map((spec) => {
        const labelEl = el('span', { textContent: spec.labelKey ? t(spec.labelKey) : spec.label });
        const valEl = el('span', { className: 'aura-slider-val', textContent: `${settings[spec.key]}${spec.unit}` });
        const range = el('input', {
          type: 'range',
          className: 'aura-range',
          min: spec.min,
          max: spec.max,
          step: spec.step,
          value: String(settings[spec.key]),
          onInput: () => {
            const val = Number(range.value);
            valEl.textContent = `${val}${spec.unit}`;
            if (sliderCssMap[spec.key]) sliderCssMap[spec.key](val);
          },
          onChange: () => ctx.saveSettings({ [spec.key]: Number(range.value) })
        });
        sliderControls[spec.key] = { range, valEl, labelEl, spec };
        return el('div', { className: 'aura-slider-item' },
          el('div', { className: 'aura-slider-label aura-label-between' },
            labelEl,
            valEl
          ),
          range
        );
      });
      const slidersGroup = el('div', { className: 'aura-slider-group' }, ...sliderItems);

      const togglesSpec = (Schema && Schema.TOGGLES_SPEC) || [];
      const toggleInputs = {};
      const toggleLabels = [];
      const toggleRows = togglesSpec.map((spec) => {
        const labelText = spec.shortLabelKey ? t(spec.shortLabelKey) : (spec.labelKey ? t(spec.labelKey) : (spec.shortLabel || spec.label));
        const labelEl = el('span', { textContent: labelText });
        const input = el('input', {
          type: 'checkbox',
          className: 'aura-switch',
          onChange: () => ctx.saveSettings({ [spec.key]: input.checked })
        });
        toggleInputs[spec.key] = input;
        toggleLabels.push({ spec, labelEl });
        return el('label', { className: 'aura-setting-row' },
          labelEl,
          input
        );
      });

      const importInput = el('input', {
        type: 'file',
        accept: '.json,application/json',
        style: 'display:none',
        onChange: async () => {
          const file = importInput.files && importInput.files[0];
          importInput.value = '';
          if (!file || !Schema) return;
          try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const res = await Schema.importBackupPayload(parsed);
            if (res && res.ok) {
              ctx.replaceSettings(res.settings);
              ctx.showToast(t('settings.toastImported', { bookmarks: res.counts.bookmarks, positions: res.counts.positions }));
            } else {
              ctx.showToast((res && res.error) || t('popup.statusImportError'));
            }
          } catch (_err) {
            ctx.showToast(t('popup.statusReadError'));
          }
        }
      });

      const exportBtn = el('button', {
        type: 'button',
        className: 'aura-settings-action-btn',
        textContent: t('popup.exportJson'),
        onClick: async () => {
          if (!Schema) return;
          try {
            const payload = await Schema.exportBackupPayload();
            Schema.downloadJson(payload);
            ctx.showToast(t('popup.statusExported'));
          } catch (_err) {
            ctx.showToast(t('settings.toastExportError'));
          }
        }
      });

      const importBtn = el('button', {
        type: 'button',
        className: 'aura-settings-action-btn',
        textContent: t('popup.importJson'),
        onClick: () => importInput.click()
      });

      let resetConfirmTimer = null;
      const resetBtn = el('button', {
        type: 'button',
        className: 'aura-settings-action-btn aura-settings-reset-btn',
        textContent: t('settings.resetShort'),
        onClick: async () => {
          if (!Schema) return;
          if (!resetBtn.classList.contains('is-confirming')) {
            resetBtn.classList.add('is-confirming');
            resetBtn.textContent = t('popup.resetConfirm');
            if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
            resetConfirmTimer = setTimeout(() => {
              resetConfirmTimer = null;
              resetBtn.classList.remove('is-confirming');
              resetBtn.textContent = t('settings.resetShort');
            }, 3500);
            return;
          }
          if (resetConfirmTimer) {
            clearTimeout(resetConfirmTimer);
            resetConfirmTimer = null;
          }
          resetBtn.classList.remove('is-confirming');
          resetBtn.textContent = t('settings.resetShort');
          const defaults = await Schema.resetToDefaults();
          ctx.replaceSettings(defaults);
          ctx.showToast(t('popup.statusResetDone'));
        }
      });

      const actionsBlock = el('div', { className: 'aura-settings-actions-wrap' },
        el('div', { className: 'aura-settings-actions' }, exportBtn, importBtn),
        resetBtn,
        importInput
      );

      const secGlass = el('div', { className: 'aura-section-label', textContent: t('popup.sectionGlass') });
      const secEffects = el('div', { className: 'aura-section-label', textContent: t('popup.sectionEffects') });
      const secData = el('div', { className: 'aura-section-label', textContent: t('settings.sectionData') });

      const root = el('div', { id: 'aura-settings-drawer', className: 'aura-popover' },
        header,
        langSectionLabel,
        langRow,
        secGlass,
        slidersGroup,
        secEffects,
        el('div', { className: 'aura-setting-list' }, ...toggleRows),
        secData,
        actionsBlock
      );

      Object.assign(ui, {
        settingsCloseBtn: closeBtn,
        settingsSubtitle,
        langSectionLabel,
        langSwitch,
        langBtnEn,
        langBtnRu,
        secGlass,
        secEffects,
        secData,
        toggleLabels,
        exportBtn,
        importBtn,
        resetBtn
      });

      ctx.refs.settingsDrawer = root;
      ctx.refs.settingsToggles = toggleInputs;
      ctx.refs.settingsSliders = sliderControls;

      document.body.appendChild(root);
      ctx.attachGlassGlint(root);
      syncSettingsUI();
    }

    function syncSettingsUI() {
      if (!ctx.refs.settingsDrawer) return;
      const settings = ctx.getSettings();
      const defaults = ctx.getDefaultSettings();
      const lang = I18n ? I18n.normalizeLang(settings.language) : (settings.language === 'ru' ? 'ru' : 'en');
      if (ui.langBtnEn) {
        ui.langBtnEn.classList.toggle('active', lang === 'en');
        ui.langBtnEn.setAttribute('aria-pressed', String(lang === 'en'));
      }
      if (ui.langBtnRu) {
        ui.langBtnRu.classList.toggle('active', lang === 'ru');
        ui.langBtnRu.setAttribute('aria-pressed', String(lang === 'ru'));
      }
      for (const [k, input] of Object.entries(ctx.refs.settingsToggles || {})) {
        input.checked = Boolean(settings[k]);
      }
      for (const [k, ctrl] of Object.entries(ctx.refs.settingsSliders || {})) {
        const { range, valEl, spec } = ctrl;
        const raw = Number(settings[k]);
        const val = Number.isFinite(raw) ? Math.max(spec.min, Math.min(spec.max, raw)) : defaults[k];
        range.value = String(val);
        valEl.textContent = `${val}${spec.unit}`;
      }
    }

    function applyLanguage() {
      if (ui.momentTitle) ui.momentTitle.textContent = t('moment.title');
      if (ui.momentCloseBtn) ui.momentCloseBtn.title = t('common.close');
      if (ctx.refs.momentTrackSubtitle && (!I18n || I18n.isEmptyTrackTitle(ctx.refs.momentTrackSubtitle.textContent))) {
        ctx.refs.momentTrackSubtitle.textContent = t('common.noTrack');
      }
      if (ui.tabSeekBtn) ui.tabSeekBtn.textContent = t('moment.tabSeek');
      if (ui.tabBmBtn) ui.tabBmBtn.textContent = t('moment.tabBookmarks');
      if (ui.tabSleepBtn) ui.tabSleepBtn.textContent = t('moment.tabSleep');
      if (ui.segButtons) {
        for (const item of ui.segButtons) {
          if (item.seg.labelKey && item.labelEl) item.labelEl.textContent = t(item.seg.labelKey);
        }
      }
      if (ui.seekStepBtns) {
        for (const item of ui.seekStepBtns) item.btn.textContent = formatSeekStep(item.step);
      }
      if (ui.exactInput) ui.exactInput.placeholder = t('moment.exactPlaceholder');
      if (ui.exactGoBtn) ui.exactGoBtn.textContent = t('moment.go');
      if (ui.seekLabelQuick) ui.seekLabelQuick.textContent = t('moment.quickJump');
      if (ui.seekLabelStep) ui.seekLabelStep.textContent = t('moment.seekStep');
      if (ui.seekLabelExact) ui.seekLabelExact.textContent = t('moment.exactTime');
      if (ui.seekLabelSpeed) ui.seekLabelSpeed.textContent = t('moment.playbackSpeed');
      if (ui.abTitleEl) ui.abTitleEl.textContent = t('moment.abTitle');
      if (ui.abPointABtn) ui.abPointABtn.textContent = t('moment.abPointA');
      if (ui.abPointBBtn) ui.abPointBBtn.textContent = t('moment.abPointB');
      if (ui.abResetBtn) ui.abResetBtn.textContent = t('common.reset');
      if (ui.bmLabelInput) ui.bmLabelInput.placeholder = t('moment.bmPlaceholder');
      if (ui.bmSaveBtn) ui.bmSaveBtn.textContent = t('moment.bmSaveBtn');
      if (ui.bmSectionLabel) ui.bmSectionLabel.textContent = t('moment.bmSection');
      if (ui.sleepPresetBtns) {
        for (const item of ui.sleepPresetBtns) item.btn.textContent = formatSleepPreset(item.preset);
      }
      if (ui.sleepInput) ui.sleepInput.placeholder = t('moment.sleepCustomPlaceholder');
      if (ui.sleepStartBtn) ui.sleepStartBtn.textContent = t('moment.sleepStartBtn');
      if (ui.sleepCancelBtn) ui.sleepCancelBtn.textContent = t('common.cancel');
      if (ui.sleepLabelFade) ui.sleepLabelFade.textContent = t('moment.sleepFadeSection');
      if (ui.sleepLabelCustom) ui.sleepLabelCustom.textContent = t('moment.sleepCustomSection');

      if (ui.settingsCloseBtn) ui.settingsCloseBtn.title = t('common.close');
      if (ui.settingsSubtitle) ui.settingsSubtitle.textContent = t('settings.subtitle');
      if (ui.langSectionLabel) ui.langSectionLabel.textContent = t('lang.sectionTitle');
      if (ui.langSwitch) ui.langSwitch.setAttribute('aria-label', t('lang.sectionTitle'));
      if (ui.secGlass) ui.secGlass.textContent = t('popup.sectionGlass');
      if (ui.secEffects) ui.secEffects.textContent = t('popup.sectionEffects');
      if (ui.secData) ui.secData.textContent = t('settings.sectionData');
      for (const ctrl of Object.values(ctx.refs.settingsSliders || {})) {
        if (ctrl.labelEl) ctrl.labelEl.textContent = ctrl.spec.labelKey ? t(ctrl.spec.labelKey) : ctrl.spec.label;
      }
      if (ui.toggleLabels) {
        for (const item of ui.toggleLabels) {
          item.labelEl.textContent = item.spec.shortLabelKey
            ? t(item.spec.shortLabelKey)
            : (item.spec.labelKey ? t(item.spec.labelKey) : (item.spec.shortLabel || item.spec.label));
        }
      }
      if (ui.exportBtn) ui.exportBtn.textContent = t('popup.exportJson');
      if (ui.importBtn) ui.importBtn.textContent = t('popup.importJson');
      if (ui.resetBtn) {
        ui.resetBtn.textContent = ui.resetBtn.classList.contains('is-confirming')
          ? t('popup.resetConfirm')
          : t('settings.resetShort');
      }
      updateABUI();
      updateSleepUI();
      renderBookmarksAndPins();
      syncSettingsUI();
    }

    return {
      setMomentTab,
      getActiveMomentTab,
      buildMomentPopover,
      updateABUI,
      updateSleepUI,
      ensureNativeBarOverlay,
      renderBookmarksAndPins,
      buildSettingsDrawer,
      syncSettingsUI,
      applyLanguage
    };
  }

  window.__AuraPopovers = { create };
})();
