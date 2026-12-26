(() => {
  'use strict';

  const I18n = window.__AuraI18n;
  const Schema = window.__AuraSettingsSchema;
  if (!Schema) return;

  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const { DEFAULT_SETTINGS, SLIDERS_SPEC, TOGGLES_SPEC, clamp, sanitizeSettings } = Schema;
  let current = { ...DEFAULT_SETTINGS };

  const slidersContainer = document.getElementById('slidersContainer');
  const togglesContainer = document.getElementById('togglesContainer');
  const exportBtn = document.getElementById('exportBtn');
  const importBtn = document.getElementById('importBtn');
  const resetBtn = document.getElementById('resetBtn');
  const importFileInput = document.getElementById('importFileInput');
  const backupStatus = document.getElementById('backupStatus');
  const popupFooterText = document.getElementById('popupFooterText');
  const langEnBtn = document.getElementById('langEnBtn');
  const langRuBtn = document.getElementById('langRuBtn');

  const sliderRefs = {};
  const toggleRefs = {};
  let resetConfirmTimer = null;
  let statusTimer = null;

  function applyPopupVars(glassOpacity, specularIntensity) {
    const root = document.documentElement;
    root.style.setProperty('--popup-glass-alpha', (glassOpacity / 100).toFixed(2));
    root.style.setProperty('--popup-specular', (specularIntensity / 100).toFixed(2));
  }

  function showStatus(text, isError = false, timeoutMs = 4000) {
    if (!backupStatus) return;
    backupStatus.textContent = text;
    backupStatus.classList.toggle('is-error', Boolean(isError));
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusTimer = null;
      backupStatus.textContent = '';
      backupStatus.classList.remove('is-error');
    }, timeoutMs);
  }

  function save(patch) {
    current = sanitizeSettings({ ...current, ...patch });
    render();
    try {
      chrome.storage.sync.set(current);
    } catch (_err) {
      // ignore if storage unavailable
    }
  }

  function applyLanguageToStaticUI() {
    const lang = I18n ? I18n.normalizeLang(current.language) : 'en';
    if (I18n) I18n.setLang(lang);
    document.documentElement.lang = lang;

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (!key) return;
      if (node === resetBtn && resetBtn.classList.contains('is-confirming')) {
        node.textContent = t('popup.resetConfirm');
      } else {
        node.textContent = t(key);
      }
    });

    if (langEnBtn) langEnBtn.classList.toggle('active', lang === 'en');
    if (langRuBtn) langRuBtn.classList.toggle('active', lang === 'ru');

    for (const ref of Object.values(sliderRefs)) {
      if (ref.labelEl && ref.spec.labelKey) {
        ref.labelEl.textContent = t(ref.spec.labelKey);
      }
    }

    for (const ref of Object.values(toggleRefs)) {
      if (ref.labelEl && ref.spec.labelKey) {
        ref.labelEl.textContent = t(ref.spec.labelKey);
      }
    }

    if (popupFooterText) {
      while (popupFooterText.firstChild) popupFooterText.removeChild(popupFooterText.firstChild);
      popupFooterText.appendChild(document.createTextNode(t('popup.footerPrefix')));
      const s1 = document.createElement('strong');
      s1.textContent = t('popup.footerMoments');
      popupFooterText.appendChild(s1);
      popupFooterText.appendChild(document.createTextNode(t('popup.footerAnd')));
      const s2 = document.createElement('strong');
      s2.textContent = t('popup.footerFullTab');
      popupFooterText.appendChild(s2);
      popupFooterText.appendChild(document.createTextNode(t('popup.footerSuffix')));
    }
  }

  function buildSliders() {
    if (!slidersContainer) return;
    while (slidersContainer.firstChild) slidersContainer.removeChild(slidersContainer.firstChild);

    SLIDERS_SPEC.forEach((spec) => {
      const item = document.createElement('div');
      item.className = 'slider-item';

      const header = document.createElement('div');
      header.className = 'slider-header';

      const label = document.createElement('span');
      label.className = 'slider-label';
      label.textContent = spec.labelKey ? t(spec.labelKey) : spec.label;

      const valueEl = document.createElement('span');
      valueEl.className = 'slider-value';
      valueEl.textContent = `${current[spec.key]}${spec.unit}`;

      header.appendChild(label);
      header.appendChild(valueEl);

      const input = document.createElement('input');
      input.className = 'range-slider';
      input.type = 'range';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(current[spec.key]);

      let timer = null;
      input.addEventListener('input', () => {
        const val = Number(input.value);
        valueEl.textContent = `${val}${spec.unit}`;
        current[spec.key] = val;
        if (spec.key === 'glassOpacity' || spec.key === 'specularIntensity') {
          applyPopupVars(
            clamp(current.glassOpacity, 20, 85, DEFAULT_SETTINGS.glassOpacity),
            clamp(current.specularIntensity, 0, 100, DEFAULT_SETTINGS.specularIntensity)
          );
        }
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          try {
            chrome.storage.sync.set({ ...current, [spec.key]: Number(input.value) });
          } catch (_err) {
            // ignore
          }
        }, 80);
      });

      input.addEventListener('change', () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        save({ [spec.key]: Number(input.value) });
      });

      item.appendChild(header);
      item.appendChild(input);
      slidersContainer.appendChild(item);
      sliderRefs[spec.key] = { input, valueEl, labelEl: label, spec };
    });
  }

  function buildToggles() {
    if (!togglesContainer) return;
    while (togglesContainer.firstChild) togglesContainer.removeChild(togglesContainer.firstChild);

    TOGGLES_SPEC.forEach((spec) => {
      const row = document.createElement('label');
      row.className = 'toggle-row';

      const text = document.createElement('span');
      text.textContent = spec.labelKey ? t(spec.labelKey) : spec.label;

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.key = spec.key;
      input.addEventListener('change', () => {
        save({ [spec.key]: input.checked });
      });

      const sw = document.createElement('span');
      sw.className = 'switch';

      row.appendChild(text);
      row.appendChild(input);
      row.appendChild(sw);
      togglesContainer.appendChild(row);
      toggleRefs[spec.key] = { input, labelEl: text, spec };
    });
  }

  function render() {
    applyLanguageToStaticUI();
    for (const [key, ref] of Object.entries(toggleRefs)) {
      ref.input.checked = Boolean(current[key]);
    }
    for (const [key, ref] of Object.entries(sliderRefs)) {
      const val = clamp(current[key], ref.spec.min, ref.spec.max, DEFAULT_SETTINGS[key]);
      ref.input.value = String(val);
      ref.valueEl.textContent = `${val}${ref.spec.unit}`;
    }
    applyPopupVars(
      clamp(current.glassOpacity, 20, 85, DEFAULT_SETTINGS.glassOpacity),
      clamp(current.specularIntensity, 0, 100, DEFAULT_SETTINGS.specularIntensity)
    );
  }

  if (langEnBtn) {
    langEnBtn.addEventListener('click', () => save({ language: 'en' }));
  }
  if (langRuBtn) {
    langRuBtn.addEventListener('click', () => save({ language: 'ru' }));
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      try {
        const payload = await Schema.exportBackupPayload();
        Schema.downloadJson(payload);
        showStatus(t('popup.statusExported'));
      } catch (_err) {
        showStatus(t('popup.statusExportError'), true);
      }
    });
  }

  if (importBtn && importFileInput) {
    importBtn.addEventListener('click', () => {
      importFileInput.click();
    });
    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files && importFileInput.files[0];
      importFileInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await Schema.importBackupPayload(parsed);
        if (res && res.ok) {
          current = sanitizeSettings(res.settings);
          render();
          showStatus(t('popup.statusImported', {
            bookmarks: res.counts.bookmarks,
            positions: res.counts.positions,
            offsets: res.counts.offsets
          }));
        } else {
          showStatus((res && res.error) || t('popup.statusImportError'), true);
        }
      } catch (_err) {
        showStatus(t('popup.statusReadError'), true);
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      if (!resetBtn.classList.contains('is-confirming')) {
        resetBtn.classList.add('is-confirming');
        resetBtn.textContent = t('popup.resetConfirm');
        if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          resetConfirmTimer = null;
          resetBtn.classList.remove('is-confirming');
          resetBtn.textContent = t('popup.resetBtn');
        }, 3500);
        return;
      }
      if (resetConfirmTimer) {
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = null;
      }
      resetBtn.classList.remove('is-confirming');
      resetBtn.textContent = t('popup.resetBtn');
      const defaults = await Schema.resetToDefaults();
      current = sanitizeSettings(defaults);
      render();
      showStatus(t('popup.statusResetDone'));
    });
  }

  buildSliders();
  buildToggles();
  render();

  try {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (data) => {
      current = sanitizeSettings({ ...DEFAULT_SETTINGS, ...data });
      render();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      let changed = false;
      for (const [k, v] of Object.entries(changes)) {
        if (k in DEFAULT_SETTINGS) {
          current[k] = v.newValue;
          changed = true;
        }
      }
      if (changed) {
        current = sanitizeSettings(current);
        render();
      }
    });
  } catch (_err) {
    render();
  }
})();
