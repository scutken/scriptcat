// ==UserScript==
// @name         纷享iPaaS助手
// @namespace    https://docs.scriptcat.org/
// @version      1.0.3
// @description  纷享 iPaaS 工作台套件（非官方）：集成流 apiName 显示与复制、新标签页编辑、快捷刷新、批量删除、流程调试变量查看器，每项可独立开关
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          iPaaS
// @tag          工作流管理
// @tag          批量操作
// @match        https://*.fxiaoke.com/XV/UI/manage*
// @match        https://crm.ceshi112.com/XV/UI/manage*
// @match        https://*.sharecrm.com/XV/UI/manage*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  // === module: settings.js ===
  const __mod_settings = (() => {
    const STORAGE_KEY = 'fs_ipaas_settings_v1';
    const SCRIPT_VERSION = '1.0.3';

    const DEFAULT_SETTINGS = Object.freeze({
      showApiName: true,
      clickCopyApiName: true,
      newTabEdit: true,
      editTabTitle: true,
      refreshButton: true,
      batchDelete: true,
      varDebugEnabled: false,
      varDebugDisplayMode: 'badge',
      varDebugExpandLevel: 2,
      varDebugCopyMode: 'key-path-val-raw',
    });

    const VALID_DISPLAY_MODES = new Set(['badge', 'auto-popup']);
    const VALID_COPY_MODES = new Set(['key-path-val-raw', 'both-path']);

    function normalizeSettings(raw) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const levelRaw = Number(src.varDebugExpandLevel);
      const expandLevel = Number.isFinite(levelRaw)
        ? Math.min(6, Math.max(0, Math.round(levelRaw)))
        : DEFAULT_SETTINGS.varDebugExpandLevel;

      return {
        showApiName: typeof src.showApiName === 'boolean' ? src.showApiName : DEFAULT_SETTINGS.showApiName,
        clickCopyApiName: typeof src.clickCopyApiName === 'boolean' ? src.clickCopyApiName : DEFAULT_SETTINGS.clickCopyApiName,
        newTabEdit: typeof src.newTabEdit === 'boolean' ? src.newTabEdit : DEFAULT_SETTINGS.newTabEdit,
        editTabTitle: typeof src.editTabTitle === 'boolean' ? src.editTabTitle : DEFAULT_SETTINGS.editTabTitle,
        refreshButton: typeof src.refreshButton === 'boolean' ? src.refreshButton : DEFAULT_SETTINGS.refreshButton,
        batchDelete: typeof src.batchDelete === 'boolean' ? src.batchDelete : DEFAULT_SETTINGS.batchDelete,
        varDebugEnabled: typeof src.varDebugEnabled === 'boolean' ? src.varDebugEnabled : DEFAULT_SETTINGS.varDebugEnabled,
        varDebugDisplayMode: VALID_DISPLAY_MODES.has(src.varDebugDisplayMode)
          ? src.varDebugDisplayMode
          : DEFAULT_SETTINGS.varDebugDisplayMode,
        varDebugExpandLevel: expandLevel,
        varDebugCopyMode: VALID_COPY_MODES.has(src.varDebugCopyMode)
          ? src.varDebugCopyMode
          : DEFAULT_SETTINGS.varDebugCopyMode,
      };
    }

    function isDarkMode() {
      const root = document.documentElement;
      if (!root || typeof root.getAttribute !== 'function') return false;
      return (
        root.getAttribute('data-he-mode') === 'dark' ||
        root.getAttribute('data-fdt-theme') === 'dark'
      );
    }

    function observeThemeMode(callback) {
      const root = document.documentElement;
      if (!root || typeof MutationObserver === 'undefined') {
        return () => {};
      }
      let lastDark = isDarkMode();
      const observer = new MutationObserver(() => {
        const nextDark = isDarkMode();
        if (nextDark !== lastDark) {
          lastDark = nextDark;
          callback(nextDark);
        }
      });
      observer.observe(root, {
        attributes: true,
        attributeFilter: ['data-he-mode', 'data-fdt-theme'],
      });
      return () => observer.disconnect();
    }

    function copyToClipboard(text) {
      const str = String(text ?? '');
      try {
        if (typeof GM_setClipboard === 'function') {
          GM_setClipboard(str, 'text');
          return true;
        }
      } catch (_err) {
        // Fall back to navigator.clipboard below
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(str).catch(() => {});
          return true;
        }
      } catch (_err) {
        // Ignore clipboard rejection in restricted contexts
      }
      return false;
    }

    const TOAST_HOST_ID = 'fs-ipaas-toast-host';
    let toastTimer = null;
    let toastHideTimer = null;
    let toastStopTheme = null;

    function ensureToastRoot() {
      let host = document.getElementById(TOAST_HOST_ID);
      if (host && host.shadowRoot) {
        host.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');
        return host.shadowRoot;
      }
      if (!document.body) return null;

      host = document.createElement('div');
      host.id = TOAST_HOST_ID;
      host.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      const shadow = host.attachShadow({ mode: 'open' });

      const style = document.createElement('style');
      style.textContent = `
        :host {
          --fs-toast-bg: var(--he-ink, #235966);
          --fs-toast-fg: var(--he-on-primary, #ffffff);
          --fs-radius-sm: var(--he-radius-sm, 6px);
          --fs-shadow-md: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
          font-family: var(--he-font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
        }
        :host([data-theme="dark"]) {
          --fs-toast-bg: var(--he-surface-bg, #20272b);
          --fs-toast-fg: var(--he-text, #ede7dc);
          --fs-shadow-md: var(--he-shadow-md, 0 10px 28px rgba(0, 0, 0, 0.45));
        }
        .toast {
          position: fixed;
          top: 68px;
          left: 50%;
          transform: translateX(-50%) translateY(-6px);
          max-width: min(420px, calc(100vw - 32px));
          padding: 8px 16px;
          border-radius: var(--fs-radius-sm);
          background: var(--fs-toast-bg);
          color: var(--fs-toast-fg);
          border: 1px solid var(--he-border, rgba(255, 255, 255, 0.16));
          box-shadow: var(--fs-shadow-md);
          font-size: 12px;
          line-height: 1.4;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          opacity: 0;
          transition: opacity 0.18s ease, transform 0.18s ease;
          pointer-events: none;
        }
        .toast.show {
          opacity: 1;
          transform: translateX(-50%) translateY(0);
        }
      `;
      const el = document.createElement('div');
      el.className = 'toast';
      shadow.appendChild(style);
      shadow.appendChild(el);
      document.body.appendChild(host);

      if (toastStopTheme) toastStopTheme();
      toastStopTheme = observeThemeMode((dark) => {
        host.setAttribute('data-theme', dark ? 'dark' : 'light');
      });

      return shadow;
    }

    function showToast(message, duration = 1400) {
      const shadow = ensureToastRoot();
      if (!shadow) return;
      const el = shadow.querySelector('.toast');
      if (!el) return;

      el.textContent = String(message ?? '');
      el.classList.add('show');
      clearTimeout(toastTimer);
      clearTimeout(toastHideTimer);
      toastTimer = setTimeout(() => {
        el.classList.remove('show');
        toastHideTimer = setTimeout(() => {
          el.textContent = '';
        }, 200);
      }, duration);
    }

    const SETTINGS_HOST_ID = 'fs-ipaas-settings-host';

    const SETTINGS_CSS = `
      :host {
        --fs-panel-bg: var(--he-panel-bg, #ffffff);
        --fs-surface-bg: var(--he-surface-bg, #faf9f5);
        --fs-header-bg: var(--he-header-bg, #f3f1ea);
        --fs-text: var(--he-text, #231f1a);
        --fs-text-secondary: var(--he-text-secondary, #665f54);
        --fs-primary: var(--he-primary, #2e6f7d);
        --fs-on-primary: var(--he-on-primary, #ffffff);
        --fs-ink: var(--he-ink, #235966);
        --fs-border: var(--he-border, rgba(54, 45, 32, 0.16));
        --fs-radius-sm: var(--he-radius-sm, 6px);
        --fs-radius-md: var(--he-radius-md, 10px);
        --fs-shadow-md: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
        --fs-backdrop: rgba(24, 22, 18, 0.34);
        --fs-track-off: rgba(54, 45, 32, 0.22);
        --fs-hover: rgba(46, 111, 125, 0.08);
        --fs-danger: #c44a42;
        font-family: var(--he-font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
        color: var(--fs-text);
      }
      :host([data-theme="dark"]) {
        --fs-panel-bg: var(--he-panel-bg, #1c2225);
        --fs-surface-bg: var(--he-surface-bg, #20272b);
        --fs-header-bg: var(--he-header-bg, #171d20);
        --fs-text: var(--he-text, #ede7dc);
        --fs-text-secondary: var(--he-text-secondary, #a39b8f);
        --fs-primary: var(--he-primary, #76b7c4);
        --fs-on-primary: var(--he-on-primary, #1c1917);
        --fs-ink: var(--he-ink, #96d0dc);
        --fs-border: var(--he-border, rgba(237, 231, 220, 0.14));
        --fs-shadow-md: var(--he-shadow-md, 0 12px 32px rgba(0, 0, 0, 0.48));
        --fs-backdrop: rgba(0, 0, 0, 0.52);
        --fs-track-off: rgba(237, 231, 220, 0.24);
        --fs-hover: rgba(118, 183, 196, 0.14);
        --fs-danger: #f08a82;
      }
      *, *::before, *::after {
        box-sizing: border-box;
      }
      .backdrop {
        position: fixed;
        inset: 0;
        background: var(--fs-backdrop);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 2147483646;
      }
      .panel {
        width: min(468px, calc(100vw - 24px));
        max-height: calc(100vh - 32px);
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        border: 1px solid var(--fs-border);
        border-radius: var(--fs-radius-md);
        box-shadow: var(--fs-shadow-md);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        font-size: 13px;
        line-height: 1.45;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        background: var(--fs-header-bg);
        border-bottom: 1px solid var(--fs-border);
        flex-shrink: 0;
      }
      .title-wrap {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--fs-text);
      }
      .version {
        font-size: 11px;
        color: var(--fs-text-secondary);
        font-family: var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
      }
      .close-btn {
        border: 1px solid transparent;
        background: transparent;
        color: var(--fs-text-secondary);
        width: 28px;
        height: 28px;
        border-radius: var(--fs-radius-sm);
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .close-btn:hover {
        background: var(--fs-hover);
        color: var(--fs-ink);
      }
      .body {
        padding: 14px 16px;
        overflow-y: auto;
        overscroll-behavior: contain;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .section {
        background: var(--fs-surface-bg);
        border: 1px solid var(--fs-border);
        border-radius: var(--fs-radius-sm);
        padding: 10px 12px;
      }
      .section-title {
        margin: 0 0 8px;
        font-size: 12px;
        font-weight: 600;
        color: var(--fs-ink);
        letter-spacing: 0.02em;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 7px 0;
      }
      .row + .row {
        border-top: 1px dashed var(--fs-border);
      }
      .row.dimmed {
        opacity: 0.58;
      }
      .row-meta {
        min-width: 0;
        flex: 1;
      }
      .row-label {
        display: block;
        font-size: 13px;
        color: var(--fs-text);
        font-weight: 500;
      }
      .row-desc {
        display: block;
        font-size: 11px;
        color: var(--fs-text-secondary);
        margin-top: 1px;
      }
      .switch {
        position: relative;
        flex: 0 0 auto;
        width: 38px;
        height: 22px;
        display: inline-block;
        cursor: pointer;
      }
      .switch input {
        position: absolute;
        opacity: 0;
        width: 0;
        height: 0;
      }
      .slider {
        position: absolute;
        inset: 0;
        border-radius: 999px;
        background: var(--fs-track-off);
        transition: background-color 0.16s ease;
      }
      .slider::before {
        content: "";
        position: absolute;
        left: 3px;
        top: 3px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);
        transition: transform 0.16s ease;
      }
      .switch input:checked + .slider {
        background: var(--fs-primary);
      }
      .switch input:checked + .slider::before {
        transform: translateX(16px);
      }
      .switch input:focus-visible + .slider {
        outline: 2px solid var(--fs-primary);
        outline-offset: 2px;
      }
      .control-select {
        flex: 0 0 auto;
        height: 28px;
        padding: 0 8px;
        border-radius: var(--fs-radius-sm);
        border: 1px solid var(--fs-border);
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        font-size: 12px;
        font-family: inherit;
        cursor: pointer;
      }
      .control-select:focus-visible {
        outline: 2px solid var(--fs-primary);
        outline-offset: 1px;
      }
      .control-select:disabled,
      .range-wrap input[type="range"]:disabled {
        cursor: not-allowed;
      }
      .range-wrap {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
      }
      .range-wrap input[type="range"] {
        width: 112px;
        accent-color: var(--fs-primary);
        cursor: pointer;
      }
      .range-value {
        min-width: 18px;
        text-align: center;
        font-size: 12px;
        font-weight: 600;
        color: var(--fs-ink);
        font-family: var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 16px;
        background: var(--fs-header-bg);
        border-top: 1px solid var(--fs-border);
        flex-shrink: 0;
      }
      .hint {
        font-size: 11px;
        color: var(--fs-text-secondary);
      }
      .btn {
        height: 28px;
        padding: 0 12px;
        border-radius: var(--fs-radius-sm);
        border: 1px solid var(--fs-border);
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        font-size: 12px;
        font-family: inherit;
        cursor: pointer;
      }
      .btn:hover {
        background: var(--fs-hover);
        border-color: var(--fs-primary);
        color: var(--fs-ink);
      }
      .btn-reset:hover {
        color: var(--fs-danger);
        border-color: var(--fs-danger);
      }
    `;

    function createSettingsManager() {
      let current = loadInitialSettings();
      let lastSerialized = JSON.stringify(current);
      const listeners = new Set();
      let panelHost = null;
      let panelOpen = false;
      let stopTheme = null;

      function loadInitialSettings() {
        try {
          if (typeof GM_getValue === 'function') {
            const stored = GM_getValue(STORAGE_KEY, null);
            return normalizeSettings(stored);
          }
        } catch (_err) {
          // Fall back to defaults
        }
        return normalizeSettings(null);
      }

      function persistSettings(next) {
        try {
          if (typeof GM_setValue === 'function') {
            GM_setValue(STORAGE_KEY, next);
          }
        } catch (_err) {
          // Ignore storage failures in restricted contexts
        }
      }

      function applySettings(nextRaw, shouldPersist) {
        const prev = { ...current };
        const next = normalizeSettings(nextRaw);
        const nextSerialized = JSON.stringify(next);
        if (shouldPersist) persistSettings(next);
        if (nextSerialized === lastSerialized) return { ...current };

        current = next;
        lastSerialized = nextSerialized;
        if (panelOpen) syncPanelControls();
        listeners.forEach((fn) => {
          try {
            fn({ ...current }, prev);
          } catch (err) {
            console.warn('[纷享iPaaS助手] settings listener failed', err);
          }
        });
        return { ...current };
      }

      try {
        if (typeof GM_addValueChangeListener === 'function') {
          GM_addValueChangeListener(STORAGE_KEY, (_name, _oldVal, newVal, remote) => {
            if (!remote) return;
            applySettings(newVal, false);
          });
        }
      } catch (_err) {
        // Ignore when value change listener is unavailable
      }

      function getSettings() {
        return { ...current };
      }

      function updateSettings(patch) {
        return applySettings({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) }, true);
      }

      function resetSettings() {
        return applySettings({ ...DEFAULT_SETTINGS }, true);
      }

      function subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        listeners.add(fn);
        return () => listeners.delete(fn);
      }

      function createSwitchRow(key, label, desc) {
        const row = document.createElement('div');
        row.className = 'row';
        row.dataset.settingRow = key;

        const meta = document.createElement('div');
        meta.className = 'row-meta';
        const labelEl = document.createElement('span');
        labelEl.className = 'row-label';
        labelEl.textContent = label;
        const descEl = document.createElement('span');
        descEl.className = 'row-desc';
        descEl.textContent = desc;
        meta.appendChild(labelEl);
        meta.appendChild(descEl);

        const sw = document.createElement('label');
        sw.className = 'switch';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.dataset.settingKey = key;
        input.checked = Boolean(current[key]);
        input.addEventListener('change', () => {
          updateSettings({ [key]: input.checked });
        });
        const slider = document.createElement('span');
        slider.className = 'slider';
        sw.appendChild(input);
        sw.appendChild(slider);

        row.appendChild(meta);
        row.appendChild(sw);
        return row;
      }

      function createSelectRow(key, label, desc, options) {
        const row = document.createElement('div');
        row.className = 'row';
        row.dataset.settingRow = key;

        const meta = document.createElement('div');
        meta.className = 'row-meta';
        const labelEl = document.createElement('span');
        labelEl.className = 'row-label';
        labelEl.textContent = label;
        const descEl = document.createElement('span');
        descEl.className = 'row-desc';
        descEl.textContent = desc;
        meta.appendChild(labelEl);
        meta.appendChild(descEl);

        const select = document.createElement('select');
        select.className = 'control-select';
        select.dataset.settingKey = key;
        options.forEach((opt) => {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.label;
          select.appendChild(option);
        });
        select.value = String(current[key]);
        select.addEventListener('change', () => {
          updateSettings({ [key]: select.value });
        });

        row.appendChild(meta);
        row.appendChild(select);
        return row;
      }

      function createExpandLevelRow() {
        const row = document.createElement('div');
        row.className = 'row';
        row.dataset.settingRow = 'varDebugExpandLevel';

        const meta = document.createElement('div');
        meta.className = 'row-meta';
        const labelEl = document.createElement('span');
        labelEl.className = 'row-label';
        labelEl.textContent = '默认展开层级';
        const descEl = document.createElement('span');
        descEl.className = 'row-desc';
        descEl.textContent = 'JSON 变量树打开时的初始展开深度 (0–6)';
        meta.appendChild(labelEl);
        meta.appendChild(descEl);

        const wrap = document.createElement('div');
        wrap.className = 'range-wrap';
        const range = document.createElement('input');
        range.type = 'range';
        range.min = '0';
        range.max = '6';
        range.step = '1';
        range.dataset.settingKey = 'varDebugExpandLevel';
        range.value = String(current.varDebugExpandLevel);

        const valueLabel = document.createElement('span');
        valueLabel.className = 'range-value';
        valueLabel.dataset.role = 'expand-level-value';
        valueLabel.textContent = String(current.varDebugExpandLevel);

        range.addEventListener('input', () => {
          const nextLevel = Number(range.value);
          valueLabel.textContent = String(nextLevel);
          updateSettings({ varDebugExpandLevel: nextLevel });
        });

        wrap.appendChild(range);
        wrap.appendChild(valueLabel);
        row.appendChild(meta);
        row.appendChild(wrap);
        return row;
      }

      function syncPanelControls() {
        if (!panelHost || !panelHost.shadowRoot) return;
        const shadow = panelHost.shadowRoot;
        panelHost.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');

        shadow.querySelectorAll('[data-setting-key]').forEach((el) => {
          const key = el.dataset.settingKey;
          if (el.type === 'checkbox') {
            el.checked = Boolean(current[key]);
          } else {
            el.value = String(current[key]);
          }
        });

        const levelVal = shadow.querySelector('[data-role="expand-level-value"]');
        if (levelVal) levelVal.textContent = String(current.varDebugExpandLevel);

        const copyApiRow = shadow.querySelector('[data-setting-row="clickCopyApiName"]');
        if (copyApiRow) copyApiRow.classList.toggle('dimmed', !current.showApiName);

        ['varDebugDisplayMode', 'varDebugExpandLevel', 'varDebugCopyMode'].forEach((key) => {
          const r = shadow.querySelector(`[data-setting-row="${key}"]`);
          if (!r) return;
          const isSubDisabled = !current.varDebugEnabled;
          r.classList.toggle('dimmed', isSubDisabled);
          r.querySelectorAll('select, input, button').forEach((ctrl) => {
            ctrl.disabled = isSubDisabled;
          });
        });
      }

      function ensurePanelHost() {
        if (panelHost && panelHost.shadowRoot) return panelHost;
        if (!document.body) return null;

        const host = document.createElement('div');
        host.id = SETTINGS_HOST_ID;
        host.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');
        const shadow = host.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = SETTINGS_CSS;
        shadow.appendChild(style);

        const backdrop = document.createElement('div');
        backdrop.className = 'backdrop';
        backdrop.addEventListener('click', (event) => {
          if (event.target === backdrop) closePanel();
        });

        const panel = document.createElement('div');
        panel.className = 'panel';
        panel.tabIndex = -1;
        panel.style.outline = 'none';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', '纷享iPaaS助手设置');

        ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'wheel', 'keyup', 'keypress'].forEach((type) => {
          panel.addEventListener(type, (event) => event.stopPropagation());
        });
        panel.addEventListener('keydown', (event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            closePanel();
          }
        });

        const header = document.createElement('div');
        header.className = 'header';
        const titleWrap = document.createElement('div');
        titleWrap.className = 'title-wrap';
        const title = document.createElement('h2');
        title.className = 'title';
        title.textContent = '纷享iPaaS助手 · 设置';
        const version = document.createElement('span');
        version.className = 'version';
        version.textContent = `v${SCRIPT_VERSION}`;
        titleWrap.appendChild(title);
        titleWrap.appendChild(version);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'close-btn';
        closeBtn.title = '关闭 (Esc)';
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', closePanel);
        header.appendChild(titleWrap);
        header.appendChild(closeBtn);

        const body = document.createElement('div');
        body.className = 'body';

        const listSection = document.createElement('div');
        listSection.className = 'section';
        const listTitle = document.createElement('div');
        listTitle.className = 'section-title';
        listTitle.textContent = '集成流列表';
        listSection.appendChild(listTitle);
        listSection.appendChild(createSwitchRow('showApiName', '显示 apiName', '在集成流名称下方显示对应 apiName'));
        listSection.appendChild(createSwitchRow('clickCopyApiName', '点击复制 apiName', '点击 apiName 文本复制（与 ↗ 打开编辑互不干扰）'));
        listSection.appendChild(createSwitchRow('newTabEdit', '新标签页编辑 (↗)', '显示新标签页打开编辑按钮'));
        listSection.appendChild(createSwitchRow('editTabTitle', '编辑页标签标题', '进入编辑画布时改为「流-名称」，退出后恢复'));
        listSection.appendChild(createSwitchRow('refreshButton', '快捷刷新按钮 (⟳)', '在搜索框右侧添加刷新集成流列表按钮'));
        listSection.appendChild(createSwitchRow('batchDelete', '批量删除工具栏', '在悬浮工具条中显示「工具」批量选择与删除入口'));

        const debugSection = document.createElement('div');
        debugSection.className = 'section';
        const debugTitle = document.createElement('div');
        debugTitle.className = 'section-title';
        debugTitle.textContent = '流程调试变量查看器';
        debugSection.appendChild(debugTitle);
        debugSection.appendChild(createSwitchRow('varDebugEnabled', '启用变量调试器', '拦截 getDebugFlowInstance 并解析变量（默认关闭）'));
        debugSection.appendChild(createSelectRow(
          'varDebugDisplayMode',
          '捕获后展示方式',
          '默认仅显示右下角角标，不遮挡画布',
          [
            { value: 'badge', label: '角标提示' },
            { value: 'auto-popup', label: '自动弹出' },
          ]
        ));
        debugSection.appendChild(createExpandLevelRow());
        debugSection.appendChild(createSelectRow(
          'varDebugCopyMode',
          '点击复制模式',
          '控制点击节点键名与值时的复制内容',
          [
            { value: 'key-path-val-raw', label: '键复制路径 / 值复制原始值' },
            { value: 'both-path', label: '键和值均复制路径' },
          ]
        ));

        body.appendChild(listSection);
        body.appendChild(debugSection);

        const footer = document.createElement('div');
        footer.className = 'footer';
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.textContent = 'Alt+Shift+P 开关 · 即时生效并跨标签同步';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-reset';
        resetBtn.textContent = '恢复默认';
        resetBtn.addEventListener('click', () => {
          resetSettings();
          showToast('已恢复默认设置');
        });
        footer.appendChild(hint);
        footer.appendChild(resetBtn);

        panel.appendChild(header);
        panel.appendChild(body);
        panel.appendChild(footer);
        backdrop.appendChild(panel);
        shadow.appendChild(backdrop);

        panelHost = host;
        if (stopTheme) stopTheme();
        stopTheme = observeThemeMode((dark) => {
          if (panelHost) panelHost.setAttribute('data-theme', dark ? 'dark' : 'light');
        });

        syncPanelControls();
        return panelHost;
      }

      function openPanel() {
        const host = ensurePanelHost();
        if (!host) return;
        if (!host.isConnected && document.body) {
          document.body.appendChild(host);
        }
        panelOpen = true;
        syncPanelControls();
        const panel = host.shadowRoot?.querySelector('.panel');
        panel?.focus?.({ preventScroll: true });
      }

      function closePanel() {
        panelOpen = false;
        if (panelHost && panelHost.isConnected) {
          panelHost.remove();
        }
      }

      function togglePanel() {
        if (panelOpen) closePanel();
        else openPanel();
      }

      function isPanelOpen() {
        return panelOpen;
      }

      function destroy() {
        closePanel();
        if (stopTheme) {
          stopTheme();
          stopTheme = null;
        }
        listeners.clear();
      }

      return {
        getSettings,
        updateSettings,
        resetSettings,
        subscribe,
        openPanel,
        closePanel,
        togglePanel,
        isPanelOpen,
        destroy,
      };
    }

    return {
      STORAGE_KEY,
      SCRIPT_VERSION,
      DEFAULT_SETTINGS,
      normalizeSettings,
      isDarkMode,
      observeThemeMode,
      copyToClipboard,
      showToast,
      createSettingsManager,
    };
  })();

  // === module: workflow-list.js ===
  const __mod_workflow_list = (() => {
    const PAGE_HASH = '#admin/erp-ipaas/workflow';
    const API_BASE = '/FHH/EM1HERPIPAAS/cep';
    const POSITION_KEY = 'ipaas-plus-toolbar-position-v4';
    const OLD_POSITION_KEY = 'ipaas-plus-toolbar-position';
    const OLD_POSITION_KEY_V2 = 'ipaas-plus-toolbar-position-v2';
    const OLD_POSITION_KEY_V3 = 'ipaas-plus-toolbar-position-v3';
    const SELECTED_CLASS = 'ipaas-plus-row-selected';
    const CHECKBOX_CLASS = 'ipaas-plus-row-checkbox';
    const API_NAME_CLASS = 'ipaas-plus-api-name';
    const API_NAME_TEXT_CLASS = 'ipaas-plus-api-name-text';
    const NAME_WRAP_CLASS = 'ipaas-plus-name-wrap';
    const EDIT_LINK_CLASS = 'ipaas-plus-edit-link';
    const HEADER_BATCH_PAD_CLASS = 'ipaas-plus-header-batch-pad';
    const TOOLBAR_HIDDEN_CLASS = 'hidden-in-dialog';
    const REFRESH_BUTTON_ID = 'ipaas-plus-refresh-button';
    const TOOLBAR_ID = 'ipaas-plus-toolbar';
    const STYLE_ID = 'ipaas-plus-style';
    const OPEN_EDIT_QUERY_KEY = 'openEditApiName';
    const ORIGINAL_TITLE_KEY = 'ipaas-plus-original-title';
    const GENERIC_TITLES = new Set(['', '纷享销客']);
    const DEFAULT_WORKFLOW_TITLE = '集成流编排 - 纷享销客';

    const WORKFLOW_CSS = `
      .ipaas-plus-toolbar {
        --fs-panel-bg: var(--he-panel-bg, #ffffff);
        --fs-surface-bg: var(--he-surface-bg, #faf9f5);
        --fs-text: var(--he-text, #231f1a);
        --fs-text-secondary: var(--he-text-secondary, #665f54);
        --fs-primary: var(--he-primary, #2e6f7d);
        --fs-on-primary: var(--he-on-primary, #ffffff);
        --fs-ink: var(--he-ink, #235966);
        --fs-border: var(--he-border, rgba(54, 45, 32, 0.16));
        --fs-radius-sm: var(--he-radius-sm, 6px);
        --fs-shadow-md: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
        position: fixed;
        z-index: 9999;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        min-height: 28px;
        background: var(--fs-panel-bg);
        border: 1px solid var(--fs-border);
        border-radius: var(--fs-radius-sm);
        box-shadow: var(--fs-shadow-md);
        color: var(--fs-text);
        font: 12px/1.4 var(--he-font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
        user-select: none;
        cursor: grab;
      }
      :root[data-he-mode="dark"] .ipaas-plus-toolbar,
      :root[data-fdt-theme="dark"] .ipaas-plus-toolbar {
        --fs-panel-bg: var(--he-panel-bg, #1c2225);
        --fs-surface-bg: var(--he-surface-bg, #20272b);
        --fs-text: var(--he-text, #ede7dc);
        --fs-text-secondary: var(--he-text-secondary, #a39b8f);
        --fs-primary: var(--he-primary, #76b7c4);
        --fs-on-primary: var(--he-on-primary, #1c1917);
        --fs-ink: var(--he-ink, #96d0dc);
        --fs-border: var(--he-border, rgba(237, 231, 220, 0.14));
        --fs-shadow-md: var(--he-shadow-md, 0 10px 28px rgba(0, 0, 0, 0.45));
      }
      .ipaas-plus-toolbar.dragging {
        cursor: grabbing;
      }
      .ipaas-plus-toolbar.hidden-in-dialog {
        display: none !important;
      }
      .ipaas-plus-toolbar:not(.expanded) {
        padding: 4px 6px;
        opacity: 0.86;
      }
      .ipaas-plus-toolbar:not(.expanded):hover {
        opacity: 1;
      }
      .ipaas-plus-toolbar button {
        height: 24px;
        padding: 0 8px;
        border: 1px solid var(--fs-border);
        border-radius: 4px;
        background: var(--fs-surface-bg);
        color: var(--fs-text);
        font-size: 12px;
        line-height: 1;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .ipaas-plus-toolbar button:hover:not(:disabled) {
        border-color: var(--fs-primary);
        color: var(--fs-ink);
      }
      .ipaas-plus-toolbar button.entry,
      .ipaas-plus-toolbar button.settings-btn {
        border-color: transparent;
        background: transparent;
        color: var(--fs-text-secondary);
      }
      .ipaas-plus-toolbar button.settings-btn {
        width: 24px;
        padding: 0;
        font-size: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ipaas-plus-toolbar button.entry:hover:not(:disabled),
      .ipaas-plus-toolbar button.settings-btn:hover:not(:disabled) {
        border-color: var(--fs-border);
        background: var(--fs-surface-bg);
        color: var(--fs-primary);
      }
      .ipaas-plus-toolbar button.primary {
        border-color: #c84b44;
        background: #c84b44;
        color: #ffffff;
      }
      .ipaas-plus-toolbar button.primary:hover:not(:disabled) {
        border-color: #ad3d37;
        background: #ad3d37;
        color: #ffffff;
      }
      .ipaas-plus-toolbar button:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .ipaas-plus-summary {
        min-width: auto;
        padding: 0 4px;
        white-space: nowrap;
        color: var(--fs-text-secondary);
      }
      .workflow_table .el-table__header-wrapper th:first-child .cell.ipaas-plus-header-batch-pad {
        padding-left: var(--ipaas-plus-header-pad-left, 26px);
      }
      .ipaas-plus-row-checkbox {
        flex: 0 0 auto;
        width: 14px;
        height: 14px;
        margin: 0;
        cursor: pointer;
        accent-color: var(--he-primary, #2e6f7d);
      }
      .ipaas-plus-name-wrap {
        display: inline-flex;
        flex-direction: column;
        min-width: 0;
      }
      .ipaas-plus-api-name {
        margin-top: 3px;
        color: var(--he-text-secondary, #665f54);
        font-size: 11px;
        line-height: 1.35;
        font-family: var(--he-font-mono, Consolas, "SFMono-Regular", Menlo, Monaco, monospace);
        word-break: break-all;
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
      }
      :root[data-he-mode="dark"] .ipaas-plus-api-name,
      :root[data-fdt-theme="dark"] .ipaas-plus-api-name {
        color: var(--he-text-secondary, #a39b8f);
      }
      .ipaas-plus-api-name-text {
        border-radius: 3px;
        padding: 0 2px;
        margin-left: -2px;
        transition: background-color 0.15s ease, color 0.15s ease;
      }
      .ipaas-plus-api-name-text.copyable {
        cursor: pointer;
      }
      .ipaas-plus-api-name-text.copyable:hover {
        background: rgba(46, 111, 125, 0.12);
        color: var(--he-ink, #235966);
      }
      :root[data-he-mode="dark"] .ipaas-plus-api-name-text.copyable:hover,
      :root[data-fdt-theme="dark"] .ipaas-plus-api-name-text.copyable:hover {
        background: rgba(118, 183, 196, 0.18);
        color: var(--he-ink, #96d0dc);
      }
      .ipaas-plus-api-name-text.copied {
        background: rgba(46, 111, 125, 0.2);
        color: var(--he-primary, #2e6f7d);
      }
      :root[data-he-mode="dark"] .ipaas-plus-api-name-text.copied,
      :root[data-fdt-theme="dark"] .ipaas-plus-api-name-text.copied {
        background: rgba(118, 183, 196, 0.28);
        color: var(--he-primary, #76b7c4);
      }
      .ipaas-plus-api-name .ipaas-plus-edit-link {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border: 1px solid transparent;
        border-radius: 4px;
        background: transparent;
        color: var(--he-text-secondary, #665f54);
        font-size: 12px;
        font-weight: bold;
        line-height: 1;
        cursor: pointer;
        text-decoration: none;
        vertical-align: middle;
        opacity: 0;
        transition: opacity 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .ipaas-plus-api-name:hover .ipaas-plus-edit-link,
      tr.el-table__row:hover .ipaas-plus-edit-link,
      .ipaas-plus-edit-link:focus-visible {
        opacity: 1;
      }
      .ipaas-plus-edit-link:hover {
        background: var(--he-surface-bg, #faf9f5);
        border-color: var(--he-border, rgba(54, 45, 32, 0.16));
        color: var(--he-primary, #2e6f7d);
      }
      :root[data-he-mode="dark"] .ipaas-plus-edit-link,
      :root[data-fdt-theme="dark"] .ipaas-plus-edit-link {
        color: var(--he-text-secondary, #a39b8f);
      }
      :root[data-he-mode="dark"] .ipaas-plus-edit-link:hover,
      :root[data-fdt-theme="dark"] .ipaas-plus-edit-link:hover {
        background: var(--he-surface-bg, #20272b);
        border-color: var(--he-border, rgba(237, 231, 220, 0.14));
        color: var(--he-primary, #76b7c4);
      }
      .ipaas-plus-row-selected > td {
        background: rgba(200, 75, 68, 0.09) !important;
      }
      :root[data-he-mode="dark"] .ipaas-plus-row-selected > td,
      :root[data-fdt-theme="dark"] .ipaas-plus-row-selected > td {
        background: rgba(240, 138, 130, 0.16) !important;
      }
      #ipaas-plus-refresh-button {
        flex: 0 0 auto;
        margin: 0 0 0 6px;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
        border-radius: var(--he-radius-sm, 6px);
        background: var(--he-panel-bg, #ffffff);
        color: var(--he-text-secondary, #665f54);
        cursor: pointer;
        font-size: 16px;
        line-height: 26px;
        vertical-align: middle;
        transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      #ipaas-plus-refresh-button:hover {
        color: var(--he-primary, #2e6f7d);
        border-color: var(--he-primary, #2e6f7d);
        background: var(--he-surface-bg, #faf9f5);
      }
      :root[data-he-mode="dark"] #ipaas-plus-refresh-button,
      :root[data-fdt-theme="dark"] #ipaas-plus-refresh-button {
        border-color: var(--he-border, rgba(237, 231, 220, 0.14));
        background: var(--he-panel-bg, #1c2225);
        color: var(--he-text-secondary, #a39b8f);
      }
      :root[data-he-mode="dark"] #ipaas-plus-refresh-button:hover,
      :root[data-fdt-theme="dark"] #ipaas-plus-refresh-button:hover {
        color: var(--he-primary, #76b7c4);
        border-color: var(--he-primary, #76b7c4);
        background: var(--he-surface-bg, #20272b);
      }
      #ipaas-plus-refresh-button.loading {
        opacity: 0.65;
        cursor: wait;
      }
    `;

    function createWorkflowList({
      getSettings,
      subscribeSettings,
      openSettings,
      copyToClipboard,
      showToast,
    }) {
      const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

      const state = {
        enabled: false,
        deleting: false,
        stopped: false,
        selectedApiNames: new Set(),
        message: '',
        customToolbarPosition: false,
        appliedEditTitle: false,
        observer: null,
        renderTimer: null,
        rowItemMap: new Map(),
        styleInjected: false,
        unsubscribeSettings: null,
        dragCleanup: null,
        resizeHandler: null,
        hashHandler: null,
        mounted: false,
      };

      function isWorkflowPage() {
        return location.href.includes('/XV/UI/manage') && location.hash.startsWith(PAGE_HASH);
      }

      function getRows() {
        const root = document.querySelector('.workflow_table') || document;
        return Array.from(root.querySelectorAll('tr.el-table__row'));
      }

      function getWorkflowTableVm() {
        const root = document.querySelector('.workflow_table');
        if (!root) return null;

        const stack = [root];
        while (stack.length > 0) {
          const element = stack.shift();
          if (element && element.__vue__ && element.__vue__.streamList) {
            return element.__vue__;
          }
          if (element && element.children) {
            stack.push(...element.children);
          }
        }
        return null;
      }

      function getWorkflowPageVm() {
        let vm = getWorkflowTableVm();
        while (vm) {
          if (typeof vm.queryIntegrationStreamList === 'function') return vm;
          vm = vm.$parent;
        }

        const root = document.querySelector('.workflow__page');
        if (!root) return null;

        const stack = [root];
        while (stack.length > 0) {
          const element = stack.shift();
          let current = element && element.__vue__;
          while (current) {
            if (typeof current.queryIntegrationStreamList === 'function') return current;
            current = current.$parent;
          }
          if (element && element.children) {
            stack.push(...element.children);
          }
        }
        return null;
      }

      function getWorkflowList() {
        const tableVm = getWorkflowTableVm();
        return (tableVm && tableVm.streamList) || [];
      }

      function getRowName(row) {
        return row.querySelector('.el-link--inner')?.textContent?.trim() || '';
      }

      function getRowStatus(row) {
        return row.querySelector('.status_tag')?.textContent?.trim() || '';
      }

      // 重建 行 DOM -> 列表数据 的映射，区分同名集成流
      function rebuildRowItemMap() {
        const rows = getRows();
        const list = getWorkflowList();
        const map = new Map();
        const used = new Set();

        rows.forEach((row, index) => {
          const item = list[index];
          if (item && !used.has(item) && getRowName(row) === (item.name || '')) {
            map.set(row, item);
            used.add(item);
          }
        });

        rows.forEach((row) => {
          if (map.has(row)) return;
          const name = getRowName(row);
          const status = getRowStatus(row);
          const item = list.find((it) => !used.has(it) && it.name === name && it.statusName === status);
          if (item) {
            map.set(row, item);
            used.add(item);
          }
        });

        state.rowItemMap = map;
      }

      function getRowData(row) {
        if (state.rowItemMap.has(row)) return state.rowItemMap.get(row);

        const rows = getRows();
        const list = getWorkflowList();
        const index = rows.indexOf(row);
        const current = list[index];
        if (current && getRowName(row) === (current.name || '')) return current;

        const name = getRowName(row);
        return list.find((item) => item.name === name && item.statusName === getRowStatus(row)) || null;
      }

      function getSelectableRows() {
        return getRows().filter((row) => getRowData(row)?.apiName);
      }

      function getSelectedItems() {
        const items = [];
        const seen = new Set();
        getSelectableRows().forEach((row) => {
          const item = getRowData(row);
          if (!item?.apiName || !state.selectedApiNames.has(item.apiName) || seen.has(item.apiName)) return;
          seen.add(item.apiName);
          items.push(item);
        });
        return items;
      }

      function getFsToken() {
        try {
          const resource = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .find((url) => url.includes('_fs_token='));
          if (resource) return new URL(resource).searchParams.get('_fs_token') || '';
        } catch (_err) {
          // Ignore performance API restrictions
        }
        return pageWin.FS?.config?._fs_token || pageWin.FS?._fs_token || pageWin.CRM?.token || '';
      }

      function buildApiUrl(path) {
        const url = new URL(`${API_BASE}${path}`, location.origin);
        const token = getFsToken();
        if (token) url.searchParams.set('_fs_token', token);
        url.searchParams.set('traceId', `IPAAS-PLUS-${Date.now()}-${Math.floor(Math.random() * 100000)}`);
        return url.toString();
      }

      async function requestCep(path, data) {
        const fetchFn = typeof pageWin.fetch === 'function' ? pageWin.fetch.bind(pageWin) : fetch;
        const response = await fetchFn(buildApiUrl(path), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json;charset=UTF-8',
            Accept: 'application/json, text/plain, */*',
          },
          body: JSON.stringify(data || {}),
        });

        const text = await response.text();
        const payload = text ? JSON.parse(text) : {};
        if (!response.ok) throw new Error(payload.message || `HTTP ${response.status}`);
        return payload.Value || payload.value || payload;
      }

      async function deleteWorkflow(item) {
        if (!item?.apiName) throw new Error(`apiName not found: ${item?.name || 'unknown workflow'}`);

        const result = await requestCep('/flowSource/delete', { apiName: item.apiName });
        if (result.code !== 's106240000') {
          throw new Error(result.message || `Unexpected response code: ${result.code}`);
        }
        return result;
      }

      function refreshWorkflowList() {
        const vm = getWorkflowPageVm();
        if (vm) {
          vm.queryIntegrationStreamList(vm.searchQuery || {});
          return true;
        }

        const searchButton = Array.from(
          document.querySelectorAll('.workflow_table_search__content button')
        ).find((button) => button.textContent.trim() === '搜索');
        searchButton?.click();
        return Boolean(searchButton);
      }

      function ensureStyle() {
        if (state.styleInjected || document.getElementById(STYLE_ID)) return;
        if (typeof GM_addStyle === 'function') {
          const styleEl = GM_addStyle(WORKFLOW_CSS);
          if (styleEl && !styleEl.id) styleEl.id = STYLE_ID;
          state.styleInjected = true;
        }
      }

      function scheduleRender() {
        clearTimeout(state.renderTimer);
        state.renderTimer = setTimeout(render, 120);
      }

      function clampToolbarToViewport(toolbar, left, top) {
        const width = toolbar.offsetWidth || 100;
        const height = toolbar.offsetHeight || 32;
        const maxLeft = Math.max(8, window.innerWidth - width - 8);
        const maxTop = Math.max(8, window.innerHeight - height - 8);
        return {
          left: Math.min(maxLeft, Math.max(8, left)),
          top: Math.min(maxTop, Math.max(8, top)),
        };
      }

      function restoreToolbarPosition(toolbar) {
        try {
          localStorage.removeItem(OLD_POSITION_KEY);
          localStorage.removeItem(OLD_POSITION_KEY_V2);
          localStorage.removeItem(OLD_POSITION_KEY_V3);
          const position = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
          if (!position || typeof position.left !== 'number' || typeof position.top !== 'number') {
            return false;
          }
          const clamped = clampToolbarToViewport(toolbar, position.left, position.top);
          toolbar.style.left = `${clamped.left}px`;
          toolbar.style.top = `${clamped.top}px`;
          toolbar.style.right = 'auto';
          state.customToolbarPosition = true;
          return true;
        } catch (error) {
          console.warn('[纷享iPaaS助手] Failed to restore toolbar position', error);
          return false;
        }
      }

      function setDefaultToolbarPosition(toolbar) {
        const anchor =
          document.querySelector('.workflow__header_content') ||
          document.querySelector('.workflow__page .page_head') ||
          document.querySelector('.workflow__content') ||
          document.querySelector('.app-wrapper');
        const rect = anchor?.getBoundingClientRect();
        const fallbackLeft = window.innerWidth - (toolbar.offsetWidth || 100) - 24;
        const fallbackTop = 92;
        const left = rect ? rect.right + 10 : fallbackLeft;
        const top = rect ? rect.top - Math.max(0, ((toolbar.offsetHeight || 32) - rect.height) / 2) : fallbackTop;
        const clamped = clampToolbarToViewport(toolbar, left, top);

        toolbar.style.left = `${clamped.left}px`;
        toolbar.style.top = `${clamped.top}px`;
        toolbar.style.right = 'auto';
      }

      function enableToolbarDrag(toolbar) {
        let startX = 0;
        let startY = 0;
        let originLeft = 0;
        let originTop = 0;
        let dragging = false;

        const onMouseDown = (event) => {
          if (event.target.closest('button, input')) return;
          dragging = true;
          startX = event.clientX;
          startY = event.clientY;
          const rect = toolbar.getBoundingClientRect();
          originLeft = rect.left;
          originTop = rect.top;
          toolbar.classList.add('dragging');
          event.preventDefault();
        };

        const onMouseMove = (event) => {
          if (!dragging) return;
          const clamped = clampToolbarToViewport(
            toolbar,
            originLeft + event.clientX - startX,
            originTop + event.clientY - startY
          );
          toolbar.style.left = `${clamped.left}px`;
          toolbar.style.top = `${clamped.top}px`;
          toolbar.style.right = 'auto';
        };

        const onMouseUp = () => {
          if (!dragging) return;
          dragging = false;
          toolbar.classList.remove('dragging');
          const rect = toolbar.getBoundingClientRect();
          state.customToolbarPosition = true;
          try {
            localStorage.setItem(POSITION_KEY, JSON.stringify({ left: rect.left, top: rect.top }));
          } catch (_err) {
            // Ignore storage write errors
          }
        };

        toolbar.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        state.dragCleanup = () => {
          toolbar.removeEventListener('mousedown', onMouseDown);
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };
      }

      function ensureToolbar() {
        let toolbar = document.getElementById(TOOLBAR_ID);
        if (toolbar) return toolbar;

        toolbar = document.createElement('div');
        toolbar.id = TOOLBAR_ID;
        toolbar.className = 'ipaas-plus-toolbar';
        toolbar.innerHTML = `
          <button type="button" class="entry" data-action="toggle">工具</button>
          <span class="ipaas-plus-summary"></span>
          <button type="button" data-action="select-all">全选</button>
          <button type="button" data-action="clear">清空</button>
          <button type="button" class="primary" data-action="delete">删除选中</button>
          <button type="button" data-action="stop" style="display: none;">停止</button>
          <button type="button" class="settings-btn" data-action="settings" title="纷享iPaaS助手设置 (Alt+Shift+P)" aria-label="打开设置">⚙</button>
        `;

        toolbar.addEventListener('click', (event) => {
          const btn = event.target?.closest?.('[data-action]');
          const action = btn?.dataset?.action;
          if (!action) return;

          if (action === 'settings') {
            openSettings();
            return;
          }

          if (action === 'toggle') {
            if (!getSettings().batchDelete) return;
            state.enabled = !state.enabled;
            if (!state.enabled) {
              state.selectedApiNames.clear();
              state.message = '';
            }
            render();
            return;
          }

          if (action === 'select-all') {
            getSelectableRows().forEach((row) => {
              const data = getRowData(row);
              if (data?.apiName) state.selectedApiNames.add(data.apiName);
            });
            render();
            return;
          }

          if (action === 'clear') {
            state.selectedApiNames.clear();
            render();
            return;
          }

          if (action === 'delete') {
            startBatchDelete();
            return;
          }

          if (action === 'stop') {
            state.stopped = true;
            updateSummary('当前项完成后停止...');
          }
        });

        document.body.appendChild(toolbar);
        if (!restoreToolbarPosition(toolbar)) {
          setDefaultToolbarPosition(toolbar);
          window.requestAnimationFrame(() => setDefaultToolbarPosition(toolbar));
        }
        enableToolbarDrag(toolbar);
        return toolbar;
      }

      function removeToolbar() {
        const toolbar = document.getElementById(TOOLBAR_ID);
        if (state.dragCleanup) {
          state.dragCleanup();
          state.dragCleanup = null;
        }
        toolbar?.remove();
      }

      function updateSummary(text) {
        const summary = document.querySelector(`#${TOOLBAR_ID} .ipaas-plus-summary`);
        if (summary) summary.textContent = text;
      }

      function removeRefreshButton() {
        const btn = document.getElementById(REFRESH_BUTTON_ID);
        if (!btn) return;
        const searchCol = btn.parentElement;
        const searchItem = btn.previousElementSibling;
        btn.remove();

        if (searchCol && searchCol.dataset.fsIpaasStyled === '1') {
          searchCol.style.display = searchCol.dataset.fsOrigDisplay || '';
          searchCol.style.alignItems = searchCol.dataset.fsOrigAlign || '';
          delete searchCol.dataset.fsIpaasStyled;
          delete searchCol.dataset.fsOrigDisplay;
          delete searchCol.dataset.fsOrigAlign;
        }
        if (searchItem && searchItem.dataset.fsIpaasStyled === '1') {
          searchItem.style.flex = searchItem.dataset.fsOrigFlex || '';
          searchItem.style.minWidth = searchItem.dataset.fsOrigMinWidth || '';
          delete searchItem.dataset.fsIpaasStyled;
          delete searchItem.dataset.fsOrigFlex;
          delete searchItem.dataset.fsOrigMinWidth;
        }
      }

      function ensureRefreshButton() {
        if (!getSettings().refreshButton) {
          removeRefreshButton();
          return;
        }

        const searchInput = Array.from(
          document.querySelectorAll('.workflow_table_search__content input')
        ).find((input) => input.placeholder === '搜索集成流名称');
        const searchItem = searchInput?.closest('.search_item');
        const searchCol = searchItem?.parentElement;
        if (!searchItem || !searchCol) return;

        let refreshButton = document.getElementById(REFRESH_BUTTON_ID);
        if (!refreshButton) {
          refreshButton = document.createElement('button');
          refreshButton.id = REFRESH_BUTTON_ID;
          refreshButton.type = 'button';
          refreshButton.title = '刷新列表';
          refreshButton.textContent = '⟳';
          refreshButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();

            refreshButton.classList.add('loading');
            refreshButton.disabled = true;
            const refreshed = refreshWorkflowList();
            if (!refreshed) console.warn('[纷享iPaaS助手] Refresh entry not found');
            window.setTimeout(() => {
              refreshButton.classList.remove('loading');
              refreshButton.disabled = false;
            }, 800);
          });
        }

        if (searchCol.dataset.fsIpaasStyled !== '1') {
          searchCol.dataset.fsIpaasStyled = '1';
          searchCol.dataset.fsOrigDisplay = searchCol.style.display || '';
          searchCol.dataset.fsOrigAlign = searchCol.style.alignItems || '';
        }
        if (searchItem.dataset.fsIpaasStyled !== '1') {
          searchItem.dataset.fsIpaasStyled = '1';
          searchItem.dataset.fsOrigFlex = searchItem.style.flex || '';
          searchItem.dataset.fsOrigMinWidth = searchItem.style.minWidth || '';
        }

        searchCol.style.display = 'flex';
        searchCol.style.alignItems = 'center';
        searchItem.style.flex = '1 1 auto';
        searchItem.style.minWidth = '0';

        if (refreshButton.parentElement !== searchCol || refreshButton.previousElementSibling !== searchItem) {
          searchItem.insertAdjacentElement('afterend', refreshButton);
        }
      }

      function ensureNameLayout(firstCell) {
        let wrap = firstCell.querySelector(`.${NAME_WRAP_CLASS}`);
        if (wrap) return wrap;

        const checkbox = firstCell.querySelector(`.${CHECKBOX_CLASS}`);
        const nameBox = firstCell.querySelector('.integration_streamname__box');
        if (!nameBox) return null;

        wrap = document.createElement('span');
        wrap.className = NAME_WRAP_CLASS;
        nameBox.parentNode.insertBefore(wrap, nameBox);
        wrap.appendChild(nameBox);

        if (firstCell.dataset.fsIpaasCellStyled !== '1') {
          firstCell.dataset.fsIpaasCellStyled = '1';
          firstCell.dataset.fsOrigDisplay = firstCell.style.display || '';
          firstCell.dataset.fsOrigAlign = firstCell.style.alignItems || '';
          firstCell.dataset.fsOrigGap = firstCell.style.columnGap || '';
          firstCell.dataset.fsOrigMinHeight = firstCell.style.minHeight || '';
        }
        firstCell.style.display = 'flex';
        firstCell.style.alignItems = 'center';
        firstCell.style.columnGap = '12px';
        firstCell.style.minHeight = '42px';
        if (checkbox && checkbox.nextSibling !== wrap) {
          firstCell.insertBefore(checkbox, wrap);
        }
        return wrap;
      }

      function cleanupNameLayoutIfIdle(firstCell) {
        const hasCheckbox = Boolean(firstCell.querySelector(`.${CHECKBOX_CLASS}`));
        const hasApiRow = Boolean(firstCell.querySelector(`.${API_NAME_CLASS}`));
        if (hasCheckbox || hasApiRow) return;

        const wrap = firstCell.querySelector(`.${NAME_WRAP_CLASS}`);
        const nameBox = wrap?.querySelector('.integration_streamname__box');
        if (wrap && nameBox && wrap.parentNode) {
          wrap.parentNode.insertBefore(nameBox, wrap);
          wrap.remove();
        }
        if (firstCell.dataset.fsIpaasCellStyled === '1') {
          firstCell.style.display = firstCell.dataset.fsOrigDisplay || '';
          firstCell.style.alignItems = firstCell.dataset.fsOrigAlign || '';
          firstCell.style.columnGap = firstCell.dataset.fsOrigGap || '';
          firstCell.style.minHeight = firstCell.dataset.fsOrigMinHeight || '';
          delete firstCell.dataset.fsIpaasCellStyled;
          delete firstCell.dataset.fsOrigDisplay;
          delete firstCell.dataset.fsOrigAlign;
          delete firstCell.dataset.fsOrigGap;
          delete firstCell.dataset.fsOrigMinHeight;
        }
      }

      function syncRowCheckbox(row, settings) {
        const firstCell = row.querySelector('td:first-child .cell');
        if (!firstCell) return;

        const data = getRowData(row);
        const apiName = data?.apiName;
        let checkbox = firstCell.querySelector(`.${CHECKBOX_CLASS}`);

        if (!settings.batchDelete || !state.enabled || !apiName) {
          checkbox?.remove();
          row.classList.remove(SELECTED_CLASS);
          return;
        }

        if (!checkbox) {
          checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.className = CHECKBOX_CLASS;
          checkbox.title = '选择后批量删除';
          checkbox.addEventListener('click', (event) => event.stopPropagation());
          checkbox.addEventListener('change', () => {
            const current = getRowData(row);
            if (!current?.apiName) return;
            if (checkbox.checked) state.selectedApiNames.add(current.apiName);
            else state.selectedApiNames.delete(current.apiName);
            render();
          });
          firstCell.insertBefore(checkbox, firstCell.firstChild);
        }

        checkbox.disabled = !apiName;
        checkbox.checked = Boolean(apiName && state.selectedApiNames.has(apiName));
        row.classList.toggle(SELECTED_CLASS, checkbox.checked);
      }

      function syncRowApiName(row, settings) {
        const firstCell = row.querySelector('td:first-child .cell');
        if (!firstCell) return;

        const data = getRowData(row);
        const apiName = data?.apiName;
        const wantText = Boolean(settings.showApiName);
        const wantLink = Boolean(settings.newTabEdit);

        if (!apiName || (!wantText && !wantLink)) {
          firstCell.querySelector(`.${API_NAME_CLASS}`)?.remove();
          return;
        }

        const wrap = ensureNameLayout(firstCell);
        if (!wrap) return;

        let apiNameNode = firstCell.querySelector(`.${API_NAME_CLASS}`);
        if (!apiNameNode) {
          apiNameNode = document.createElement('div');
          apiNameNode.className = API_NAME_CLASS;
          wrap.appendChild(apiNameNode);
        }

        let textSpan = apiNameNode.querySelector(`.${API_NAME_TEXT_CLASS}`);
        if (wantText) {
          if (!textSpan) {
            textSpan = document.createElement('span');
            textSpan.className = API_NAME_TEXT_CLASS;
            textSpan.addEventListener('click', (event) => {
              if (!getSettings().clickCopyApiName) return;
              event.preventDefault();
              event.stopPropagation();
              const current = getRowData(row);
              if (!current?.apiName) return;
              copyToClipboard(current.apiName);
              textSpan.classList.add('copied');
              clearTimeout(textSpan.__copyTimer);
              textSpan.__copyTimer = setTimeout(() => {
                textSpan.classList.remove('copied');
              }, 700);
              showToast(`已复制 apiName: ${current.apiName}`);
            });
            apiNameNode.insertBefore(textSpan, apiNameNode.firstChild);
          }
          if (textSpan.textContent !== apiName) {
            textSpan.textContent = apiName;
          }
          const canCopy = Boolean(settings.clickCopyApiName);
          textSpan.classList.toggle('copyable', canCopy);
          textSpan.title = canCopy ? '点击复制 apiName' : '';
        } else if (textSpan) {
          textSpan.remove();
        }

        let editLink = apiNameNode.querySelector(`.${EDIT_LINK_CLASS}`);
        if (wantLink) {
          if (!editLink) {
            editLink = document.createElement('a');
            editLink.className = EDIT_LINK_CLASS;
            editLink.title = '在新标签页中打开编辑';
            editLink.textContent = '↗';
            editLink.target = '_blank';
            editLink.rel = 'noopener';
            editLink.addEventListener('auxclick', (event) => {
              event.stopPropagation();
            });
            editLink.addEventListener('click', (event) => {
              // 保留 Ctrl/Meta/Shift 或非左键点击的原生链接行为，仅阻止行点击冒泡
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
                event.stopPropagation();
                return;
              }
              event.preventDefault();
              event.stopPropagation();
              const current = getRowData(row);
              if (!current?.apiName) return;
              window.open(buildEditUrl(current.apiName), '_blank');
            });
            apiNameNode.appendChild(editLink);
          }
          const editUrl = buildEditUrl(apiName);
          if (editLink.getAttribute('href') !== editUrl) {
            editLink.setAttribute('href', editUrl);
          }
        } else if (editLink) {
          editLink.remove();
        }
      }

      function buildEditUrl(apiName) {
        const url = new URL(location.href);
        url.searchParams.set(OPEN_EDIT_QUERY_KEY, apiName);
        return url.toString();
      }

      function isElementVisible(el) {
        if (!el) return false;
        if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) {
          return false;
        }
        const wrapper = typeof el.closest === 'function' ? el.closest('.el-dialog__wrapper') : null;
        if (wrapper && wrapper.style && (wrapper.style.display === 'none' || wrapper.style.visibility === 'hidden')) {
          return false;
        }
        if (typeof window.getComputedStyle === 'function') {
          try {
            const cs = window.getComputedStyle(el);
            if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
            if (wrapper) {
              const wcs = window.getComputedStyle(wrapper);
              if (wcs && (wcs.display === 'none' || wcs.visibility === 'hidden')) return false;
            }
          } catch (_err) {
            // Ignore non-Element nodes in lightweight environments
          }
        }
        if (typeof el.getBoundingClientRect === 'function') {
          const rect = el.getBoundingClientRect();
          if (rect && rect.width === 0 && rect.height === 0) return false;
        }
        return true;
      }

      function getVisibleEditDialog() {
        const dialogs = Array.from(document.querySelectorAll('.el-dialog.is-fullscreen'));
        return dialogs.find((dialog) => isElementVisible(dialog)) || null;
      }

      function syncToolbarVisibility(toolbar = document.getElementById(TOOLBAR_ID)) {
        if (!toolbar) return false;
        const dialogOpen = Boolean(getVisibleEditDialog());
        toolbar.classList.toggle(TOOLBAR_HIDDEN_CLASS, dialogOpen);
        return dialogOpen;
      }

      function syncHeaderBatchPadding(active) {
        const headerCells = document.querySelectorAll('.workflow_table .el-table__header-wrapper th:first-child .cell');
        headerCells.forEach((cell) => {
          if (!active) {
            cell.classList.remove(HEADER_BATCH_PAD_CLASS);
            cell.style?.removeProperty?.('--ipaas-plus-header-pad-left');
            if (cell.dataset) delete cell.dataset.fsOrigPadLeft;
            return;
          }

          if (!cell.classList.contains(HEADER_BATCH_PAD_CLASS)) {
            let basePad = 0;
            if (typeof window.getComputedStyle === 'function') {
              try {
                const parsed = parseFloat(window.getComputedStyle(cell).paddingLeft);
                if (Number.isFinite(parsed)) basePad = parsed;
              } catch (_err) {
                basePad = 0;
              }
            }
            if (cell.dataset) cell.dataset.fsOrigPadLeft = String(basePad);
            // checkbox 14px + columnGap 12px = 26px
            cell.style?.setProperty?.('--ipaas-plus-header-pad-left', `${basePad + 26}px`);
            cell.classList.add(HEADER_BATCH_PAD_CLASS);
          }
        });
      }

      function getEditDialogTitle() {
        const dialog = getVisibleEditDialog();
        if (!dialog) return '';

        const designerTitleEl = dialog.querySelector('.stream_designer__title');
        const designerTitle = designerTitleEl?.textContent?.trim() || '';
        if (designerTitle) return designerTitle;

        const header = dialog.querySelector('.el-dialog__header');
        if (!header) return '';
        if (header.style && header.style.display === 'none') return '';
        if (typeof window.getComputedStyle === 'function') {
          try {
            if (window.getComputedStyle(header).display === 'none') return '';
          } catch (_err) {
            // Ignore non-Element nodes in lightweight environments
          }
        }

        const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT, null);
        const texts = [];
        let node;
        while ((node = walker.nextNode())) {
          const text = node.textContent.trim();
          if (!text) continue;
          if (['草稿', '保存', '发布', '退出'].includes(text)) continue;
          texts.push(text);
        }
        return texts[0] || '';
      }

      function isGenericTitle(title) {
        return GENERIC_TITLES.has(String(title || '').trim());
      }

      function saveOriginalTitleIfMeaningful(title) {
        const trimmed = String(title || '').trim();
        if (isGenericTitle(trimmed) || trimmed.startsWith('流-')) return;
        try {
          sessionStorage.setItem(ORIGINAL_TITLE_KEY, trimmed);
        } catch (_err) {
          // Ignore sessionStorage errors
        }
      }

      function getRestoreTitle() {
        let stored = '';
        try {
          stored = sessionStorage.getItem(ORIGINAL_TITLE_KEY) || '';
        } catch (_err) {
          // Ignore sessionStorage errors
        }
        const trimmed = stored.trim();
        if (!isGenericTitle(trimmed) && !trimmed.startsWith('流-')) {
          return trimmed;
        }
        if (location.hash.startsWith(PAGE_HASH)) {
          return DEFAULT_WORKFLOW_TITLE;
        }
        return trimmed;
      }

      function restoreOriginalTitle() {
        const original = getRestoreTitle();
        if (original && document.title !== original) {
          document.title = original;
        }
        state.appliedEditTitle = false;
      }

      function updateTabTitleForEdit() {
        if (!isWorkflowPage()) return;
        if (!getSettings().editTabTitle) {
          if (state.appliedEditTitle || document.title.startsWith('流-')) {
            restoreOriginalTitle();
          }
          return;
        }

        const title = getEditDialogTitle();
        if (!title) {
          saveOriginalTitleIfMeaningful(document.title);
          if (state.appliedEditTitle || document.title.startsWith('流-')) {
            restoreOriginalTitle();
          }
          return;
        }

        saveOriginalTitleIfMeaningful(document.title);

        const newTitle = `流-${title}`;
        if (document.title !== newTitle) {
          document.title = newTitle;
        }
        state.appliedEditTitle = true;
      }

      function openEditByQueryParam() {
        if (!isWorkflowPage()) return false;
        const url = new URL(location.href);
        const apiName = url.searchParams.get(OPEN_EDIT_QUERY_KEY);
        if (!apiName) return false;

        url.searchParams.delete(OPEN_EDIT_QUERY_KEY);
        history.replaceState(null, '', url.toString());

        const tryOpen = () => {
          rebuildRowItemMap();
          const rows = getRows();
          const targetRow = rows.find((row) => getRowData(row)?.apiName === apiName);
          if (!targetRow) return false;

          const editButton = Array.from(targetRow.querySelectorAll('button')).find(
            (button) => button.textContent.trim() === '编辑'
          );
          if (!editButton) return false;

          editButton.click();
          return true;
        };

        let attempts = 0;
        const timer = setInterval(() => {
          attempts += 1;
          if (tryOpen() || attempts >= 60) {
            clearInterval(timer);
            if (attempts >= 60) console.warn('[纷享iPaaS助手] Failed to auto-open edit for', apiName);
          }
        }, 500);

        return true;
      }

      function render() {
        if (!isWorkflowPage()) {
          syncHeaderBatchPadding(false);
          removeToolbar();
          removeRefreshButton();
          state.enabled = false;
          state.selectedApiNames.clear();
          return;
        }

        const settings = getSettings();
        if (!settings.batchDelete) {
          state.enabled = false;
          state.selectedApiNames.clear();
          state.message = '';
        }

        ensureStyle();
        ensureRefreshButton();
        const toolbar = ensureToolbar();
        if (!toolbar) return;
        const dialogOpen = syncToolbarVisibility(toolbar);
        if (!dialogOpen && !state.customToolbarPosition) {
          setDefaultToolbarPosition(toolbar);
        }

        rebuildRowItemMap();

        getRows().forEach((row) => {
          syncRowApiName(row, settings);
          syncRowCheckbox(row, settings);
          const firstCell = row.querySelector('td:first-child .cell');
          if (firstCell) cleanupNameLayoutIfIdle(firstCell);
        });

        const selectableRows = getSelectableRows();
        const visibleApiNames = new Set(selectableRows.map((row) => getRowData(row)?.apiName).filter(Boolean));
        state.selectedApiNames.forEach((apiName) => {
          if (!visibleApiNames.has(apiName)) state.selectedApiNames.delete(apiName);
        });

        const selectedCount = state.selectedApiNames.size;
        const showBatch = Boolean(settings.batchDelete);
        const expanded = showBatch && state.enabled;
        syncHeaderBatchPadding(expanded && selectableRows.length > 0);
        updateTabTitleForEdit();

        const entryButton = toolbar.querySelector('[data-action="toggle"]');
        const summaryEl = toolbar.querySelector('.ipaas-plus-summary');
        const panelControls = Array.from(toolbar.querySelectorAll('[data-action]')).filter(
          (button) => button.dataset.action !== 'toggle' && button.dataset.action !== 'settings'
        );

        toolbar.classList.toggle('expanded', expanded);
        if (entryButton) {
          entryButton.style.display = showBatch ? '' : 'none';
          entryButton.textContent = expanded ? '收起' : '工具';
        }
        panelControls.forEach((button) => {
          button.style.display = expanded ? '' : 'none';
        });
        if (summaryEl) {
          summaryEl.style.display = expanded ? '' : 'none';
          summaryEl.textContent = expanded ? state.message || `已选 ${selectedCount} / ${selectableRows.length}` : '';
        }

        const selectAllBtn = toolbar.querySelector('[data-action="select-all"]');
        const clearBtn = toolbar.querySelector('[data-action="clear"]');
        const deleteBtn = toolbar.querySelector('[data-action="delete"]');
        const stopBtn = toolbar.querySelector('[data-action="stop"]');
        if (selectAllBtn) selectAllBtn.disabled = state.deleting || selectableRows.length === 0;
        if (clearBtn) clearBtn.disabled = state.deleting || selectedCount === 0;
        if (deleteBtn) deleteBtn.disabled = state.deleting || selectedCount === 0;
        if (stopBtn) stopBtn.style.display = expanded && state.deleting ? '' : 'none';
      }

      async function startBatchDelete() {
        if (state.deleting) return;
        const items = getSelectedItems();
        if (items.length === 0) return;

        const preview = items.map((item) => item.name || item.apiName).slice(0, 8).join('\n');
        const suffix = items.length > 8 ? `\n...另有 ${items.length - 8} 个` : '';
        if (!window.confirm(`确定删除 ${items.length} 个集成流？\n\n${preview}${suffix}`)) return;

        state.deleting = true;
        state.stopped = false;
        state.message = '';
        render();

        let deleted = 0;
        const failed = [];

        for (const item of items) {
          if (state.stopped) break;
          const label = item.name || item.apiName;
          state.message = `删除中 ${deleted + 1} / ${items.length}: ${label}`;
          updateSummary(state.message);

          try {
            await deleteWorkflow(item);
            deleted += 1;
            state.selectedApiNames.delete(item.apiName);
          } catch (error) {
            failed.push(`${label}: ${error.message}`);
            console.error('[纷享iPaaS助手] Delete failed', error);
          }

          render();
        }

        state.deleting = false;
        state.stopped = false;
        refreshWorkflowList();

        if (failed.length > 0) {
          state.message = `已删除 ${deleted} 个，失败 ${failed.length} 个`;
          console.warn('[纷享iPaaS助手] Delete failures', failed);
        } else {
          state.message = `已删除 ${deleted} 个集成流`;
        }
        render();
      }

      function mount() {
        if (state.mounted || !document.body) return;
        state.mounted = true;

        state.observer = new MutationObserver(() => {
          syncToolbarVisibility();
          scheduleRender();
          updateTabTitleForEdit();
        });
        state.observer.observe(document.body, { childList: true, subtree: true });

        state.hashHandler = () => {
          scheduleRender();
          updateTabTitleForEdit();
        };
        window.addEventListener('hashchange', state.hashHandler);

        state.resizeHandler = () => {
          const toolbar = document.getElementById(TOOLBAR_ID);
          if (!toolbar || toolbar.classList.contains(TOOLBAR_HIDDEN_CLASS)) return;
          if (state.customToolbarPosition) {
            const rect = toolbar.getBoundingClientRect();
            const clamped = clampToolbarToViewport(toolbar, rect.left, rect.top);
            toolbar.style.left = `${clamped.left}px`;
            toolbar.style.top = `${clamped.top}px`;
          } else {
            setDefaultToolbarPosition(toolbar);
          }
        };
        window.addEventListener('resize', state.resizeHandler);

        if (typeof subscribeSettings === 'function') {
          state.unsubscribeSettings = subscribeSettings(() => {
            render();
            updateTabTitleForEdit();
          });
        }

        scheduleRender();
        updateTabTitleForEdit();
        openEditByQueryParam();
      }

      function destroy() {
        clearTimeout(state.renderTimer);
        if (state.observer) {
          state.observer.disconnect();
          state.observer = null;
        }
        if (state.hashHandler) {
          window.removeEventListener('hashchange', state.hashHandler);
          state.hashHandler = null;
        }
        if (state.resizeHandler) {
          window.removeEventListener('resize', state.resizeHandler);
          state.resizeHandler = null;
        }
        if (state.unsubscribeSettings) {
          state.unsubscribeSettings();
          state.unsubscribeSettings = null;
        }
        syncHeaderBatchPadding(false);
        removeToolbar();
        removeRefreshButton();
        state.mounted = false;
      }

      return {
        mount,
        render,
        destroy,
        isWorkflowPage,
        rebuildRowItemMap,
        deleteWorkflow,
        getEditDialogTitle,
        updateTabTitleForEdit,
      };
    }

    return {
      createWorkflowList,
    };
  })();

  // === module: var-debugger.js ===
  const __mod_var_debugger = (() => {
    const TARGET_URL = '/FHH/EM1HERPIPAAS/cep/flowExecution/getDebugFlowInstance';
    const HOOK_INSTALLED_FLAG = '__fsIpaasVarDebugHooked__';
    const VAR_HOST_ID = 'fs-ipaas-var-host';

    function formatBeanPath(pathArray) {
      const processedPath = pathArray.map((node) => {
        if (typeof node === 'number') return `[${node}]`;
        const escapedKey = String(node)
          .replace(/'/g, "\\'")
          .replace(/\./g, '\\.')
          .replace(/:/g, '\\:');
        return `['${escapedKey}']`;
      }).join('');
      return `path("${processedPath.replace(/"/g, '\\"')}")`;
    }

    function extractFetchUrl(input) {
      if (typeof input === 'string') return input;
      if (input && typeof input.url === 'string') return input.url;
      if (input && typeof input.href === 'string') return input.href;
      if (input && typeof input.toString === 'function') {
        const str = String(input);
        if (str !== '[object Object]') return str;
      }
      return '';
    }

    function extractVariables(json) {
      const vars = json?.Value?.data?.variables;
      if (vars !== null && vars !== undefined && typeof vars === 'object') {
        return vars;
      }
      return null;
    }

    function encodePathId(pathArray) {
      return JSON.stringify(pathArray);
    }

    function filterVariableTree(data, query) {
      const keyword = String(query || '').trim().toLowerCase();
      if (!keyword) {
        return {
          hasQuery: false,
          matchCount: 0,
          matchedPaths: new Set(),
          ancestorPaths: new Set(),
        };
      }

      const matchedPaths = new Set();
      const ancestorPaths = new Set();
      let matchCount = 0;

      const visit = (node, pathArr, ancestorIds) => {
        if (node === null || typeof node !== 'object') return;
        const isArr = Array.isArray(node);
        const keys = Object.keys(node);

        for (let i = 0; i < keys.length; i += 1) {
          const rawKey = keys[i];
          const value = node[rawKey];
          const segment = isArr ? Number(rawKey) : rawKey;
          const nextPath = pathArr.concat(segment);
          const pathId = encodePathId(nextPath);
          const isObj = value !== null && typeof value === 'object';

          const keyHit = rawKey.toLowerCase().includes(keyword);
          let valHit = false;
          if (!isObj) {
            const valText = value === undefined ? 'undefined' : JSON.stringify(value);
            valHit = String(valText).toLowerCase().includes(keyword);
          }

          if (keyHit || valHit) {
            matchCount += 1;
            matchedPaths.add(pathId);
            for (let j = 0; j < ancestorIds.length; j += 1) {
              ancestorPaths.add(ancestorIds[j]);
            }
          }

          if (isObj) {
            ancestorIds.push(pathId);
            visit(value, nextPath, ancestorIds);
            ancestorIds.pop();
          }
        }
      };

      visit(data, [], []);
      return {
        hasQuery: true,
        matchCount,
        matchedPaths,
        ancestorPaths,
      };
    }

    function formatTime(date) {
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    }

    const VAR_DEBUG_CSS = `
      :host {
        --fs-panel-bg: var(--he-panel-bg, #ffffff);
        --fs-surface-bg: var(--he-surface-bg, #faf9f5);
        --fs-header-bg: var(--he-header-bg, #f2f1ea);
        --fs-text: var(--he-text, #231f1a);
        --fs-text-secondary: var(--he-text-secondary, #665f54);
        --fs-primary: var(--he-primary, #2e6f7d);
        --fs-on-primary: var(--he-on-primary, #ffffff);
        --fs-ink: var(--he-ink, #235966);
        --fs-border: var(--he-border, rgba(54, 45, 32, 0.16));
        --fs-radius-sm: var(--he-radius-sm, 6px);
        --fs-radius-md: var(--he-radius-md, 10px);
        --fs-shadow-md: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
        --fs-hover: rgba(46, 111, 125, 0.08);
        --fs-match-bg: rgba(46, 111, 125, 0.16);
        --fs-val-string: #b43e36;
        --fs-val-number: #236c49;
        --fs-val-bool: #1f5f99;
        --fs-val-null: #7b756b;
        --fs-danger: #c44a42;
        font-family: var(--he-font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
        color: var(--fs-text);
      }
      :host([data-theme="dark"]) {
        --fs-panel-bg: var(--he-panel-bg, #1c2225);
        --fs-surface-bg: var(--he-surface-bg, #20272b);
        --fs-header-bg: var(--he-header-bg, #171d20);
        --fs-text: var(--he-text, #ede7dc);
        --fs-text-secondary: var(--he-text-secondary, #a39b8f);
        --fs-primary: var(--he-primary, #76b7c4);
        --fs-on-primary: var(--he-on-primary, #1c1917);
        --fs-ink: var(--he-ink, #96d0dc);
        --fs-border: var(--he-border, rgba(237, 231, 220, 0.14));
        --fs-shadow-md: var(--he-shadow-md, 0 12px 32px rgba(0, 0, 0, 0.48));
        --fs-hover: rgba(118, 183, 196, 0.14);
        --fs-match-bg: rgba(118, 183, 196, 0.24);
        --fs-val-string: #ef9b8e;
        --fs-val-number: #7ed19f;
        --fs-val-bool: #84b9f2;
        --fs-val-null: #9b9386;
        --fs-danger: #f08a82;
      }
      *, *::before, *::after {
        box-sizing: border-box;
      }
      .badge {
        position: fixed;
        right: 20px;
        bottom: 68px;
        z-index: 2147483644;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 999px;
        border: 1px solid var(--fs-border);
        background: var(--fs-panel-bg);
        color: var(--fs-ink);
        box-shadow: var(--fs-shadow-md);
        font-size: 12px;
        font-weight: 600;
        cursor: grab;
        user-select: none;
        touch-action: none;
        transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
      }
      .badge.dragging {
        cursor: grabbing;
        transition: none;
      }
      .badge:hover:not(.dragging) {
        transform: translateY(-1px);
        border-color: var(--fs-primary);
        background: var(--fs-surface-bg);
      }
      .badge-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--fs-primary);
      }
      .badge-time {
        font-size: 11px;
        font-weight: 400;
        color: var(--fs-text-secondary);
        font-family: var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
      }
      .drawer {
        position: fixed;
        top: 56px;
        right: 20px;
        width: min(520px, calc(100vw - 24px));
        max-height: calc(100vh - 80px);
        z-index: 2147483645;
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        border: 1px solid var(--fs-border);
        border-radius: var(--fs-radius-md);
        box-shadow: var(--fs-shadow-md);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        font-size: 12px;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 12px;
        background: var(--fs-header-bg);
        border-bottom: 1px solid var(--fs-border);
        cursor: move;
        user-select: none;
        flex-shrink: 0;
      }
      .header-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
        font-size: 13px;
        color: var(--fs-ink);
        min-width: 0;
        white-space: nowrap;
      }
      .header-meta {
        font-size: 11px;
        font-weight: 400;
        color: var(--fs-text-secondary);
        font-family: var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
      }
      .header-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }
      .action-btn {
        height: 24px;
        padding: 0 7px;
        border-radius: 4px;
        border: 1px solid var(--fs-border);
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        font-size: 11px;
        cursor: pointer;
        font-family: inherit;
        white-space: nowrap;
      }
      .action-btn:hover {
        border-color: var(--fs-primary);
        color: var(--fs-ink);
        background: var(--fs-hover);
      }
      .close-btn {
        width: 24px;
        height: 24px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 4px;
        background: transparent;
        color: var(--fs-text-secondary);
        font-size: 17px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .close-btn:hover {
        background: var(--fs-hover);
        color: var(--fs-danger);
      }
      .search-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 12px;
        background: var(--fs-surface-bg);
        border-bottom: 1px solid var(--fs-border);
        flex-shrink: 0;
      }
      .search-input-wrap {
        position: relative;
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
      }
      .search-input {
        width: 100%;
        height: 28px;
        padding: 0 26px 0 9px;
        border-radius: var(--fs-radius-sm);
        border: 1px solid var(--fs-border);
        background: var(--fs-panel-bg);
        color: var(--fs-text);
        font-size: 12px;
        font-family: inherit;
        outline: none;
      }
      .search-input:focus {
        border-color: var(--fs-primary);
      }
      .search-clear {
        position: absolute;
        right: 4px;
        border: none;
        background: transparent;
        color: var(--fs-text-secondary);
        font-size: 14px;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        cursor: pointer;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 0;
      }
      .search-clear.visible {
        display: inline-flex;
      }
      .search-clear:hover {
        background: var(--fs-hover);
        color: var(--fs-text);
      }
      .match-count {
        font-size: 11px;
        color: var(--fs-text-secondary);
        white-space: nowrap;
        flex-shrink: 0;
      }
      .content {
        padding: 10px 12px;
        overflow: auto;
        flex: 1;
        min-height: 120px;
        overscroll-behavior: contain;
        font-family: var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
        font-size: 12px;
        line-height: 1.5;
      }
      .content ul {
        list-style: none;
        margin: 0;
        padding-left: 14px;
        border-left: 1px solid var(--fs-border);
      }
      .content > ul {
        padding-left: 2px;
        border-left: none;
      }
      .node-row {
        display: flex;
        align-items: flex-start;
        flex-wrap: wrap;
        gap: 4px;
        padding: 2px 4px;
        border-radius: 4px;
      }
      .node-row:hover {
        background: var(--fs-hover);
      }
      .node-row.matched {
        background: var(--fs-match-bg);
      }
      .node-row.ancestor-dim > .node-key {
        opacity: 0.72;
      }
      .node-toggle {
        color: var(--fs-primary);
        cursor: pointer;
        font-weight: 700;
        user-select: none;
        white-space: nowrap;
      }
      .node-key {
        color: var(--fs-ink);
        font-weight: 600;
        cursor: pointer;
        word-break: break-all;
      }
      .node-key:hover {
        text-decoration: underline;
      }
      .node-meta {
        color: var(--fs-text-secondary);
        font-size: 11px;
        cursor: pointer;
        user-select: none;
      }
      .node-meta.empty {
        cursor: default;
      }
      .node-val {
        cursor: pointer;
        word-break: break-all;
        white-space: pre-wrap;
      }
      .node-val:hover {
        text-decoration: underline;
      }
      .node-val.t-string { color: var(--fs-val-string); }
      .node-val.t-number { color: var(--fs-val-number); }
      .node-val.t-boolean { color: var(--fs-val-bool); }
      .node-val.t-null { color: var(--fs-val-null); font-style: italic; }
      .empty-state {
        padding: 24px 8px;
        text-align: center;
        color: var(--fs-text-secondary);
        font-family: var(--he-font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 12px;
        background: var(--fs-header-bg);
        border-top: 1px solid var(--fs-border);
        font-size: 11px;
        color: var(--fs-text-secondary);
        flex-shrink: 0;
      }
    `;

    function stopCanvasEvents(el) {
      ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'wheel', 'keyup', 'keypress'].forEach((type) => {
        el.addEventListener(type, (event) => event.stopPropagation());
      });
    }

    function createVarDebugger({
      getSettings,
      subscribeSettings,
      isDarkMode,
      observeThemeMode,
      copyToClipboard,
      showToast,
    }) {
      const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

      const state = {
        lastCapture: null,
        drawerOpen: false,
        searchQuery: '',
        expandMode: 'default', // 'default' | 'all' | 'none'
        expandedOverrides: new Map(),
        drawerPosition: null,
        badgePosition: null,
        badgeObserver: null,
        badgeObserverTimer: null,
        host: null,
        stopTheme: null,
        unsubscribeSettings: null,
        resizeHandler: null,
        hooksInstalled: false,
      };

      function isDebugEnabled() {
        const s = typeof getSettings === 'function' ? getSettings() : null;
        return Boolean(s && s.varDebugEnabled);
      }

      function handleCapturedVariables(vars) {
        if (!isDebugEnabled()) return;
        state.lastCapture = {
          variables: vars,
          keyCount: Object.keys(vars).length,
          capturedAt: new Date(),
        };
        state.expandedOverrides.clear();
        state.expandMode = 'default';

        const mode = getSettings().varDebugDisplayMode;
        if (mode === 'auto-popup') {
          state.drawerOpen = true;
        }
        renderUI();
      }

      function installHooks() {
        if (state.hooksInstalled || pageWin[HOOK_INSTALLED_FLAG]) return false;
        pageWin[HOOK_INSTALLED_FLAG] = true;
        state.hooksInstalled = true;

        if (typeof pageWin.fetch === 'function') {
          const originFetch = pageWin.fetch;
          pageWin.fetch = async function (...args) {
            const response = await originFetch.apply(this, args);
            if (!isDebugEnabled()) return response;

            const reqUrl = extractFetchUrl(args[0]);
            if (reqUrl && reqUrl.includes(TARGET_URL) && response && typeof response.clone === 'function') {
              try {
                response.clone().json().then((json) => {
                  const vars = extractVariables(json);
                  if (vars) handleCapturedVariables(vars);
                }).catch(() => {});
              } catch (_err) {
                // Ignore unreadable responses
              }
            }
            return response;
          };
        }

        if (pageWin.XMLHttpRequest && pageWin.XMLHttpRequest.prototype) {
          const proto = pageWin.XMLHttpRequest.prototype;
          const originOpen = proto.open;
          const originSend = proto.send;

          if (typeof originOpen === 'function' && typeof originSend === 'function') {
            proto.open = function (method, url) {
              this.__fsIpaasUrl = extractFetchUrl(url);
              return originOpen.apply(this, arguments);
            };

            proto.send = function () {
              if (isDebugEnabled() && this.__fsIpaasUrl && this.__fsIpaasUrl.includes(TARGET_URL)) {
                this.addEventListener('load', function () {
                  if (!isDebugEnabled()) return;
                  try {
                    let json = null;
                    if (this.responseType === 'json') {
                      json = this.response;
                    } else if (
                      (this.responseType === '' || this.responseType === 'text') &&
                      typeof this.responseText === 'string' &&
                      this.responseText
                    ) {
                      json = JSON.parse(this.responseText);
                    }
                    const vars = extractVariables(json);
                    if (vars) handleCapturedVariables(vars);
                  } catch (_err) {
                    // Ignore non-JSON payloads
                  }
                });
              }
              return originSend.apply(this, arguments);
            };
          }
        }

        return true;
      }

      function ensureHost() {
        if (state.host && state.host.shadowRoot) {
          state.host.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');
          if (!state.host.isConnected && document.body) {
            document.body.appendChild(state.host);
          }
          return state.host;
        }
        if (!document.body) return null;

        const host = document.createElement('div');
        host.id = VAR_HOST_ID;
        host.setAttribute('data-theme', isDarkMode() ? 'dark' : 'light');
        const shadow = host.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = VAR_DEBUG_CSS;
        shadow.appendChild(style);

        const mountPoint = document.createElement('div');
        mountPoint.dataset.role = 'root';
        shadow.appendChild(mountPoint);

        document.body.appendChild(host);
        state.host = host;

        if (state.stopTheme) state.stopTheme();
        state.stopTheme = observeThemeMode((dark) => {
          if (state.host) state.host.setAttribute('data-theme', dark ? 'dark' : 'light');
        });

        return host;
      }

      function isElementVisible(el) {
        if (!el) return false;
        if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) {
          return false;
        }
        const wrapper = typeof el.closest === 'function' ? el.closest('.el-dialog__wrapper') : null;
        if (wrapper && wrapper.style && (wrapper.style.display === 'none' || wrapper.style.visibility === 'hidden')) {
          return false;
        }
        if (typeof window.getComputedStyle === 'function') {
          try {
            const cs = window.getComputedStyle(el);
            if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
            if (wrapper) {
              const wcs = window.getComputedStyle(wrapper);
              if (wcs && (wcs.display === 'none' || wcs.visibility === 'hidden')) return false;
            }
          } catch (_err) {
            // Ignore non-Element nodes in lightweight environments
          }
        }
        if (typeof el.getBoundingClientRect === 'function') {
          const rect = el.getBoundingClientRect();
          if (rect && rect.width === 0 && rect.height === 0) return false;
        }
        return true;
      }

      function hasVisibleElement(selector) {
        const nodes = Array.from(document.querySelectorAll(selector));
        return nodes.some((el) => isElementVisible(el));
      }

      function getDefaultBadgeBottom() {
        if (hasVisibleElement('.el-dialog.is-fullscreen')) {
          return 20;
        }
        if (hasVisibleElement('.el-pagination')) {
          return 68;
        }
        return 68;
      }

      function clampBadgePos(badge, left, top) {
        const rectWidth = badge.offsetWidth || 120;
        const rectHeight = badge.offsetHeight || 32;
        const maxLeft = Math.max(8, window.innerWidth - rectWidth - 8);
        const maxTop = Math.max(8, window.innerHeight - rectHeight - 8);
        return {
          left: Math.min(maxLeft, Math.max(8, left)),
          top: Math.min(maxTop, Math.max(8, top)),
        };
      }

      function updateBadgePosition() {
        if (!state.host || !state.host.shadowRoot) return;
        const badge = state.host.shadowRoot.querySelector('.badge');
        if (!badge) return;
        if (state.badgePosition) {
          const clamped = clampBadgePos(badge, state.badgePosition.left, state.badgePosition.top);
          state.badgePosition = clamped;
          badge.style.right = 'auto';
          badge.style.bottom = 'auto';
          badge.style.left = `${clamped.left}px`;
          badge.style.top = `${clamped.top}px`;
        } else {
          badge.style.left = 'auto';
          badge.style.top = 'auto';
          badge.style.right = '20px';
          badge.style.bottom = `${getDefaultBadgeBottom()}px`;
        }
      }

      function stopBadgeObserver() {
        clearTimeout(state.badgeObserverTimer);
        state.badgeObserverTimer = null;
        if (state.badgeObserver) {
          state.badgeObserver.disconnect();
          state.badgeObserver = null;
        }
      }

      function syncBadgeObserver() {
        const shouldWatch = Boolean(
          isDebugEnabled() &&
          state.lastCapture &&
          !state.drawerOpen &&
          !state.badgePosition &&
          document.body &&
          typeof MutationObserver !== 'undefined'
        );
        if (!shouldWatch) {
          stopBadgeObserver();
          return;
        }
        if (state.badgeObserver) return;
        state.badgeObserver = new MutationObserver(() => {
          clearTimeout(state.badgeObserverTimer);
          state.badgeObserverTimer = setTimeout(updateBadgePosition, 120);
        });
        state.badgeObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class'],
        });
      }

      function clampDrawerPos(drawer, left, top) {
        const rectWidth = drawer.offsetWidth || 480;
        const rectHeight = drawer.offsetHeight || 260;
        const maxLeft = Math.max(8, window.innerWidth - rectWidth - 8);
        const maxTop = Math.max(8, window.innerHeight - rectHeight - 8);
        return {
          left: Math.min(maxLeft, Math.max(8, left)),
          top: Math.min(maxTop, Math.max(8, top)),
        };
      }

      function attachDraggable(drawer, header) {
        let dragging = false;
        let startX = 0;
        let startY = 0;
        let originLeft = 0;
        let originTop = 0;

        header.addEventListener('pointerdown', (event) => {
          if (event.target.closest('button, input')) return;
          dragging = true;
          const rect = drawer.getBoundingClientRect();
          drawer.style.right = 'auto';
          drawer.style.left = `${rect.left}px`;
          drawer.style.top = `${rect.top}px`;
          startX = event.clientX;
          startY = event.clientY;
          originLeft = rect.left;
          originTop = rect.top;
          try {
            header.setPointerCapture?.(event.pointerId);
          } catch (_err) {}

          const onMove = (ev) => {
            if (!dragging) return;
            const clamped = clampDrawerPos(
              drawer,
              originLeft + (ev.clientX - startX),
              originTop + (ev.clientY - startY)
            );
            drawer.style.left = `${clamped.left}px`;
            drawer.style.top = `${clamped.top}px`;
            state.drawerPosition = clamped;
          };

          const onUp = (ev) => {
            dragging = false;
            try {
              header.releasePointerCapture?.(ev.pointerId);
            } catch (_err) {}
            header.removeEventListener('pointermove', onMove);
            header.removeEventListener('pointerup', onUp);
            header.removeEventListener('pointercancel', onUp);
          };

          header.addEventListener('pointermove', onMove);
          header.addEventListener('pointerup', onUp);
          header.addEventListener('pointercancel', onUp);
        });
      }

      function copyModeSummary() {
        return getSettings().varDebugCopyMode === 'both-path'
          ? '复制模式：键和值均复制 path(...)'
          : '复制模式：键复制 path(...) · 值复制原始值';
      }

      function getValueDisplayAndClass(value) {
        if (value === null) return { text: 'null', cls: 't-null' };
        if (value === undefined) return { text: 'undefined', cls: 't-null' };
        const t = typeof value;
        if (t === 'string') return { text: JSON.stringify(value), cls: 't-string' };
        if (t === 'number') return { text: String(value), cls: 't-number' };
        if (t === 'boolean') return { text: String(value), cls: 't-boolean' };
        return { text: String(value), cls: 't-null' };
      }

      function handleCopyKey(pathArray) {
        const pathExpr = formatBeanPath(pathArray);
        copyToClipboard(pathExpr);
        showToast(`已复制路径: ${pathExpr}`);
      }

      function handleCopyValue(pathArray, value) {
        if (getSettings().varDebugCopyMode === 'both-path') {
          handleCopyKey(pathArray);
          return;
        }
        const rawText = typeof value === 'string'
          ? value
          : value === undefined
            ? 'undefined'
            : JSON.stringify(value);
        copyToClipboard(rawText);
        const preview = rawText.length > 48 ? `${rawText.slice(0, 48)}...` : rawText;
        showToast(`已复制值: ${preview}`);
      }

      function computeIsExpanded(pathId, depth, filterResult) {
        if (state.expandedOverrides.has(pathId)) {
          return state.expandedOverrides.get(pathId);
        }
        if (filterResult.hasQuery && filterResult.ancestorPaths.has(pathId)) {
          return true;
        }
        if (state.expandMode === 'all') return true;
        if (state.expandMode === 'none') return false;
        return depth < getSettings().varDebugExpandLevel;
      }

      function buildTreeElement(data, pathArr, depth, filterResult, forceShowAll) {
        const ul = document.createElement('ul');
        const fragment = document.createDocumentFragment();
        const isArr = Array.isArray(data);
        const keys = Object.keys(data);

        for (let i = 0; i < keys.length; i += 1) {
          const rawKey = keys[i];
          const value = data[rawKey];
          const segment = isArr ? Number(rawKey) : rawKey;
          const currentPath = pathArr.concat(segment);
          const pathId = encodePathId(currentPath);
          const isObj = value !== null && typeof value === 'object';

          const isDirectMatch = filterResult.hasQuery && filterResult.matchedPaths.has(pathId);
          const isAncestor = filterResult.hasQuery && filterResult.ancestorPaths.has(pathId);
          if (filterResult.hasQuery && !forceShowAll && !isDirectMatch && !isAncestor) {
            continue;
          }

          const li = document.createElement('li');
          const row = document.createElement('div');
          row.className = 'node-row';
          if (isDirectMatch) row.classList.add('matched');
          else if (isAncestor && !forceShowAll) row.classList.add('ancestor-dim');

          const keySpan = document.createElement('span');
          keySpan.className = 'node-key';
          keySpan.textContent = `${rawKey}:`;
          keySpan.title = `点击复制 ${formatBeanPath(currentPath)}`;
          keySpan.addEventListener('click', (event) => {
            event.stopPropagation();
            handleCopyKey(currentPath);
          });

          if (isObj) {
            const childKeys = Object.keys(value);
            const childIsArr = Array.isArray(value);
            const isEmpty = childIsArr ? value.length === 0 : childKeys.length === 0;
            const summaryText = childIsArr ? `[${value.length}]` : `{${childKeys.length}}`;

            if (isEmpty) {
              const metaSpan = document.createElement('span');
              metaSpan.className = 'node-meta empty';
              metaSpan.textContent = summaryText;
              row.appendChild(keySpan);
              row.appendChild(metaSpan);
              li.appendChild(row);
            } else {
              const isExpanded = computeIsExpanded(pathId, depth, filterResult);
              const showChildrenAll = forceShowAll || isDirectMatch;

              const toggleSpan = document.createElement('span');
              toggleSpan.className = 'node-toggle';
              toggleSpan.textContent = isExpanded ? '[-]' : '[+]';

              const metaSpan = document.createElement('span');
              metaSpan.className = 'node-meta';
              metaSpan.textContent = summaryText;

              row.appendChild(toggleSpan);
              row.appendChild(keySpan);
              row.appendChild(metaSpan);
              li.appendChild(row);

              const childContainer = document.createElement('div');
              childContainer.style.display = isExpanded ? 'block' : 'none';
              let built = false;
              if (isExpanded) {
                childContainer.appendChild(buildTreeElement(value, currentPath, depth + 1, filterResult, showChildrenAll));
                built = true;
              }
              li.appendChild(childContainer);

              const toggleExpand = (event) => {
                event.stopPropagation();
                const willShow = childContainer.style.display === 'none';
                if (willShow && !built) {
                  childContainer.appendChild(buildTreeElement(value, currentPath, depth + 1, filterResult, showChildrenAll));
                  built = true;
                }
                childContainer.style.display = willShow ? 'block' : 'none';
                toggleSpan.textContent = willShow ? '[-]' : '[+]';
                state.expandedOverrides.set(pathId, willShow);
              };
              toggleSpan.addEventListener('click', toggleExpand);
              metaSpan.addEventListener('click', toggleExpand);
            }
          } else {
            const info = getValueDisplayAndClass(value);
            const valSpan = document.createElement('span');
            valSpan.className = `node-val ${info.cls}`;
            valSpan.textContent = info.text;
            valSpan.title = getSettings().varDebugCopyMode === 'both-path'
              ? `点击复制 ${formatBeanPath(currentPath)}`
              : '点击复制原始值';
            valSpan.addEventListener('click', (event) => {
              event.stopPropagation();
              handleCopyValue(currentPath, value);
            });

            row.appendChild(keySpan);
            row.appendChild(valSpan);
            li.appendChild(row);
          }

          fragment.appendChild(li);
        }

        ul.appendChild(fragment);
        return ul;
      }

      function renderTreeInto(contentEl, matchCountEl) {
        if (!state.lastCapture || !contentEl) return;
        contentEl.textContent = '';

        const data = state.lastCapture.variables;
        const keys = Object.keys(data);
        if (keys.length === 0) {
          if (matchCountEl) matchCountEl.textContent = '';
          const empty = document.createElement('div');
          empty.className = 'empty-state';
          empty.textContent = '当前捕获的 variables 为空对象 {}';
          contentEl.appendChild(empty);
          return;
        }

        const filterResult = filterVariableTree(data, state.searchQuery);
        if (matchCountEl) {
          matchCountEl.textContent = filterResult.hasQuery
            ? filterResult.matchCount > 0
              ? `${filterResult.matchCount} 处匹配`
              : '无匹配'
            : `${keys.length} 个顶层键`;
        }

        if (filterResult.hasQuery && filterResult.matchCount === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty-state';
          empty.textContent = `未找到匹配「${state.searchQuery.trim()}」的变量`;
          contentEl.appendChild(empty);
          return;
        }

        contentEl.appendChild(buildTreeElement(data, [], 0, filterResult, false));
      }

      function renderBadge(root) {
        const capture = state.lastCapture;
        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'badge';
        badge.title = '点击打开流程变量调试器（拖动可调整位置）';
        stopCanvasEvents(badge);

        const dot = document.createElement('span');
        dot.className = 'badge-dot';
        const label = document.createElement('span');
        label.textContent = `变量(${capture.keyCount})`;
        const time = document.createElement('span');
        time.className = 'badge-time';
        time.textContent = formatTime(capture.capturedAt);

        badge.appendChild(dot);
        badge.appendChild(label);
        badge.appendChild(time);

        let suppressNextClick = false;
        badge.addEventListener('pointerdown', (event) => {
          if (typeof event.button === 'number' && event.button !== 0) return;
          const startX = event.clientX;
          const startY = event.clientY;
          const rect = badge.getBoundingClientRect();
          const originLeft = rect.left;
          const originTop = rect.top;
          let moved = false;

          try {
            badge.setPointerCapture?.(event.pointerId);
          } catch (_err) {}

          const onMove = (ev) => {
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            if (!moved && Math.hypot(dx, dy) < 5) return;
            moved = true;
            badge.classList.add('dragging');
            const clamped = clampBadgePos(badge, originLeft + dx, originTop + dy);
            state.badgePosition = clamped;
            stopBadgeObserver();
            badge.style.right = 'auto';
            badge.style.bottom = 'auto';
            badge.style.left = `${clamped.left}px`;
            badge.style.top = `${clamped.top}px`;
          };

          const onUp = (ev) => {
            try {
              badge.releasePointerCapture?.(ev.pointerId);
            } catch (_err) {}
            badge.classList.remove('dragging');
            badge.removeEventListener('pointermove', onMove);
            badge.removeEventListener('pointerup', onUp);
            badge.removeEventListener('pointercancel', onUp);
            if (moved) {
              suppressNextClick = true;
              setTimeout(() => {
                suppressNextClick = false;
              }, 0);
            }
          };

          badge.addEventListener('pointermove', onMove);
          badge.addEventListener('pointerup', onUp);
          badge.addEventListener('pointercancel', onUp);
        });

        badge.addEventListener('click', () => {
          if (suppressNextClick) {
            suppressNextClick = false;
            return;
          }
          state.drawerOpen = true;
          renderUI();
        });

        root.appendChild(badge);
        updateBadgePosition();
      }

      function renderDrawer(root) {
        const capture = state.lastCapture;
        const drawer = document.createElement('div');
        drawer.className = 'drawer';
        stopCanvasEvents(drawer);

        if (state.drawerPosition) {
          drawer.style.right = 'auto';
          drawer.style.left = `${state.drawerPosition.left}px`;
          drawer.style.top = `${state.drawerPosition.top}px`;
        }

        const header = document.createElement('div');
        header.className = 'header';
        const title = document.createElement('div');
        title.className = 'header-title';
        title.textContent = '变量调试';
        const meta = document.createElement('span');
        meta.className = 'header-meta';
        meta.textContent = `(${capture.keyCount}) · ${formatTime(capture.capturedAt)}`;
        title.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'header-actions';

        const expandAllBtn = document.createElement('button');
        expandAllBtn.type = 'button';
        expandAllBtn.className = 'action-btn';
        expandAllBtn.textContent = '展开全部';

        const collapseAllBtn = document.createElement('button');
        collapseAllBtn.type = 'button';
        collapseAllBtn.className = 'action-btn';
        collapseAllBtn.textContent = '折叠全部';

        const copyJsonBtn = document.createElement('button');
        copyJsonBtn.type = 'button';
        copyJsonBtn.className = 'action-btn';
        copyJsonBtn.textContent = '复制 JSON';
        copyJsonBtn.addEventListener('click', () => {
          const jsonStr = JSON.stringify(capture.variables, null, 2);
          copyToClipboard(jsonStr);
          showToast('已复制完整 JSON');
        });

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'close-btn';
        closeBtn.title = '收起为角标';
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', () => {
          state.drawerOpen = false;
          renderUI();
        });

        actions.appendChild(expandAllBtn);
        actions.appendChild(collapseAllBtn);
        actions.appendChild(copyJsonBtn);
        actions.appendChild(closeBtn);
        header.appendChild(title);
        header.appendChild(actions);

        const searchBar = document.createElement('div');
        searchBar.className = 'search-bar';
        const inputWrap = document.createElement('div');
        inputWrap.className = 'search-input-wrap';
        const searchInput = document.createElement('input');
        searchInput.type = 'search';
        searchInput.className = 'search-input';
        searchInput.placeholder = '搜索键名或值...';
        searchInput.value = state.searchQuery;

        const clearSearchBtn = document.createElement('button');
        clearSearchBtn.type = 'button';
        clearSearchBtn.className = `search-clear${state.searchQuery ? ' visible' : ''}`;
        clearSearchBtn.title = '清空搜索';
        clearSearchBtn.textContent = '×';

        const matchCount = document.createElement('span');
        matchCount.className = 'match-count';

        inputWrap.appendChild(searchInput);
        inputWrap.appendChild(clearSearchBtn);
        searchBar.appendChild(inputWrap);
        searchBar.appendChild(matchCount);

        const content = document.createElement('div');
        content.className = 'content';

        const footer = document.createElement('div');
        footer.className = 'footer';
        const copyHint = document.createElement('span');
        copyHint.dataset.role = 'copy-hint';
        copyHint.textContent = copyModeSummary();
        const dragHint = document.createElement('span');
        dragHint.textContent = '拖动标题栏可移动';
        footer.appendChild(copyHint);
        footer.appendChild(dragHint);

        expandAllBtn.addEventListener('click', () => {
          state.expandMode = 'all';
          state.expandedOverrides.clear();
          renderTreeInto(content, matchCount);
        });
        collapseAllBtn.addEventListener('click', () => {
          state.expandMode = 'none';
          state.expandedOverrides.clear();
          renderTreeInto(content, matchCount);
        });

        const handleSearchChange = () => {
          state.searchQuery = searchInput.value;
          clearSearchBtn.classList.toggle('visible', Boolean(state.searchQuery));
          state.expandedOverrides.clear();
          renderTreeInto(content, matchCount);
        };
        searchInput.addEventListener('input', handleSearchChange);
        clearSearchBtn.addEventListener('click', () => {
          searchInput.value = '';
          handleSearchChange();
          searchInput.focus();
        });

        drawer.addEventListener('keydown', (event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            if (state.searchQuery) {
              event.preventDefault();
              searchInput.value = '';
              handleSearchChange();
            } else {
              event.preventDefault();
              state.drawerOpen = false;
              renderUI();
            }
          }
        });

        drawer.appendChild(header);
        drawer.appendChild(searchBar);
        drawer.appendChild(content);
        drawer.appendChild(footer);
        root.appendChild(drawer);

        renderTreeInto(content, matchCount);
        attachDraggable(drawer, header);

        if (state.drawerPosition) {
          const clamped = clampDrawerPos(drawer, state.drawerPosition.left, state.drawerPosition.top);
          state.drawerPosition = clamped;
          drawer.style.left = `${clamped.left}px`;
          drawer.style.top = `${clamped.top}px`;
        }
      }

      function renderUI() {
        if (!isDebugEnabled() || !state.lastCapture) {
          stopBadgeObserver();
          if (state.host && state.host.shadowRoot) {
            const root = state.host.shadowRoot.querySelector('[data-role="root"]');
            if (root) root.textContent = '';
          }
          if (!isDebugEnabled()) {
            state.drawerOpen = false;
          }
          return;
        }

        const host = ensureHost();
        if (!host || !host.shadowRoot) return;
        const root = host.shadowRoot.querySelector('[data-role="root"]');
        if (!root) return;

        root.textContent = '';
        if (state.drawerOpen) {
          stopBadgeObserver();
          renderDrawer(root);
        } else {
          renderBadge(root);
          syncBadgeObserver();
        }
      }

      function mountUI() {
        if (!state.resizeHandler) {
          state.resizeHandler = () => {
            if (!state.host || !state.host.shadowRoot) return;
            const drawer = state.host.shadowRoot.querySelector('.drawer');
            if (drawer && state.drawerPosition) {
              const clamped = clampDrawerPos(drawer, state.drawerPosition.left, state.drawerPosition.top);
              state.drawerPosition = clamped;
              drawer.style.left = `${clamped.left}px`;
              drawer.style.top = `${clamped.top}px`;
            }
            updateBadgePosition();
          };
          window.addEventListener('resize', state.resizeHandler);
        }

        if (!state.unsubscribeSettings && typeof subscribeSettings === 'function') {
          state.unsubscribeSettings = subscribeSettings((next, prev) => {
            if (!next.varDebugEnabled) {
              state.drawerOpen = false;
              renderUI();
              return;
            }
            if (prev && prev.varDebugExpandLevel !== next.varDebugExpandLevel) {
              state.expandMode = 'default';
              state.expandedOverrides.clear();
            }
            renderUI();
          });
        }

        renderUI();
      }

      function openDrawer() {
        if (!isDebugEnabled() || !state.lastCapture) return false;
        state.drawerOpen = true;
        renderUI();
        return true;
      }

      function closeDrawer() {
        state.drawerOpen = false;
        renderUI();
      }

      function hasCapture() {
        return Boolean(state.lastCapture);
      }

      function destroy() {
        stopBadgeObserver();
        if (state.resizeHandler) {
          window.removeEventListener('resize', state.resizeHandler);
          state.resizeHandler = null;
        }
        if (state.unsubscribeSettings) {
          state.unsubscribeSettings();
          state.unsubscribeSettings = null;
        }
        if (state.stopTheme) {
          state.stopTheme();
          state.stopTheme = null;
        }
        if (state.host && state.host.isConnected) {
          state.host.remove();
        }
        state.host = null;
      }

      return {
        installHooks,
        mountUI,
        renderUI,
        openDrawer,
        closeDrawer,
        hasCapture,
        destroy,
      };
    }

    return {
      TARGET_URL,
      formatBeanPath,
      extractFetchUrl,
      extractVariables,
      encodePathId,
      filterVariableTree,
      createVarDebugger,
    };
  })();

  // === module: entry.js ===
  (() => {
    const { copyToClipboard, createSettingsManager, isDarkMode, observeThemeMode, showToast } = __mod_settings;
    const { createWorkflowList } = __mod_workflow_list;
    const { createVarDebugger } = __mod_var_debugger;

    const settingsManager = createSettingsManager();

    const varDebugger = createVarDebugger({
      getSettings: settingsManager.getSettings,
      subscribeSettings: settingsManager.subscribe,
      isDarkMode,
      observeThemeMode,
      copyToClipboard,
      showToast,
    });

    // document-start: 安装轻量网络钩子（禁用时快速直通，零克隆零解析）
    varDebugger.installHooks();

    let uiMounted = false;
    let workflowList = null;

    function registerMenus() {
      if (typeof GM_registerMenuCommand !== 'function') return;

      GM_registerMenuCommand('打开设置 (Alt+Shift+P)', () => {
        settingsManager.openPanel();
      });

      GM_registerMenuCommand('切换流程变量调试器', () => {
        const nextEnabled = !settingsManager.getSettings().varDebugEnabled;
        settingsManager.updateSettings({ varDebugEnabled: nextEnabled });
        showToast(nextEnabled ? '流程变量调试器已开启' : '流程变量调试器已关闭');
      });

      GM_registerMenuCommand('查看最近捕获变量', () => {
        if (!settingsManager.getSettings().varDebugEnabled) {
          showToast('请先开启「流程变量调试器」');
          return;
        }
        if (!varDebugger.openDrawer()) {
          showToast('暂无捕获的调试变量');
        }
      });

      GM_registerMenuCommand('恢复默认设置', () => {
        settingsManager.resetSettings();
        showToast('已恢复默认设置');
      });
    }

    function handleHotkey(event) {
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
      const isKeyP = event.code === 'KeyP' || (event.key && event.key.toLowerCase() === 'p');
      if (!isKeyP) return;
      event.preventDefault();
      settingsManager.togglePanel();
    }

    function mountUI() {
      if (uiMounted || !document.body) return;
      uiMounted = true;

      workflowList = createWorkflowList({
        getSettings: settingsManager.getSettings,
        subscribeSettings: settingsManager.subscribe,
        openSettings: settingsManager.openPanel,
        copyToClipboard,
        showToast,
      });
      workflowList.mount();
      varDebugger.mountUI();

      window.addEventListener('keydown', handleHotkey);
      registerMenus();
    }

    if (document.body) {
      mountUI();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountUI, { once: true });
    } else {
      window.addEventListener('load', mountUI, { once: true });
    }
  })();
})();
