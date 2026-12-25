// ==UserScript==
// @name         纷享开发者助手
// @namespace    https://docs.scriptcat.org/
// @version      1.2.2
// @description  纷享工作台与企信效率套件（非官方）：企信富文本发送、群聊自动 @Bot、会话收藏胶囊、CRM 列表数据 ID 复制，每项可独立开关
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          企信
// @tag          开发者工具
// @tag          效率工具
// @match        https://*.fxiaoke.com/XV/UI/Home*
// @match        https://crm.ceshi112.com/XV/UI/Home*
// @match        https://*.sharecrm.com/XV/UI/Home*
// @run-at       document-end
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

  const __cache = Object.create(null);
  const __mods = {
  'settings': function (module, exports, require) {
    /**
     * 纷享开发者助手 - 设置存储、主题读取、Toast 与 Shadow DOM 设置面板
     */
    'use strict';

    const SETTINGS_STORAGE_KEY = 'fs_dev_settings_v1';
    const MIGRATIONS_STORAGE_KEY = 'fs_dev_migrations_v1';

    const DEFAULTS = Object.freeze({
      richTextEnabled: true,
      richTextWysiwyg: true,
      richTextPasteConvert: false,
      richTextBadge: true,
      autoAtBotEnabled: false,            // EXPLICITLY LOCKED OFF
      autoAtBotOnEnter: true,
      autoAtBotOnClick: true,
      autoAtBotConflictStrategy: 'bot-first', // 'bot-first' | 'rich-first'
      pinnedCollapseEnabled: true,
      pinnedScope: 'all',                 // 'all' | 'group'
      pinnedVisibleCount: 3,              // backwards compat (1–10)
      pinnedMaxRows: 2,                   // flow-capped chip rows (1–4)
      pinnedRememberState: true,
      qxHideFilterBtn: true,
      qxScrollTopEnabled: true,
      qxInputHeightEnabled: true,
      qxInputHeight: 180,
      crmPrimaryIdEnabled: true,          // EXPLICITLY LOCKED ON
      crmLookupIdEnabled: true,           // EXPLICITLY LOCKED ON
      crmIdDigits: 6,                     // number 4–24
      showSettingsTrigger: true,
    });

    const BOOLEAN_KEYS = [
      'richTextEnabled',
      'richTextWysiwyg',
      'richTextPasteConvert',
      'richTextBadge',
      'autoAtBotEnabled',
      'autoAtBotOnEnter',
      'autoAtBotOnClick',
      'pinnedCollapseEnabled',
      'pinnedRememberState',
      'qxHideFilterBtn',
      'qxScrollTopEnabled',
      'qxInputHeightEnabled',
      'crmPrimaryIdEnabled',
      'crmLookupIdEnabled',
      'showSettingsTrigger',
    ];

    function clampInt(value, min, max, fallback) {
      const num = Number(value);
      if (!Number.isFinite(num)) return fallback;
      return Math.max(min, Math.min(max, Math.round(num)));
    }

    function normalizeSettings(raw) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const out = Object.assign({}, DEFAULTS);
      for (let i = 0; i < BOOLEAN_KEYS.length; i += 1) {
        const key = BOOLEAN_KEYS[i];
        if (typeof src[key] === 'boolean') {
          out[key] = src[key];
        }
      }
      if (src.autoAtBotConflictStrategy === 'bot-first' || src.autoAtBotConflictStrategy === 'rich-first') {
        out.autoAtBotConflictStrategy = src.autoAtBotConflictStrategy;
      }
      if (src.pinnedScope === 'all' || src.pinnedScope === 'group') {
        out.pinnedScope = src.pinnedScope;
      }
      out.pinnedVisibleCount = clampInt(src.pinnedVisibleCount, 1, 10, DEFAULTS.pinnedVisibleCount);
      out.pinnedMaxRows = clampInt(src.pinnedMaxRows, 1, 4, DEFAULTS.pinnedMaxRows);
      out.qxInputHeight = clampInt(src.qxInputHeight, 120, 600, DEFAULTS.qxInputHeight);
      out.crmIdDigits = clampInt(src.crmIdDigits, 4, 24, DEFAULTS.crmIdDigits);
      return out;
    }

    function shallowEqual(a, b) {
      const keys = Object.keys(DEFAULTS);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (a[k] !== b[k]) return false;
      }
      return true;
    }

    function readThemeState(doc, win) {
      const root = doc && doc.documentElement;
      const heMode = root && root.getAttribute ? root.getAttribute('data-he-mode') : '';
      const fdtTheme = root && root.getAttribute ? root.getAttribute('data-fdt-theme') : '';
      const isDark = heMode === 'dark' || (!heMode && fdtTheme === 'dark');
      let accent = isDark ? '#5ab0c2' : '#2e6f7d';
      let ink = isDark ? '#7ec8d6' : '#235966';
      try {
        if (root && win && typeof win.getComputedStyle === 'function') {
          const cs = win.getComputedStyle(root);
          const hePrimary = cs.getPropertyValue('--he-primary').trim();
          const heInk = cs.getPropertyValue('--he-ink').trim();
          const fdtAccent = cs.getPropertyValue('--fdt-accent').trim();
          if (hePrimary) accent = hePrimary;
          else if (heInk) accent = heInk;
          else if (fdtAccent) accent = fdtAccent;
          if (heInk) ink = heInk;
          else if (hePrimary) ink = hePrimary;
        }
      } catch (e) { /* ignore */ }
      return { isDark, accent, ink };
    }

    function injectStyle(doc, id, css) {
      if (!doc) return null;
      let el = typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
      if (el) {
        if (el.textContent !== css) el.textContent = css;
        return el;
      }
      if (typeof GM_addStyle === 'function') {
        el = GM_addStyle(css);
        if (el && typeof el.setAttribute === 'function') {
          el.setAttribute('id', id);
        }
        return el;
      }
      el = doc.createElement('style');
      el.id = id;
      el.textContent = css;
      const parent = doc.head || doc.documentElement;
      if (parent) parent.appendChild(el);
      return el;
    }

    function removeStyle(doc, id) {
      if (!doc || typeof doc.getElementById !== 'function') return;
      const el = doc.getElementById(id);
      if (el && typeof el.remove === 'function') el.remove();
    }

    function createSettingsStore(opts) {
      const onChange = opts && typeof opts.onChange === 'function' ? opts.onChange : null;
      const listeners = new Set();
      if (onChange) listeners.add(onChange);

      let current = DEFAULTS;
      try {
        if (typeof GM_getValue === 'function') {
          current = normalizeSettings(GM_getValue(SETTINGS_STORAGE_KEY, null));
          const migrations = GM_getValue(MIGRATIONS_STORAGE_KEY, null);
          if (!migrations || !migrations.pasteConvertDefaultOffV107) {
            if (current.richTextPasteConvert === true) {
              current = normalizeSettings(Object.assign({}, current, { richTextPasteConvert: false }));
              if (typeof GM_setValue === 'function') {
                GM_setValue(SETTINGS_STORAGE_KEY, current);
              }
            }
            if (typeof GM_setValue === 'function') {
              GM_setValue(
                MIGRATIONS_STORAGE_KEY,
                Object.assign({}, migrations && typeof migrations === 'object' ? migrations : {}, {
                  pasteConvertDefaultOffV107: true,
                })
              );
            }
          }
        } else {
          current = normalizeSettings(null);
        }
      } catch (e) {
        current = normalizeSettings(null);
      }

      let listenerId = null;

      function emit(prev, next, meta) {
        listeners.forEach((fn) => {
          try {
            fn(next, prev, meta || { remote: false });
          } catch (e) {
            if (typeof console !== 'undefined' && console.error) {
              console.error('[fs-dev] settings listener error:', e);
            }
          }
        });
      }

      function persist(next) {
        try {
          if (typeof GM_setValue === 'function') {
            GM_setValue(SETTINGS_STORAGE_KEY, next);
          }
        } catch (e) { /* ignore */ }
      }

      try {
        if (typeof GM_addValueChangeListener === 'function') {
          listenerId = GM_addValueChangeListener(SETTINGS_STORAGE_KEY, function (name, oldVal, newVal, remote) {
            const next = normalizeSettings(newVal);
            if (shallowEqual(current, next)) return;
            const prev = current;
            current = next;
            emit(prev, next, { remote: Boolean(remote) });
          });
        }
      } catch (e) { /* ignore */ }

      return {
        key: SETTINGS_STORAGE_KEY,
        get() {
          return Object.assign({}, current);
        },
        update(patch) {
          const next = normalizeSettings(Object.assign({}, current, patch));
          if (shallowEqual(current, next)) return Object.assign({}, current);
          const prev = current;
          current = next;
          persist(next);
          emit(prev, next, { remote: false });
          return Object.assign({}, current);
        },
        reset() {
          const next = normalizeSettings(DEFAULTS);
          const prev = current;
          current = next;
          persist(next);
          if (!shallowEqual(prev, next)) {
            emit(prev, next, { remote: false, reset: true });
          }
          return Object.assign({}, current);
        },
        subscribe(fn) {
          if (typeof fn !== 'function') return function () {};
          listeners.add(fn);
          return function () {
            listeners.delete(fn);
          };
        },
        destroy() {
          listeners.clear();
          listenerId = null;
        },
      };
    }

    const TOAST_HOST_ID = 'fs-dev-toast-host';

    function createToastManager(win, doc) {
      let host = null;
      let toastEl = null;
      let timer = 0;

      function ensureMounted() {
        if (host && host.isConnected && toastEl) return;
        if (!doc || !doc.body || typeof doc.createElement !== 'function') return;
        const old = doc.getElementById(TOAST_HOST_ID);
        if (old) old.remove();
        host = doc.createElement('div');
        host.id = TOAST_HOST_ID;
        const shadow = host.attachShadow({ mode: 'open' });
        const style = doc.createElement('style');
        style.textContent = `
          :host {
            position: fixed;
            top: 18px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 2147483647;
            pointer-events: none;
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
          }
          .toast {
            padding: 7px 14px;
            border-radius: var(--he-radius-sm, 6px);
            background: var(--he-panel-bg, #ffffff);
            color: var(--he-text, #231f1a);
            border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
            box-shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
            font-size: 12.5px;
            line-height: 1.4;
            white-space: nowrap;
            opacity: 0;
            transform: translateY(-6px);
            transition: opacity 0.16s ease, transform 0.16s ease;
          }
          .toast[data-dark="1"] {
            background: var(--he-panel-bg, #22262e);
            color: var(--he-text, #e6ebf2);
            border-color: var(--he-border, rgba(255, 255, 255, 0.16));
            box-shadow: var(--he-shadow-md, 0 10px 28px rgba(0, 0, 0, 0.45));
          }
          .toast[data-open="1"] {
            opacity: 1;
            transform: translateY(0);
          }
        `;
        toastEl = doc.createElement('div');
        toastEl.className = 'toast';
        toastEl.setAttribute('role', 'status');
        toastEl.setAttribute('aria-live', 'polite');
        shadow.appendChild(style);
        shadow.appendChild(toastEl);
        (doc.body || doc.documentElement).appendChild(host);
      }

      function syncTheme() {
        if (!toastEl) return;
        const { isDark } = readThemeState(doc, win);
        toastEl.setAttribute('data-dark', isDark ? '1' : '0');
      }

      function show(message, durationMs) {
        ensureMounted();
        if (!toastEl) return;
        syncTheme();
        toastEl.textContent = String(message || '');
        toastEl.setAttribute('data-open', '1');
        if (timer) win.clearTimeout(timer);
        timer = win.setTimeout(function () {
          timer = 0;
          if (toastEl) toastEl.setAttribute('data-open', '0');
        }, Math.max(800, Number(durationMs) || 1900));
      }

      function destroy() {
        if (timer) {
          win.clearTimeout(timer);
          timer = 0;
        }
        if (host && host.isConnected) host.remove();
        host = null;
        toastEl = null;
      }

      return { show, syncTheme, destroy };
    }

    const SETTINGS_HOST_ID = 'fs-dev-settings-host';

    function createPanelStyles() {
      return `
        :host {
          position: fixed;
          inset: 0;
          z-index: 2147483645;
          pointer-events: none;
          color-scheme: light;
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
          --bg: var(--he-panel-bg, #ffffff);
          --surface: var(--he-surface-bg, #faf9f5);
          --text: var(--he-text, #231f1a);
          --text-2: var(--he-text-secondary, #665f54);
          --primary: var(--he-primary, #2e6f7d);
          --ink: var(--he-ink, #235966);
          --border: var(--he-border, rgba(54, 45, 32, 0.16));
          --r-sm: var(--he-radius-sm, 6px);
          --r-md: var(--he-radius-md, 10px);
          --shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
        }
        :host([data-dark="1"]),
        :host([data-theme="dark"]) {
          color-scheme: dark;
          --bg: var(--he-panel-bg, #1f232a);
          --surface: var(--he-surface-bg, #282d36);
          --text: var(--he-text, #e8ecf2);
          --text-2: var(--he-text-secondary, #a2adbc);
          --primary: var(--he-primary, #5ab0c2);
          --ink: var(--he-ink, #7ec8d6);
          --border: var(--he-border, rgba(255, 255, 255, 0.14));
          --shadow: var(--he-shadow-md, 0 12px 32px rgba(0, 0, 0, 0.5));
        }
        .trigger {
          position: fixed;
          right: 0;
          bottom: 148px;
          pointer-events: auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          height: 32px;
          padding: 0 9px 0 10px;
          border: 1px solid var(--border);
          border-right: 0;
          border-radius: var(--r-sm) 0 0 var(--r-sm);
          background: var(--bg);
          color: var(--text-2);
          box-shadow: var(--shadow);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          opacity: 0.78;
          transition: opacity 0.15s ease, color 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
        }
        .trigger:hover {
          opacity: 1;
          color: var(--primary);
          border-color: var(--primary);
        }
        .trigger[hidden] {
          display: none !important;
        }
        .backdrop {
          position: fixed;
          inset: 0;
          pointer-events: auto;
          background: rgba(15, 23, 42, 0.34);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          box-sizing: border-box;
        }
        .backdrop[hidden] {
          display: none !important;
        }
        .dialog {
          width: min(440px, 100%);
          max-height: min(88vh, 840px);
          display: flex;
          flex-direction: column;
          background: var(--bg);
          color: var(--text);
          border: 1px solid var(--border);
          border-radius: var(--r-md);
          box-shadow: var(--shadow);
          overflow: hidden;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 16px 12px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }
        .title-wrap {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .title {
          margin: 0;
          font-size: 15px;
          font-weight: 600;
          color: var(--text);
        }
        .subtitle {
          font-size: 11.5px;
          color: var(--text-2);
        }
        .icon-close {
          appearance: none;
          width: 28px;
          height: 28px;
          border: 0;
          border-radius: var(--r-sm);
          background: transparent;
          color: var(--text-2);
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
        }
        .icon-close:hover {
          background: rgba(128, 128, 128, 0.14);
          color: var(--text);
        }
        .body {
          padding: 12px 16px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 12px;
          scrollbar-width: thin;
          scrollbar-color: var(--he-scrollbar-thumb, var(--border)) transparent;
        }
        ::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        ::-webkit-scrollbar-thumb {
          background: var(--he-scrollbar-thumb, var(--border));
          border-radius: 999px;
          border: 2px solid transparent;
          background-clip: content-box;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: var(--text-2);
          border: 2px solid transparent;
          background-clip: content-box;
        }
        .section {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: var(--r-sm);
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .section-title {
          font-size: 13px;
          font-weight: 600;
          color: var(--ink);
        }
        .sub-rows {
          display: flex;
          flex-direction: column;
          gap: 7px;
          padding-top: 6px;
          border-top: 1px dashed var(--border);
        }
        .sub-rows.is-dim {
          opacity: 0.5;
        }
        .row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          font-size: 12.5px;
          color: var(--text);
        }
        .row-label {
          display: flex;
          flex-direction: column;
          gap: 1px;
        }
        .row-hint {
          font-size: 11px;
          color: var(--text-2);
        }
        .switch {
          position: relative;
          display: inline-block;
          width: 34px;
          height: 19px;
          flex-shrink: 0;
          cursor: pointer;
        }
        .switch input {
          opacity: 0;
          width: 0;
          height: 0;
          position: absolute;
        }
        .slider {
          position: absolute;
          inset: 0;
          border-radius: 999px;
          background: var(--border);
          transition: background 0.16s ease;
        }
        .slider::before {
          content: '';
          position: absolute;
          left: 2.5px;
          top: 2.5px;
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: #ffffff;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
          transition: transform 0.16s ease;
        }
        .switch input:checked + .slider {
          background: var(--primary);
        }
        .switch input:checked + .slider::before {
          transform: translateX(15px);
        }
        .switch input:focus-visible + .slider {
          outline: 2px solid var(--primary);
          outline-offset: 2px;
        }
        .num-input, .select-input {
          height: 26px;
          border: 1px solid var(--border);
          border-radius: var(--r-sm);
          background: var(--bg);
          color: var(--text);
          font-size: 12px;
          padding: 0 8px;
          outline: none;
          box-sizing: border-box;
        }
        .num-input {
          width: 62px;
          text-align: center;
          font-variant-numeric: tabular-nums;
        }
        .select-input {
          min-width: 148px;
          cursor: pointer;
        }
        .num-input:focus, .select-input:focus {
          border-color: var(--primary);
        }
        .footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 10px 16px 12px;
          border-top: 1px solid var(--border);
          background: var(--surface);
        }
        .btn {
          appearance: none;
          height: 29px;
          padding: 0 12px;
          border-radius: var(--r-sm);
          border: 1px solid var(--border);
          background: var(--bg);
          color: var(--text);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
        }
        .btn:hover {
          border-color: var(--primary);
          color: var(--primary);
        }
        .btn-primary {
          background: var(--primary);
          border-color: var(--primary);
          color: var(--he-on-primary, #ffffff);
        }
        .btn-primary:hover {
          filter: brightness(1.06);
          color: var(--he-on-primary, #ffffff);
        }
        .kbd-hint {
          font-size: 11px;
          color: var(--text-2);
        }
      `;
    }

    function createSettingsPanel(opts) {
      const win = opts.win;
      const doc = opts.doc;
      const store = opts.store;
      const onToast = opts.onToast || function () {};

      let host = null;
      let shadow = null;
      let triggerBtn = null;
      let backdrop = null;
      let isOpen = false;

      const controls = {};

      function buildMarkup() {
        return `
          <button type="button" class="trigger" data-role="trigger" title="纷享开发者助手设置 (Alt+Shift+D)" aria-label="打开纷享开发者助手设置">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
            <span>助手</span>
          </button>
          <div class="backdrop" data-role="backdrop" hidden>
            <div class="dialog" role="dialog" aria-modal="true" aria-label="纷享开发者助手设置">
              <div class="header">
                <div class="title-wrap">
                  <h2 class="title">纷享开发者助手</h2>
                  <span class="subtitle">所有开关实时生效，并跨标签页同步</span>
                </div>
                <button type="button" class="icon-close" data-role="close" aria-label="关闭">×</button>
              </div>
              <div class="body">
                <div class="section">
                  <div class="section-head">
                    <span class="section-title">企信富文本</span>
                    <label class="switch"><input type="checkbox" data-key="richTextEnabled"><span class="slider"></span></label>
                  </div>
                  <div class="sub-rows" data-group="richTextEnabled">
                    <label class="row">
                      <span class="row-label">实时预览编辑 (WYSIWYG)<span class="row-hint">关闭后保持源码模式，仍可浮条排版并渲染发送</span></span>
                      <span class="switch"><input type="checkbox" data-key="richTextWysiwyg"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">粘贴自动转 Markdown<span class="row-hint">默认关闭（普通纯文本粘贴）；开启后粘贴 Markdown 或富文本自动转预览</span></span>
                      <span class="switch"><input type="checkbox" data-key="richTextPasteConvert"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">显示「富文本」胶囊<span class="row-hint">隐藏后仍可使用快捷键与选区格式条</span></span>
                      <span class="switch"><input type="checkbox" data-key="richTextBadge"><span class="slider"></span></span>
                    </label>
                  </div>
                </div>

                <div class="section">
                  <div class="section-head">
                    <span class="section-title">企信输入框</span>
                    <label class="switch"><input type="checkbox" data-key="qxInputHeightEnabled"><span class="slider"></span></label>
                  </div>
                  <div class="sub-rows" data-group="qxInputHeightEnabled">
                    <label class="row">
                      <span class="row-label">记住聊天框高度<span class="row-hint">默认 180px；拖动输入框上沿会自动记忆并跨标签页同步</span></span>
                      <input class="num-input" type="number" min="120" max="600" step="10" data-key="qxInputHeight">
                    </label>
                  </div>
                </div>

                <div class="section">
                  <div class="section-head">
                    <span class="section-title">群聊自动 @Bot</span>
                    <label class="switch"><input type="checkbox" data-key="autoAtBotEnabled"><span class="slider"></span></label>
                  </div>
                  <div class="sub-rows" data-group="autoAtBotEnabled">
                    <label class="row">
                      <span class="row-label">回车发送时自动附加 @Bot</span>
                      <span class="switch"><input type="checkbox" data-key="autoAtBotOnEnter"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">点击发送按钮时自动附加 @Bot</span>
                      <span class="switch"><input type="checkbox" data-key="autoAtBotOnClick"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">与富文本冲突策略</span>
                      <select class="select-input" data-key="autoAtBotConflictStrategy">
                        <option value="bot-first">@Bot 优先（回退原版）</option>
                        <option value="rich-first">富文本优先（跳过 @Bot）</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div class="section">
                  <div class="section-head">
                    <span class="section-title">企信会话收藏胶囊</span>
                    <label class="switch"><input type="checkbox" data-key="pinnedCollapseEnabled"><span class="slider"></span></label>
                  </div>
                  <div class="sub-rows" data-group="pinnedCollapseEnabled">
                    <label class="row">
                      <span class="row-label">胶囊最多显示行数 (1–4)<span class="row-hint">右键任意会话收藏到顶部；拖动胶囊排序；原列表保留不隐藏；超出自动横向滚动</span></span>
                      <input class="num-input" type="number" min="1" max="4" step="1" data-key="pinnedMaxRows">
                    </label>
                  </div>
                </div>

                <div class="section">
                  <div class="section-head">
                    <span class="section-title">企信会话列表</span>
                  </div>
                  <div class="sub-rows">
                    <label class="row">
                      <span class="row-label">隐藏筛选按钮<span class="row-hint">移除搜索框左侧筛选图标，拉宽搜索框</span></span>
                      <span class="switch"><input type="checkbox" data-key="qxHideFilterBtn"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">列表右下角返回顶部按钮<span class="row-hint">会话列表下滚后显示极简 ↑ 圆钮，点击回到顶部</span></span>
                      <span class="switch"><input type="checkbox" data-key="qxScrollTopEnabled"><span class="slider"></span></span>
                    </label>
                  </div>
                </div>

                <div class="section">
                  <div class="section-head">
                    <span class="section-title">CRM 列表数据 ID</span>
                    <span class="kbd-hint">Alt+Shift+I</span>
                  </div>
                  <div class="sub-rows">
                    <label class="row">
                      <span class="row-label">显示主数据 ID</span>
                      <span class="switch"><input type="checkbox" data-key="crmPrimaryIdEnabled"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">显示关联字段 ID</span>
                      <span class="switch"><input type="checkbox" data-key="crmLookupIdEnabled"><span class="slider"></span></span>
                    </label>
                    <label class="row">
                      <span class="row-label">显示末尾位数 (4–24)</span>
                      <input class="num-input" type="number" min="4" max="24" step="1" data-key="crmIdDigits">
                    </label>
                  </div>
                </div>

                <div class="section">
                  <label class="row">
                    <span class="row-label">显示侧边「助手」入口按钮<span class="row-hint">隐藏后仍可按 Alt+Shift+D 或脚本菜单打开</span></span>
                    <span class="switch"><input type="checkbox" data-key="showSettingsTrigger"><span class="slider"></span></span>
                  </label>
                </div>
              </div>
              <div class="footer">
                <button type="button" class="btn" data-role="reset">恢复默认</button>
                <span class="kbd-hint">Alt+Shift+D 开关面板</span>
                <button type="button" class="btn btn-primary" data-role="done">完成</button>
              </div>
            </div>
          </div>
        `;
      }

      function ensureMounted() {
        if (host && host.isConnected) return;
        if (!doc || !doc.body || typeof doc.createElement !== 'function') return;
        const old = doc.getElementById(SETTINGS_HOST_ID);
        if (old) old.remove();

        host = doc.createElement('div');
        host.id = SETTINGS_HOST_ID;
        shadow = host.attachShadow({ mode: 'open' });

        const style = doc.createElement('style');
        style.textContent = createPanelStyles();
        shadow.appendChild(style);

        const wrap = doc.createElement('div');
        wrap.innerHTML = buildMarkup();
        while (wrap.firstChild) {
          shadow.appendChild(wrap.firstChild);
        }

        triggerBtn = shadow.querySelector('[data-role="trigger"]');
        backdrop = shadow.querySelector('[data-role="backdrop"]');

        shadow.querySelectorAll('[data-key]').forEach((el) => {
          const key = el.getAttribute('data-key');
          controls[key] = el;
          const evtName = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
          el.addEventListener(evtName, function () {
            if (el.type === 'checkbox') {
              store.update({ [key]: Boolean(el.checked) });
            } else if (el.type === 'number') {
              const val = el.value.trim();
              if (val === '') return;
              const n = Number(val);
              if (!Number.isFinite(n)) return;
              if (key === 'pinnedMaxRows') {
                if (n >= 1 && n <= 4) store.update({ [key]: Math.round(n) });
              } else if (key === 'pinnedVisibleCount') {
                if (n >= 1 && n <= 10) store.update({ [key]: Math.round(n) });
              } else if (key === 'qxInputHeight') {
                if (n >= 120 && n <= 600) store.update({ [key]: Math.round(n) });
              } else if (key === 'crmIdDigits') {
                if (n >= 4 && n <= 24) store.update({ [key]: Math.round(n) });
              }
            } else {
              store.update({ [key]: el.value });
            }
          });
          if (el.type === 'number') {
            el.addEventListener('blur', function () {
              const min = Number(el.min);
              const max = Number(el.max);
              const clamped = clampInt(el.value, min, max, DEFAULTS[key]);
              el.value = String(clamped);
              store.update({ [key]: clamped });
            });
          }
        });

        triggerBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        });

        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) close();
        });

        shadow.querySelector('[data-role="close"]').addEventListener('click', close);
        shadow.querySelector('[data-role="done"]').addEventListener('click', close);
        shadow.querySelector('[data-role="reset"]').addEventListener('click', function () {
          store.reset();
          syncValues();
          onToast('已恢复默认设置');
        });

        (doc.body || doc.documentElement).appendChild(host);
        syncTheme();
        syncValues();
      }

      function syncTheme() {
        if (!host) return;
        const { isDark } = readThemeState(doc, win);
        host.setAttribute('data-dark', isDark ? '1' : '0');
        host.setAttribute('data-theme', isDark ? 'dark' : 'light');
      }

      function syncValues() {
        const s = store.get();
        if (triggerBtn) {
          triggerBtn.hidden = !s.showSettingsTrigger;
        }
        Object.keys(controls).forEach((key) => {
          const el = controls[key];
          if (!el) return;
          if (el.type === 'checkbox') {
            el.checked = Boolean(s[key]);
          } else {
            el.value = String(s[key]);
          }
        });
        if (shadow) {
          shadow.querySelectorAll('[data-group]').forEach((grp) => {
            const master = grp.getAttribute('data-group');
            grp.classList.toggle('is-dim', !s[master]);
          });
        }
      }

      function open() {
        ensureMounted();
        syncTheme();
        syncValues();
        if (backdrop) {
          backdrop.hidden = false;
          isOpen = true;
        }
      }

      function close() {
        if (backdrop) {
          backdrop.hidden = true;
        }
        isOpen = false;
      }

      function toggle() {
        if (isOpen) close();
        else open();
      }

      function onKeyDown(e) {
        if (isOpen && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }

      ensureMounted();
      doc.addEventListener('keydown', onKeyDown, true);

      return {
        open,
        close,
        toggle,
        isOpen() {
          return isOpen;
        },
        syncTheme,
        syncValues,
        syncDom: ensureMounted,
        destroy() {
          doc.removeEventListener('keydown', onKeyDown, true);
          if (host && host.isConnected) host.remove();
          host = null;
          shadow = null;
          triggerBtn = null;
          backdrop = null;
          isOpen = false;
        },
      };
    }

    module.exports = {
      SETTINGS_STORAGE_KEY,
      DEFAULTS,
      clampInt,
      normalizeSettings,
      readThemeState,
      injectStyle,
      removeStyle,
      createSettingsStore,
      createToastManager,
      createSettingsPanel,
    };
  },

  'qx-rich-parser': function (module, exports, require) {
    /**
     * Portions ported from "纷享销客暗色主题（护眼深色模式）" / Fxiaoke Dark Theme (v1.15.5)
     * License: MIT (https://github.com/fxiaoke-dark-theme)
     *
     * 企信富文本解析器与双引擎协议构造器（纯函数、零 DOM 依赖）：
     * - 支持 Marks 精简气泡（加粗/斜体/删除线/标红/超链接）与 Markdown 文档气泡（代码块/列表/引用/标题/表格）智能路由；
     * - 构造三端（Web / iOS / Android）兼容的 RTC 富文本消息包络（含空 doc 头尾、version V2、防叠字摘要）。
     * - 已移除全局 __fdtQxRichParser 泄露，通过 CommonJS 导出。
     */
    module.exports = (function () {
      'use strict';

      const RED_ACCENT_HEX = '#EF4444';
      const EMPTY_DOC_JSON = JSON.stringify({ type: 'doc', content: [] });

      // 三端（Web / iOS / Android）高对比度通用文字强调色板
      const TEXT_COLOR_PALETTE = [
        { id: 'red', label: '告警红', hex: '#EF4444', darkHex: '#F87171' },
        { id: 'orange', label: '纷享橙', hex: '#F97316', darkHex: '#FB923C' },
        { id: 'amber', label: '琥珀黄', hex: '#D97706', darkHex: '#FBBF24' },
        { id: 'green', label: '状态绿', hex: '#10B981', darkHex: '#34D399' },
        { id: 'blue', label: '信息蓝', hex: '#3B82F6', darkHex: '#60A5FA' },
        { id: 'purple', label: '重点紫', hex: '#8B5CF6', darkHex: '#A78BFA' }
      ];
      const TEXT_COLOR_BY_ID = {};
      const TEXT_COLOR_BY_HEX = {};
      TEXT_COLOR_PALETTE.forEach((c) => {
        TEXT_COLOR_BY_ID[c.id] = c;
        TEXT_COLOR_BY_HEX[c.hex.toLowerCase()] = c;
        TEXT_COLOR_BY_HEX[c.darkHex.toLowerCase()] = c;
      });

      // 三端原生支持的字号范围（常规 14px，支持 12px~36px 任意整数自由调整）
      const DEFAULT_FONT_SIZE = 14;
      const MIN_FONT_SIZE = 12;
      const MAX_FONT_SIZE = 36;
      const LEGACY_SIZE_BY_ID = { normal: '', lg: '16px', xl: '19px' };

      function resolveTextColorHex(token) {
        const raw = String(token || '').trim().toLowerCase();
        if (!raw) return '';
        if (TEXT_COLOR_BY_ID[raw]) return TEXT_COLOR_BY_ID[raw].hex;
        if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
        return '';
      }

      function resolveTextColorId(hexOrId) {
        const raw = String(hexOrId || '').trim().toLowerCase();
        if (!raw) return '';
        if (TEXT_COLOR_BY_ID[raw]) return raw;
        if (TEXT_COLOR_BY_HEX[raw]) return TEXT_COLOR_BY_HEX[raw].id;
        return '';
      }

      function clampFontSizeNumber(val) {
        const n = Math.round(Number(val));
        if (!Number.isFinite(n)) return DEFAULT_FONT_SIZE;
        return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, n));
      }

      function resolveTextSizePx(token) {
        if (token === null || token === undefined) return '';
        const raw = String(token).trim().toLowerCase();
        if (!raw || raw === 'normal') return '';
        if (Object.prototype.hasOwnProperty.call(LEGACY_SIZE_BY_ID, raw)) {
          return LEGACY_SIZE_BY_ID[raw];
        }
        const m = raw.match(/^(\d{1,2})(?:px)?$/);
        if (m) {
          const n = Number(m[1]);
          if (n >= MIN_FONT_SIZE && n <= MAX_FONT_SIZE) {
            return n === DEFAULT_FONT_SIZE ? '' : n + 'px';
          }
        }
        return '';
      }

      function resolveTextSizeNumber(token) {
        const px = resolveTextSizePx(token);
        if (!px) return DEFAULT_FONT_SIZE;
        return parseInt(px, 10) || DEFAULT_FONT_SIZE;
      }

      function resolveTextSizeId(pxOrId) {
        return resolveTextSizePx(pxOrId);
      }

      function parseStyleSpecHeader(specStr) {
        const tokens = String(specStr || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        let colorHex = '';
        let colorId = '';
        let fontSize = '';
        let sizeId = '';
        for (let i = 0; i < tokens.length; i += 1) {
          const t = tokens[i];
          const sz = resolveTextSizePx(t);
          if (sz) {
            fontSize = sz;
            sizeId = sz;
            continue;
          }
          const hx = resolveTextColorHex(t);
          if (hx) {
            colorHex = hx;
            colorId = resolveTextColorId(t) || resolveTextColorId(hx);
          }
        }
        return { colorHex, colorId, fontSize, sizeId };
      }

      function buildStyleSpecTag(colorIdOrHex, sizeIdOrPx) {
        const cId = resolveTextColorId(colorIdOrHex);
        const cHex = resolveTextColorHex(colorIdOrHex);
        const sPx = resolveTextSizePx(sizeIdOrPx);
        const parts = [];
        if (cId) parts.push(cId);
        else if (cHex) parts.push(cHex);
        if (sPx) parts.push(sPx);
        if (parts.length === 0) return '';
        // 纯红色无字号时保持极简 ==文字== 向后兼容
        if (parts.length === 1 && parts[0] === 'red') return '';
        return '[' + parts.join(',') + ']';
      }

      const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;
      const FENCE_RE = /(?:^|\n)[ \t]*(?:```|~~~)/;
      const INLINE_CODE_RE = /`[^`\n]+`/;
      const HEADING_RE = /(?:^|\n)#{1,6}[ \t]+\S/;
      const QUOTE_RE = /(?:^|\n)>[ \t]*\S/;
      const LIST_LINE_RE = /(?:^|\n)[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/g;
      const TABLE_RE = /(?:^|\n)\|[^\n]*\|[ \t]*\n\|?[ \t]*:?-{3,}:?[ \t]*\|/;

      const STRONG_BOLD_RE = /\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*/;
      const STRONG_STRIKE_RE = /~~[^\s~](?:[^~\n]*[^\s~])?~~/;
      const STRONG_RED_RE = /==[^\s=](?:[^=\n]*[^\s=])?==/;
      const STRONG_LINK_RE = /\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)/;
      const INLINE_ITALIC_RE = /(^|[^*\w])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![*\w])/;

      function sanitizeLinkHref(rawUrl) {
        const trimmed = String(rawUrl || '').trim();
        if (!trimmed) return '';
        if (SAFE_URL_RE.test(trimmed)) return trimmed;
        if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(trimmed)) {
          return 'https://' + trimmed;
        }
        return '';
      }

      function stripFormattingToPlain(rawText) {
        let text = String(rawText || '');
        text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1');
        text = text.replace(/~~~[^\n]*\n?([\s\S]*?)~~~/g, '$1');
        text = text.replace(/`([^`\n]+)`/g, '$1');
        text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
        text = text.replace(/==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/g, '$1');
        text = text.replace(/\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g, '$1');
        text = text.replace(/~~([^\s~](?:[^~\n]*[^\s~])?)~~/g, '$1');
        text = text.replace(/(^|[^*\w])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![*\w])/g, '$1$2');
        text = text.replace(/(^|\n)[ \t]*(?:#{1,6}[ \t]+|>[ \t]*|[-*+][ \t]+|\d+\.[ \t]+)/g, '$1');
        return text.replace(/\s+/g, ' ').trim();
      }

      function buildSummaryTitle(rawText) {
        const plain = stripFormattingToPlain(rawText);
        if (!plain) return '富文本';
        let title = plain.length > 14 ? plain.slice(0, 14) + '…' : plain;
        // 后端模板会自动拼成「你发出一条%s消息」，去掉末尾「消息」防叠字
        if (title.endsWith('消息') && title.length > 2) {
          title = title.slice(0, -2);
        }
        return title || '富文本';
      }

      function analyzeRichText(rawText) {
        const text = String(rawText || '').replace(/\r\n?/g, '\n');
        if (!text.trim()) {
          return {
            hasRich: false,
            hasBlockMarkdown: false,
            hasStrongTrigger: false,
            engine: 'none',
            summaryTitle: '富文本'
          };
        }

        const hasFence = FENCE_RE.test(text);
        const hasInlineCode = INLINE_CODE_RE.test(text);
        const hasHeading = HEADING_RE.test(text);
        const hasQuote = QUOTE_RE.test(text);
        const hasTable = TABLE_RE.test(text);
        const listMatches = text.match(LIST_LINE_RE) || [];
        const hasList = listMatches.length >= 1;
        const hasMultiList = listMatches.length >= 2;

        const hasBold = STRONG_BOLD_RE.test(text);
        const hasStrike = STRONG_STRIKE_RE.test(text);
        const hasRed = STRONG_RED_RE.test(text);
        const hasLink = STRONG_LINK_RE.test(text);
        const hasItalic = INLINE_ITALIC_RE.test(text);

        const hasBlockMarkdown = hasFence || hasInlineCode || hasHeading || hasQuote || hasList || hasTable;
        const hasInlineMarks = hasBold || hasStrike || hasRed || hasLink || hasItalic;
        const hasRich = hasBlockMarkdown || hasInlineMarks;

        // 强触发：单行横杠列表或孤立单星号不自动抢发，避免误伤日常日志/算式
        const hasStrongTrigger =
          hasFence ||
          hasInlineCode ||
          hasHeading ||
          hasQuote ||
          hasTable ||
          hasMultiList ||
          hasBold ||
          hasStrike ||
          hasRed ||
          hasLink;

        let engine = 'none';
        if (hasBlockMarkdown) {
          engine = 'markdown';
        } else if (hasInlineMarks) {
          engine = 'marks';
        }

        return {
          hasRich,
          hasBlockMarkdown,
          hasStrongTrigger,
          engine,
          summaryTitle: buildSummaryTitle(text)
        };
      }

      function cloneMarks(marks) {
        if (!Array.isArray(marks) || marks.length === 0) return [];
        return marks.map((m) => (m && typeof m === 'object' ? Object.assign({}, m) : m));
      }

      function appendMark(marks, nextMark) {
        const out = cloneMarks(marks);
        if (nextMark && nextMark.type === 'textStyle') {
          // 合并 color 与 fontSize 到同一个 textStyle mark，避免移动端后一个无 color 的 textStyle 覆盖前一个颜色
          const idx = out.findIndex((m) => m && m.type === 'textStyle');
          if (idx !== -1) {
            const mergedAttrs = Object.assign({}, out[idx].attrs || {}, nextMark.attrs || {});
            const mergedMobile = Object.assign({}, out[idx].attrsForMobile || {}, nextMark.attrsForMobile || {}, mergedAttrs);
            out[idx] = { type: 'textStyle', attrs: mergedAttrs, attrsForMobile: mergedMobile };
            return out;
          }
          const attrs = Object.assign({}, nextMark.attrs || {});
          const attrsForMobile = Object.assign({}, nextMark.attrsForMobile || attrs);
          out.push({ type: 'textStyle', attrs, attrsForMobile });
          return out;
        }
        const exists = out.some((m) => {
          if (!m || m.type !== nextMark.type) return false;
          if (m.type === 'link') {
            return (m.attrs && m.attrs.href) === (nextMark.attrs && nextMark.attrs.href);
          }
          return true;
        });
        if (!exists) out.push(nextMark);
        return out;
      }

      function pushTextNode(nodes, text, marks) {
        if (!text) return;
        const last = nodes.length > 0 ? nodes[nodes.length - 1] : null;
        const marksKey = JSON.stringify(marks || []);
        if (last && last.type === 'text' && JSON.stringify(last.marks || []) === marksKey) {
          last.text += text;
          return;
        }
        const node = { type: 'text', text };
        if (marks && marks.length > 0) {
          node.marks = marks;
        }
        nodes.push(node);
      }

      function findClosingDelim(str, startIdx, delim) {
        let idx = str.indexOf(delim, startIdx);
        while (idx !== -1) {
          if (idx > startIdx && !/\s/.test(str[idx - 1])) {
            return idx;
          }
          idx = str.indexOf(delim, idx + 1);
        }
        return -1;
      }

      function parseInlineToNodes(str, activeMarks, depth) {
        const nodes = [];
        const safeDepth = depth || 0;
        if (!str) return nodes;
        if (safeDepth > 5) {
          pushTextNode(nodes, str, activeMarks);
          return nodes;
        }

        let i = 0;
        const len = str.length;
        let plainBuf = '';
        const flushPlain = () => {
          if (plainBuf) {
            pushTextNode(nodes, plainBuf, activeMarks);
            plainBuf = '';
          }
        };

        while (i < len) {
          const ch = str[i];

          // 1) 超链接 [label](https://...)
          if (ch === '[') {
            const closeBracket = str.indexOf(']', i + 1);
            if (closeBracket > i + 1 && str[closeBracket + 1] === '(') {
              const closeParen = str.indexOf(')', closeBracket + 2);
              if (closeParen > closeBracket + 2) {
                const label = str.slice(i + 1, closeBracket);
                const rawHref = str.slice(closeBracket + 2, closeParen);
                const href = sanitizeLinkHref(rawHref);
                if (href && !/\n/.test(label)) {
                  flushPlain();
                  const linkMark = {
                    type: 'link',
                    attrs: { href, target: '_blank' },
                    attrsForMobile: { href, target: '_blank' }
                  };
                  const innerNodes = parseInlineToNodes(label, appendMark(activeMarks, linkMark), safeDepth + 1);
                  innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
                  i = closeParen + 1;
                  continue;
                }
              }
            }
          }

          // 2) 文字强调色/字号 ==text== 或 ==[color,size]text==
          if (ch === '=' && str[i + 1] === '=' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '=') {
            const end = findClosingDelim(str, i + 2, '==');
            if (end > i + 2) {
              const rawInner = str.slice(i + 2, end);
              let specMatch = rawInner.match(/^\[([a-zA-Z0-9#,_ -]+)\](.+)$/);
              let colorHex = '';
              let fontSize = '';
              let inner = rawInner;
              let isLegacyRed = false;
              if (specMatch) {
                const parsedSpec = parseStyleSpecHeader(specMatch[1]);
                if (parsedSpec.colorHex || parsedSpec.fontSize) {
                  colorHex = parsedSpec.colorHex;
                  fontSize = parsedSpec.fontSize;
                  inner = specMatch[2];
                } else {
                  specMatch = null;
                }
              }
              if (!specMatch) {
                colorHex = RED_ACCENT_HEX;
                isLegacyRed = true;
              }
              flushPlain();
              let nextMarks = activeMarks;
              if (isLegacyRed) {
                nextMarks = appendMark(nextMarks, { type: 'bold' });
              }
              const tsAttrs = {};
              if (colorHex) tsAttrs.color = colorHex;
              if (fontSize) tsAttrs.fontSize = fontSize;
              if (Object.keys(tsAttrs).length > 0) {
                nextMarks = appendMark(nextMarks, {
                  type: 'textStyle',
                  attrs: tsAttrs,
                  attrsForMobile: Object.assign({}, tsAttrs)
                });
              }
              const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
              innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
              i = end + 2;
              continue;
            }
          }

          // 3) 加粗 **text**
          if (ch === '*' && str[i + 1] === '*' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '*') {
            const end = findClosingDelim(str, i + 2, '**');
            if (end > i + 2) {
              flushPlain();
              const nextMarks = appendMark(activeMarks, { type: 'bold' });
              const inner = str.slice(i + 2, end);
              const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
              innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
              i = end + 2;
              continue;
            }
          }

          // 4) 删除线 ~~text~~
          if (ch === '~' && str[i + 1] === '~' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '~') {
            const end = findClosingDelim(str, i + 2, '~~');
            if (end > i + 2) {
              flushPlain();
              const nextMarks = appendMark(activeMarks, { type: 'strike' });
              const inner = str.slice(i + 2, end);
              const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
              innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
              i = end + 2;
              continue;
            }
          }

          // 5) 斜体 *text*（避开乘号/单词内星号）
          if (
            ch === '*' &&
            str[i + 1] !== '*' &&
            (i === 0 || !/[*\w]/.test(str[i - 1])) &&
            i + 1 < len &&
            !/\s/.test(str[i + 1])
          ) {
            let end = str.indexOf('*', i + 1);
            while (end !== -1) {
              if (
                end > i + 1 &&
                !/\s/.test(str[end - 1]) &&
                str[end + 1] !== '*' &&
                (end + 1 >= len || !/\w/.test(str[end + 1]))
              ) {
                break;
              }
              end = str.indexOf('*', end + 1);
            }
            if (end > i + 1) {
              flushPlain();
              const nextMarks = appendMark(activeMarks, { type: 'italic' });
              const inner = str.slice(i + 1, end);
              const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
              innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
              i = end + 1;
              continue;
            }
          }

          plainBuf += ch;
          i += 1;
        }

        flushPlain();
        return nodes;
      }

      function parseMarksDoc(rawText) {
        const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
        const lines = normalized.split('\n');
        const paragraphs = lines.map((line) => {
          if (!line) {
            return { type: 'paragraph', content: [{ type: 'text', text: ' ' }] };
          }
          const nodes = parseInlineToNodes(line, [], 0);
          return {
            type: 'paragraph',
            content: nodes.length > 0 ? nodes : [{ type: 'text', text: line }]
          };
        });
        return {
          type: 'doc',
          content: paragraphs
        };
      }

      // 在 Markdown 引擎下把非代码区域内的 ==[spec]重点== / ==重点== 安全降级为 **重点**，不破坏代码中的 a == b
      function prepareMarkdownText(rawText) {
        const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
        const parts = [];
        const tokenRe = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;
        const styleRe = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/g;
        let lastIdx = 0;
        let match;
        while ((match = tokenRe.exec(normalized)) !== null) {
          if (match.index > lastIdx) {
            const segment = normalized.slice(lastIdx, match.index);
            parts.push(segment.replace(styleRe, '**$1**'));
          }
          parts.push(match[0]);
          lastIdx = match.index + match[0].length;
        }
        if (lastIdx < normalized.length) {
          parts.push(normalized.slice(lastIdx).replace(styleRe, '**$1**'));
        }
        return parts.join('');
      }

      function buildMarkdownDoc(rawText) {
        const mdText = prepareMarkdownText(rawText);
        return {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: mdText,
                  supportMarkdown: true
                }
              ]
            }
          ]
        };
      }

      function isMarkdownBlockLine(line) {
        return (
          /^[ \t]*(?:```|~~~)/.test(line) ||
          /^#{1,6}[ \t]+\S/.test(line) ||
          /^[ \t]*>[ \t]*\S/.test(line) ||
          /^[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/.test(line) ||
          /^[ \t]*\|.*\|[ \t]*$/.test(line)
        );
      }

      // 段落级混排构造：允许同一条消息中同时保留 Markdown 块（标题/引用/列表/代码块）与真实多色/字号 Marks 段落
      function buildHybridDoc(rawText) {
        const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
        const styleLineRe = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/;
        if (!styleLineRe.test(normalized)) {
          return buildMarkdownDoc(normalized);
        }

        const lines = normalized.split('\n');
        const paragraphs = [];
        let mdBuffer = [];
        let inFence = false;
        let fenceMarker = '';

        const flushMdBuffer = () => {
          // 去掉首尾纯空行再落为独立 Markdown 段落
          while (mdBuffer.length > 0 && !mdBuffer[0].trim()) mdBuffer.shift();
          while (mdBuffer.length > 0 && !mdBuffer[mdBuffer.length - 1].trim()) mdBuffer.pop();
          if (mdBuffer.length === 0) return;
          const chunk = prepareMarkdownText(mdBuffer.join('\n'));
          paragraphs.push({
            type: 'paragraph',
            content: [{ type: 'text', text: chunk, supportMarkdown: true }]
          });
          mdBuffer = [];
        };

        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          const fenceOpen = line.match(/^[ \t]*(```|~~~)/);
          if (inFence) {
            mdBuffer.push(line);
            if (fenceOpen && fenceOpen[1] === fenceMarker) {
              inFence = false;
              fenceMarker = '';
            }
            continue;
          }
          if (fenceOpen) {
            inFence = true;
            fenceMarker = fenceOpen[1];
            mdBuffer.push(line);
            continue;
          }

          // 彩色/自定义字号标题行（如 "# ==[purple]发布公告=="）：以加粗 + 标题字号 Marks 段落渲染，保留三端真彩色与大字层级
          const hStyled = line.match(/^(#{1,3})[ \t]+(.+)$/);
          if (hStyled && styleLineRe.test(hStyled[2])) {
            flushMdBuffer();
            const level = hStyled[1].length;
            const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
            const cleanedHeading = hStyled[2].replace(/`([^`\n]+)`/g, '$1');
            const nodes = parseInlineToNodes(cleanedHeading, [{ type: 'bold' }], 0).map((n) => {
              const marks = Array.isArray(n.marks) ? n.marks.slice() : [];
              let tsIdx = -1;
              for (let k = 0; k < marks.length; k += 1) {
                if (marks[k] && marks[k].type === 'textStyle') {
                  tsIdx = k;
                  break;
                }
              }
              if (tsIdx >= 0) {
                const curTs = marks[tsIdx];
                const nextAttrs = Object.assign({}, curTs.attrs || {});
                const nextMob = Object.assign({}, curTs.attrsForMobile || {});
                if (!nextAttrs.fontSize) nextAttrs.fontSize = headingPx;
                if (!nextMob.fontSize) nextMob.fontSize = headingPx;
                marks[tsIdx] = { type: 'textStyle', attrs: nextAttrs, attrsForMobile: nextMob };
              } else {
                marks.push({
                  type: 'textStyle',
                  attrs: { fontSize: headingPx },
                  attrsForMobile: { fontSize: headingPx }
                });
              }
              return { type: 'text', text: n.text, marks };
            });
            paragraphs.push({
              type: 'paragraph',
              content: nodes.length > 0 ? nodes : [{ type: 'text', text: cleanedHeading }]
            });
            continue;
          }

          // 普通段落行若带有颜色/字号标记（且不是块级 Markdown 语法行），单独以 Marks 段落渲染以保留三端真彩色与字号
          if (!isMarkdownBlockLine(line) && styleLineRe.test(line)) {
            flushMdBuffer();
            const cleanedLine = line.replace(/`([^`\n]+)`/g, '$1');
            const nodes = parseInlineToNodes(cleanedLine, [], 0);
            paragraphs.push({
              type: 'paragraph',
              content: nodes.length > 0 ? nodes : [{ type: 'text', text: cleanedLine }]
            });
            continue;
          }

          mdBuffer.push(line);
        }

        flushMdBuffer();
        if (paragraphs.length === 0) {
          return buildMarkdownDoc(normalized);
        }
        return {
          type: 'doc',
          content: paragraphs
        };
      }

      function buildRtcPayload(rawText, forcedEngine) {
        const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
        if (!text) return null;
        const analysis = analyzeRichText(text);
        const engine =
          forcedEngine === 'markdown' || forcedEngine === 'marks'
            ? forcedEngine
            : analysis.engine === 'markdown'
              ? 'markdown'
              : 'marks';

        const doc = engine === 'markdown' ? buildHybridDoc(text) : parseMarksDoc(text);
        return {
          engine,
          payload: {
            mockText: true,
            disableGlobalUrl: true,
            version: 'V2',
            link: '',
            mobileLink: '',
            header: {
              hide: true,
              headerBizTitle: analysis.summaryTitle,
              content: EMPTY_DOC_JSON
            },
            body: {
              hasRichText: true,
              content: JSON.stringify(doc)
            },
            footer: {
              hide: true,
              content: EMPTY_DOC_JSON
            }
          }
        };
      }

      function toggleInlineWrap(selected, prefix, suffix) {
        const pLen = prefix.length;
        const sLen = suffix.length;
        if (selected.length > pLen + sLen && selected.startsWith(prefix) && selected.endsWith(suffix)) {
          return selected.slice(pLen, selected.length - sLen);
        }
        // 保留首尾空白在标记外部，避免生成 "** 文字 **" 导致无法解析
        const leadMatch = selected.match(/^(\s*)/);
        const trailMatch = selected.match(/(\s*)$/);
        const lead = leadMatch ? leadMatch[1] : '';
        const trail = trailMatch ? trailMatch[1] : '';
        const core = selected.slice(lead.length, selected.length - trail.length);
        if (!core) return selected;
        if (core.length > pLen + sLen && core.startsWith(prefix) && core.endsWith(suffix)) {
          return lead + core.slice(pLen, core.length - sLen) + trail;
        }
        return lead + prefix + core + suffix + trail;
      }

      function toggleLinePrefix(selected, linePrefix, stripRe) {
        const lines = selected.split('\n');
        const nonEmpty = lines.filter((l) => l.trim().length > 0);
        const allHave = nonEmpty.length > 0 && nonEmpty.every((l) => stripRe.test(l));
        return lines
          .map((line) => {
            if (!line.trim()) return line;
            return allHave ? line.replace(stripRe, '') : linePrefix + line;
          })
          .join('\n');
      }

      function toggleHeadingPrefix(selected, level) {
        const lines = selected.split('\n');
        const nonEmpty = lines.filter((l) => l.trim().length > 0);
        const anyHeadingRe = /^[ \t]*#{1,6}[ \t]+/;
        if (!level) {
          return lines.map((line) => (line.trim() ? line.replace(anyHeadingRe, '') : line)).join('\n');
        }
        const targetPrefix = '#'.repeat(level) + ' ';
        const exactRe = new RegExp('^[ \\t]*#{' + level + '}[ \\t]+');
        const allSame = nonEmpty.length > 0 && nonEmpty.every((l) => exactRe.test(l));
        return lines
          .map((line) => {
            if (!line.trim()) return line;
            const stripped = line.replace(anyHeadingRe, '');
            return allSame ? stripped : targetPrefix + stripped;
          })
          .join('\n');
      }

      function formatSelectionText(selectedText, action, extra) {
        const selected = String(selectedText || '');
        if (!selected) return '';
        switch (action) {
          case 'h1':
            return toggleHeadingPrefix(selected, 1);
          case 'h2':
            return toggleHeadingPrefix(selected, 2);
          case 'h3':
            return toggleHeadingPrefix(selected, 3);
          case 'p':
            return toggleHeadingPrefix(selected, 0);
          case 'bold':
            return toggleInlineWrap(selected, '**', '**');
          case 'italic':
            return toggleInlineWrap(selected, '*', '*');
          case 'strike':
            return toggleInlineWrap(selected, '~~', '~~');
          case 'red':
            return toggleInlineWrap(selected, '==', '==');
          case 'color': {
            const cId = resolveTextColorId(extra && extra.color);
            const cHex = resolveTextColorHex(extra && extra.color);
            if (!cId && !cHex) {
              return selected.replace(/^==(?:\[[^\]\n]+\])?([\s\S]+)==$/, '$1');
            }
            const tag = buildStyleSpecTag(cId || cHex, '');
            return toggleInlineWrap(selected, '==' + tag, '==');
          }
          case 'size': {
            const sPx = resolveTextSizePx(extra && extra.size);
            if (!sPx) {
              return selected.replace(/^==(?:\[[^\]\n]+\])?([\s\S]+)==$/, '$1');
            }
            const tag = buildStyleSpecTag('', sPx);
            return toggleInlineWrap(selected, '==' + tag, '==');
          }
          case 'code':
            return toggleInlineWrap(selected, '`', '`');
          case 'codeblock': {
            const trimmed = selected.trim();
            if (/^```[\s\S]*```$/.test(trimmed)) {
              return trimmed.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
            }
            return '```\n' + selected.replace(/^\n+|\n+$/g, '') + '\n```';
          }
          case 'list':
            return toggleLinePrefix(selected, '- ', /^[ \t]*[-*+][ \t]+/);
          case 'quote':
            return toggleLinePrefix(selected, '> ', /^[ \t]*>[ \t]?/);
          case 'link': {
            const href = sanitizeLinkHref(extra && extra.url);
            if (!href) return selected;
            const label = selected.trim();
            return '[' + label + '](' + href + ')';
          }
          default:
            return selected;
        }
      }

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function renderMarksNodeToHtml(node) {
        let html = escapeHtml(node && node.text ? node.text : '');
        const marks = (node && node.marks) || [];
        let colorHex = '';
        let fontSize = '';
        let isBold = false;
        let isItalic = false;
        let isStrike = false;
        let linkHref = '';
        for (let i = 0; i < marks.length; i += 1) {
          const m = marks[i];
          if (!m) continue;
          if (m.type === 'textStyle' && m.attrs) {
            if (m.attrs.color) colorHex = m.attrs.color;
            if (m.attrs.fontSize) fontSize = m.attrs.fontSize;
          } else if (m.type === 'bold') isBold = true;
          else if (m.type === 'italic') isItalic = true;
          else if (m.type === 'strike') isStrike = true;
          else if (m.type === 'link' && m.attrs && m.attrs.href) linkHref = m.attrs.href;
        }
        if (isItalic) html = '<em>' + html + '</em>';
        if (isStrike) html = '<del>' + html + '</del>';
        if (isBold) html = '<strong>' + html + '</strong>';
        if (colorHex || fontSize) {
          const attrs = [];
          const styles = [];
          const cId = resolveTextColorId(colorHex);
          if (cId) {
            attrs.push('data-fdt-color="' + cId + '"');
          } else if (colorHex) {
            attrs.push('data-fdt-color="' + escapeHtml(colorHex) + '"');
            styles.push('color:' + escapeHtml(colorHex));
          }
          const sPx = resolveTextSizePx(fontSize);
          if (sPx) {
            attrs.push('data-fdt-size="' + sPx + '"');
            styles.push('font-size:' + sPx);
            styles.push('line-height:1.42');
          }
          if (styles.length > 0) {
            attrs.push('style="' + styles.join(';') + '"');
          }
          html = '<span ' + attrs.join(' ') + '>' + html + '</span>';
        }
        if (linkHref) {
          html = '<a href="' + escapeHtml(linkHref) + '" target="_blank" rel="noopener noreferrer">' + html + '</a>';
        }
        return html;
      }

      function renderInlineMarkdownToHtml(lineText) {
        const str = String(lineText || '');
        if (!str) return '';
        // 用唯一私有区占位符先把行内代码 `code` 保护起来：
        // 1) 避免反引号内部 ** / == / * / ~~ 被二次解析；
        // 2) 允许外层 **...`code`...**、==...`code`...== 跨行内代码正常成对闭合
        const codeTokens = [];
        let tokenPrefix = '\uE000FDTCD';
        while (str.indexOf(tokenPrefix) !== -1) {
          tokenPrefix += '_';
        }
        const masked = str.replace(/`([^`\n]+)`/g, (_, codeBody) => {
          const idx = codeTokens.length;
          codeTokens.push('<code>' + escapeHtml(codeBody) + '</code>');
          return tokenPrefix + idx + '\uE001';
        });
        const nodes = parseInlineToNodes(masked, [], 0);
        let html = nodes.map((n) => renderMarksNodeToHtml(n)).join('');
        if (codeTokens.length > 0) {
          const restoreRe = new RegExp(tokenPrefix + '(\\d+)\uE001', 'g');
          html = html.replace(restoreRe, (_, idxStr) => codeTokens[Number(idxStr)] || '');
        }
        return html;
      }

      function getIndentWidth(ws) {
        let width = 0;
        const s = String(ws || '');
        for (let i = 0; i < s.length; i += 1) {
          width += s[i] === '\t' ? 4 : 1;
        }
        return width;
      }

      function matchMarkdownListLine(line) {
        const ulMatch = line.match(/^([ \t]*)([-*+])[ \t]+(\S[\s\S]*)$/);
        if (ulMatch) {
          return {
            indent: getIndentWidth(ulMatch[1]),
            ordered: false,
            startNum: 1,
            content: ulMatch[3]
          };
        }
        const olMatch = line.match(/^([ \t]*)(\d+)\.[ \t]+(\S[\s\S]*)$/);
        if (olMatch) {
          const num = parseInt(olMatch[2], 10);
          return {
            indent: getIndentWidth(olMatch[1]),
            ordered: true,
            startNum: Number.isFinite(num) && num > 0 ? num : 1,
            content: olMatch[3]
          };
        }
        return null;
      }

      function renderListTreeToHtml(listNode) {
        const tag = listNode.ordered ? 'ol' : 'ul';
        const startAttr = listNode.ordered && listNode.startNum !== 1 ? ' start="' + listNode.startNum + '"' : '';
        const itemsHtml = listNode.items
          .map((item) => {
            const childrenHtml = item.children.map((childList) => renderListTreeToHtml(childList)).join('');
            return '<li>' + renderInlineMarkdownToHtml(item.text) + childrenHtml + '</li>';
          })
          .join('');
        return '<' + tag + startAttr + '>' + itemsHtml + '</' + tag + '>';
      }

      function parseMarkdownListBlock(lines, startIdx) {
        const first = matchMarkdownListLine(lines[startIdx]);
        if (!first) return null;

        const rootList = {
          ordered: first.ordered,
          startNum: first.startNum,
          indent: first.indent,
          items: [{ text: first.content, children: [] }]
        };
        const stack = [rootList];
        let i = startIdx + 1;

        while (i < lines.length) {
          const m = matchMarkdownListLine(lines[i]);
          if (!m) break;

          // 缩进小于根列表基准时结束当前列表块
          if (m.indent < rootList.indent) break;

          let top = stack[stack.length - 1];
          if (m.indent > top.indent) {
            // 开启嵌套子列表，挂在上一级最后一个 li 下
            const parentItem = top.items[top.items.length - 1];
            if (!parentItem) break;
            const subList = {
              ordered: m.ordered,
              startNum: m.startNum,
              indent: m.indent,
              items: [{ text: m.content, children: [] }]
            };
            parentItem.children.push(subList);
            stack.push(subList);
            i += 1;
            continue;
          }

          // 缩进回退：弹出更深层级
          while (stack.length > 1 && m.indent < stack[stack.length - 1].indent) {
            stack.pop();
          }
          top = stack[stack.length - 1];

          // 回到同级但列表类型变化
          if (top.ordered !== m.ordered) {
            if (stack.length === 1) {
              // 顶层无序 <-> 有序切换，交由外层循环开启独立列表
              break;
            }
            // 子层同缩进切换列表类型：回退到父 li 并挂新子列表
            stack.pop();
            const grandTop = stack[stack.length - 1];
            const hostItem = grandTop.items[grandTop.items.length - 1];
            if (!hostItem) break;
            const siblingSubList = {
              ordered: m.ordered,
              startNum: m.startNum,
              indent: m.indent,
              items: [{ text: m.content, children: [] }]
            };
            hostItem.children.push(siblingSubList);
            stack.push(siblingSubList);
            i += 1;
            continue;
          }

          top.items.push({ text: m.content, children: [] });
          i += 1;
        }

        return { html: renderListTreeToHtml(rootList), nextIdx: i };
      }

      function isStructuralMarkdownLine(line) {
        if (!line) return false;
        if (/^[ \t]*(?:```|~~~)[ \t]*[A-Za-z0-9_+#.-]*[ \t]*$/.test(line)) return true;
        if (/^(#{1,6})[ \t]+(.+)$/.test(line)) return true;
        if (/^[ \t]*>[ \t]?/.test(line)) return true;
        if (matchMarkdownListLine(line)) return true;
        return false;
      }

      function markdownToWysiwygHtml(rawText) {
        const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
        if (!normalized) return '<p><br></p>';
        const lines = normalized.split('\n');
        const blocks = [];
        let prevIsStructural = false;
        let i = 0;

        while (i < lines.length) {
          const line = lines[i];

          // 1) 围栏代码块 ```lang ... ```
          const fenceMatch = line.match(/^[ \t]*(```|~~~)[ \t]*([A-Za-z0-9_+#.-]*)[ \t]*$/);
          if (fenceMatch) {
            const marker = fenceMatch[1];
            const lang = fenceMatch[2] || '';
            const codeLines = [];
            i += 1;
            while (i < lines.length) {
              if (lines[i].trim() === marker) {
                i += 1;
                break;
              }
              codeLines.push(lines[i]);
              i += 1;
            }
            const langAttr = lang ? ' data-lang="' + escapeHtml(lang) + '"' : '';
            const codeText = escapeHtml(codeLines.join('\n'));
            blocks.push('<pre data-fdt-block="code"' + langAttr + '><code>' + (codeText || '<br>') + '</code></pre>');
            prevIsStructural = true;
            continue;
          }

          // 2) 标题 # / ## / ###
          const hMatch = line.match(/^(#{1,6})[ \t]+(.+)$/);
          if (hMatch) {
            const level = Math.min(3, hMatch[1].length);
            blocks.push('<h' + level + '>' + renderInlineMarkdownToHtml(hMatch[2]) + '</h' + level + '>');
            prevIsStructural = true;
            i += 1;
            continue;
          }

          // 3) 引用块 > ...
          if (/^[ \t]*>[ \t]?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^[ \t]*>[ \t]?/.test(lines[i])) {
              qLines.push(renderInlineMarkdownToHtml(lines[i].replace(/^[ \t]*>[ \t]?/, '')));
              i += 1;
            }
            blocks.push('<blockquote>' + (qLines.join('<br>') || '<br>') + '</blockquote>');
            prevIsStructural = true;
            continue;
          }

          // 4) 有序 / 无序列表（含多级嵌套子列表与起始序号保留）
          const parsedList = parseMarkdownListBlock(lines, i);
          if (parsedList) {
            blocks.push(parsedList.html);
            prevIsStructural = true;
            i = parsedList.nextIdx;
            continue;
          }

          // 5) 空行与普通段落（与块级元素相邻的单个空行作为块分隔符吞并，避免生成多余 <p><br></p>）
          if (/^[ \t]*$/.test(line)) {
            let j = i + 1;
            while (j < lines.length && /^[ \t]*$/.test(lines[j])) {
              j += 1;
            }
            const blankCount = j - i;
            const nextIsStructural = j < lines.length && isStructuralMarkdownLine(lines[j]);
            const emitCount = prevIsStructural || nextIsStructural ? Math.max(0, blankCount - 1) : blankCount;
            for (let b = 0; b < emitCount; b += 1) {
              blocks.push('<p><br></p>');
            }
            if (emitCount > 0) prevIsStructural = false;
            i = j;
            continue;
          }

          blocks.push('<p>' + renderInlineMarkdownToHtml(line) + '</p>');
          prevIsStructural = false;
          i += 1;
        }

        return blocks.length > 0 ? blocks.join('') : '<p><br></p>';
      }

      function getAttrSafe(el, name) {
        if (!el) return '';
        if (typeof el.getAttribute === 'function') return el.getAttribute(name) || '';
        if (el.attributes && name in el.attributes) return el.attributes[name] || '';
        return '';
      }

      function extractElementTextStyle(el) {
        if (!el || el.nodeType !== 1) return null;
        let colorHex = '';
        let colorId = '';
        let fontSize = '';
        let sizeId = '';
        let isLegacyRed = false;

        const attrColor = getAttrSafe(el, 'data-fdt-color');
        if (attrColor) {
          colorHex = resolveTextColorHex(attrColor);
          colorId = resolveTextColorId(attrColor);
        } else if (getAttrSafe(el, 'data-fdt-red') === '1') {
          colorHex = RED_ACCENT_HEX;
          colorId = 'red';
          isLegacyRed = true;
        }

        const attrSize = getAttrSafe(el, 'data-fdt-size');
        if (attrSize) {
          fontSize = resolveTextSizePx(attrSize);
          sizeId = fontSize;
        } else {
          const styleStrSz = String(getAttrSafe(el, 'style') || '');
          const sm = styleStrSz.match(/(?:^|;)\s*font-size\s*:\s*(\d{1,2}px)/i);
          if (sm) {
            fontSize = resolveTextSizePx(sm[1]);
            sizeId = fontSize;
          }
        }

        if (!colorHex) {
          const styleStr = String(getAttrSafe(el, 'style') || '');
          const cm = styleStr.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6})/i);
          if (cm) {
            colorHex = cm[1].toUpperCase();
            colorId = resolveTextColorId(colorHex);
          }
        }

        if (!colorHex && !fontSize) return null;
        return { colorHex, colorId, fontSize, sizeId, isLegacyRed };
      }

      function serializeInlineDom(node, ctx, activeMarks) {
        if (!node) return '';
        if (node.nodeType === 3) {
          const txt = String(node.nodeValue || '').replace(/\u200B/g, '');
          if (txt) {
            ctx.plainParts.push(txt);
            pushTextNode(ctx.currentParaNodes, txt, activeMarks);
          }
          return txt;
        }
        if (node.nodeType !== 1) return '';

        const tag = String(node.tagName || '').toLowerCase();
        if (tag === 'br') {
          ctx.plainParts.push('\n');
          return '\n';
        }
        if (tag === 'code') {
          ctx.hasBlockMarkdown = true;
          const codeTxt = extractDomRawText(node).replace(/`/g, "'");
          if (codeTxt) {
            ctx.plainParts.push(codeTxt);
            pushTextNode(ctx.currentParaNodes, codeTxt, activeMarks);
          }
          return codeTxt ? '`' + codeTxt + '`' : '';
        }

        let nextMarks = activeMarks;
        let wrapPrefix = '';
        let wrapSuffix = '';
        const elStyle = extractElementTextStyle(node);

        if (tag === 'a') {
          const href = sanitizeLinkHref(getAttrSafe(node, 'href'));
          if (href) {
            ctx.hasInlineStyle = true;
            nextMarks = appendMark(nextMarks, {
              type: 'link',
              attrs: { href, target: '_blank' },
              attrsForMobile: { href, target: '_blank' }
            });
            wrapPrefix = '[';
            wrapSuffix = '](' + href + ')';
          }
        } else if (elStyle) {
          ctx.hasInlineStyle = true;
          if (elStyle.isLegacyRed) {
            nextMarks = appendMark(nextMarks, { type: 'bold' });
          }
          const tsAttrs = {};
          if (elStyle.colorHex) tsAttrs.color = elStyle.colorHex;
          if (elStyle.fontSize) tsAttrs.fontSize = elStyle.fontSize;
          nextMarks = appendMark(nextMarks, {
            type: 'textStyle',
            attrs: tsAttrs,
            attrsForMobile: Object.assign({}, tsAttrs)
          });
          const specTag = buildStyleSpecTag(elStyle.colorId || elStyle.colorHex, elStyle.sizeId || elStyle.fontSize);
          wrapPrefix = '==' + specTag;
          wrapSuffix = '==';
        } else if (tag === 'strong' || tag === 'b') {
          ctx.hasInlineStyle = true;
          nextMarks = appendMark(nextMarks, { type: 'bold' });
          wrapPrefix = '**';
          wrapSuffix = '**';
        } else if (tag === 'em' || tag === 'i') {
          ctx.hasInlineStyle = true;
          nextMarks = appendMark(nextMarks, { type: 'italic' });
          wrapPrefix = '*';
          wrapSuffix = '*';
        } else if (tag === 'del' || tag === 's' || tag === 'strike') {
          ctx.hasInlineStyle = true;
          nextMarks = appendMark(nextMarks, { type: 'strike' });
          wrapPrefix = '~~';
          wrapSuffix = '~~';
        }

        let innerMd = '';
        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i += 1) {
          innerMd += serializeInlineDom(children[i], ctx, nextMarks);
        }
        if (!innerMd) return '';
        if (wrapPrefix && wrapSuffix) {
          if (wrapPrefix === '[') {
            return '[' + innerMd + wrapSuffix;
          }
          // 保留首尾空白在标记外部
          const lead = (innerMd.match(/^(\s*)/) || ['', ''])[1];
          const trail = (innerMd.match(/(\s*)$/) || ['', ''])[1];
          const core = innerMd.slice(lead.length, innerMd.length - trail.length);
          if (!core) return innerMd;
          return lead + wrapPrefix + core + wrapSuffix + trail;
        }
        return innerMd;
      }

      function extractDomRawText(node) {
        if (!node) return '';
        if (node.nodeType === 3) return String(node.nodeValue || '').replace(/\u200B/g, '');
        if (node.nodeType === 1 && String(node.tagName || '').toLowerCase() === 'br') return '\n';
        let out = '';
        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i += 1) {
          out += extractDomRawText(children[i]);
        }
        return out;
      }

      function wysiwygDomToRichModel(rootEl) {
        const ctx = {
          hasBlockMarkdown: false,
          hasInlineStyle: false,
          plainParts: [],
          mdBlocks: [],
          paragraphs: [],
          currentParaNodes: []
        };

        const flushInlinePara = (mdLine) => {
          ctx.mdBlocks.push(mdLine);
          if (ctx.currentParaNodes.length > 0) {
            ctx.paragraphs.push({ type: 'paragraph', content: ctx.currentParaNodes });
          } else {
            ctx.paragraphs.push({ type: 'paragraph', content: [{ type: 'text', text: ' ' }] });
          }
          ctx.currentParaNodes = [];
        };

        const wysiwygBlockTags = new Set(['pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'p', 'div']);
        const hasNestedBlockChild = (el) => {
          const list = (el && el.childNodes) || [];
          for (let i = 0; i < list.length; i += 1) {
            const n = list[i];
            if (n && n.nodeType === 1 && wysiwygBlockTags.has(String(n.tagName || '').toLowerCase())) {
              return true;
            }
          }
          return false;
        };

        const walkBlocks = (container) => {
          if (!container) return;
          const children = container.childNodes || [];
          let inlineBufMd = '';

          const flushLooseInline = () => {
            if (inlineBufMd !== '' || ctx.currentParaNodes.length > 0) {
              flushInlinePara(inlineBufMd.replace(/\n$/, ''));
              inlineBufMd = '';
            }
          };

          const walkElement = (child) => {
            const tag = String(child.tagName || '').toLowerCase();

            if (tag === 'pre') {
              flushLooseInline();
              ctx.hasBlockMarkdown = true;
              const lang = getAttrSafe(child, 'data-lang');
              const rawCode = extractDomRawText(child).replace(/\r\n?/g, '\n').replace(/\n$/, '');
              ctx.plainParts.push(rawCode + '\n');
              ctx.mdBlocks.push('```' + lang + '\n' + rawCode + '\n```');
              return;
            }

            if (/^h[1-6]$/.test(tag)) {
              flushLooseInline();
              const level = Number(tag.slice(1));
              const prefix = '#'.repeat(Math.min(3, Math.max(1, level))) + ' ';
              if (hasNestedBlockChild(child)) {
                let hBuf = '';
                let seenNestedBlock = false;
                const flushHeadingChunk = () => {
                  const clean = hBuf.replace(/\n+/g, ' ').trim();
                  hBuf = '';
                  if (clean) {
                    if (seenNestedBlock) {
                      ctx.plainParts.push('\n');
                      flushInlinePara(clean);
                    } else {
                      ctx.hasBlockMarkdown = true;
                      ctx.plainParts.push('\n');
                      flushInlinePara(prefix + clean);
                    }
                  } else {
                    ctx.currentParaNodes = [];
                  }
                };
                const hc = child.childNodes || [];
                for (let j = 0; j < hc.length; j += 1) {
                  const hn = hc[j];
                  if (!hn) continue;
                  if (hn.nodeType === 1 && wysiwygBlockTags.has(String(hn.tagName || '').toLowerCase())) {
                    flushHeadingChunk();
                    seenNestedBlock = true;
                    walkElement(hn);
                  } else {
                    hBuf += serializeInlineDom(hn, ctx, []);
                  }
                }
                flushHeadingChunk();
                return;
              }
              let hMd = '';
              const hc = child.childNodes || [];
              for (let j = 0; j < hc.length; j += 1) {
                hMd += serializeInlineDom(hc[j], ctx, []);
              }
              const hClean = hMd.replace(/\n+/g, ' ').trim();
              if (!hClean) {
                ctx.currentParaNodes = [];
                return;
              }
              ctx.hasBlockMarkdown = true;
              ctx.plainParts.push('\n');
              flushInlinePara(prefix + hClean);
              return;
            }

            if (tag === 'blockquote') {
              flushLooseInline();
              let qMd = '';
              const qc = child.childNodes || [];
              for (let j = 0; j < qc.length; j += 1) {
                const qn = qc[j];
                if (qn.nodeType === 1 && (qn.tagName.toLowerCase() === 'p' || qn.tagName.toLowerCase() === 'div')) {
                  if (qMd && !qMd.endsWith('\n')) qMd += '\n';
                  const sub = qn.childNodes || [];
                  for (let k = 0; k < sub.length; k += 1) {
                    qMd += serializeInlineDom(sub[k], ctx, []);
                  }
                } else {
                  qMd += serializeInlineDom(qn, ctx, []);
                }
              }
              const cleanQ = qMd.replace(/\n+$/, '');
              if (!cleanQ.trim()) {
                ctx.currentParaNodes = [];
                return;
              }
              ctx.hasBlockMarkdown = true;
              ctx.plainParts.push('\n');
              const quotedLines = cleanQ
                .split('\n')
                .map((l) => '> ' + l)
                .join('\n');
              flushInlinePara(quotedLines);
              return;
            }

            if (tag === 'ul' || tag === 'ol') {
              flushLooseInline();
              ctx.hasBlockMarkdown = true;
              const listLines = [];

              const serializeListElement = (listEl, indentPrefix) => {
                const listTag = String(listEl.tagName || '').toLowerCase();
                const isOrdered = listTag === 'ol';
                const startAttr = parseInt(getAttrSafe(listEl, 'start'), 10);
                let idx = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
                let lastChildIndent = indentPrefix + (isOrdered ? '   ' : '  ');
                const lc = listEl.childNodes || [];

                for (let j = 0; j < lc.length; j += 1) {
                  const li = lc[j];
                  if (!li || li.nodeType !== 1) continue;
                  const liTag = String(li.tagName || '').toLowerCase();

                  // 兼容部分浏览器 contenteditable 将嵌套 ul/ol 直接作为列表子元素的情况
                  if (liTag === 'ul' || liTag === 'ol') {
                    serializeListElement(li, lastChildIndent);
                    continue;
                  }
                  if (liTag !== 'li') continue;

                  const nestedLists = [];
                  let liMd = '';
                  const lic = li.childNodes || [];
                  for (let k = 0; k < lic.length; k += 1) {
                    const sub = lic[k];
                    if (!sub) continue;
                    if (sub.nodeType === 1) {
                      const subTag = String(sub.tagName || '').toLowerCase();
                      if (subTag === 'ul' || subTag === 'ol') {
                        nestedLists.push(sub);
                        continue;
                      }
                      if (subTag === 'p' || subTag === 'div') {
                        let pPiece = '';
                        const subChildren = sub.childNodes || [];
                        for (let m = 0; m < subChildren.length; m += 1) {
                          const sc = subChildren[m];
                          if (sc && sc.nodeType === 1) {
                            const scTag = String(sc.tagName || '').toLowerCase();
                            if (scTag === 'ul' || scTag === 'ol') {
                              nestedLists.push(sc);
                              continue;
                            }
                          }
                          pPiece += serializeInlineDom(sc, ctx, []);
                        }
                        const cleanPiece = pPiece.replace(/\n$/, '');
                        if (cleanPiece) {
                          if (liMd && !liMd.endsWith('\n')) liMd += '\n';
                          liMd += cleanPiece;
                        }
                        continue;
                      }
                    }
                    liMd += serializeInlineDom(sub, ctx, []);
                  }

                  const cleanLi = liMd.replace(/\n+$/, '').trim();
                  const marker = isOrdered ? idx + '. ' : '- ';
                  const childIndent = indentPrefix + ' '.repeat(marker.length);
                  lastChildIndent = childIndent;

                  if (cleanLi) {
                    const subLines = cleanLi.split('\n');
                    listLines.push(indentPrefix + marker + subLines[0]);
                    for (let s = 1; s < subLines.length; s += 1) {
                      listLines.push(childIndent + subLines[s]);
                    }
                    idx += 1;
                    ctx.plainParts.push('\n');
                  } else if (nestedLists.length > 0) {
                    idx += 1;
                  }

                  for (let n = 0; n < nestedLists.length; n += 1) {
                    serializeListElement(nestedLists[n], childIndent);
                  }
                }
              };

              serializeListElement(child, '');
              if (listLines.length > 0) {
                flushInlinePara(listLines.join('\n'));
              }
              return;
            }

            if (tag === 'p' || tag === 'div') {
              flushLooseInline();
              if (hasNestedBlockChild(child)) {
                walkBlocks(child);
                return;
              }
              const pc = child.childNodes || [];
              const onlyBr =
                pc.length === 1 && pc[0].nodeType === 1 && String(pc[0].tagName || '').toLowerCase() === 'br';
              if (onlyBr) {
                ctx.plainParts.push('\n');
                flushInlinePara('');
                return;
              }
              let pMd = '';
              for (let j = 0; j < pc.length; j += 1) {
                pMd += serializeInlineDom(pc[j], ctx, []);
              }
              ctx.plainParts.push('\n');
              flushInlinePara(pMd.replace(/\n$/, ''));
              return;
            }

            if (tag === 'br') {
              flushInlinePara(inlineBufMd.replace(/\n$/, ''));
              inlineBufMd = '';
              ctx.plainParts.push('\n');
              return;
            }

            // 其他内联标签（strong/em/del/span/a/code）
            inlineBufMd += serializeInlineDom(child, ctx, []);
          };

          for (let i = 0; i < children.length; i += 1) {
            const child = children[i];
            if (!child) continue;

            if (child.nodeType === 3) {
              const txt = String(child.nodeValue || '').replace(/\u200B/g, '');
              if (txt) {
                ctx.plainParts.push(txt);
                pushTextNode(ctx.currentParaNodes, txt, []);
                inlineBufMd += txt;
              }
              continue;
            }

            if (child.nodeType !== 1) continue;
            walkElement(child);
          }

          flushLooseInline();
        };

        walkBlocks(rootEl);

        const markdownText = ctx.mdBlocks.join('\n').replace(/\n+$/, '').replace(/^\n+/, '');
        const plainText = ctx.plainParts.join('').replace(/\r\n?/g, '\n').trim();
        const fallbackAna = analyzeRichText(markdownText);

        let engine = 'none';
        if (ctx.hasBlockMarkdown || fallbackAna.engine === 'markdown') {
          engine = 'markdown';
        } else if (ctx.hasInlineStyle || fallbackAna.engine === 'marks') {
          engine = 'marks';
        }

        // 去除末尾多余空段落
        while (
          ctx.paragraphs.length > 1 &&
          ctx.paragraphs[ctx.paragraphs.length - 1].content.length === 1 &&
          ctx.paragraphs[ctx.paragraphs.length - 1].content[0].text === ' '
        ) {
          ctx.paragraphs.pop();
        }

        return {
          plainText,
          markdownText,
          hasBlockMarkdown: ctx.hasBlockMarkdown || fallbackAna.hasBlockMarkdown,
          hasInlineStyle: ctx.hasInlineStyle || fallbackAna.engine === 'marks',
          engine,
          summaryTitle: buildSummaryTitle(markdownText || plainText),
          marksDoc: {
            type: 'doc',
            content:
              ctx.paragraphs.length > 0
                ? ctx.paragraphs
                : [{ type: 'paragraph', content: [{ type: 'text', text: plainText || ' ' }] }]
          }
        };
      }

      function buildRtcPayloadFromWysiwygDom(rootEl, forcedEngine) {
        const model = wysiwygDomToRichModel(rootEl);
        if (!model.plainText && !model.markdownText) return null;
        const engine =
          forcedEngine === 'markdown' || forcedEngine === 'marks'
            ? forcedEngine
            : model.engine === 'markdown'
              ? 'markdown'
              : 'marks';

        const doc =
          engine === 'markdown'
            ? buildHybridDoc(model.markdownText || model.plainText)
            : model.hasInlineStyle
              ? model.marksDoc
              : parseMarksDoc(model.markdownText || model.plainText);

        return {
          engine,
          model,
          payload: {
            mockText: true,
            disableGlobalUrl: true,
            version: 'V2',
            link: '',
            mobileLink: '',
            header: {
              hide: true,
              headerBizTitle: model.summaryTitle,
              content: EMPTY_DOC_JSON
            },
            body: {
              hasRichText: true,
              content: JSON.stringify(doc)
            },
            footer: {
              hide: true,
              content: EMPTY_DOC_JSON
            }
          }
        };
      }

      // ---- 剪贴板富文本 HTML -> 完整 Markdown（绕过企信原生 handlePaste 的 <ol> 截断缺陷） ----

      const CLIPBOARD_SKIP_TAGS = new Set([
        'script',
        'style',
        'noscript',
        'template',
        'svg',
        'button',
        'input',
        'select',
        'textarea',
        'iframe',
        'object',
        'embed',
        'canvas',
        'audio',
        'video',
        'meta',
        'link',
        'title',
        'head'
      ]);

      const CLIPBOARD_BLOCK_TAGS = new Set([
        'p',
        'div',
        'section',
        'article',
        'main',
        'header',
        'footer',
        'aside',
        'nav',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'ul',
        'ol',
        'li',
        'blockquote',
        'pre',
        'table',
        'hr'
      ]);

      function extractCodeBlockLangFromEl(el) {
        if (!el) return '';
        const dataLang = getAttrSafe(el, 'data-lang') || getAttrSafe(el, 'data-language');
        if (dataLang) return String(dataLang).trim();
        const cls = getAttrSafe(el, 'class') || (typeof el.className === 'string' ? el.className : '');
        const m = String(cls || '').match(/(?:^|\s)(?:language|lang)-([A-Za-z0-9_+#.-]+)/i);
        return m ? m[1] : '';
      }

      function extractClipboardCodeRawText(node) {
        if (!node) return '';
        if (node.nodeType === 3) {
          return String(node.nodeValue || '').replace(/\u200B/g, '');
        }
        if (node.nodeType !== 1) return '';
        const tag = String(node.tagName || '').toLowerCase();
        if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';
        if (tag === 'br') return '\n';
        let out = '';
        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i += 1) {
          out += extractClipboardCodeRawText(children[i]);
        }
        return out;
      }

      function findFirstDescendantByTag(el, targetTag) {
        if (!el || !el.childNodes) return null;
        for (let i = 0; i < el.childNodes.length; i += 1) {
          const c = el.childNodes[i];
          if (!c || c.nodeType !== 1) continue;
          if (String(c.tagName || '').toLowerCase() === targetTag) return c;
          const found = findFirstDescendantByTag(c, targetTag);
          if (found) return found;
        }
        return null;
      }

      function collectTableRows(tableEl) {
        const rows = [];
        const walk = (node) => {
          if (!node || !node.childNodes) return;
          for (let i = 0; i < node.childNodes.length; i += 1) {
            const c = node.childNodes[i];
            if (!c || c.nodeType !== 1) continue;
            const tag = String(c.tagName || '').toLowerCase();
            if (tag === 'tr') {
              rows.push(c);
            } else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
              walk(c);
            }
          }
        };
        walk(tableEl);
        return rows;
      }

      function normalizeClipboardInlineText(str) {
        return String(str || '')
          .replace(/\u00A0/g, ' ')
          .replace(/\u200B/g, '')
          .replace(/[\r\n\t]+/g, ' ')
          .replace(/ {2,}/g, ' ');
      }

      function wrapInlineToken(inner, prefix, suffix) {
        if (!inner) return '';
        const lead = (inner.match(/^(\s*)/) || ['', ''])[1];
        const trail = (inner.match(/(\s*)$/) || ['', ''])[1];
        const core = inner.slice(lead.length, inner.length - trail.length);
        if (!core) return inner;
        return lead + prefix + core + suffix + trail;
      }

      function hasBlockDescendantDirect(el) {
        const children = (el && el.childNodes) || [];
        for (let i = 0; i < children.length; i += 1) {
          const c = children[i];
          if (c && c.nodeType === 1 && CLIPBOARD_BLOCK_TAGS.has(String(c.tagName || '').toLowerCase())) {
            return true;
          }
        }
        return false;
      }

      function hasImageElement(node) {
        if (!node) return false;
        if (node.nodeType === 1) {
          const tag = String(node.tagName || '').toLowerCase();
          if (tag === 'img') return true;
          if (CLIPBOARD_SKIP_TAGS.has(tag)) return false;
        }
        const children = (node && node.childNodes) || [];
        for (let i = 0; i < children.length; i += 1) {
          if (hasImageElement(children[i])) return true;
        }
        return false;
      }

      function clipboardDomToMarkdown(rootEl) {
        const emptyRes = {
          markdown: '',
          plainText: '',
          hasStructured: false,
          hasOrderedList: false,
          hasImage: false
        };
        if (!rootEl) return emptyRes;
        if (hasImageElement(rootEl)) {
          return Object.assign({}, emptyRes, { hasImage: true });
        }

        const state = {
          hasStructured: false,
          hasOrderedList: false
        };

        const serializeInline = (node, plainMode) => {
          if (!node) return '';
          if (node.nodeType === 3) {
            return normalizeClipboardInlineText(node.nodeValue || '');
          }
          if (node.nodeType !== 1) return '';
          const tag = String(node.tagName || '').toLowerCase();
          if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';
          if (tag === 'br') return '\n';

          if (tag === 'code') {
            const raw = extractClipboardCodeRawText(node).replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n');
            if (!raw) return '';
            if (!plainMode) state.hasStructured = true;
            if (plainMode) return raw;
            const cleanCode = raw.replace(/\n+/g, ' ');
            if (cleanCode.indexOf('`') === -1) return '`' + cleanCode + '`';
            const pad = cleanCode.startsWith('`') || cleanCode.endsWith('`') ? ' ' : '';
            return '``' + pad + cleanCode + pad + '``';
          }

          let inner = '';
          const children = node.childNodes || [];
          for (let i = 0; i < children.length; i += 1) {
            inner += serializeInline(children[i], plainMode);
          }

          if (tag === 'a') {
            const href = sanitizeLinkHref(getAttrSafe(node, 'href'));
            const textTrim = inner.trim();
            if (!textTrim) return href || '';
            if (!href || plainMode) return inner;
            if (textTrim === href || textTrim === href.replace(/\/$/, '') || href === textTrim + '/') {
              return inner;
            }
            state.hasStructured = true;
            return '[' + textTrim + '](' + href + ')';
          }

          if (plainMode) return inner;

          if (tag === 'strong' || tag === 'b') {
            if (inner.trim()) state.hasStructured = true;
            return wrapInlineToken(inner, '**', '**');
          }
          if (tag === 'em' || tag === 'i') {
            if (inner.trim()) state.hasStructured = true;
            return wrapInlineToken(inner, '*', '*');
          }
          if (tag === 'del' || tag === 's' || tag === 'strike') {
            if (inner.trim()) state.hasStructured = true;
            return wrapInlineToken(inner, '~~', '~~');
          }
          return inner;
        };

        const serializeInlineList = (nodes, plainMode) => {
          let out = '';
          for (let i = 0; i < nodes.length; i += 1) {
            out += serializeInline(nodes[i], plainMode);
          }
          return out
            .split('\n')
            .map((line) => line.replace(/[ ]{2,}/g, ' ').trim())
            .join('\n')
            .trim();
        };

        const serializeList = (listEl, indentPrefix, plainMode) => {
          const listTag = String(listEl.tagName || '').toLowerCase();
          const isOrdered = listTag === 'ol';
          if (isOrdered) state.hasOrderedList = true;
          const startAttr = parseInt(getAttrSafe(listEl, 'start'), 10);
          let idx = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
          let lastChildIndent = indentPrefix + (isOrdered ? '   ' : '  ');
          const lines = [];
          const children = listEl.childNodes || [];

          for (let i = 0; i < children.length; i += 1) {
            const child = children[i];
            if (!child || child.nodeType !== 1) continue;
            const cTag = String(child.tagName || '').toLowerCase();
            if (cTag === 'ul' || cTag === 'ol') {
              const nested = serializeList(child, lastChildIndent, plainMode);
              if (nested.length > 0) lines.push.apply(lines, nested);
              continue;
            }
            if (cTag !== 'li') continue;

            const itemParts = [];
            const inlineBuf = [];
            const nestedBlocks = [];

            const flushItemInline = () => {
              if (inlineBuf.length === 0) return;
              const text = serializeInlineList(inlineBuf, plainMode);
              inlineBuf.length = 0;
              if (text) itemParts.push(text);
            };

            const liChildren = child.childNodes || [];
            for (let j = 0; j < liChildren.length; j += 1) {
              const sub = liChildren[j];
              if (!sub) continue;
              if (sub.nodeType === 1) {
                const subTag = String(sub.tagName || '').toLowerCase();
                if (CLIPBOARD_SKIP_TAGS.has(subTag)) continue;
                if (subTag === 'ul' || subTag === 'ol') {
                  flushItemInline();
                  nestedBlocks.push({ type: 'list', el: sub });
                  continue;
                }
                if (subTag === 'p' || subTag === 'div') {
                  flushItemInline();
                  if (hasBlockDescendantDirect(sub)) {
                    const subLines = convertBlocks(sub, plainMode);
                    if (subLines.length > 0) {
                      itemParts.push(subLines.join('\n'));
                    }
                  } else {
                    const pText = serializeInlineList(sub.childNodes || [], plainMode);
                    if (pText) itemParts.push(pText);
                  }
                  continue;
                }
                if (subTag === 'pre' || subTag === 'blockquote') {
                  flushItemInline();
                  const blk = convertSingleBlock(sub, plainMode);
                  if (blk) itemParts.push(blk);
                  continue;
                }
              }
              inlineBuf.push(sub);
            }
            flushItemInline();

            const marker = isOrdered ? idx + '. ' : '- ';
            const childIndent = indentPrefix + ' '.repeat(marker.length);
            lastChildIndent = childIndent;

            const bodyText = itemParts.join('\n').trim();
            if (bodyText) {
              if (!plainMode) state.hasStructured = true;
              const bodyLines = bodyText.split('\n');
              lines.push(indentPrefix + marker + bodyLines[0]);
              for (let k = 1; k < bodyLines.length; k += 1) {
                lines.push(childIndent + bodyLines[k]);
              }
              idx += 1;
            } else if (nestedBlocks.length > 0) {
              idx += 1;
            }

            for (let n = 0; n < nestedBlocks.length; n += 1) {
              const subLines = serializeList(nestedBlocks[n].el, childIndent, plainMode);
              if (subLines.length > 0) lines.push.apply(lines, subLines);
            }
          }
          return lines;
        };

        const convertSingleBlock = (el, plainMode) => {
          const tag = String(el.tagName || '').toLowerCase();
          if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';

          if (tag === 'pre') {
            const codeChild = findFirstDescendantByTag(el, 'code');
            const lang = extractCodeBlockLangFromEl(codeChild) || extractCodeBlockLangFromEl(el);
            const rawCode = extractClipboardCodeRawText(codeChild || el)
              .replace(/\r\n?/g, '\n')
              .replace(/^\n+|\n+$/g, '');
            if (!rawCode) return '';
            if (!plainMode) state.hasStructured = true;
            if (plainMode) return rawCode;
            const fence = rawCode.indexOf('```') !== -1 ? '~~~' : '```';
            return fence + lang + '\n' + rawCode + '\n' + fence;
          }

          if (/^h[1-6]$/.test(tag)) {
            const text = serializeInlineList(el.childNodes || [], plainMode).replace(/\n+/g, ' ').trim();
            if (!text) return '';
            if (!plainMode) state.hasStructured = true;
            if (plainMode) return text;
            const level = Number(tag.slice(1));
            return '#'.repeat(Math.min(6, Math.max(1, level))) + ' ' + text;
          }

          if (tag === 'blockquote') {
            const innerBlocks = convertBlocks(el, plainMode);
            if (innerBlocks.length === 0) return '';
            if (!plainMode) state.hasStructured = true;
            const joined = innerBlocks.join('\n');
            if (plainMode) return joined;
            return joined
              .split('\n')
              .map((l) => (l ? '> ' + l : '>'))
              .join('\n');
          }

          if (tag === 'ul' || tag === 'ol') {
            const listLines = serializeList(el, '', plainMode);
            return listLines.join('\n');
          }

          if (tag === 'table') {
            const trs = collectTableRows(el);
            if (trs.length === 0) return '';
            const matrix = [];
            for (let r = 0; r < trs.length; r += 1) {
              const cells = [];
              const trChildren = trs[r].childNodes || [];
              for (let c = 0; c < trChildren.length; c += 1) {
                const cell = trChildren[c];
                if (!cell || cell.nodeType !== 1) continue;
                const cTag = String(cell.tagName || '').toLowerCase();
                if (cTag !== 'th' && cTag !== 'td') continue;
                const val = serializeInlineList(cell.childNodes || [], plainMode)
                  .replace(/\n+/g, ' ')
                  .replace(/\|/g, '\\|')
                  .trim();
                cells.push(val);
              }
              if (cells.length > 0) matrix.push(cells);
            }
            if (matrix.length === 0) return '';
            if (!plainMode) state.hasStructured = true;
            if (plainMode) {
              return matrix.map((row) => row.join(' | ')).join('\n');
            }
            const colCount = Math.max.apply(
              null,
              matrix.map((row) => row.length)
            );
            const padRow = (row) => {
              const out = row.slice();
              while (out.length < colCount) out.push('');
              return '| ' + out.join(' | ') + ' |';
            };
            const sep = '| ' + new Array(colCount).fill('---').join(' | ') + ' |';
            const tableLines = [padRow(matrix[0]), sep];
            for (let r = 1; r < matrix.length; r += 1) {
              tableLines.push(padRow(matrix[r]));
            }
            return tableLines.join('\n');
          }

          if (tag === 'hr') {
            if (!plainMode) state.hasStructured = true;
            return plainMode ? '---' : '---';
          }

          if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') {
            if (hasBlockDescendantDirect(el)) {
              return convertBlocks(el, plainMode).join('\n\n');
            }
            return serializeInlineList(el.childNodes || [], plainMode);
          }

          return serializeInlineList(el.childNodes || [], plainMode);
        };

        const convertBlocks = (container, plainMode) => {
          const blocks = [];
          const inlineBuf = [];
          const flushLoose = () => {
            if (inlineBuf.length === 0) return;
            const txt = serializeInlineList(inlineBuf, plainMode);
            inlineBuf.length = 0;
            if (txt) blocks.push(txt);
          };

          const children = (container && container.childNodes) || [];
          for (let i = 0; i < children.length; i += 1) {
            const c = children[i];
            if (!c) continue;
            if (c.nodeType === 3) {
              if (String(c.nodeValue || '').trim()) {
                inlineBuf.push(c);
              } else if (inlineBuf.length > 0) {
                inlineBuf.push(c);
              }
              continue;
            }
            if (c.nodeType !== 1) continue;
            const tag = String(c.tagName || '').toLowerCase();
            if (CLIPBOARD_SKIP_TAGS.has(tag)) continue;

            if (CLIPBOARD_BLOCK_TAGS.has(tag)) {
              flushLoose();
              if (
                (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') &&
                hasBlockDescendantDirect(c)
              ) {
                const subBlocks = convertBlocks(c, plainMode);
                for (let k = 0; k < subBlocks.length; k += 1) {
                  if (subBlocks[k]) blocks.push(subBlocks[k]);
                }
              } else {
                const blk = convertSingleBlock(c, plainMode);
                if (blk) blocks.push(blk);
              }
            } else {
              inlineBuf.push(c);
            }
          }
          flushLoose();
          return blocks;
        };

        const mdBlocks = convertBlocks(rootEl, false);
        const markdown = mdBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
        const plainBlocks = convertBlocks(rootEl, true);
        const plainText = plainBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();

        return {
          markdown,
          plainText,
          hasStructured: state.hasStructured,
          hasOrderedList: state.hasOrderedList,
          hasImage: false
        };
      }

      function clipboardHtmlToMarkdown(html, DomParserCtor) {
        const emptyRes = {
          markdown: '',
          plainText: '',
          hasStructured: false,
          hasOrderedList: false,
          hasImage: false
        };
        const rawHtml = String(html || '').trim();
        if (!rawHtml) return emptyRes;
        // 企信内部复制的图文混排（inner-img）或带 <img> 的片段交给企信原生通道处理
        if (/inner-img/i.test(rawHtml) || /<img(?:\s|>)/i.test(rawHtml)) {
          return Object.assign({}, emptyRes, { hasImage: true });
        }
        const ParserClass = DomParserCtor || (typeof DOMParser === 'function' ? DOMParser : null);
        if (!ParserClass) return emptyRes;
        try {
          const parsed = new ParserClass().parseFromString(rawHtml, 'text/html');
          if (!parsed || !parsed.body) return emptyRes;
          return clipboardDomToMarkdown(parsed.body);
        } catch (e) {
          return emptyRes;
        }
      }

      return {
        RED_ACCENT_HEX,
        EMPTY_DOC_JSON,
        DEFAULT_FONT_SIZE,
        MIN_FONT_SIZE,
        MAX_FONT_SIZE,
        TEXT_COLOR_PALETTE,
        clampFontSizeNumber,
        resolveTextColorHex,
        resolveTextColorId,
        resolveTextSizePx,
        resolveTextSizeNumber,
        resolveTextSizeId,
        sanitizeLinkHref,
        stripFormattingToPlain,
        buildSummaryTitle,
        analyzeRichText,
        parseInlineToNodes,
        parseMarksDoc,
        prepareMarkdownText,
        buildMarkdownDoc,
        buildHybridDoc,
        buildRtcPayload,
        formatSelectionText,
        escapeHtml,
        renderInlineMarkdownToHtml,
        markdownToWysiwygHtml,
        wysiwygDomToRichModel,
        buildRtcPayloadFromWysiwygDom,
        clipboardDomToMarkdown,
        clipboardHtmlToMarkdown
      };
    })();
  },

  'qx-rich-ui': function (module, exports, require) {
    /**
     * Portions ported from "纷享销客暗色主题（护眼深色模式）" / Fxiaoke Dark Theme (v1.15.5)
     * License: MIT (https://github.com/fxiaoke-dark-theme)
     *
     * 企信富文本实时预览（WYSIWYG）与源码双向编辑层 + 选区浮动条 + 智能双引擎发送控制器：
     * - 已移除全局 __fdtQxRichUi / __fdtQxRichParser 依赖，改为通过 options.parser 注入；
     * - 支持 richTextEnabled / richTextWysiwyg / richTextPasteConvert / richTextBadge 实时热开关；
     * - 集成共享 sendCoordinator 统一仲裁自动 @Bot 与富文本发送；
     * - 使用 --he-* 主题令牌并响应 data-he-mode（兼容 data-fdt-theme）深浅色实时切换。
     */
    module.exports = (function () {
      'use strict';

      const { readThemeState, injectStyle, removeStyle } = require('./settings');

      const BUBBLE_HOST_ID = 'fs-dev-qx-rich-bubble-host';
      const WYSIWYG_STYLE_ID = 'fs-dev-qx-wysiwyg-style';
      const WYSIWYG_CLASS = 'fs-dev-qx-wysiwyg';
      const BADGE_HOST_CLASS = 'fs-dev-qx-rich-badge-host';
      const HIDDEN_ATTR = 'data-fs-dev-wysiwyg-hidden';
      const SEND_EVENT = 'fdt:qx-rich-send';
      const RESULT_EVENT = 'fdt:qx-rich-result';
      const QUERY_EVENT = 'fdt:qx-rich-query';
      const QUERY_RESULT_EVENT = 'fdt:qx-rich-query-result';
      // 内部程序写回原生 ProseMirror 时使用的 paste 守卫，防止被自身 onPaste 拦截弹回所见即所得
      let isInternalPasteDispatch = false;

      const NATIVE_EDITOR_SELECTOR = [
        '.j-tiptap-editor .ProseMirror[contenteditable="true"]',
        '.j-tiptap-editor[contenteditable="true"]',
        '.f-qx-send-wrapper [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
        '.f-qx-send-box [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
        '.send-box [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
        '.msg-edit-area[contenteditable="true"]',
        'textarea.j-tiptap-editor',
        '.f-qx-send-wrapper textarea'
      ].join(', ');

      function isElementVisible(el, win) {
        if (!el || el.nodeType !== 1) return false;
        if (el.hidden) return false;
        try {
          const style = win.getComputedStyle(el);
          if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
          }
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        } catch (e) {
          return false;
        }
      }

      function findSendBox(el) {
        if (!el || typeof el.closest !== 'function') return null;
        const direct = el.closest('.f-qx-send-wrapper, .f-qx-send-box, .send-box, .j-send-box, .chat-send-box, .qx-send-box');
        if (direct && direct.querySelector('.btn-send')) return direct;
        let cur = el.parentElement;
        let depth = 0;
        while (cur && depth < 8) {
          if (cur.querySelector && cur.querySelector('.btn-send')) {
            return cur;
          }
          cur = cur.parentElement;
          depth += 1;
        }
        return null;
      }

      function findNativeEditorInSendBox(sendBox) {
        if (!sendBox || typeof sendBox.querySelector !== 'function') return null;
        return sendBox.querySelector(NATIVE_EDITOR_SELECTOR);
      }

      function findNativeHostElement(sendBox) {
        if (!sendBox) return null;
        const tiptapHost = sendBox.querySelector('.j-tiptap-editor');
        if (tiptapHost) return tiptapHost;
        return findNativeEditorInSendBox(sendBox);
      }

      function findAnyQxEditor(node) {
        if (!node) return null;
        const el = node.nodeType === 1 ? node : node.parentElement;
        if (!el || typeof el.closest !== 'function') return null;
        const wysiwyg = el.closest('.' + WYSIWYG_CLASS);
        if (wysiwyg) {
          const sendBox = findSendBox(wysiwyg);
          if (!sendBox) return null;
          return { editor: wysiwyg, sendBox, isWysiwyg: true };
        }
        const nativeEd = el.closest(NATIVE_EDITOR_SELECTOR);
        if (!nativeEd) return null;
        const sendBox = findSendBox(nativeEd);
        if (!sendBox) return null;
        return { editor: nativeEd, sendBox, isWysiwyg: false };
      }

      function extractNodeText(node) {
        if (!node) return '';
        if (node.nodeType === 3) {
          return (node.nodeValue || '').replace(/\u200B/g, '');
        }
        if (node.nodeType === 1) {
          const tag = node.tagName.toLowerCase();
          if (tag === 'br') {
            if (node.classList && node.classList.contains('ProseMirror-trailingBreak')) {
              return '';
            }
            return '\n';
          }
        } else if (node.nodeType !== 11 && !node.childNodes) {
          return '';
        }
        let out = '';
        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i += 1) {
          out += extractNodeText(children[i]);
        }
        return out;
      }

      function extractContainerLinesText(container) {
        if (!container) return '';
        const children = container.childNodes;
        if (!children || children.length === 0) return '';

        const blockTags = new Set(['p', 'div', 'li', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
        let hasBlockChild = false;
        for (let i = 0; i < children.length; i += 1) {
          const c = children[i];
          if (c.nodeType === 1 && blockTags.has(c.tagName.toLowerCase())) {
            hasBlockChild = true;
            break;
          }
        }

        if (!hasBlockChild) {
          return extractNodeText(container).replace(/\r\n?/g, '\n');
        }

        const lines = [];
        let inlineBuf = '';
        const flushInline = () => {
          if (inlineBuf !== '') {
            lines.push(inlineBuf.replace(/\n$/, ''));
            inlineBuf = '';
          }
        };

        for (let i = 0; i < children.length; i += 1) {
          const c = children[i];
          if (c.nodeType === 3) {
            inlineBuf += (c.nodeValue || '').replace(/\u200B/g, '');
          } else if (c.nodeType === 1) {
            const tag = c.tagName.toLowerCase();
            if (blockTags.has(tag)) {
              flushInline();
              const onlyBr =
                c.childNodes.length === 1 &&
                c.childNodes[0].nodeType === 1 &&
                c.childNodes[0].tagName.toLowerCase() === 'br';
              if (onlyBr) {
                lines.push('');
              } else {
                lines.push(extractContainerLinesText(c).replace(/\n$/, ''));
              }
            } else if (tag === 'br') {
              if (c.classList && c.classList.contains('ProseMirror-trailingBreak')) {
                continue;
              }
              flushInline();
              if (lines.length === 0 || (i > 0 && children[i - 1].nodeType === 1 && children[i - 1].tagName.toLowerCase() === 'br')) {
                lines.push('');
              }
            } else {
              inlineBuf += extractNodeText(c);
            }
          }
        }
        flushInline();
        return lines.join('\n').replace(/\r\n?/g, '\n');
      }

      function extractEditorText(editor) {
        if (!editor) return '';
        if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
          return String(editor.value || '').replace(/\r\n?/g, '\n');
        }
        return extractContainerLinesText(editor).replace(/\n$/, '');
      }

      function extractRangeText(range, sel) {
        if (range && typeof range.cloneContents === 'function') {
          try {
            const frag = range.cloneContents();
            const extracted = extractContainerLinesText(frag).replace(/\r\n?/g, '\n');
            if (extracted) return extracted;
          } catch (e) {}
        }
        if (sel && typeof sel.toString === 'function') {
          return String(sel.toString() || '').replace(/\r\n?/g, '\n');
        }
        return range ? String(range.toString() || '').replace(/\r\n?/g, '\n') : '';
      }

      // 在内存中精确计算「原编辑器内容中仅替换当前选区后的完整文本」，完全不修改原生 Tiptap DOM，零吞字风险
      function computeReplacedFullText(editor, range, replacement, doc) {
        if (!editor || !range) return replacement;
        try {
          const beforeRange = doc.createRange();
          beforeRange.selectNodeContents(editor);
          beforeRange.setEnd(range.startContainer, range.startOffset);

          const afterRange = doc.createRange();
          afterRange.selectNodeContents(editor);
          afterRange.setStart(range.endContainer, range.endOffset);

          const beforeText = extractContainerLinesText(beforeRange.cloneContents()).replace(/\r\n?/g, '\n');
          const afterText = extractContainerLinesText(afterRange.cloneContents()).replace(/\r\n?/g, '\n');

          // 处理块级容器切分边界：若前后分别处于独立块段落且选区本身占满整行，保留块间换行
          const startBlock = closestBlockIn(range.startContainer, editor);
          const endBlock = closestBlockIn(range.endContainer, editor);
          const needLeadingNl =
            beforeText &&
            !beforeText.endsWith('\n') &&
            startBlock &&
            isRangeAtStartOfBlock(range, startBlock, doc);
          const needTrailingNl =
            afterText &&
            !afterText.startsWith('\n') &&
            endBlock &&
            isRangeAtEndOfBlock(range, endBlock, doc);

          return (
            beforeText +
            (needLeadingNl ? '\n' : '') +
            replacement +
            (needTrailingNl ? '\n' : '') +
            afterText
          );
        } catch (e) {
          return extractEditorText(editor);
        }
      }

      function closestBlockIn(node, root) {
        const blocks = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
        let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
        while (cur && cur !== root) {
          if (blocks.has(cur.tagName)) return cur;
          cur = cur.parentElement;
        }
        return null;
      }

      function isRangeAtStartOfBlock(range, block, doc) {
        try {
          const r = doc.createRange();
          r.selectNodeContents(block);
          r.setEnd(range.startContainer, range.startOffset);
          return r.toString().replace(/\u200B/g, '').length === 0;
        } catch (e) {
          return false;
        }
      }

      function isRangeAtEndOfBlock(range, block, doc) {
        try {
          const r = doc.createRange();
          r.selectNodeContents(block);
          r.setStart(range.endContainer, range.endOffset);
          return r.toString().replace(/\u200B/g, '').length === 0;
        } catch (e) {
          return false;
        }
      }

      function stripCodeForAtCheck(rawText) {
        return String(rawText || '')
          .replace(/```[\s\S]*?```/g, ' ')
          .replace(/~~~[\s\S]*?~~~/g, ' ')
          .replace(/`[^`\n]+`/g, ' ');
      }

      function inspectSafetyBlock(nativeEditor, sendBox, rawText, win, doc, sendCoordinator) {
        if (sendCoordinator && typeof sendCoordinator.getBotBlockInfo === 'function') {
          const botBlock = sendCoordinator.getBotBlockInfo();
          if (botBlock && botBlock.blocked) {
            return botBlock;
          }
        }
        if (!sendBox) return { blocked: false, reason: '', label: '' };

        if (nativeEditor && nativeEditor.querySelector && nativeEditor.querySelector('img')) {
          return { blocked: true, reason: 'img', label: '图文·原版' };
        }
        const fileItems = sendBox.querySelectorAll('.j-send-files li, .upload-file-area li, .j-upload-file-area li, .file-list li');
        if (fileItems && fileItems.length > 0) {
          return { blocked: true, reason: 'file', label: '附件·原版' };
        }

        const chatContainer = sendBox.parentElement || doc;
        const replyBoard =
          sendBox.querySelector('.msg-reply-board') ||
          (chatContainer && chatContainer.querySelector('.f-qx-message-bridge-area .msg-reply-board, .msg-reply-board'));
        if (replyBoard && isElementVisible(replyBoard, win) && (replyBoard.textContent || '').trim().length > 0) {
          return { blocked: true, reason: 'reply', label: '引用·原版' };
        }

        if (
          nativeEditor &&
          nativeEditor.querySelector &&
          nativeEditor.querySelector('.at-item, .at-user, [data-type="mention"], [data-mention], span.mention')
        ) {
          return { blocked: true, reason: 'at', label: '含@·原版' };
        }
        const atPanel = doc.querySelector('.f-qx-at-panel, .atwho-view');
        if (atPanel && isElementVisible(atPanel, win)) {
          return { blocked: true, reason: 'at-menu', label: '含@·原版' };
        }
        const cleanText = stripCodeForAtCheck(rawText);
        if (/(?:^|[\s，。！？；：、(\[【（])@[\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_.-]{0,28}/.test(cleanText)) {
          return { blocked: true, reason: 'at', label: '含@·原版' };
        }

        return { blocked: false, reason: '', label: '' };
      }

      function isAtMenuVisible(doc, win) {
        const panels = doc.querySelectorAll('.f-qx-at-panel, .atwho-view, .qx-at-trigger-menu');
        for (let i = 0; i < panels.length; i += 1) {
          if (isElementVisible(panels[i], win)) return true;
        }
        return false;
      }

      function clearNativeEditor(editor, doc) {
        if (!editor) return;
        if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
          editor.value = '';
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        try {
          editor.focus();
          const sel = doc.getSelection && doc.getSelection();
          if (sel) {
            const range = doc.createRange();
            range.selectNodeContents(editor);
            sel.removeAllRanges();
            sel.addRange(range);
            if (typeof doc.execCommand === 'function') {
              doc.execCommand('delete', false);
            }
          }
        } catch (e) {}

        if (extractEditorText(editor).trim().length > 0) {
          editor.innerHTML = '';
        }
        try {
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        } catch (e) {}
      }

      // 安全把纯文本写回企信原生编辑器（ProseMirror 优先走高优先级 paste 通道避免吞字）
      function writeTextToNativeEditor(editor, text, doc) {
        if (!editor) return;
        clearNativeEditor(editor, doc);
        const val = String(text || '');
        if (!val) return;
        if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
          editor.value = val;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        editor.focus();
        try {
          const sel = doc.getSelection && doc.getSelection();
          if (sel) {
            const r = doc.createRange();
            r.selectNodeContents(editor);
            r.collapse(false);
            sel.removeAllRanges();
            sel.addRange(r);
          }
          doc.dispatchEvent(new Event('selectionchange'));
        } catch (e) {}
        if (
          editor.classList &&
          editor.classList.contains('ProseMirror') &&
          typeof DataTransfer === 'function' &&
          typeof ClipboardEvent === 'function'
        ) {
          try {
            const dt = new DataTransfer();
            dt.setData('text/plain', val);
            const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
            isInternalPasteDispatch = true;
            try {
              editor.dispatchEvent(evt);
            } finally {
              isInternalPasteDispatch = false;
            }
            if (evt.defaultPrevented) {
              const written = extractEditorText(editor);
              if (!val.includes('\n') || written.includes('\n') || !written.trim()) {
                return;
              }
              clearNativeEditor(editor, doc);
            }
          } catch (e) {
            isInternalPasteDispatch = false;
          }
        }
        try {
          const lines = val.split('\n');
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i]) doc.execCommand('insertText', false, lines[i]);
            if (i < lines.length - 1) {
              if (!doc.execCommand('insertLineBreak', false)) {
                doc.execCommand('insertText', false, '\n');
              }
            }
          }
        } catch (e) {
          editor.textContent = val;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }

      // 在企信原生编辑器当前光标处插入纯文本（仅带 text/plain，不清空已有 @提及/文本，避免触发企信原生 <ol> 截断）
      function insertPlainTextToNativeEditor(editor, text, doc) {
        if (!editor) return;
        const val = String(text || '').replace(/\r\n?/g, '\n');
        if (!val) return;
        if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
          const start = typeof editor.selectionStart === 'number' ? editor.selectionStart : editor.value.length;
          const end = typeof editor.selectionEnd === 'number' ? editor.selectionEnd : editor.value.length;
          editor.value = editor.value.slice(0, start) + val + editor.value.slice(end);
          editor.selectionStart = editor.selectionEnd = start + val.length;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        editor.focus();
        if (
          editor.classList &&
          editor.classList.contains('ProseMirror') &&
          typeof DataTransfer === 'function' &&
          typeof ClipboardEvent === 'function'
        ) {
          try {
            const dt = new DataTransfer();
            dt.setData('text/plain', val);
            const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
            isInternalPasteDispatch = true;
            try {
              editor.dispatchEvent(evt);
            } finally {
              isInternalPasteDispatch = false;
            }
            if (evt.defaultPrevented) return;
          } catch (e) {
            isInternalPasteDispatch = false;
          }
        }
        try {
          const lines = val.split('\n');
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i]) doc.execCommand('insertText', false, lines[i]);
            if (i < lines.length - 1) {
              if (!doc.execCommand('insertLineBreak', false)) {
                doc.execCommand('insertText', false, '\n');
              }
            }
          }
        } catch (e) {}
      }

      function getUnsafePageWindow() {
        try {
          if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.__messageCache) {
            return unsafeWindow;
          }
        } catch (e) {}
        return null;
      }

      function findQxHelperDirect(pageWin) {
        try {
          const sea = pageWin.seajs;
          if (sea && sea.cache && typeof sea.cache === 'object') {
            const keys = Object.keys(sea.cache);
            for (let i = 0; i < keys.length; i += 1) {
              const exp = sea.cache[keys[i]] && sea.cache[keys[i]].exports;
              if (exp && typeof exp.getOpenedChatId === 'function' && typeof exp.getHotkey === 'function') {
                return exp;
              }
            }
          }
        } catch (e) {}
        return null;
      }

      function readHotkeyFromDom(doc) {
        if (!doc || typeof doc.querySelector !== 'function') return null;
        try {
          const checkedRadio = doc.querySelector('.send-hotkey-wrapper .el-radio__input.is-checked');
          if (checkedRadio) {
            const radioRoot = (checkedRadio.closest && checkedRadio.closest('.el-radio, label')) || checkedRadio.parentElement;
            const labelText = (radioRoot && radioRoot.textContent ? radioRoot.textContent : '').replace(/\s+/g, '');
            if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(labelText)) return 1;
            if (/enter/i.test(labelText)) return 0;
          }
          const activeItem = doc.querySelector('.send-hotkey-wrapper .state-active');
          if (activeItem) {
            const txt = (activeItem.textContent || '').replace(/\s+/g, '');
            if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(txt)) return 1;
            if (/enter/i.test(txt)) return 0;
          }
        } catch (e) {}
        return null;
      }

      function readHotkeyDirect(pageWin, doc) {
        const helper = findQxHelperDirect(pageWin);
        if (helper) {
          try {
            const v = helper.getHotkey();
            if (v === 0 || v === 1 || v === '0' || v === '1') return Number(v);
          } catch (e) {}
        }
        const domVal = readHotkeyFromDom(doc || (pageWin && pageWin.document));
        if (domVal === 0 || domVal === 1) return domVal;
        try {
          const raw = pageWin.localStorage && pageWin.localStorage.getItem('sendHotkey');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && (parsed.val === 0 || parsed.val === 1 || parsed.val === '0' || parsed.val === '1')) {
              return Number(parsed.val);
            }
          }
        } catch (e) {}
        return 0;
      }

      function readActiveChatIdDirect(pageWin, doc) {
        const helper = findQxHelperDirect(pageWin);
        if (helper) {
          try {
            const opened = helper.getOpenedChatId();
            if (opened && opened.current) return String(opened.current);
          } catch (e) {}
        }
        try {
          const activeNode =
            doc.querySelector('[data-chatid].state-active') ||
            doc.querySelector('.session-list .state-active[data-chatid]') ||
            doc.querySelector('.session-list .cur[data-chatid]') ||
            doc.querySelector('.session-list .active[data-chatid]');
          const domId = activeNode && activeNode.getAttribute('data-chatid');
          if (domId) return String(domId);
        } catch (e) {}
        return '';
      }

      function sendDirectOnPageWindow(pageWin, doc, payload, hintChatId) {
        if (pageWin.__fdtQxRichBridgeApi && typeof pageWin.__fdtQxRichBridgeApi.sendRtc === 'function') {
          return pageWin.__fdtQxRichBridgeApi.sendRtc(payload, hintChatId);
        }
        const caches = pageWin.__messageCache;
        if (!caches || typeof caches !== 'object') {
          return { ok: false, chatId: '', error: '会话缓存未就绪' };
        }
        const keys = Object.keys(caches);
        if (keys.length === 0) {
          return { ok: false, chatId: '', error: '当前无已打开会话' };
        }
        const helper = findQxHelperDirect(pageWin);
        const candidates = [];
        if (hintChatId) candidates.push(hintChatId);
        const activeId = readActiveChatIdDirect(pageWin, doc);
        if (activeId) candidates.push(activeId);
        try {
          const openChat =
            pageWin.FS &&
            pageWin.FS.QX_MODULE &&
            pageWin.FS.QX_MODULE.GLOBAL_STATUS &&
            pageWin.FS.QX_MODULE.GLOBAL_STATUS.openChat;
          if (openChat && openChat.id) candidates.push(openChat.id);
        } catch (e) {}

        let pickedKey = '';
        for (let i = 0; i < candidates.length; i += 1) {
          const cid = candidates[i];
          if (cid && caches[cid] && typeof caches[cid].sendRtcMessage === 'function') {
            pickedKey = cid;
            break;
          }
        }
        if (!pickedKey && helper && typeof helper.getSessionDataByChatId === 'function') {
          for (let i = 0; i < candidates.length && !pickedKey; i += 1) {
            const cid = candidates[i];
            for (let k = 0; k < keys.length; k += 1) {
              try {
                const sess = helper.getSessionDataByChatId(keys[k]);
                if (sess && (sess.id === cid || sess.chatId === cid) && typeof caches[keys[k]].sendRtcMessage === 'function') {
                  pickedKey = keys[k];
                  break;
                }
              } catch (e) {}
            }
          }
        }
        if (!pickedKey && keys.length === 1 && typeof caches[keys[0]].sendRtcMessage === 'function') {
          pickedKey = keys[0];
        }
        if (!pickedKey) {
          return { ok: false, chatId: '', error: '未精确识别当前会话，已保护取消发送' };
        }
        try {
          caches[pickedKey].sendRtcMessage(payload);
          try {
            if (pageWin.FS && pageWin.FS.MEDIATOR && typeof pageWin.FS.MEDIATOR.trigger === 'function') {
              pageWin.FS.MEDIATOR.trigger('qx.sendBox.afterSendText', pickedKey);
            }
          } catch (e) {}
          return { ok: true, chatId: pickedKey, error: '' };
        } catch (err) {
          return { ok: false, chatId: pickedKey, error: err && err.message ? String(err.message) : '发送失败' };
        }
      }

      function createBridgeClient(win, doc) {
        let seq = 0;
        const pendingSend = new Map();
        const pendingQuery = new Map();
        let cachedHotkey = readHotkeyDirect(win, doc);

        win.addEventListener(RESULT_EVENT, (evt) => {
          const d = evt && evt.detail;
          if (!d || !d.requestId || !pendingSend.has(d.requestId)) return;
          const item = pendingSend.get(d.requestId);
          pendingSend.delete(d.requestId);
          win.clearTimeout(item.timer);
          item.resolve({ ok: Boolean(d.ok), chatId: d.chatId || '', error: d.error || '' });
        });

        win.addEventListener(QUERY_RESULT_EVENT, (evt) => {
          const d = evt && evt.detail;
          if (!d || !d.requestId || !pendingQuery.has(d.requestId)) return;
          const item = pendingQuery.get(d.requestId);
          pendingQuery.delete(d.requestId);
          win.clearTimeout(item.timer);
          if (d.hotkey === 0 || d.hotkey === 1) cachedHotkey = d.hotkey;
          item.resolve(d);
        });

        function getHotkey() {
          const pageWin = getUnsafePageWindow();
          if (pageWin) {
            cachedHotkey = readHotkeyDirect(pageWin, doc);
            return cachedHotkey;
          }
          if (win.__fdtQxRichBridgeApi && typeof win.__fdtQxRichBridgeApi.getHotkey === 'function') {
            const apiVal = win.__fdtQxRichBridgeApi.getHotkey();
            if (apiVal === 0 || apiVal === 1 || apiVal === '0' || apiVal === '1') {
              cachedHotkey = Number(apiVal);
              return cachedHotkey;
            }
          }
          cachedHotkey = readHotkeyDirect(win, doc);
          return cachedHotkey;
        }

        function getCurrentChatId() {
          const pageWin = getUnsafePageWindow();
          if (pageWin) return readActiveChatIdDirect(pageWin, doc);
          return readActiveChatIdDirect(win, doc);
        }

        function sendRtc(payload, hintChatId) {
          const pageWin = getUnsafePageWindow();
          if (pageWin) {
            return Promise.resolve(sendDirectOnPageWindow(pageWin, doc, payload, hintChatId));
          }
          if (win.__fdtQxRichBridgeApi && typeof win.__fdtQxRichBridgeApi.sendRtc === 'function') {
            return Promise.resolve(win.__fdtQxRichBridgeApi.sendRtc(payload, hintChatId));
          }
          return new Promise((resolve) => {
            seq += 1;
            const requestId = 'fdt_rtc_' + Date.now() + '_' + seq;
            const timer = win.setTimeout(() => {
              pendingSend.delete(requestId);
              resolve({ ok: false, chatId: '', error: '发送通道未响应，请刷新页面后重试' });
            }, 1600);
            pendingSend.set(requestId, { resolve, timer });
            win.dispatchEvent(
              new CustomEvent(SEND_EVENT, {
                detail: { requestId, payload, hintChatId: hintChatId || '' }
              })
            );
          });
        }

        function refreshHotkeyAsync() {
          if (getUnsafePageWindow() || win.__fdtQxRichBridgeApi) {
            getHotkey();
            return;
          }
          seq += 1;
          const requestId = 'fdt_q_' + Date.now() + '_' + seq;
          const timer = win.setTimeout(() => {
            pendingQuery.delete(requestId);
          }, 1000);
          pendingQuery.set(requestId, { resolve: () => {}, timer });
          win.dispatchEvent(new CustomEvent(QUERY_EVENT, { detail: { requestId } }));
        }

        return { getHotkey, getCurrentChatId, sendRtc, refreshHotkeyAsync };
      }

      function createWysiwygStyles() {
        return `
          [${HIDDEN_ATTR}="1"] {
            display: none !important;
          }
          .${WYSIWYG_CLASS} {
            display: block;
            width: 100%;
            min-height: 100%;
            height: auto;
            overflow-y: visible;
            box-sizing: border-box;
            padding: 4px 6px;
            margin: 0;
            outline: none;
            border: none;
            background: transparent;
            color: var(--he-text, #1f2329);
            font-size: 14px;
            line-height: 1.62;
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
            white-space: pre-wrap;
            word-break: break-word;
            cursor: text;
            caret-color: var(--he-primary, #2e6f7d);
          }
          .${WYSIWYG_CLASS}[hidden] {
            display: none !important;
          }
          .${WYSIWYG_CLASS}[data-empty="1"]::before {
            content: attr(data-placeholder);
            color: rgba(31, 35, 41, 0.38);
            pointer-events: none;
            display: block;
            height: 0;
          }
          .${WYSIWYG_CLASS} p {
            margin: 0 0 4px 0;
          }
          .${WYSIWYG_CLASS} h1, .${WYSIWYG_CLASS} h2, .${WYSIWYG_CLASS} h3 {
            margin: 6px 0 5px 0;
            font-weight: 700;
            line-height: 1.38;
            color: #111827;
          }
          .${WYSIWYG_CLASS} h1 { font-size: 20px; line-height: 1.36; }
          .${WYSIWYG_CLASS} h2 { font-size: 17px; line-height: 1.42; }
          .${WYSIWYG_CLASS} h3 { font-size: 15.5px; font-weight: 600; line-height: 1.46; }
          .${WYSIWYG_CLASS} strong, .${WYSIWYG_CLASS} b {
            font-weight: 700;
          }
          .${WYSIWYG_CLASS} em, .${WYSIWYG_CLASS} i {
            font-style: italic;
          }
          .${WYSIWYG_CLASS} del, .${WYSIWYG_CLASS} s {
            text-decoration: line-through;
            opacity: 0.7;
          }
          .${WYSIWYG_CLASS} [data-fdt-red="1"],
          .${WYSIWYG_CLASS} [data-fdt-color="red"] {
            color: #ef4444;
          }
          .${WYSIWYG_CLASS} [data-fdt-red="1"] {
            font-weight: 600;
          }
          .${WYSIWYG_CLASS} [data-fdt-color="orange"] { color: #f97316; }
          .${WYSIWYG_CLASS} [data-fdt-color="amber"] { color: #d97706; }
          .${WYSIWYG_CLASS} [data-fdt-color="green"] { color: #10b981; }
          .${WYSIWYG_CLASS} [data-fdt-color="blue"] { color: #3b82f6; }
          .${WYSIWYG_CLASS} [data-fdt-color="purple"] { color: #8b5cf6; }
          .${WYSIWYG_CLASS} [data-fdt-size="lg"] {
            font-size: 16px;
            line-height: 1.5;
          }
          .${WYSIWYG_CLASS} [data-fdt-size="xl"] {
            font-size: 19px;
            line-height: 1.42;
          }
          .${WYSIWYG_CLASS} a {
            color: var(--he-primary, #2e6f7d);
            text-decoration: underline;
            text-underline-offset: 2px;
          }
          .${WYSIWYG_CLASS} code:not(pre code) {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12.5px;
            padding: 1px 5px;
            border-radius: 4px;
            background: rgba(15, 23, 42, 0.06);
            border: 1px solid rgba(15, 23, 42, 0.08);
            color: #c2410c;
          }
          .${WYSIWYG_CLASS} pre[data-fdt-block="code"] {
            position: relative;
            margin: 6px 0;
            padding: 8px 10px;
            border-radius: 8px;
            background: rgba(15, 23, 42, 0.045);
            border: 1px solid rgba(15, 23, 42, 0.09);
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12.5px;
            line-height: 1.55;
            white-space: pre-wrap;
            overflow-x: auto;
          }
          .${WYSIWYG_CLASS} pre[data-fdt-block="code"] code {
            font-family: inherit;
            font-size: inherit;
            background: transparent;
            border: none;
            padding: 0;
            color: inherit;
          }
          .${WYSIWYG_CLASS} blockquote {
            margin: 5px 0;
            padding: 4px 10px;
            border-left: 3px solid var(--he-primary, #2e6f7d);
            background: var(--he-surface-bg, rgba(15, 23, 42, 0.03));
            border-radius: 0 6px 6px 0;
            color: var(--he-text-secondary, #4b5563);
          }
          .${WYSIWYG_CLASS} ul, .${WYSIWYG_CLASS} ol {
            margin: 4px 0;
            padding-left: 20px;
          }
          .${WYSIWYG_CLASS} ul { list-style-type: disc; }
          .${WYSIWYG_CLASS} ul ul { list-style-type: circle; }
          .${WYSIWYG_CLASS} ul ul ul { list-style-type: square; }
          .${WYSIWYG_CLASS} ol { list-style-type: decimal; }
          .${WYSIWYG_CLASS} li {
            margin: 2px 0;
          }
          .${WYSIWYG_CLASS} li > ul, .${WYSIWYG_CLASS} li > ol {
            margin: 2px 0;
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS},
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} {
            color: var(--he-text, var(--fdt-text-1, #e5e9f0));
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS}[data-empty="1"]::before,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS}[data-empty="1"]::before {
            color: rgba(229, 233, 240, 0.34);
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} h1,
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} h2,
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} h3,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h1,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h2,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h3 {
            color: var(--he-text, #f3f6fb);
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-red="1"],
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="red"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-red="1"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="red"] { color: #f87171; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="orange"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="orange"] { color: #fb923c; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="amber"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="amber"] { color: #fbbf24; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="green"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="green"] { color: #34d399; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="blue"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="blue"] { color: #60a5fa; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="purple"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="purple"] { color: #a78bfa; }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} a,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} a {
            color: var(--he-primary, var(--fdt-accent, #7cc4d3));
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} code:not(pre code),
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} code:not(pre code) {
            background: rgba(255, 255, 255, 0.09);
            border-color: rgba(255, 255, 255, 0.12);
            color: #fbbf24;
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} pre[data-fdt-block="code"],
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} pre[data-fdt-block="code"] {
            background: rgba(12, 15, 21, 0.72);
            border-color: rgba(255, 255, 255, 0.10);
            color: #e2e8f0;
          }
          html[data-he-mode="dark"] .${WYSIWYG_CLASS} blockquote,
          html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} blockquote {
            background: rgba(255, 255, 255, 0.045);
            color: var(--he-text-secondary, #b8c2cf);
          }
        `;
      }

      function createBubbleStyles() {
        return `
          :host {
            position: fixed;
            top: 0;
            left: 0;
            z-index: 2147483640;
            pointer-events: none;
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
          }
          .bubble {
            position: fixed;
            pointer-events: none;
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
            user-select: none;
          }
          .bubble[data-flip-pop="1"] {
            flex-direction: column-reverse;
          }
          .bubble[hidden] {
            display: none !important;
          }
          .bar, .style-pop, .heading-pop {
            pointer-events: auto;
            display: inline-flex;
            align-items: center;
            gap: 2px;
            padding: 4px 5px;
            border-radius: var(--he-radius-md, 10px);
            background: var(--he-panel-bg, rgba(255, 255, 255, 0.96));
            border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
            box-shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            color: var(--he-text, #231f1a);
            transition: opacity 0.12s ease, transform 0.12s ease;
          }
          .bubble[data-dark="1"] .bar,
          .bubble[data-dark="1"] .style-pop,
          .bubble[data-dark="1"] .heading-pop {
            background: var(--he-panel-bg, rgba(34, 38, 46, 0.96));
            border-color: var(--he-border, rgba(255, 255, 255, 0.14));
            box-shadow: var(--he-shadow-md, 0 10px 28px rgba(0, 0, 0, 0.48));
            color: var(--he-text, #e6ebf2);
          }
          .btn {
            appearance: none;
            border: none;
            background: transparent;
            color: inherit;
            height: 28px;
            min-width: 28px;
            padding: 0 6px;
            border-radius: 7px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 13px;
            font-weight: 600;
            line-height: 1;
            cursor: pointer;
            transition: background-color 0.12s ease, color 0.12s ease;
          }
          .btn:hover {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .bubble[data-dark="1"] .btn:hover {
            background: rgba(255, 255, 255, 0.10);
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .btn.active,
          .btn-heading.active {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .bubble[data-dark="1"] .btn.active,
          .bubble[data-dark="1"] .btn-heading.active {
            background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .btn-color {
            position: relative;
            color: inherit;
            padding: 0 7px;
          }
          .btn-color::after {
            content: "";
            position: absolute;
            left: 7px;
            right: 7px;
            bottom: 4px;
            height: 2.5px;
            border-radius: 2px;
            background: var(--a-color, #ef4444);
          }
          .style-pop, .heading-pop {
            gap: 6px;
            padding: 4px 8px;
          }
          .style-pop[hidden], .heading-pop[hidden] {
            display: none !important;
          }
          .btn-heading {
            min-width: 28px;
            font-size: 12.5px;
            letter-spacing: -0.02em;
          }
          .h-btn {
            appearance: none;
            border: 1px solid transparent;
            background: transparent;
            color: inherit;
            height: 24px;
            padding: 0 8px;
            border-radius: 6px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 700;
            line-height: 1;
            cursor: pointer;
            transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
          }
          .h-btn[data-heading="h1"] { font-size: 13.5px; }
          .h-btn[data-heading="h2"] { font-size: 12.5px; }
          .h-btn[data-heading="h3"] { font-size: 11.5px; }
          .h-btn.h-btn-p { font-weight: 500; opacity: 0.85; }
          .h-btn:hover {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .bubble[data-dark="1"] .h-btn:hover {
            background: rgba(255, 255, 255, 0.10);
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .h-btn.active {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
            border-color: var(--he-primary, #2e6f7d);
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .bubble[data-dark="1"] .h-btn.active {
            background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
            border-color: var(--he-primary, #5ab0c2);
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .swatches {
            display: inline-flex;
            align-items: center;
            gap: 6px;
          }
          .swatch {
            appearance: none;
            width: 17px;
            height: 17px;
            border-radius: 50%;
            border: 1.5px solid rgba(15, 23, 42, 0.14);
            background: var(--sw, #ef4444);
            padding: 0;
            cursor: pointer;
            transition: transform 0.12s ease, box-shadow 0.12s ease;
          }
          .swatch:hover {
            transform: scale(1.16);
          }
          .swatch.active {
            box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px var(--sw, #ef4444);
          }
          .bubble[data-dark="1"] .swatch {
            border-color: rgba(255, 255, 255, 0.22);
          }
          .bubble[data-dark="1"] .swatch.active {
            box-shadow: 0 0 0 2px #22262e, 0 0 0 3.5px var(--sw, #ef4444);
          }
          .swatch-clear {
            appearance: none;
            width: 19px;
            height: 19px;
            border-radius: 50%;
            border: 1px dashed rgba(15, 23, 42, 0.28);
            background: transparent;
            color: inherit;
            font-size: 11px;
            line-height: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 0;
            cursor: pointer;
            opacity: 0.72;
          }
          .bubble[data-dark="1"] .swatch-clear {
            border-color: rgba(255, 255, 255, 0.30);
          }
          .swatch-clear:hover {
            opacity: 1;
            background: rgba(15, 23, 42, 0.06);
          }
          .size-stepper {
            display: inline-flex;
            align-items: center;
            border: 1px solid rgba(15, 23, 42, 0.14);
            border-radius: 7px;
            overflow: hidden;
            height: 24px;
            background: rgba(15, 23, 42, 0.025);
          }
          .bubble[data-dark="1"] .size-stepper {
            border-color: rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.04);
          }
          .step-btn {
            appearance: none;
            border: none;
            background: transparent;
            color: inherit;
            width: 22px;
            height: 24px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 14px;
            font-weight: 600;
            line-height: 1;
            cursor: pointer;
            padding: 0;
            opacity: 0.8;
          }
          .step-btn:hover {
            opacity: 1;
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .bubble[data-dark="1"] .step-btn:hover {
            background: rgba(255, 255, 255, 0.10);
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .step-btn:disabled {
            opacity: 0.3;
            cursor: not-allowed;
            background: transparent;
          }
          .sz-input {
            width: 30px;
            height: 24px;
            border: none;
            border-left: 1px solid rgba(15, 23, 42, 0.10);
            border-right: 1px solid rgba(15, 23, 42, 0.10);
            background: transparent;
            color: inherit;
            font-size: 12px;
            font-weight: 600;
            text-align: center;
            outline: none;
            padding: 0;
            font-variant-numeric: tabular-nums;
          }
          .bubble[data-dark="1"] .sz-input {
            border-left-color: rgba(255, 255, 255, 0.12);
            border-right-color: rgba(255, 255, 255, 0.12);
          }
          .sz-input:focus {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
          }
          .btn-italic {
            font-style: italic;
            font-family: Georgia, "Times New Roman", serif;
            font-size: 14px;
          }
          .btn-strike {
            text-decoration: line-through;
          }
          .btn-mono {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 11.5px;
            letter-spacing: -0.3px;
          }
          .sep {
            width: 1px;
            height: 16px;
            margin: 0 2px;
            background: rgba(15, 23, 42, 0.10);
          }
          .bubble[data-dark="1"] .sep {
            background: rgba(255, 255, 255, 0.12);
          }
          .link-box {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 0 2px;
          }
          .link-box[hidden], .tools[hidden] {
            display: none !important;
          }
          .tools {
            display: inline-flex;
            align-items: center;
            gap: 2px;
          }
          .link-input {
            width: 210px;
            height: 26px;
            padding: 0 8px;
            border-radius: 6px;
            border: 1px solid rgba(15, 23, 42, 0.16);
            background: rgba(248, 250, 252, 0.9);
            color: #1f2329;
            font-size: 12px;
            outline: none;
          }
          .link-input:focus {
            border-color: var(--he-primary, #2e6f7d);
          }
          .bubble[data-dark="1"] .link-input {
            border-color: rgba(255, 255, 255, 0.16);
            background: rgba(20, 23, 29, 0.9);
            color: #eef2f7;
          }
          .link-ok {
            height: 26px;
            padding: 0 10px;
            border-radius: 6px;
            border: none;
            background: var(--he-primary, #2e6f7d);
            color: var(--he-on-primary, #ffffff);
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
          }
          .link-cancel {
            height: 26px;
            padding: 0 7px;
            border-radius: 6px;
            border: none;
            background: transparent;
            color: inherit;
            opacity: 0.72;
            font-size: 12px;
            cursor: pointer;
          }
          .link-cancel:hover {
            opacity: 1;
          }
        `;
      }

      function createBadgeStyles() {
        return `
          :host {
            display: inline-flex;
            align-items: center;
            vertical-align: middle;
            margin-right: 8px;
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
          }
          :host([data-abs="1"]) {
            position: absolute;
            margin-right: 0;
            z-index: 2;
          }
          .pill {
            display: inline-flex;
            align-items: center;
            height: 26px;
            border-radius: 999px;
            border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
            background: var(--he-surface-bg, rgba(250, 249, 245, 0.92));
            color: var(--he-text-secondary, #665f54);
            font-size: 12px;
            font-weight: 500;
            line-height: 1;
            white-space: nowrap;
            user-select: none;
            overflow: hidden;
            transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
          }
          .pill:hover {
            border-color: var(--he-primary, #2e6f7d);
            background: var(--he-panel-bg, #ffffff);
          }
          .pill[data-dark="1"] {
            border-color: var(--he-border, rgba(255, 255, 255, 0.14));
            background: var(--he-surface-bg, rgba(255, 255, 255, 0.06));
            color: var(--he-text-secondary, rgba(230, 235, 242, 0.68));
          }
          .pill[data-dark="1"]:hover {
            border-color: var(--he-primary, #5ab0c2);
            background: var(--he-panel-bg, rgba(255, 255, 255, 0.10));
          }
          .pill[data-state="active"] {
            border-color: var(--he-primary, #2e6f7d);
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.12));
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .pill[data-dark="1"][data-state="active"] {
            border-color: var(--he-primary, #5ab0c2);
            background: var(--he-primary-soft, rgba(90, 176, 194, 0.18));
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .pill[data-state="plain"] {
            border-color: rgba(15, 23, 42, 0.18);
            background: rgba(15, 23, 42, 0.04);
            color: rgba(31, 35, 41, 0.72);
          }
          .pill[data-dark="1"][data-state="plain"] {
            border-color: rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.06);
            color: rgba(230, 235, 242, 0.72);
          }
          .pill[data-state="blocked"] {
            border-style: dashed;
            opacity: 0.72;
          }
          .pill[data-state="error"] {
            border-color: #ef4444;
            background: rgba(239, 68, 68, 0.12);
            color: #ef4444;
          }
          .pill-main,
          .pill-close,
          .pill-restore {
            appearance: none;
            border: none;
            margin: 0;
            height: 100%;
            background: transparent;
            color: inherit;
            font-family: inherit;
            font-size: inherit;
            font-weight: inherit;
            line-height: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: background 0.14s ease, color 0.14s ease;
          }
          .pill-main[hidden],
          .pill-close[hidden],
          .pill-restore[hidden] {
            display: none !important;
          }
          .pill-main {
            gap: 5px;
            padding: 0 10px;
          }
          .pill[data-state="active"] .pill-main {
            padding: 0 8px 0 10px;
          }
          .pill[data-state="plain"] .pill-main {
            padding: 0 8px 0 10px;
            cursor: default;
          }
          .pill[data-state="blocked"] .pill-main,
          .pill[data-state="error"] .pill-main {
            cursor: default;
          }
          .pill[data-state="idle"] .pill-main:hover {
            color: #1f2329;
            background: rgba(15, 23, 42, 0.05);
          }
          .pill[data-dark="1"][data-state="idle"] .pill-main:hover {
            color: #e6ebf2;
            background: rgba(255, 255, 255, 0.07);
          }
          .pill[data-state="active"] .pill-main:hover {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
          }
          .pill-close {
            width: 24px;
            padding: 0;
            border-left: 1px solid var(--he-border, rgba(46, 111, 125, 0.30));
          }
          .pill[data-dark="1"] .pill-close {
            border-left-color: var(--he-border, rgba(90, 176, 194, 0.32));
          }
          .pill-close:hover {
            background: rgba(239, 68, 68, 0.16);
            color: #ef4444;
          }
          .pill[data-dark="1"] .pill-close:hover {
            background: rgba(239, 68, 68, 0.22);
            color: #f87171;
          }
          .pill-restore {
            padding: 0 9px 0 8px;
            font-size: 11px;
            border-left: 1px solid rgba(15, 23, 42, 0.12);
            color: var(--he-ink, var(--he-primary, #2e6f7d));
          }
          .pill[data-dark="1"] .pill-restore {
            border-left-color: rgba(255, 255, 255, 0.12);
            color: var(--he-ink, var(--he-primary, #7ec8d6));
          }
          .pill-restore:hover {
            background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
          }
          .pill[data-dark="1"] .pill-restore:hover {
            background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
          }
          .dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: currentColor;
            opacity: 0.45;
            flex-shrink: 0;
          }
          .pill[data-state="active"] .dot {
            opacity: 1;
          }
          .pill[data-state="plain"] .dot {
            display: none;
          }
        `;
      }

      function createController(win, doc, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const parser = opts.parser || null;
        const getSettings = typeof opts.getSettings === 'function' ? opts.getSettings : null;
        const sendCoordinator = opts.sendCoordinator || null;
        if (!win || !doc || !parser) {
          return {
            setEnabled: () => {},
            syncSettings: () => {},
            syncAppearance: () => {},
            syncDom: () => {},
            destroy: () => {}
          };
        }

        function readCfg() {
          const s = getSettings ? getSettings() : null;
          return {
            richTextEnabled: s ? Boolean(s.richTextEnabled) : enabled,
            richTextWysiwyg: s ? Boolean(s.richTextWysiwyg) : true,
            richTextPasteConvert: s ? Boolean(s.richTextPasteConvert) : true,
            richTextBadge: s ? Boolean(s.richTextBadge) : true
          };
        }

        const bridge = createBridgeClient(win, doc);
        let enabled = false;
        let listenersBound = false;
        let isDark = false;
        let accentHex = '#2e6f7d';

        let bubbleHost = null;
        let bubbleEl = null;
        let barEl = null;
        let toolsEl = null;
        let stylePopEl = null;
        let headingPopEl = null;
        let sizeInputEl = null;
        let linkBoxEl = null;
        let linkInputEl = null;
        let currentBubbleSizeNum = parser.DEFAULT_FONT_SIZE || 14;
        let lastAnchorRect = null;
        let savedRange = null;
        let savedSelectedText = '';
        let savedEditor = null;
        let savedSendBox = null;
        let savedIsWysiwyg = false;
        let savedTextareaRange = null;
        let selectionTimer = 0;

        const boxStateMap = new WeakMap();
        const mountedBadges = new Set();
        const activeWysiwygBoxes = new Set();

        function getBoxState(sendBox) {
          let st = boxStateMap.get(sendBox);
          if (!st) {
            st = {
              wysiwygActive: false,
              wysiwygEl: null,
              wysiwygChatId: '',
              armedByToolbar: false,
              manualOverride: null,
              sending: false,
              flashError: '',
              flashTimer: 0,
              badgeHost: null,
              badgePill: null,
              badgeMain: null,
              badgeText: null,
              badgeClose: null,
              badgeRestore: null,
              undoStack: [],
              redoStack: [],
              lastTypingSnapAt: 0,
              lastTypingType: '',
              isApplyingHistory: false
            };
            boxStateMap.set(sendBox, st);
          }
          return st;
        }

        function ensureWysiwygStyleMounted() {
          injectStyle(doc, WYSIWYG_STYLE_ID, createWysiwygStyles());
        }

        function removeWysiwygStyle() {
          removeStyle(doc, WYSIWYG_STYLE_ID);
        }

        function readDarkAndAccent() {
          const theme = readThemeState(doc, win);
          isDark = theme.isDark;
          accentHex = theme.accent || '#2e6f7d';
        }

        function applyThemeToBubble() {
          if (!bubbleEl) return;
          readDarkAndAccent();
          bubbleEl.setAttribute('data-dark', isDark ? '1' : '0');
          bubbleEl.style.setProperty('--b-accent', accentHex || '#2e6f7d');
        }

        function alignBadgeWithSendBtn(host, btnSend) {
          if (!host || !btnSend || !host.isConnected || !btnSend.isConnected) return;
          try {
            const cs = win.getComputedStyle(btnSend);
            if (cs && (cs.position === 'absolute' || cs.position === 'fixed')) {
              host.setAttribute('data-abs', '1');
              const hostParent = host.offsetParent || host.parentElement;
              const btnParent = btnSend.offsetParent || btnSend.parentElement;
              const pRect = hostParent && hostParent.getBoundingClientRect ? hostParent.getBoundingClientRect() : null;
              const bRect = btnSend.getBoundingClientRect();
              if (pRect && pRect.width > 0 && bRect.width > 0) {
                const rightDist = Math.max(0, Math.round(pRect.right - bRect.left + 8));
                host.style.right = rightDist + 'px';
                if (btnParent === hostParent && cs.bottom && cs.bottom !== 'auto') {
                  host.style.bottom = cs.bottom;
                } else {
                  const bottomDist = Math.max(0, Math.round(pRect.bottom - bRect.bottom));
                  host.style.bottom = bottomDist + 'px';
                }
                host.style.top = 'auto';
                host.style.left = 'auto';
              } else {
                host.style.right = '96px';
                host.style.bottom = cs.bottom && cs.bottom !== 'auto' ? cs.bottom : '8px';
              }
            } else {
              host.removeAttribute('data-abs');
              host.style.right = '';
              host.style.bottom = '';
              host.style.top = '';
              host.style.left = '';
            }
          } catch (e) {}
        }

        function applyThemeToAllBadges() {
          readDarkAndAccent();
          mountedBadges.forEach((entry) => {
            if (!entry.host || !entry.host.isConnected) {
              mountedBadges.delete(entry);
              return;
            }
            if (entry.pill) {
              entry.pill.setAttribute('data-dark', isDark ? '1' : '0');
              entry.pill.style.setProperty('--p-accent', accentHex || '#2e6f7d');
            }
            if (entry.btnSend) {
              alignBadgeWithSendBtn(entry.host, entry.btnSend);
            }
          });
        }

        // ---- 预览编辑层管理 + 独立 Undo/Redo 快照历史栈 ----
        const MAX_HISTORY_STEPS = 80;

        function captureWysiwygSelectionOffsets(wysiwygEl) {
          if (!wysiwygEl) return null;
          const sel = doc.getSelection && doc.getSelection();
          if (!sel || sel.rangeCount === 0) return null;
          const range = sel.getRangeAt(0);
          if (!wysiwygEl.contains(range.startContainer) || !wysiwygEl.contains(range.endContainer)) return null;
          try {
            const preStart = doc.createRange();
            preStart.selectNodeContents(wysiwygEl);
            preStart.setEnd(range.startContainer, range.startOffset);
            const start = preStart.toString().length;

            const preEnd = doc.createRange();
            preEnd.selectNodeContents(wysiwygEl);
            preEnd.setEnd(range.endContainer, range.endOffset);
            const end = preEnd.toString().length;
            return { start, end };
          } catch (e) {
            return null;
          }
        }

        function restoreWysiwygSelectionOffsets(wysiwygEl, offsets) {
          if (!wysiwygEl) return;
          if (!offsets || typeof offsets.start !== 'number' || typeof offsets.end !== 'number') {
            placeCaretAtEnd(wysiwygEl);
            return;
          }
          try {
            const sel = doc.getSelection && doc.getSelection();
            if (!sel) return;
            const walker = doc.createTreeWalker(wysiwygEl, 4, null);
            let curPos = 0;
            let startNode = null;
            let startOff = 0;
            let endNode = null;
            let endOff = 0;
            let lastTextNode = null;
            let tNode = walker.nextNode();
            while (tNode) {
              const len = (tNode.nodeValue || '').length;
              lastTextNode = tNode;
              if (!startNode && curPos + len >= offsets.start) {
                startNode = tNode;
                startOff = Math.max(0, Math.min(len, offsets.start - curPos));
              }
              if (!endNode && curPos + len >= offsets.end) {
                endNode = tNode;
                endOff = Math.max(0, Math.min(len, offsets.end - curPos));
                break;
              }
              curPos += len;
              tNode = walker.nextNode();
            }
            if (!startNode && lastTextNode) {
              startNode = lastTextNode;
              startOff = (lastTextNode.nodeValue || '').length;
            }
            if (!endNode && startNode) {
              endNode = startNode;
              endOff = startOff;
            }
            if (startNode && endNode) {
              const r = doc.createRange();
              r.setStart(startNode, startOff);
              r.setEnd(endNode, endOff);
              wysiwygEl.focus();
              sel.removeAllRanges();
              sel.addRange(r);
              return;
            }
          } catch (e) {}
          placeCaretAtEnd(wysiwygEl);
        }

        function makeWysiwygSnapshot(wysiwygEl) {
          if (!wysiwygEl) return null;
          return {
            html: wysiwygEl.innerHTML,
            sel: captureWysiwygSelectionOffsets(wysiwygEl)
          };
        }

        function resetWysiwygHistory(st) {
          if (!st) return;
          st.undoStack = [];
          st.redoStack = [];
          st.lastTypingSnapAt = 0;
          st.lastTypingType = '';
          st.isApplyingHistory = false;
        }

        function pushUndoSnapshot(sendBox, snapOverride) {
          if (!sendBox) return;
          const st = getBoxState(sendBox);
          if (st.isApplyingHistory) return;
          const snap = snapOverride || makeWysiwygSnapshot(st.wysiwygEl);
          if (!snap) return;
          const stack = st.undoStack;
          if (stack.length > 0 && stack[stack.length - 1].html === snap.html) {
            stack[stack.length - 1].sel = snap.sel;
            return;
          }
          stack.push(snap);
          if (stack.length > MAX_HISTORY_STEPS) {
            stack.shift();
          }
          st.redoStack = [];
        }

        function applyHistorySnapshot(sendBox, snap) {
          const st = getBoxState(sendBox);
          const wysiwygEl = st.wysiwygEl;
          if (!wysiwygEl || !snap) return;
          st.isApplyingHistory = true;
          try {
            wysiwygEl.innerHTML = snap.html || '<p><br></p>';
            restoreWysiwygSelectionOffsets(wysiwygEl, snap.sel);
            syncWysiwygEmptyFlag(wysiwygEl);
            syncBadgeForSendBox(sendBox);
            const cap = captureCurrentSelection(wysiwygEl, sendBox, true);
            if (cap && bubbleEl && !bubbleEl.hidden) {
              positionBubble(cap.rect);
            } else if (!cap) {
              hideBubble();
            }
          } finally {
            st.isApplyingHistory = false;
            st.lastTypingSnapAt = 0;
            st.lastTypingType = '';
          }
        }

        function performWysiwygUndo(sendBox) {
          if (!sendBox) return false;
          const st = getBoxState(sendBox);
          if (!st.wysiwygActive || !st.wysiwygEl || st.undoStack.length === 0) return false;
          const curSnap = makeWysiwygSnapshot(st.wysiwygEl);
          let prev = st.undoStack.pop();
          while (prev && curSnap && prev.html === curSnap.html && st.undoStack.length > 0) {
            prev = st.undoStack.pop();
          }
          if (!prev || (curSnap && prev.html === curSnap.html)) return false;
          if (curSnap) {
            st.redoStack.push(curSnap);
            if (st.redoStack.length > MAX_HISTORY_STEPS) st.redoStack.shift();
          }
          applyHistorySnapshot(sendBox, prev);
          return true;
        }

        function performWysiwygRedo(sendBox) {
          if (!sendBox) return false;
          const st = getBoxState(sendBox);
          if (!st.wysiwygActive || !st.wysiwygEl || st.redoStack.length === 0) return false;
          const curSnap = makeWysiwygSnapshot(st.wysiwygEl);
          let next = st.redoStack.pop();
          while (next && curSnap && next.html === curSnap.html && st.redoStack.length > 0) {
            next = st.redoStack.pop();
          }
          if (!next || (curSnap && next.html === curSnap.html)) return false;
          if (curSnap) {
            st.undoStack.push(curSnap);
            if (st.undoStack.length > MAX_HISTORY_STEPS) st.undoStack.shift();
          }
          applyHistorySnapshot(sendBox, next);
          return true;
        }

        function syncWysiwygEmptyFlag(wysiwygEl) {
          if (!wysiwygEl) return;
          const text = (wysiwygEl.textContent || '').replace(/\u200B/g, '').trim();
          const hasPre = Boolean(wysiwygEl.querySelector('pre, ul, ol, blockquote, h1, h2, h3'));
          wysiwygEl.setAttribute('data-empty', !text && !hasPre ? '1' : '0');
        }

        function placeCaretAtEnd(el) {
          if (!el) return;
          try {
            el.focus();
            const sel = doc.getSelection && doc.getSelection();
            if (!sel) return;
            const r = doc.createRange();
            r.selectNodeContents(el);
            r.collapse(false);
            sel.removeAllRanges();
            sel.addRange(r);
          } catch (e) {}
        }

        function ensureWysiwygElement(sendBox) {
          const st = getBoxState(sendBox);
          if (st.wysiwygEl && st.wysiwygEl.isConnected) return st.wysiwygEl;

          ensureWysiwygStyleMounted();
          const nativeHost = findNativeHostElement(sendBox);
          if (!nativeHost || !nativeHost.parentElement) return null;

          const old = nativeHost.parentElement.querySelector('.' + WYSIWYG_CLASS);
          if (old) old.remove();

          const el = doc.createElement('div');
          el.className = WYSIWYG_CLASS;
          el.setAttribute('contenteditable', 'true');
          el.setAttribute('spellcheck', 'false');
          el.setAttribute('data-placeholder', '实时预览编辑：选字排版，或行首敲 # / - / > / ```');
          el.hidden = true;
          el.innerHTML = '<p><br></p>';
          syncWysiwygEmptyFlag(el);

          nativeHost.parentElement.insertBefore(el, nativeHost.nextSibling);
          st.wysiwygEl = el;
          return el;
        }

        function enterWysiwygMode(sendBox, initialMarkdown, opts) {
          if (!enabled || !readCfg().richTextWysiwyg || !sendBox) return null;
          const st = getBoxState(sendBox);
          const nativeHost = findNativeHostElement(sendBox);
          const nativeEd = findNativeEditorInSendBox(sendBox);
          const wysiwygEl = ensureWysiwygElement(sendBox);
          if (!wysiwygEl || !nativeHost) return null;

          const sourceText =
            typeof initialMarkdown === 'string'
              ? initialMarkdown
              : extractEditorText(nativeEd);

          if (nativeEd && extractEditorText(nativeEd).trim()) {
            clearNativeEditor(nativeEd, doc);
          }

          resetWysiwygHistory(st);
          const nextHtml = parser.markdownToWysiwygHtml(sourceText);
          const undoBase = opts && typeof opts.undoBaseMarkdown === 'string' ? opts.undoBaseMarkdown : null;
          if (undoBase !== null && undoBase !== sourceText) {
            const baseHtml = parser.markdownToWysiwygHtml(undoBase);
            if (baseHtml !== nextHtml) {
              st.undoStack.push({ html: baseHtml, sel: null });
            }
          }

          nativeHost.setAttribute(HIDDEN_ATTR, '1');
          wysiwygEl.hidden = false;
          wysiwygEl.innerHTML = nextHtml;
          syncWysiwygEmptyFlag(wysiwygEl);

          st.wysiwygActive = true;
          st.wysiwygChatId = bridge.getCurrentChatId();
          st.manualOverride = null;
          activeWysiwygBoxes.add(sendBox);

          placeCaretAtEnd(wysiwygEl);
          syncBadgeForSendBox(sendBox);
          return wysiwygEl;
        }

        function exitWysiwygMode(sendBox, syncBackToNative, extraSuffix, opts) {
          if (!sendBox) return;
          const st = getBoxState(sendBox);
          const nativeHost = findNativeHostElement(sendBox);
          const nativeEd = findNativeEditorInSendBox(sendBox);
          let backText = '';

          if (st.wysiwygEl) {
            if (syncBackToNative) {
              const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
              backText = (model.markdownText || model.plainText || '') + (extraSuffix || '');
            }
            st.wysiwygEl.hidden = true;
            st.wysiwygEl.innerHTML = '<p><br></p>';
            syncWysiwygEmptyFlag(st.wysiwygEl);
          }

          if (nativeHost) {
            nativeHost.removeAttribute(HIDDEN_ATTR);
          }

          const targetOverride = opts && opts.manualOverride !== undefined ? opts.manualOverride : null;
          st.wysiwygActive = false;
          st.wysiwygChatId = '';
          st.armedByToolbar = false;
          st.manualOverride = targetOverride;
          resetWysiwygHistory(st);
          activeWysiwygBoxes.delete(sendBox);
          hideBubble();

          if (syncBackToNative && nativeEd) {
            if (backText) {
              writeTextToNativeEditor(nativeEd, backText, doc);
              placeCaretAtEnd(nativeEd);
            } else {
              nativeEd.focus();
            }
          }
          // 防止 clearNativeEditor 同步派发空内容 input 事件将 manualOverride='plain' 误清
          st.manualOverride = targetOverride;
          syncBadgeForSendBox(sendBox);
        }

        function exitAllWysiwygIfChatChanged() {
          const curChatId = bridge.getCurrentChatId();
          if (!curChatId) return;
          activeWysiwygBoxes.forEach((sendBox) => {
            if (!sendBox || !sendBox.isConnected) {
              activeWysiwygBoxes.delete(sendBox);
              return;
            }
            const st = getBoxState(sendBox);
            if (st.wysiwygActive && st.wysiwygChatId && st.wysiwygChatId !== curChatId) {
              // 切到其他群聊时自动清空退出，杜绝草稿串群
              exitWysiwygMode(sendBox, false);
            }
          });
        }

        // ---- 选区浮动格式条（BubbleMenu） ----

        function closestTagInside(node, root, tagSet) {
          let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
          while (cur && cur !== root) {
            if (tagSet.has(cur.tagName)) return cur;
            cur = cur.parentElement;
          }
          return null;
        }

        function closestAttrInside(node, root, attrName) {
          let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
          while (cur && cur !== root) {
            if (cur.getAttribute && cur.getAttribute(attrName) === '1') return cur;
            cur = cur.parentElement;
          }
          return null;
        }

        function closestWithAnyAttrInside(node, root, attrNames) {
          let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
          while (cur && cur !== root) {
            if (cur.getAttribute) {
              for (let i = 0; i < attrNames.length; i += 1) {
                if (cur.getAttribute(attrNames[i])) return cur;
              }
            }
            cur = cur.parentElement;
          }
          return null;
        }

        function syncBubbleActiveStates() {
          if (!bubbleEl || !toolsEl) return;
          const btns = toolsEl.querySelectorAll('button[data-act]');
          btns.forEach((b) => b.classList.remove('active'));
          const headingBtn = toolsEl.querySelector('button[data-act="heading-toggle"]');
          const colorBtn = toolsEl.querySelector('button[data-act="style-toggle"]');
          let activeHeadingTag = '';
          let activeColorId = '';
          let activeSizeNum = parser.DEFAULT_FONT_SIZE || 14;

          if (savedIsWysiwyg && savedEditor && savedRange) {
            const anchor = savedRange.commonAncestorContainer;
            const activeSet = new Set();
            const headingEl = closestTagInside(anchor, savedEditor, new Set(['H1', 'H2', 'H3']));
            if (headingEl) {
              activeHeadingTag = headingEl.tagName.toLowerCase();
              activeSet.add('heading-toggle');
            }
            if (headingPopEl && !headingPopEl.hidden) activeSet.add('heading-toggle');
            if (closestTagInside(anchor, savedEditor, new Set(['STRONG', 'B']))) activeSet.add('bold');
            if (closestTagInside(anchor, savedEditor, new Set(['EM', 'I']))) activeSet.add('italic');
            if (closestTagInside(anchor, savedEditor, new Set(['DEL', 'S', 'STRIKE']))) activeSet.add('strike');
            const styledSpan = closestWithAnyAttrInside(anchor, savedEditor, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
            if (styledSpan) {
              const cAttr = styledSpan.getAttribute('data-fdt-color');
              if (cAttr) activeColorId = parser.resolveTextColorId(cAttr) || cAttr;
              else if (styledSpan.getAttribute('data-fdt-red') === '1') activeColorId = 'red';
              const sAttr = styledSpan.getAttribute('data-fdt-size') || styledSpan.style.fontSize;
              if (sAttr) activeSizeNum = parser.resolveTextSizeNumber(sAttr);
              if (activeColorId || activeSizeNum !== (parser.DEFAULT_FONT_SIZE || 14)) activeSet.add('style-toggle');
            }
            if (stylePopEl && !stylePopEl.hidden) activeSet.add('style-toggle');
            if (closestTagInside(anchor, savedEditor, new Set(['PRE']))) activeSet.add('codeblock');
            else if (closestTagInside(anchor, savedEditor, new Set(['CODE']))) activeSet.add('code');
            if (closestTagInside(anchor, savedEditor, new Set(['UL']))) activeSet.add('list');
            if (closestTagInside(anchor, savedEditor, new Set(['BLOCKQUOTE']))) activeSet.add('quote');
            if (closestTagInside(anchor, savedEditor, new Set(['A']))) activeSet.add('link');

            btns.forEach((b) => {
              if (activeSet.has(b.getAttribute('data-act'))) {
                b.classList.add('active');
              }
            });
          } else {
            if (stylePopEl && !stylePopEl.hidden && colorBtn) colorBtn.classList.add('active');
            if (headingPopEl && !headingPopEl.hidden && headingBtn) headingBtn.classList.add('active');
          }

          if (headingBtn) {
            headingBtn.textContent = activeHeadingTag ? activeHeadingTag.toUpperCase() : 'H';
          }
          if (headingPopEl) {
            headingPopEl.querySelectorAll('button[data-heading]').forEach((b) => {
              const v = b.getAttribute('data-heading');
              const isMatch = activeHeadingTag ? v === activeHeadingTag : v === 'p';
              b.classList.toggle('active', isMatch);
            });
          }

          currentBubbleSizeNum = activeSizeNum;
          if (colorBtn) {
            const activeHex = parser.resolveTextColorHex(activeColorId) || '#ef4444';
            colorBtn.style.setProperty('--a-color', activeHex);
          }
          if (stylePopEl) {
            stylePopEl.querySelectorAll('button[data-color]').forEach((b) => {
              b.classList.toggle('active', Boolean(activeColorId && b.getAttribute('data-color') === activeColorId));
            });
            const minSz = parser.MIN_FONT_SIZE || 12;
            const maxSz = parser.MAX_FONT_SIZE || 36;
            const decBtn = stylePopEl.querySelector('button[data-step="-1"]');
            const incBtn = stylePopEl.querySelector('button[data-step="1"]');
            if (decBtn) decBtn.disabled = activeSizeNum <= minSz;
            if (incBtn) incBtn.disabled = activeSizeNum >= maxSz;
          }
          if (sizeInputEl && doc.activeElement !== bubbleHost) {
            sizeInputEl.value = String(activeSizeNum);
          } else if (sizeInputEl && bubbleHost && bubbleHost.shadowRoot && bubbleHost.shadowRoot.activeElement !== sizeInputEl) {
            sizeInputEl.value = String(activeSizeNum);
          }
        }

        function ensureBubbleMounted() {
          if (bubbleEl && bubbleHost && bubbleHost.isConnected) return;
          const existing = doc.getElementById(BUBBLE_HOST_ID);
          if (existing) existing.remove();
          bubbleHost = doc.createElement('div');
          bubbleHost.id = BUBBLE_HOST_ID;
          const shadow = bubbleHost.attachShadow({ mode: 'open' });
          const style = doc.createElement('style');
          style.textContent = createBubbleStyles();
          shadow.appendChild(style);

          bubbleEl = doc.createElement('div');
          bubbleEl.className = 'bubble';
          bubbleEl.hidden = true;
          const swatchHtml = (parser.TEXT_COLOR_PALETTE || [])
            .map(
              (c) =>
                '<button type="button" class="swatch" data-color="' +
                c.id +
                '" title="' +
                c.label +
                '" style="--sw:' +
                c.hex +
                '"></button>'
            )
            .join('');

          bubbleEl.innerHTML = `
            <div class="heading-pop" data-role="heading-pop" hidden>
              <button type="button" class="h-btn" data-heading="h1" title="一级大标题 (Ctrl/Cmd+Alt+1)">H1</button>
              <button type="button" class="h-btn" data-heading="h2" title="二级标题 (Ctrl/Cmd+Alt+2)">H2</button>
              <button type="button" class="h-btn" data-heading="h3" title="三级标题 (Ctrl/Cmd+Alt+3)">H3</button>
              <span class="sep"></span>
              <button type="button" class="h-btn h-btn-p" data-heading="p" title="还原正文 (Ctrl/Cmd+Alt+0)">正文</button>
            </div>
            <div class="style-pop" data-role="style-pop" hidden>
              <div class="swatches">
                ${swatchHtml}
                <button type="button" class="swatch-clear" data-color="" title="清除文字颜色">✕</button>
              </div>
              <span class="sep"></span>
              <div class="size-stepper" title="字号 (12~36px，常规 14)">
                <button type="button" class="step-btn" data-step="-1" title="减小字号">−</button>
                <input type="text" inputmode="numeric" maxlength="2" class="sz-input" data-role="size-input" value="14" aria-label="字号" />
                <button type="button" class="step-btn" data-step="1" title="增大字号">+</button>
              </div>
            </div>
            <div class="bar" data-role="bar">
              <div class="tools" data-role="tools">
                <button type="button" class="btn btn-heading" data-act="heading-toggle" title="标题级别 (H1 / H2 / H3)">H</button>
                <span class="sep"></span>
                <button type="button" class="btn" data-act="bold" title="加粗 (Ctrl/Cmd+B)">B</button>
                <button type="button" class="btn btn-italic" data-act="italic" title="斜体 (Ctrl/Cmd+I)">I</button>
                <button type="button" class="btn btn-strike" data-act="strike" title="删除线 (Ctrl/Cmd+Shift+X)">S</button>
                <button type="button" class="btn btn-color" data-act="style-toggle" title="文字颜色与字号">A</button>
                <span class="sep"></span>
                <button type="button" class="btn btn-mono" data-act="code" title="行内代码 (Ctrl/Cmd+E)">&lt;/&gt;</button>
                <button type="button" class="btn btn-mono" data-act="codeblock" title="代码块">{ }</button>
                <button type="button" class="btn" data-act="list" title="无序列表">•</button>
                <button type="button" class="btn" data-act="quote" title="引用块">❝</button>
                <span class="sep"></span>
                <button type="button" class="btn" data-act="link" title="插入超链接">🔗</button>
              </div>
              <div class="link-box" data-role="link-box" hidden>
                <input type="text" class="link-input" data-role="link-input" placeholder="输入 https:// 链接地址" />
                <button type="button" class="link-ok" data-role="link-ok">确定</button>
                <button type="button" class="link-cancel" data-role="link-cancel">取消</button>
              </div>
            </div>
          `;
          shadow.appendChild(bubbleEl);
          (doc.body || doc.documentElement).appendChild(bubbleHost);

          barEl = bubbleEl.querySelector('[data-role="bar"]');
          toolsEl = bubbleEl.querySelector('[data-role="tools"]');
          headingPopEl = bubbleEl.querySelector('[data-role="heading-pop"]');
          stylePopEl = bubbleEl.querySelector('[data-role="style-pop"]');
          sizeInputEl = bubbleEl.querySelector('[data-role="size-input"]');
          linkBoxEl = bubbleEl.querySelector('[data-role="link-box"]');
          linkInputEl = bubbleEl.querySelector('[data-role="link-input"]');

          bubbleEl.addEventListener('mousedown', (e) => {
            if (e.target && e.target.closest && e.target.closest('[data-role="link-input"], [data-role="size-input"]')) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
          });

          const commitSizeValue = (rawVal, keepOpen) => {
            const clamped = parser.clampFontSizeNumber(rawVal);
            currentBubbleSizeNum = clamped;
            if (sizeInputEl) sizeInputEl.value = String(clamped);
            applyToolbarAction('size', { size: clamped, keepOpen: Boolean(keepOpen) });
          };

          bubbleEl.addEventListener('click', (e) => {
            e.stopPropagation();
            const headingPick = e.target && e.target.closest ? e.target.closest('button[data-heading]') : null;
            if (headingPick) {
              const hAct = headingPick.getAttribute('data-heading') || 'p';
              applyToolbarAction(hAct, { keepOpen: true });
              return;
            }
            const colorPick = e.target && e.target.closest ? e.target.closest('button[data-color]') : null;
            if (colorPick) {
              applyToolbarAction('color', { color: colorPick.getAttribute('data-color') || '', keepOpen: true });
              return;
            }
            const stepBtn = e.target && e.target.closest ? e.target.closest('button[data-step]') : null;
            if (stepBtn) {
              const delta = Number(stepBtn.getAttribute('data-step') || 0);
              const curNum = parser.clampFontSizeNumber(sizeInputEl ? sizeInputEl.value : currentBubbleSizeNum);
              commitSizeValue(curNum + delta, true);
              return;
            }
            const actBtn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
            if (actBtn) {
              const act = actBtn.getAttribute('data-act');
              if (act === 'heading-toggle') {
                if (headingPopEl) {
                  const nextOpen = headingPopEl.hidden;
                  if (stylePopEl) stylePopEl.hidden = true;
                  headingPopEl.hidden = !nextOpen;
                  syncBubbleActiveStates();
                  if (lastAnchorRect) positionBubble(lastAnchorRect);
                }
              } else if (act === 'style-toggle') {
                if (stylePopEl) {
                  const nextOpen = stylePopEl.hidden;
                  if (headingPopEl) headingPopEl.hidden = true;
                  stylePopEl.hidden = !nextOpen;
                  syncBubbleActiveStates();
                  if (lastAnchorRect) positionBubble(lastAnchorRect);
                }
              } else if (act === 'link') {
                if (stylePopEl) stylePopEl.hidden = true;
                if (headingPopEl) headingPopEl.hidden = true;
                openLinkInput();
              } else {
                applyToolbarAction(act);
              }
              return;
            }
            if (e.target && e.target.closest && e.target.closest('[data-role="link-ok"]')) {
              confirmLinkInput();
              return;
            }
            if (e.target && e.target.closest && e.target.closest('[data-role="link-cancel"]')) {
              hideBubble();
            }
          });

          if (sizeInputEl) {
            sizeInputEl.addEventListener('focus', () => {
              try {
                sizeInputEl.select();
              } catch (e) {}
            });
            sizeInputEl.addEventListener('keydown', (e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitSizeValue(sizeInputEl.value, true);
                sizeInputEl.blur();
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                commitSizeValue(parser.clampFontSizeNumber(sizeInputEl.value) + 1, true);
                try {
                  sizeInputEl.focus();
                  sizeInputEl.select();
                } catch (err) {}
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                commitSizeValue(parser.clampFontSizeNumber(sizeInputEl.value) - 1, true);
                try {
                  sizeInputEl.focus();
                  sizeInputEl.select();
                } catch (err) {}
              } else if (e.key === 'Escape') {
                e.preventDefault();
                hideBubble();
                if (savedEditor) savedEditor.focus();
              }
            });
            sizeInputEl.addEventListener('change', () => {
              commitSizeValue(sizeInputEl.value, true);
            });
          }

          linkInputEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              confirmLinkInput();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              hideBubble();
              if (savedEditor) savedEditor.focus();
            }
          });

          applyThemeToBubble();
        }

        function hideBubble() {
          if (!bubbleEl) return;
          bubbleEl.hidden = true;
          if (toolsEl) toolsEl.hidden = false;
          if (headingPopEl) headingPopEl.hidden = true;
          if (stylePopEl) stylePopEl.hidden = true;
          if (linkBoxEl) linkBoxEl.hidden = true;
          if (linkInputEl) linkInputEl.value = '';
          savedRange = null;
          savedSelectedText = '';
          savedTextareaRange = null;
        }

        function captureCurrentSelection(editor, sendBox, isWysiwyg) {
          savedEditor = editor;
          savedSendBox = sendBox;
          savedIsWysiwyg = Boolean(isWysiwyg);
          if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
            const start = editor.selectionStart || 0;
            const end = editor.selectionEnd || 0;
            if (end <= start) return null;
            savedTextareaRange = { start, end };
            savedRange = null;
            savedSelectedText = editor.value.slice(start, end).replace(/\r\n?/g, '\n');
            return { text: savedSelectedText, rect: editor.getBoundingClientRect() };
          }
          const sel = doc.getSelection && doc.getSelection();
          if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
          const range = sel.getRangeAt(0);
          if (!editor.contains(range.commonAncestorContainer)) return null;
          const text = extractRangeText(range, sel);
          if (!text || !text.trim()) return null;
          const rect = range.getBoundingClientRect();
          if (!rect || (rect.width === 0 && rect.height === 0)) return null;
          savedRange = range.cloneRange();
          savedSelectedText = text;
          savedTextareaRange = null;
          return { text, rect };
        }

        function positionBubble(rect) {
          if (!bubbleEl || !rect) return;
          lastAnchorRect = {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height
          };
          applyThemeToBubble();
          syncBubbleActiveStates();
          bubbleEl.hidden = false;
          bubbleEl.removeAttribute('data-flip-pop');

          const vw = win.innerWidth || 1280;
          const vh = win.innerHeight || 800;
          const barH = (barEl && barEl.offsetHeight) || 38;
          const activePop =
            stylePopEl && !stylePopEl.hidden
              ? stylePopEl
              : headingPopEl && !headingPopEl.hidden
                ? headingPopEl
                : null;
          const popOpen = Boolean(activePop);
          const popH = popOpen ? (activePop.offsetHeight || 34) + 6 : 0;
          const totalW = bubbleEl.offsetWidth || 340;

          // 主工具条固定锚定在选区正上方 10px（若撞上输入栏 toolbar 则尝试翻到 toolbar 上方；若上方放不下主条则翻到选区下方），次级色板浮在主条正上方且绝不挤动主条！
          const composerEl =
            savedSendBox && typeof savedSendBox.closest === 'function'
              ? savedSendBox.closest('.f-qx-send-wrapper, .f-qx-window') || savedSendBox
              : savedSendBox;

          let barTop = rect.top - barH - 10;
          const toolbarEl =
            (savedSendBox && savedSendBox.querySelector && savedSendBox.querySelector('.toolbar')) ||
            (composerEl && composerEl.querySelector && composerEl.querySelector('.f-qx-send-wrapper .toolbar, .toolbar'));
          if (toolbarEl && typeof toolbarEl.getBoundingClientRect === 'function') {
            const tRect = toolbarEl.getBoundingClientRect();
            if (tRect && tRect.height > 0 && tRect.width > 0) {
              const barBottom = barTop + barH;
              if (barBottom > tRect.top - 2 && barTop < tRect.bottom + 2) {
                const aboveToolbarTop = tRect.top - barH - 8;
                if (aboveToolbarTop >= 8) {
                  barTop = aboveToolbarTop;
                }
              }
            }
          }
          if (barTop < 10) {
            barTop = Math.min(vh - barH - 10, rect.bottom + 10);
          }

          let stackTop = barTop - popH;
          if (popOpen && stackTop < 8) {
            // 顶边实在放不下上方次级气泡时才自动翻到主条下方，主条位置仍保持不动
            bubbleEl.setAttribute('data-flip-pop', '1');
            stackTop = barTop;
          }

          let minLeft = 8;
          let maxRight = vw - 8;
          if (composerEl && typeof composerEl.getBoundingClientRect === 'function') {
            const cRect = composerEl.getBoundingClientRect();
            if (cRect && cRect.width > 0) {
              minLeft = Math.max(8, cRect.left + 8);
              maxRight = Math.min(vw - 8, cRect.right - 8);
            }
          }
          const maxLeft = Math.max(minLeft, maxRight - totalW);
          let left = rect.left + rect.width / 2 - totalW / 2;
          left = Math.max(minLeft, Math.min(maxLeft, left));
          bubbleEl.style.left = Math.round(left) + 'px';
          bubbleEl.style.top = Math.round(Math.max(8, stackTop)) + 'px';
        }

        function unwrapElementPreserveChildren(el) {
          if (!el || !el.parentNode) return;
          const parent = el.parentNode;
          while (el.firstChild) {
            parent.insertBefore(el.firstChild, el);
          }
          parent.removeChild(el);
        }

        function selectElementAndRefreshSaved(el, sel) {
          if (!el || !el.isConnected || !sel) return;
          try {
            const r = doc.createRange();
            r.selectNodeContents(el);
            sel.removeAllRanges();
            sel.addRange(r);
            savedRange = r.cloneRange();
            savedSelectedText = extractRangeText(r, sel);
            const rect = r.getBoundingClientRect();
            if (rect && (rect.width > 0 || rect.height > 0)) {
              lastAnchorRect = {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height
              };
            }
          } catch (e) {}
        }

        function collectTargetBlocksForRange(wysiwygEl, range) {
          const blocks = [];
          const addBlock = (el) => {
            if (!el || el === wysiwygEl) return;
            let top = el;
            while (top.parentElement && top.parentElement !== wysiwygEl) {
              top = top.parentElement;
            }
            if (top && top.parentElement === wysiwygEl && blocks.indexOf(top) === -1) {
              blocks.push(top);
            }
          };
          const children = Array.from(wysiwygEl.children || []);
          for (let i = 0; i < children.length; i += 1) {
            const ch = children[i];
            try {
              if (range.intersectsNode(ch)) addBlock(ch);
            } catch (e) {}
          }
          if (blocks.length === 0) {
            const blk = closestBlockIn(range.commonAncestorContainer, wysiwygEl);
            if (blk && blk !== wysiwygEl) addBlock(blk);
          }
          return blocks;
        }

        function applyHeadingInWysiwyg(wysiwygEl, range, sel, level) {
          const targetTag = level >= 1 && level <= 3 ? 'H' + level : 'P';
          let blocks = collectTargetBlocksForRange(wysiwygEl, range);

          if (blocks.length === 0) {
            const p = doc.createElement(targetTag.toLowerCase());
            const text = savedSelectedText || extractRangeText(range, sel);
            if (text) p.textContent = text;
            else p.appendChild(doc.createElement('br'));
            range.deleteContents();
            range.insertNode(p);
            selectElementAndRefreshSaved(p, sel);
            return;
          }

          // 跳过代码块与列表容器（避免破坏代码块/列表结构）
          const convertible = blocks.filter((b) => !/^(PRE|UL|OL)$/.test(b.tagName));
          if (convertible.length === 0) return;

          const allAlreadySame = level > 0 && convertible.every((b) => b.tagName === targetTag);
          const finalTag = allAlreadySame ? 'p' : targetTag.toLowerCase();
          const created = [];

          for (let i = 0; i < convertible.length; i += 1) {
            const oldBlk = convertible[i];
            if (oldBlk.tagName.toLowerCase() === finalTag) {
              created.push(oldBlk);
              continue;
            }
            const nextBlk = doc.createElement(finalTag);
            while (oldBlk.firstChild) {
              nextBlk.appendChild(oldBlk.firstChild);
            }
            if (!nextBlk.firstChild) {
              nextBlk.appendChild(doc.createElement('br'));
            }
            oldBlk.parentNode.replaceChild(nextBlk, oldBlk);
            created.push(nextBlk);
          }

          if (created.length === 1) {
            selectElementAndRefreshSaved(created[0], sel);
          } else if (created.length > 1) {
            try {
              const r = doc.createRange();
              r.setStart(created[0], 0);
              r.setEnd(created[created.length - 1], created[created.length - 1].childNodes.length);
              sel.removeAllRanges();
              sel.addRange(r);
              savedRange = r.cloneRange();
              savedSelectedText = extractRangeText(r, sel);
              const rect = r.getBoundingClientRect();
              if (rect && (rect.width > 0 || rect.height > 0)) {
                lastAnchorRect = {
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  bottom: rect.bottom,
                  width: rect.width,
                  height: rect.height
                };
              }
            } catch (e) {}
          }
        }

        function applyWysiwygFormat(action, extra) {
          if (!savedEditor || !savedRange) return;
          const wysiwygEl = savedEditor;
          wysiwygEl.focus();
          const sel = doc.getSelection && doc.getSelection();
          if (!sel) return;
          sel.removeAllRanges();
          sel.addRange(savedRange);

          // 所有浮条/快捷键改动前统一压入 Undo 快照，保障 Cmd/Ctrl+Z 一步步可撤回
          pushUndoSnapshot(savedSendBox);

          const anchor = savedRange.commonAncestorContainer;

          if (action === 'h1' || action === 'h2' || action === 'h3' || action === 'p') {
            const level = action === 'h1' ? 1 : action === 'h2' ? 2 : action === 'h3' ? 3 : 0;
            applyHeadingInWysiwyg(wysiwygEl, savedRange, sel, level);
          } else if (action === 'bold') {
            doc.execCommand('bold', false);
          } else if (action === 'italic') {
            doc.execCommand('italic', false);
          } else if (action === 'strike') {
            doc.execCommand('strikeThrough', false);
          } else if (action === 'red' || action === 'color') {
            const nextColor = action === 'red' ? 'red' : parser.resolveTextColorId(extra && extra.color);
            const existingSpan = closestWithAnyAttrInside(anchor, wysiwygEl, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
            const sameText = existingSpan && savedRange.toString() === existingSpan.textContent;
            if (!nextColor) {
              if (existingSpan) {
                existingSpan.removeAttribute('data-fdt-color');
                existingSpan.removeAttribute('data-fdt-red');
                existingSpan.style.color = '';
                if (!existingSpan.getAttribute('data-fdt-size')) {
                  const parent = existingSpan.parentNode;
                  const firstChild = existingSpan.firstChild;
                  const lastChild = existingSpan.lastChild;
                  unwrapElementPreserveChildren(existingSpan);
                  if (parent && firstChild && lastChild) {
                    try {
                      const r = doc.createRange();
                      r.setStartBefore(firstChild);
                      r.setEndAfter(lastChild);
                      sel.removeAllRanges();
                      sel.addRange(r);
                      savedRange = r.cloneRange();
                    } catch (e) {}
                  }
                } else {
                  selectElementAndRefreshSaved(existingSpan, sel);
                }
              }
            } else if (sameText) {
              existingSpan.removeAttribute('data-fdt-red');
              existingSpan.setAttribute('data-fdt-color', nextColor);
              selectElementAndRefreshSaved(existingSpan, sel);
            } else {
              const text = savedSelectedText || extractRangeText(savedRange, sel);
              if (text) {
                const keepSize = existingSpan ? existingSpan.getAttribute('data-fdt-size') || '' : '';
                const span = doc.createElement('span');
                span.setAttribute('data-fdt-color', nextColor);
                if (keepSize) {
                  span.setAttribute('data-fdt-size', keepSize);
                  span.style.fontSize = keepSize;
                  span.style.lineHeight = '1.42';
                }
                span.textContent = text;
                savedRange.deleteContents();
                savedRange.insertNode(span);
                selectElementAndRefreshSaved(span, sel);
              }
            }
          } else if (action === 'size') {
            const nextSizePx = parser.resolveTextSizePx(extra && extra.size);
            const existingSpan = closestWithAnyAttrInside(anchor, wysiwygEl, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
            const sameText = existingSpan && savedRange.toString() === existingSpan.textContent;
            if (!nextSizePx) {
              if (existingSpan) {
                existingSpan.removeAttribute('data-fdt-size');
                existingSpan.style.fontSize = '';
                existingSpan.style.lineHeight = '';
                if (!existingSpan.getAttribute('data-fdt-color') && existingSpan.getAttribute('data-fdt-red') !== '1') {
                  const parent = existingSpan.parentNode;
                  const firstChild = existingSpan.firstChild;
                  const lastChild = existingSpan.lastChild;
                  unwrapElementPreserveChildren(existingSpan);
                  if (parent && firstChild && lastChild) {
                    try {
                      const r = doc.createRange();
                      r.setStartBefore(firstChild);
                      r.setEndAfter(lastChild);
                      sel.removeAllRanges();
                      sel.addRange(r);
                      savedRange = r.cloneRange();
                    } catch (e) {}
                  }
                } else {
                  selectElementAndRefreshSaved(existingSpan, sel);
                }
              }
            } else if (sameText) {
              existingSpan.setAttribute('data-fdt-size', nextSizePx);
              existingSpan.style.fontSize = nextSizePx;
              existingSpan.style.lineHeight = '1.42';
              selectElementAndRefreshSaved(existingSpan, sel);
            } else {
              const text = savedSelectedText || extractRangeText(savedRange, sel);
              if (text) {
                const keepColor =
                  existingSpan
                    ? existingSpan.getAttribute('data-fdt-color') || (existingSpan.getAttribute('data-fdt-red') === '1' ? 'red' : '')
                    : '';
                const span = doc.createElement('span');
                if (keepColor) span.setAttribute('data-fdt-color', keepColor);
                span.setAttribute('data-fdt-size', nextSizePx);
                span.style.fontSize = nextSizePx;
                span.style.lineHeight = '1.42';
                span.textContent = text;
                savedRange.deleteContents();
                savedRange.insertNode(span);
                selectElementAndRefreshSaved(span, sel);
              }
            }
          } else if (action === 'code') {
            const existingPre = closestTagInside(anchor, wysiwygEl, new Set(['PRE']));
            if (existingPre) return;
            const existingCode = closestTagInside(anchor, wysiwygEl, new Set(['CODE']));
            if (existingCode) {
              unwrapElementPreserveChildren(existingCode);
            } else {
              const text = savedSelectedText || extractRangeText(savedRange, sel);
              if (text) {
                doc.execCommand('insertHTML', false, '<code>' + parser.escapeHtml(text) + '</code>');
              }
            }
          } else if (action === 'codeblock') {
            const existingPre = closestTagInside(anchor, wysiwygEl, new Set(['PRE']));
            if (existingPre) {
              const raw = (existingPre.textContent || '').replace(/\r\n?/g, '\n');
              const p = doc.createElement('p');
              p.textContent = raw;
              existingPre.parentNode.replaceChild(p, existingPre);
            } else {
              const text = (savedSelectedText || extractRangeText(savedRange, sel)).replace(/^\n+|\n+$/g, '');
              const html =
                '<pre data-fdt-block="code"><code>' +
                (parser.escapeHtml(text) || '<br>') +
                '</code></pre><p><br></p>';
              doc.execCommand('insertHTML', false, html);
            }
          } else if (action === 'list') {
            doc.execCommand('insertUnorderedList', false);
          } else if (action === 'quote') {
            const existingQuote = closestTagInside(anchor, wysiwygEl, new Set(['BLOCKQUOTE']));
            if (existingQuote) {
              const p = doc.createElement('p');
              p.innerHTML = existingQuote.innerHTML;
              existingQuote.parentNode.replaceChild(p, existingQuote);
            } else {
              const text = (savedSelectedText || extractRangeText(savedRange, sel)).replace(/^\n+|\n+$/g, '');
              const html = '<blockquote>' + parser.escapeHtml(text).replace(/\n/g, '<br>') + '</blockquote><p><br></p>';
              doc.execCommand('insertHTML', false, html);
            }
          } else if (action === 'link') {
            const href = parser.sanitizeLinkHref(extra && extra.url);
            if (!href) return;
            const existingLink = closestTagInside(anchor, wysiwygEl, new Set(['A']));
            if (existingLink) {
              existingLink.setAttribute('href', href);
            } else {
              const text = (savedSelectedText || extractRangeText(savedRange, sel)).trim();
              doc.execCommand(
                'insertHTML',
                false,
                '<a href="' +
                  parser.escapeHtml(href) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  parser.escapeHtml(text) +
                  '</a>'
              );
            }
          }

          syncWysiwygEmptyFlag(wysiwygEl);
          syncBadgeForSendBox(savedSendBox);
        }

        function applyToolbarAction(action, extra) {
          const selectedText = savedSelectedText;
          if (!selectedText || !savedEditor || !savedSendBox) {
            hideBubble();
            return;
          }

          const keepOpen = Boolean(extra && extra.keepOpen);
          if (savedIsWysiwyg) {
            applyWysiwygFormat(action, extra);
            if (keepOpen) {
              syncBubbleActiveStates();
              if (lastAnchorRect) positionBubble(lastAnchorRect);
            } else {
              hideBubble();
            }
            return;
          }

          // 在原生输入框里点击浮条按钮：记录改动前原文作为 Undo 基线，直接算好格式化结果并原地无缝切入实时预览层！
          const isHeadingAct = action === 'h1' || action === 'h2' || action === 'h3' || action === 'p';
          const prevFullMarkdown = extractEditorText(savedEditor);
          let effectiveSelected = selectedText;
          let effectiveRange = savedRange;
          let effectiveTaRange = savedTextareaRange;

          // 标题为块级样式：在原生框里哪怕只拖选了行内局部几个字，也自动扩展到所在整行，避免生成 "前缀# 标题"
          if (isHeadingAct) {
            if (savedEditor.tagName && savedEditor.tagName.toLowerCase() === 'textarea' && savedTextareaRange) {
              const val = savedEditor.value || '';
              const ls = val.lastIndexOf('\n', Math.max(0, savedTextareaRange.start - 1)) + 1;
              const nlAfter = val.indexOf('\n', savedTextareaRange.end);
              const le = nlAfter === -1 ? val.length : nlAfter;
              if (le > ls) {
                effectiveTaRange = { start: ls, end: le };
                effectiveSelected = val.slice(ls, le);
              }
            } else if (savedRange) {
              const sBlk = closestBlockIn(savedRange.startContainer, savedEditor);
              const eBlk = closestBlockIn(savedRange.endContainer, savedEditor);
              if (sBlk && eBlk && sBlk !== savedEditor && eBlk !== savedEditor) {
                try {
                  const lr = doc.createRange();
                  lr.setStart(sBlk, 0);
                  lr.setEnd(eBlk, eBlk.childNodes.length);
                  const lineTxt = extractRangeText(lr, doc.getSelection && doc.getSelection());
                  if (lineTxt && lineTxt.trim()) {
                    effectiveRange = lr;
                    effectiveSelected = lineTxt;
                  }
                } catch (e) {}
              }
            }
          }

          const formatted = parser.formatSelectionText(effectiveSelected, action, extra);
          if (!formatted || formatted === effectiveSelected) {
            if (!keepOpen) hideBubble();
            return;
          }

          let nextFullMarkdown = '';
          if (savedEditor.tagName && savedEditor.tagName.toLowerCase() === 'textarea' && effectiveTaRange) {
            const val = savedEditor.value || '';
            nextFullMarkdown = val.slice(0, effectiveTaRange.start) + formatted + val.slice(effectiveTaRange.end);
          } else if (effectiveRange) {
            nextFullMarkdown = computeReplacedFullText(savedEditor, effectiveRange, formatted, doc);
          } else {
            nextFullMarkdown = formatted;
          }

          const targetSendBox = savedSendBox;
          if (!readCfg().richTextWysiwyg) {
            writeTextToNativeEditor(savedEditor, nextFullMarkdown, doc);
            const stNative = getBoxState(targetSendBox);
            stNative.armedByToolbar = true;
            stNative.manualOverride = null;
            syncBadgeForSendBox(targetSendBox);
            hideBubble();
            return;
          }
          const targetTextTrim = isHeadingAct
            ? parser.stripFormattingToPlain(effectiveSelected.split('\n')[0] || effectiveSelected)
            : effectiveSelected.trim();
          const wysiwygEl = enterWysiwygMode(targetSendBox, nextFullMarkdown, { undoBaseMarkdown: prevFullMarkdown });
          if (keepOpen && wysiwygEl) {
            const selector = isHeadingAct ? 'h1, h2, h3, p' : 'span[data-fdt-color], span[data-fdt-size]';
            const matchedList = wysiwygEl.querySelectorAll(selector);
            let matchedNode = null;
            for (let i = matchedList.length - 1; i >= 0; i -= 1) {
              if ((matchedList[i].textContent || '').trim() === targetTextTrim) {
                matchedNode = matchedList[i];
                break;
              }
            }
            if (matchedNode) {
              savedEditor = wysiwygEl;
              savedSendBox = targetSendBox;
              savedIsWysiwyg = true;
              const sel = doc.getSelection && doc.getSelection();
              selectElementAndRefreshSaved(matchedNode, sel);
              if (isHeadingAct) {
                if (stylePopEl) stylePopEl.hidden = true;
                if (headingPopEl) headingPopEl.hidden = false;
              } else {
                if (headingPopEl) headingPopEl.hidden = true;
                if (stylePopEl) stylePopEl.hidden = false;
              }
              syncBubbleActiveStates();
              if (lastAnchorRect) positionBubble(lastAnchorRect);
              return;
            }
          }
          hideBubble();
        }

        function openLinkInput() {
          if (!toolsEl || !linkBoxEl || !linkInputEl) return;
          let presetUrl = 'https://';
          if (savedIsWysiwyg && savedRange && savedEditor) {
            const existingLink = closestTagInside(savedRange.commonAncestorContainer, savedEditor, new Set(['A']));
            if (existingLink && existingLink.getAttribute('href')) {
              presetUrl = existingLink.getAttribute('href');
            }
          }
          const trimmed = (savedSelectedText || '').trim();
          if (presetUrl === 'https://' && /^https?:\/\//i.test(trimmed)) {
            presetUrl = trimmed;
          }
          toolsEl.hidden = true;
          linkBoxEl.hidden = false;
          linkInputEl.value = presetUrl;
          win.setTimeout(() => {
            if (!linkInputEl) return;
            linkInputEl.focus();
            if (linkInputEl.value === 'https://') {
              linkInputEl.setSelectionRange(8, 8);
            } else {
              linkInputEl.select();
            }
          }, 0);
        }

        function confirmLinkInput() {
          if (!linkInputEl) return;
          const url = parser.sanitizeLinkHref(linkInputEl.value);
          if (!url) {
            linkInputEl.focus();
            linkInputEl.select();
            return;
          }
          applyToolbarAction('link', { url });
        }

        // ---- Typora 实时输入规则（行首块级 + 行内标记即打即渲染） ----

        function tryApplyTyporaShortcuts(wysiwygEl, sendBox) {
          const sel = doc.getSelection && doc.getSelection();
          if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
          const range = sel.getRangeAt(0);
          const node = range.startContainer;
          if (!node || node.nodeType !== 3 || !wysiwygEl.contains(node)) return false;

          // 代码块与行内代码内部禁止触发展开规则
          if (closestTagInside(node, wysiwygEl, new Set(['PRE', 'CODE']))) return false;

          const offset = range.startOffset;
          const before = (node.nodeValue || '').slice(0, offset);
          const after = (node.nodeValue || '').slice(offset);

          // 1) 行首块级规则（仅当当前节点处于段落/顶层开头）
          const block = closestBlockIn(node, wysiwygEl);
          const atBlockStart = !block || isTextNodeAtStartOfBlock(node, block);
          if (atBlockStart && !closestTagInside(node, wysiwygEl, new Set(['UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3']))) {
            // 标题 # / ## / ### + 空格
            const hMatch = before.match(/^(#{1,3})\s$/);
            if (hMatch) {
              pushUndoSnapshot(sendBox);
              const hEl = doc.createElement('h' + hMatch[1].length);
              const rest = after.replace(/^\u200B/, '');
              hEl.textContent = rest;
              if (!rest) hEl.appendChild(doc.createElement('br'));
              replaceCurrentBlock(wysiwygEl, block, node, hEl);
              setCaretInsideStart(hEl);
              return true;
            }
            // 无序列表 - / * / + + 空格
            if (/^[-*+]\s$/.test(before)) {
              pushUndoSnapshot(sendBox);
              const ul = doc.createElement('ul');
              const li = doc.createElement('li');
              const rest = after.replace(/^\u200B/, '');
              if (rest) li.textContent = rest;
              else li.appendChild(doc.createElement('br'));
              ul.appendChild(li);
              replaceCurrentBlock(wysiwygEl, block, node, ul);
              setCaretInsideStart(li);
              return true;
            }
            // 有序列表 1. + 空格
            if (/^1\.\s$/.test(before)) {
              pushUndoSnapshot(sendBox);
              const ol = doc.createElement('ol');
              const li = doc.createElement('li');
              const rest = after.replace(/^\u200B/, '');
              if (rest) li.textContent = rest;
              else li.appendChild(doc.createElement('br'));
              ol.appendChild(li);
              replaceCurrentBlock(wysiwygEl, block, node, ol);
              setCaretInsideStart(li);
              return true;
            }
            // 引用块 > + 空格
            if (/^>\s$/.test(before)) {
              pushUndoSnapshot(sendBox);
              const bq = doc.createElement('blockquote');
              const rest = after.replace(/^\u200B/, '');
              if (rest) bq.textContent = rest;
              else bq.appendChild(doc.createElement('br'));
              replaceCurrentBlock(wysiwygEl, block, node, bq);
              setCaretInsideStart(bq);
              return true;
            }
            // 代码块 ```lang + 空格
            const cbMatch = before.match(/^```([A-Za-z0-9_+#.-]*)\s$/);
            if (cbMatch) {
              pushUndoSnapshot(sendBox);
              const pre = doc.createElement('pre');
              pre.setAttribute('data-fdt-block', 'code');
              if (cbMatch[1]) pre.setAttribute('data-lang', cbMatch[1]);
              const code = doc.createElement('code');
              code.appendChild(doc.createElement('br'));
              pre.appendChild(code);
              const trailingP = doc.createElement('p');
              trailingP.appendChild(doc.createElement('br'));
              replaceCurrentBlock(wysiwygEl, block, node, pre, trailingP);
              setCaretInsideStart(code);
              return true;
            }
          }

          // 2) 行内即时渲染规则（敲完闭合符号立刻变样并跳出标签继续输入普通字）
          const inlineRules = [
            { re: /\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*$/, make: (t) => createTagged('strong', t) },
            {
              re: /==(?:\[([a-zA-Z0-9#,_ -]+)\])?([^\s=](?:[^=\n]*[^\s=])?)==$/,
              make: (t, spec) => {
                const attrs = {};
                if (spec) {
                  const tokens = spec.split(',').map((s) => s.trim()).filter(Boolean);
                  tokens.forEach((tk) => {
                    const sz = parser.resolveTextSizePx(tk);
                    if (sz) {
                      attrs['data-fdt-size'] = sz;
                      attrs.style = 'font-size:' + sz + ';line-height:1.42';
                    } else {
                      const cid = parser.resolveTextColorId(tk);
                      if (cid) attrs['data-fdt-color'] = cid;
                    }
                  });
                }
                if (!attrs['data-fdt-color'] && !attrs['data-fdt-size']) {
                  attrs['data-fdt-color'] = 'red';
                }
                return createTagged('span', t, attrs);
              },
              hasSpec: true
            },
            { re: /~~([^\s~](?:[^~\n]*[^\s~])?)~~$/, make: (t) => createTagged('del', t) },
            { re: /`([^`\n]+)`$/, make: (t) => createTagged('code', t) },
            { re: /(^|[\s，。！？；：])\*([^\s*](?:[^*\n]*[^\s*])?)\*\s$/, make: (t) => createTagged('em', t), hasLead: true, trailSpace: true }
          ];

          for (let i = 0; i < inlineRules.length; i += 1) {
            const rule = inlineRules[i];
            const m = before.match(rule.re);
            if (!m) continue;
            const lead = rule.hasLead ? m[1] : '';
            const core = rule.hasLead || rule.hasSpec ? m[2] : m[1];
            const spec = rule.hasSpec ? m[1] || '' : '';
            const prefixText = before.slice(0, m.index) + lead;
            const suffixText = (rule.trailSpace ? ' ' : '\u200B') + after;

            const parent = node.parentNode;
            if (!parent) return false;
            pushUndoSnapshot(sendBox);
            const styledEl = rule.make(core, spec);
            const beforeNode = prefixText ? doc.createTextNode(prefixText) : null;
            const afterNode = doc.createTextNode(suffixText);

            if (beforeNode) parent.insertBefore(beforeNode, node);
            parent.insertBefore(styledEl, node);
            parent.insertBefore(afterNode, node);
            parent.removeChild(node);

            const nextRange = doc.createRange();
            nextRange.setStart(afterNode, 1);
            nextRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(nextRange);
            return true;
          }

          return false;
        }

        function createTagged(tag, text, attrs) {
          const el = doc.createElement(tag);
          if (attrs) {
            Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
          }
          el.textContent = text;
          return el;
        }

        function isTextNodeAtStartOfBlock(textNode, block) {
          let cur = textNode;
          while (cur && cur !== block) {
            if (cur.previousSibling) {
              const prevTxt = (cur.previousSibling.textContent || '').replace(/\u200B/g, '');
              if (prevTxt.length > 0) return false;
            }
            cur = cur.parentNode;
          }
          return true;
        }

        function replaceCurrentBlock(wysiwygEl, block, textNode, newEl, extraAfterEl) {
          if (block && block.parentNode === wysiwygEl) {
            wysiwygEl.replaceChild(newEl, block);
            if (extraAfterEl) {
              wysiwygEl.insertBefore(extraAfterEl, newEl.nextSibling);
            }
          } else if (textNode && textNode.parentNode) {
            const p = textNode.parentNode;
            p.replaceChild(newEl, textNode);
            if (extraAfterEl) {
              p.insertBefore(extraAfterEl, newEl.nextSibling);
            }
          }
        }

        function setCaretInsideStart(el) {
          const sel = doc.getSelection && doc.getSelection();
          if (!sel || !el) return;
          const r = doc.createRange();
          r.selectNodeContents(el);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }

        // ---- 发送按钮左侧极简胶囊 ----

        function removeAllBadgesOnly() {
          mountedBadges.forEach((entry) => {
            if (entry.host && entry.host.isConnected) {
              entry.host.remove();
            }
          });
          mountedBadges.clear();
          const leftovers = doc.querySelectorAll('.' + BADGE_HOST_CLASS);
          for (let i = 0; i < leftovers.length; i += 1) {
            leftovers[i].remove();
          }
        }

        function ensureBadgeForSendBox(sendBox) {
          if (!enabled || !readCfg().richTextBadge || !sendBox) return null;
          const st = getBoxState(sendBox);
          if (st.badgeHost && st.badgeHost.isConnected) return st;

          const btnSend = sendBox.querySelector('.btn-send');
          if (!btnSend || !btnSend.parentElement) return null;

          const parent = btnSend.parentElement;
          const oldHost = parent.querySelector('.' + BADGE_HOST_CLASS);
          if (oldHost) oldHost.remove();

          const host = doc.createElement('span');
          host.className = BADGE_HOST_CLASS;
          const shadow = host.attachShadow({ mode: 'open' });
          const style = doc.createElement('style');
          style.textContent = createBadgeStyles();
          shadow.appendChild(style);

          const pill = doc.createElement('div');
          pill.className = 'pill';
          pill.setAttribute('data-state', 'idle');
          pill.innerHTML =
            '<button type="button" class="pill-main" data-role="main">' +
            '<span class="dot"></span><span data-role="label">富文本</span>' +
            '</button>' +
            '<button type="button" class="pill-close" data-role="close" title="取消渲染，按纯文本原样发送" aria-label="取消渲染" hidden>' +
            '<svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">' +
            '<path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>' +
            '</button>' +
            '<button type="button" class="pill-restore" data-role="restore" title="恢复 Markdown / 富文本渲染" hidden>恢复</button>';
          shadow.appendChild(pill);

          const sendWrapper = btnSend.closest('.btn-send-wrapper, .send-btn-wrapper');
          if (sendWrapper && sendWrapper.parentElement && sendBox.contains(sendWrapper.parentElement)) {
            sendWrapper.parentElement.insertBefore(host, sendWrapper);
          } else {
            parent.insertBefore(host, btnSend);
          }

          const mainBtn = pill.querySelector('[data-role="main"]');
          const closeBtn = pill.querySelector('[data-role="close"]');
          const restoreBtn = pill.querySelector('[data-role="restore"]');

          st.badgeHost = host;
          st.badgePill = pill;
          st.badgeMain = mainBtn;
          st.badgeText = pill.querySelector('[data-role="label"]');
          st.badgeClose = closeBtn;
          st.badgeRestore = restoreBtn;

          readDarkAndAccent();
          pill.setAttribute('data-dark', isDark ? '1' : '0');
          pill.style.setProperty('--p-accent', accentHex || '#2e6f7d');
          alignBadgeWithSendBtn(host, btnSend);

          mountedBadges.add({ host, pill, sendBox, btnSend });

          mainBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const curState = pill.getAttribute('data-state');
            if (curState === 'blocked' || curState === 'error' || curState === 'plain') return;
            const nativeEd = findNativeEditorInSendBox(sendBox);
            if (st.wysiwygActive) {
              exitWysiwygMode(sendBox, true);
              return;
            }
            if (!readCfg().richTextWysiwyg) return;
            const rawText = extractEditorText(nativeEd);
            const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
            if (safety.blocked) return;
            enterWysiwygMode(sendBox, rawText);
          });

          closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (st.wysiwygActive) {
              exitWysiwygMode(sendBox, true, '', { manualOverride: 'plain' });
              return;
            }
            st.manualOverride = 'plain';
            st.armedByToolbar = false;
            const nativeEd = findNativeEditorInSendBox(sendBox);
            if (nativeEd && typeof nativeEd.focus === 'function') nativeEd.focus();
            syncBadgeForSendBox(sendBox);
          });

          restoreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const nativeEd = findNativeEditorInSendBox(sendBox);
            const rawText = extractEditorText(nativeEd);
            const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
            if (safety.blocked) return;
            st.manualOverride = 'rich';
            if (nativeEd && typeof nativeEd.focus === 'function') nativeEd.focus();
            syncBadgeForSendBox(sendBox);
          });

          return st;
        }

        function evaluateSendMode(sendBox) {
          const st = getBoxState(sendBox);
          const nativeEd = findNativeEditorInSendBox(sendBox);

          if (st.wysiwygActive && st.wysiwygEl) {
            const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
            const safety = inspectSafetyBlock(null, sendBox, model.plainText, win, doc, sendCoordinator);
            if (safety.blocked) {
              return {
                willSendRich: false,
                isWysiwyg: true,
                engine: 'none',
                model,
                safety,
                state: 'blocked',
                label: safety.label,
                title:
                  safety.reason === 'auto-at-bot'
                    ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
                    : '检测到 @提及、引用回复或附件，将自动回退原版发送'
              };
            }
            const hasFormat = model.engine !== 'none';
            const modeTag = model.engine === 'markdown' ? '预览 · MD' : '预览';
            return {
              willSendRich: hasFormat,
              isWysiwyg: true,
              engine: model.engine,
              model,
              safety,
              state: 'active',
              label: modeTag,
              title:
                model.engine === 'markdown'
                  ? '当前为预览模式（将按 Markdown 气泡发出；点左侧切源码，点右侧 × 改按纯文本原样发出）'
                  : '当前为预览模式（行内样式走精简气泡支持彩色文字；点左侧切源码，点右侧 × 改按纯文本原样发出）'
            };
          }

          const rawText = extractEditorText(nativeEd);
          const analysis = parser.analyzeRichText(rawText);
          const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);

          if (!rawText || !rawText.trim()) {
            st.armedByToolbar = false;
            if (st.manualOverride === 'plain') st.manualOverride = null;
            return {
              willSendRich: false,
              isWysiwyg: false,
              engine: 'none',
              analysis,
              safety,
              state: safety.reason === 'auto-at-bot' ? 'blocked' : 'idle',
              label: safety.reason === 'auto-at-bot' ? safety.label : '富文本',
              title:
                safety.reason === 'auto-at-bot'
                  ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
                  : readCfg().richTextWysiwyg
                    ? '点击进入富文本预览模式（Ctrl/Cmd+Shift+M），或选中文字弹出格式条'
                    : '预览模式已关闭（当前为源码模式，选中文字仍可使用格式条并自动渲染发送）'
            };
          }

          const autoWantsRich = st.armedByToolbar || analysis.hasStrongTrigger;
          const wantsRich = st.manualOverride === 'rich' || (st.manualOverride !== 'plain' && autoWantsRich);

          if (wantsRich && safety.blocked) {
            return {
              willSendRich: false,
              isWysiwyg: false,
              engine: 'none',
              analysis,
              safety,
              state: 'blocked',
              label: safety.label,
              title:
                safety.reason === 'auto-at-bot'
                  ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
                  : '检测到 @提及、引用回复或图片/附件，已自动走原版发送'
            };
          }

          if (wantsRich) {
            const engine = analysis.engine === 'markdown' ? 'markdown' : 'marks';
            return {
              willSendRich: true,
              isWysiwyg: false,
              engine,
              analysis,
              safety,
              state: 'active',
              label: engine === 'markdown' ? '源码 · MD' : '源码',
              title: '当前为源码模式（发送时自动渲染；点左侧切预览，点右侧 × 改按纯文本原样发出）'
            };
          }

          if (st.manualOverride === 'plain' && analysis.hasStrongTrigger) {
            if (safety.blocked) {
              return {
                willSendRich: false,
                isWysiwyg: false,
                engine: 'none',
                analysis,
                safety,
                state: 'blocked',
                label: safety.label,
                title: '检测到 @提及、引用回复或图片/附件，已自动走原版发送'
              };
            }
            return {
              willSendRich: false,
              isWysiwyg: false,
              engine: 'none',
              analysis,
              safety,
              state: 'plain',
              label: '纯文本',
              restoreLabel: analysis.engine === 'markdown' ? '恢复MD' : '恢复',
              title: '已取消渲染，将按原始纯文本发出（点右侧可恢复渲染；发完本条后自动复位）'
            };
          }

          return {
            willSendRich: false,
            isWysiwyg: false,
            engine: 'none',
            analysis,
            safety,
            state: 'idle',
            label: '富文本',
            title: '点击进入富文本预览模式（Ctrl/Cmd+Shift+M），或选中文字弹出格式条'
          };
        }

        function syncBadgeForSendBox(sendBox) {
          if (!enabled || !sendBox) return;
          if (!readCfg().richTextBadge) {
            const cur = getBoxState(sendBox);
            if (cur.badgeHost && cur.badgeHost.isConnected) cur.badgeHost.remove();
            cur.badgeHost = null;
            cur.badgePill = null;
            return;
          }
          const st = ensureBadgeForSendBox(sendBox);
          if (!st || !st.badgePill || !st.badgeText) return;

          const btnSend = sendBox.querySelector('.btn-send');
          if (btnSend && st.badgeHost) alignBadgeWithSendBtn(st.badgeHost, btnSend);

          if (st.flashError) {
            st.badgePill.setAttribute('data-state', 'error');
            st.badgeText.textContent = st.flashError;
            if (st.badgeMain) st.badgeMain.title = st.flashError;
            if (st.badgeClose) st.badgeClose.hidden = true;
            if (st.badgeRestore) st.badgeRestore.hidden = true;
            return;
          }

          const decision = evaluateSendMode(sendBox);
          st.badgePill.setAttribute('data-state', decision.state);
          st.badgeText.textContent = decision.label;
          if (st.badgeMain) st.badgeMain.title = decision.title;
          if (st.badgeClose) st.badgeClose.hidden = decision.state !== 'active';
          if (st.badgeRestore) {
            const showRestore = decision.state === 'plain';
            st.badgeRestore.hidden = !showRestore;
            if (showRestore) {
              st.badgeRestore.textContent = decision.restoreLabel || '恢复';
            }
          }
        }

        function flashBadgeError(sendBox, msg) {
          const st = getBoxState(sendBox);
          if (st.flashTimer) win.clearTimeout(st.flashTimer);
          st.flashError = msg || '发送失败';
          syncBadgeForSendBox(sendBox);
          st.flashTimer = win.setTimeout(() => {
            st.flashError = '';
            st.flashTimer = 0;
            syncBadgeForSendBox(sendBox);
          }, 2400);
        }

        function fallbackSendViaNative(sendBox, plainText) {
          const nativeEd = findNativeEditorInSendBox(sendBox);
          const btnSend = sendBox.querySelector('.btn-send');
          exitWysiwygMode(sendBox, false);
          if (!nativeEd || !plainText) return;
          writeTextToNativeEditor(nativeEd, plainText, doc);
          win.setTimeout(() => {
            if (btnSend) btnSend.click();
          }, 25);
        }

        async function performRichSend(sendBox, forceRich) {
          const st = getBoxState(sendBox);
          if (st.sending) return false;
          const nativeEd = findNativeEditorInSendBox(sendBox);

          if (st.wysiwygActive && st.wysiwygEl) {
            const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
            if (!model.plainText && !model.markdownText) return false;

            const safety = inspectSafetyBlock(null, sendBox, model.plainText, win, doc, sendCoordinator);
            if (safety.blocked) {
              fallbackSendViaNative(sendBox, model.plainText);
              return true;
            }

            // 若所见即所得里完全没有任何格式且非强制富文本，直接走原版纯文本发（保留普通摘要）
            if (!forceRich && model.engine === 'none') {
              fallbackSendViaNative(sendBox, model.plainText);
              return true;
            }

            const built = parser.buildRtcPayloadFromWysiwygDom(st.wysiwygEl);
            if (!built || !built.payload) return false;

            st.sending = true;
            hideBubble();
            try {
              const res = await bridge.sendRtc(built.payload, st.wysiwygChatId || '');
              if (res && res.ok) {
                // 发送成功后干净清空并回到原版待机态（按需切入，下次普通聊天零打扰）
                exitWysiwygMode(sendBox, false);
                if (nativeEd) nativeEd.focus();
                return true;
              }
              flashBadgeError(sendBox, (res && res.error) || '富文本发送失败');
              return false;
            } finally {
              st.sending = false;
            }
          }

          if (!nativeEd) return false;
          const rawText = extractEditorText(nativeEd);
          if (!rawText || !rawText.trim()) return false;

          const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
          if (safety.blocked) {
            syncBadgeForSendBox(sendBox);
            return false;
          }

          const decision = evaluateSendMode(sendBox);
          if (!forceRich && !decision.willSendRich) return false;

          const built = parser.buildRtcPayload(rawText, decision.engine === 'markdown' ? 'markdown' : undefined);
          if (!built || !built.payload) return false;

          st.sending = true;
          hideBubble();
          try {
            const res = await bridge.sendRtc(built.payload, '');
            if (res && res.ok) {
              clearNativeEditor(nativeEd, doc);
              st.armedByToolbar = false;
              st.manualOverride = null;
              syncBadgeForSendBox(sendBox);
              return true;
            }
            flashBadgeError(sendBox, (res && res.error) || '富文本发送失败');
            return false;
          } finally {
            st.sending = false;
          }
        }

        // ---- 全局事件监听 ----

        function scheduleSelectionCheck() {
          if (!enabled) return;
          if (selectionTimer) win.clearTimeout(selectionTimer);
          selectionTimer = win.setTimeout(() => {
            selectionTimer = 0;
            if (!enabled) return;
            if (
              bubbleEl &&
              !bubbleEl.hidden &&
              ((linkBoxEl && !linkBoxEl.hidden) ||
                (stylePopEl && !stylePopEl.hidden) ||
                (headingPopEl && !headingPopEl.hidden))
            ) {
              if (doc.activeElement === bubbleHost) return;
            }
            if (bubbleEl && !bubbleEl.hidden && linkBoxEl && !linkBoxEl.hidden) {
              return;
            }
            const active = doc.activeElement;
            const found = findAnyQxEditor(active);
            if (!found) {
              hideBubble();
              return;
            }
            ensureBadgeForSendBox(found.sendBox);
            const cap = captureCurrentSelection(found.editor, found.sendBox, found.isWysiwyg);
            if (!cap) {
              hideBubble();
              return;
            }
            ensureBubbleMounted();
            positionBubble(cap.rect);
          }, 40);
        }

        function onSelectionChange() {
          scheduleSelectionCheck();
        }

        function onMouseUp(e) {
          if (!enabled) return;
          if (bubbleHost && e.target === bubbleHost) return;
          scheduleSelectionCheck();
        }

        function onFocusIn(e) {
          if (!enabled) return;
          exitAllWysiwygIfChatChanged();
          const found = findAnyQxEditor(e.target);
          if (found) {
            bridge.refreshHotkeyAsync();
            syncBadgeForSendBox(found.sendBox);
          }
        }

        function onBeforeInput(e) {
          if (!enabled) return;
          const found = findAnyQxEditor(e.target);
          if (!found || !found.isWysiwyg) return;
          const st = getBoxState(found.sendBox);
          if (st.isApplyingHistory) return;

          const inputType = String(e.inputType || '');
          if (inputType === 'historyUndo') {
            e.preventDefault();
            performWysiwygUndo(found.sendBox);
            return;
          }
          if (inputType === 'historyRedo') {
            e.preventDefault();
            performWysiwygRedo(found.sendBox);
            return;
          }
          if (inputType.indexOf('format') === 0 || inputType === 'insertCompositionText') {
            return;
          }

          const now = Date.now();
          const group =
            inputType.indexOf('delete') === 0
              ? 'delete'
              : inputType === 'insertParagraph' || inputType === 'insertLineBreak'
                ? 'break'
                : 'insert';
          if (group === 'break' || group !== st.lastTypingType || now - st.lastTypingSnapAt > 450) {
            pushUndoSnapshot(found.sendBox);
            st.lastTypingSnapAt = now;
            st.lastTypingType = group;
          }
        }

        function isHeadingEmpty(hEl) {
          if (!hEl) return false;
          const txt = (hEl.textContent || '').replace(/\u200B/g, '').trim();
          if (txt) return false;
          if (hEl.querySelector && hEl.querySelector('img, svg, hr, video, audio, iframe')) return false;
          return true;
        }

        function isWysiwygCompletelyEmpty(wysiwygEl) {
          if (!wysiwygEl) return false;
          const txt = (wysiwygEl.textContent || '').replace(/\u200B/g, '').trim();
          if (txt) return false;
          if (wysiwygEl.querySelector && wysiwygEl.querySelector('img, svg, hr, video, audio, iframe, pre, table')) return false;
          return true;
        }

        function normalizeEmptyHeadings(wysiwygEl, sendBox) {
          if (!wysiwygEl || typeof wysiwygEl.querySelectorAll !== 'function') return false;
          const headings = wysiwygEl.querySelectorAll('h1, h2, h3');
          if (!headings || headings.length === 0) return false;
          const sel = doc.getSelection && doc.getSelection();
          let changed = false;
          for (let i = 0; i < headings.length; i += 1) {
            const h = headings[i];
            if (!isHeadingEmpty(h) || !h.parentNode) continue;
            const hadCaret = Boolean(
              sel &&
                sel.rangeCount > 0 &&
                (sel.getRangeAt(0).startContainer === h || (h.contains && h.contains(sel.getRangeAt(0).startContainer)))
            );
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            h.parentNode.replaceChild(p, h);
            if (hadCaret) {
              setCaretInsideStart(p);
            }
            changed = true;
          }
          if (changed) {
            syncWysiwygEmptyFlag(wysiwygEl);
            if (sendBox) syncBadgeForSendBox(sendBox);
          }
          return changed;
        }

        function unwrapNestedBlocksInWysiwyg(wysiwygEl) {
          if (!wysiwygEl || typeof wysiwygEl.querySelectorAll !== 'function') return;
          const invalid = wysiwygEl.querySelectorAll(
            'h1 > pre, h1 > ul, h1 > ol, h1 > blockquote, h1 > p, h1 > div, ' +
              'h2 > pre, h2 > ul, h2 > ol, h2 > blockquote, h2 > p, h2 > div, ' +
              'h3 > pre, h3 > ul, h3 > ol, h3 > blockquote, h3 > p, h3 > div, ' +
              'p > pre, p > ul, p > ol, p > blockquote, p > h1, p > h2, p > h3'
          );
          for (let i = invalid.length - 1; i >= 0; i -= 1) {
            const child = invalid[i];
            const parent = child.parentElement;
            if (!parent || parent === wysiwygEl || !parent.parentNode) continue;
            const grand = parent.parentNode;
            grand.insertBefore(child, parent.nextSibling);
            const parentTxt = (parent.textContent || '').replace(/\u200B/g, '').trim();
            const hasNonBrChild =
              parent.children &&
              Array.from(parent.children).some((el) => el && String(el.tagName || '').toLowerCase() !== 'br');
            if (!parentTxt && !hasNonBrChild) {
              grand.removeChild(parent);
            }
          }
        }

        function onInput(e) {
          if (!enabled) return;
          const found = findAnyQxEditor(e.target);
          if (!found) return;
          if (found.isWysiwyg) {
            let appliedShortcut = false;
            if (!e.isComposing) {
              appliedShortcut = tryApplyTyporaShortcuts(found.editor, found.sendBox);
              if (!appliedShortcut) {
                const inputType = String(e.inputType || '');
                if (!inputType || inputType.indexOf('delete') === 0 || inputType === 'insertFromCut') {
                  normalizeEmptyHeadings(found.editor, found.sendBox);
                }
              }
            }
            syncWysiwygEmptyFlag(found.editor);
          }
          syncBadgeForSendBox(found.sendBox);
        }

        function onPaste(e) {
          if (!enabled) return;
          if (isInternalPasteDispatch) return;
          const found = findAnyQxEditor(e.target);
          if (!found) return;

          const cd = e.clipboardData;
          const hasImageItem =
            cd &&
            cd.items &&
            Array.from(cd.items).some((it) => it && it.type && it.type.indexOf('image/') === 0);

          // 1) 在所见即所得框内粘贴
          if (found.isWysiwyg) {
            if (hasImageItem) {
              // 粘贴图片时无缝退回原生框，并将图片剪贴板接力给企信原生上传逻辑
              const imgFiles = Array.from(cd.items)
                .filter((it) => it && it.type && it.type.indexOf('image/') === 0)
                .map((it) => it.getAsFile())
                .filter(Boolean);
              e.preventDefault();
              e.stopImmediatePropagation();
              exitWysiwygMode(found.sendBox, true);
              const nativeEd = findNativeEditorInSendBox(found.sendBox);
              if (nativeEd && imgFiles.length > 0 && typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
                win.setTimeout(() => {
                  try {
                    const dt = new DataTransfer();
                    imgFiles.forEach((f) => dt.items.add(f));
                    nativeEd.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
                  } catch (err) {}
                }, 30);
              }
              return;
            }

            if (!readCfg().richTextPasteConvert) {
              const plain = cd ? cd.getData('text/plain') || '' : '';
              if (plain) {
                e.preventDefault();
                e.stopImmediatePropagation();
                pushUndoSnapshot(found.sendBox);
                const lines = plain.replace(/\r\n?/g, '\n').split('\n');
                for (let i = 0; i < lines.length; i += 1) {
                  if (lines[i]) doc.execCommand('insertText', false, lines[i]);
                  if (i < lines.length - 1) {
                    if (!doc.execCommand('insertLineBreak', false)) {
                      doc.execCommand('insertText', false, '\n');
                    }
                  }
                }
              }
              syncWysiwygEmptyFlag(found.editor);
              syncBadgeForSendBox(found.sendBox);
              return;
            }

            const plain = cd ? cd.getData('text/plain') || '' : '';
            const html = cd ? cd.getData('text/html') || '' : '';
            if (!plain && !html) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            pushUndoSnapshot(found.sendBox);

            const sel = doc.getSelection && doc.getSelection();
            const inCodeBlock =
              sel && sel.rangeCount > 0 && Boolean(closestTagInside(sel.getRangeAt(0).startContainer, found.editor, new Set(['PRE'])));

            if (inCodeBlock) {
              if (plain) doc.execCommand('insertText', false, plain.replace(/\r\n?/g, '\n'));
            } else {
              const ana = parser.analyzeRichText(plain);
              let richMarkdownToInsert = '';
              let fallbackPlain = plain;
              if (ana.hasRich) {
                richMarkdownToInsert = plain;
              } else if (html && typeof parser.clipboardHtmlToMarkdown === 'function') {
                const htmlRes = parser.clipboardHtmlToMarkdown(html, win && win.DOMParser);
                if (htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
                  richMarkdownToInsert = htmlRes.markdown;
                } else if (!fallbackPlain && htmlRes && htmlRes.plainText) {
                  fallbackPlain = htmlRes.plainText;
                }
              }

              if (richMarkdownToInsert) {
                const htmlToInsert = parser.markdownToWysiwygHtml(richMarkdownToInsert);
                if (isWysiwygCompletelyEmpty(found.editor)) {
                  found.editor.innerHTML = htmlToInsert;
                  placeCaretAtEnd(found.editor);
                } else {
                  if (sel && sel.rangeCount > 0) {
                    const curHeading = closestTagInside(sel.getRangeAt(0).startContainer, found.editor, new Set(['H1', 'H2', 'H3']));
                    if (curHeading && isHeadingEmpty(curHeading) && curHeading.parentNode) {
                      const p = doc.createElement('p');
                      p.appendChild(doc.createElement('br'));
                      curHeading.parentNode.replaceChild(p, curHeading);
                      setCaretInsideStart(p);
                    }
                  }
                  doc.execCommand('insertHTML', false, htmlToInsert);
                  unwrapNestedBlocksInWysiwyg(found.editor);
                }
              } else if (fallbackPlain) {
                const lines = fallbackPlain.replace(/\r\n?/g, '\n').split('\n');
                for (let i = 0; i < lines.length; i += 1) {
                  if (lines[i]) doc.execCommand('insertText', false, lines[i]);
                  if (i < lines.length - 1) {
                    if (!doc.execCommand('insertLineBreak', false)) doc.execCommand('insertText', false, '\n');
                  }
                }
              }
            }
            syncWysiwygEmptyFlag(found.editor);
            syncBadgeForSendBox(found.sendBox);
            return;
          }

          // 2) 在原生框内粘贴：优先识别纯 Markdown，其次识别结构化富文本 HTML（同步绕过企信原生 <ol> 截断列表外文字的缺陷）
          if (!readCfg().richTextPasteConvert) {
            win.setTimeout(() => {
              syncBadgeForSendBox(found.sendBox);
            }, 30);
            return;
          }
          const pasteState = getBoxState(found.sendBox);
          if (!hasImageItem && cd) {
            const plain = cd.getData('text/plain') || '';
            const html = cd.getData('text/html') || '';
            const ana = parser.analyzeRichText(plain);
            const htmlRes =
              !ana.hasStrongTrigger && html && typeof parser.clipboardHtmlToMarkdown === 'function'
                ? parser.clipboardHtmlToMarkdown(html, win && win.DOMParser)
                : null;

            if (!readCfg().richTextWysiwyg) {
              if (pasteState.manualOverride !== 'plain' && htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
                const htmlAna = parser.analyzeRichText(htmlRes.markdown);
                if (htmlAna.hasStrongTrigger || htmlRes.hasOrderedList) {
                  e.preventDefault();
                  e.stopImmediatePropagation();
                  insertPlainTextToNativeEditor(found.editor, htmlRes.markdown, doc);
                }
              }
              win.setTimeout(() => {
                syncBadgeForSendBox(found.sendBox);
              }, 30);
              return;
            }

            if (pasteState.manualOverride !== 'plain') {
              let richSource = '';
              if (ana.hasStrongTrigger) {
                richSource = plain;
              } else if (htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
                const htmlAna = parser.analyzeRichText(htmlRes.markdown);
                if (htmlAna.hasStrongTrigger || htmlRes.hasOrderedList) {
                  richSource = htmlRes.markdown;
                }
              }

              if (richSource) {
                const curText = extractEditorText(found.editor);
                const merged = curText ? curText + '\n' + richSource : richSource;
                const safety = inspectSafetyBlock(found.editor, found.sendBox, merged, win, doc, sendCoordinator);
                if (!safety.blocked) {
                  e.preventDefault();
                  e.stopImmediatePropagation();
                  enterWysiwygMode(found.sendBox, merged, { undoBaseMarkdown: curText });
                  return;
                }
                // 安全守卫阻断（如含 @提及 / 引用 / 附件）时，若剪贴板含 <ol>，同样拦截防止企信原生丢弃列表外内容
                if (htmlRes && htmlRes.hasOrderedList && !htmlRes.hasImage) {
                  e.preventDefault();
                  e.stopImmediatePropagation();
                  insertPlainTextToNativeEditor(found.editor, htmlRes.plainText || htmlRes.markdown || plain, doc);
                  win.setTimeout(() => {
                    syncBadgeForSendBox(found.sendBox);
                  }, 30);
                  return;
                }
              }
            } else if (htmlRes && htmlRes.hasOrderedList && !htmlRes.hasImage) {
              // 用户主动点 × 处于纯文本态时，遇到含 <ol> 的富文本粘贴也要拦截企信原生截断，保留全部段落与编号纯文本
              e.preventDefault();
              e.stopImmediatePropagation();
              insertPlainTextToNativeEditor(found.editor, htmlRes.plainText || plain, doc);
              win.setTimeout(() => {
                syncBadgeForSendBox(found.sendBox);
              }, 30);
              return;
            }
          }

          win.setTimeout(() => {
            syncBadgeForSendBox(found.sendBox);
          }, 30);
        }

        function handleWysiwygSpecialKeys(e, wysiwygEl, sendBox) {
          const sel = doc.getSelection && doc.getSelection();
          const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
          const anchor = range ? range.startContainer : null;
          const preEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['PRE'])) : null;
          const codeEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['CODE'])) : null;
          const quoteEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['BLOCKQUOTE'])) : null;
          const liEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['LI'])) : null;
          const hEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['H1', 'H2', 'H3'])) : null;

          // 在普通正文敲 @（非代码块/行内代码内，且处于行首或空白后）自动无损退回原生框唤起企信 @ 选人
          if (e.key === '@' && !preEl && !codeEl) {
            const prevChar =
              anchor && anchor.nodeType === 3 && range && range.startOffset > 0
                ? (anchor.nodeValue || '')[range.startOffset - 1]
                : '';
            if (!prevChar || /[\s，。！？；：]/.test(prevChar)) {
              e.preventDefault();
              e.stopImmediatePropagation();
              exitWysiwygMode(sendBox, true, '@');
              return true;
            }
          }

          // 代码块内：Tab 缩进两空格；Enter 插入换行（末尾空行再按 Enter 跳出代码块）
          if (preEl && e.key === 'Tab') {
            e.preventDefault();
            doc.execCommand('insertText', false, '  ');
            return true;
          }

          if (e.key === 'Enter' || e.keyCode === 13) {
            const mod = e.metaKey || e.ctrlKey;

            // 0) Typora 经典快捷：普通段落行首输入 ``` 或 ```lang 后直接按回车，立即展开为圆角代码块（不误发）
            if (!preEl && !mod && !e.altKey && anchor && anchor.nodeType === 3 && range && range.collapsed) {
              const lineBefore = (anchor.nodeValue || '').slice(0, range.startOffset).trim();
              const fenceEnter = lineBefore.match(/^```([A-Za-z0-9_+#.-]*)$/);
              if (fenceEnter) {
                const blk = closestBlockIn(anchor, wysiwygEl);
                e.preventDefault();
                e.stopImmediatePropagation();
                pushUndoSnapshot(sendBox);
                const pre = doc.createElement('pre');
                pre.setAttribute('data-fdt-block', 'code');
                if (fenceEnter[1]) pre.setAttribute('data-lang', fenceEnter[1]);
                const code = doc.createElement('code');
                code.appendChild(doc.createElement('br'));
                pre.appendChild(code);
                const trailingP = doc.createElement('p');
                trailingP.appendChild(doc.createElement('br'));
                replaceCurrentBlock(wysiwygEl, blk, anchor, pre, trailingP);
                setCaretInsideStart(code);
                syncWysiwygEmptyFlag(wysiwygEl);
                syncBadgeForSendBox(sendBox);
                return true;
              }
            }

            // 1) 代码块内按纯 Enter 换行；若在代码块末尾空行再按 Enter 则跳出到下方新段落
            if (preEl && !mod) {
              e.preventDefault();
              e.stopImmediatePropagation();
              const codeTarget = preEl.querySelector('code') || preEl;
              const rawCode = (codeTarget.textContent || '').replace(/\u200B/g, '');
              if (range && range.collapsed && /\n$/.test(rawCode) && isRangeAtEndOfBlock(range, preEl, doc)) {
                codeTarget.textContent = rawCode.replace(/\n$/, '');
                let nextP = preEl.nextElementSibling;
                if (!nextP || nextP.tagName !== 'P') {
                  nextP = doc.createElement('p');
                  nextP.appendChild(doc.createElement('br'));
                  preEl.parentNode.insertBefore(nextP, preEl.nextSibling);
                }
                setCaretInsideStart(nextP);
              } else {
                doc.execCommand('insertText', false, '\n');
              }
              syncWysiwygEmptyFlag(wysiwygEl);
              return true;
            }

            // 2) 列表内按纯 Enter（且 Shift/Ctrl/Meta 未按下）：空列表项退出列表，非空项续接下一项
            if (liEl && !mod && !e.shiftKey && !e.altKey) {
              const liTxt = (liEl.textContent || '').replace(/\u200B/g, '').trim();
              if (!liTxt) {
                e.preventDefault();
                e.stopImmediatePropagation();
                pushUndoSnapshot(sendBox);
                const listParent = liEl.parentElement;
                const p = doc.createElement('p');
                p.appendChild(doc.createElement('br'));
                liEl.remove();
                if (listParent) {
                  if (listParent.children.length === 0) {
                    listParent.parentNode.replaceChild(p, listParent);
                  } else {
                    listParent.parentNode.insertBefore(p, listParent.nextSibling);
                  }
                  setCaretInsideStart(p);
                }
                return true;
              }
              // 列表项有字且按纯 Enter：交由浏览器原生续接下一列表项，不提前误发
              return true;
            }

            // 3) 标题内按纯 Enter（无 mod/alt/shift）：空标题还原为 <p>；非空标题拆分/新建下方 <p> 并移入光标，避免触发发送
            if (hEl && !mod && !e.altKey && !e.shiftKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              pushUndoSnapshot(sendBox);
              if (isHeadingEmpty(hEl)) {
                const p = doc.createElement('p');
                p.appendChild(doc.createElement('br'));
                if (hEl.parentNode) hEl.parentNode.replaceChild(p, hEl);
                setCaretInsideStart(p);
              } else {
                const p = doc.createElement('p');
                if (range && hEl.contains(range.endContainer)) {
                  if (!range.collapsed && typeof range.deleteContents === 'function') {
                    range.deleteContents();
                  }
                  const afterRange = doc.createRange();
                  afterRange.setStart(range.endContainer, range.endOffset);
                  afterRange.setEnd(hEl, hEl.childNodes.length);
                  const frag = afterRange.extractContents();
                  const fragText = (frag.textContent || '').replace(/\u200B/g, '');
                  if (fragText.length > 0) {
                    p.appendChild(frag);
                  } else {
                    p.appendChild(doc.createElement('br'));
                  }
                } else {
                  p.appendChild(doc.createElement('br'));
                }
                if (!(hEl.textContent || '').replace(/\u200B/g, '').trim()) {
                  hEl.innerHTML = '<br>';
                }
                if (hEl.parentNode) {
                  hEl.parentNode.insertBefore(p, hEl.nextSibling);
                }
                setCaretInsideStart(p);
              }
              syncWysiwygEmptyFlag(wysiwygEl);
              syncBadgeForSendBox(sendBox);
              return true;
            }

            // 4) 引用块内按纯 Enter（无 mod/alt/shift）：空引用或末尾空行退出回 <p>，否则块内换行，避免触发发送
            if (quoteEl && !mod && !e.altKey && !e.shiftKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              pushUndoSnapshot(sendBox);
              const qTxt = (quoteEl.textContent || '').replace(/\u200B/g, '').trim();
              if (!qTxt) {
                const p = doc.createElement('p');
                p.appendChild(doc.createElement('br'));
                if (quoteEl.parentNode) quoteEl.parentNode.replaceChild(p, quoteEl);
                setCaretInsideStart(p);
                syncWysiwygEmptyFlag(wysiwygEl);
                syncBadgeForSendBox(sendBox);
                return true;
              }

              let exitQuote = false;
              let emptyInnerBlock = null;
              if (range && range.collapsed) {
                let cur = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
                while (cur && cur !== quoteEl) {
                  if (cur.parentElement === quoteEl && (cur.tagName === 'P' || cur.tagName === 'DIV')) {
                    if (!(cur.textContent || '').replace(/\u200B/g, '').trim()) {
                      emptyInnerBlock = cur;
                      exitQuote = true;
                    }
                    break;
                  }
                  cur = cur.parentElement;
                }
                if (!exitQuote && quoteEl.contains(range.endContainer) && quoteEl.contains(range.startContainer)) {
                  const afterRange = doc.createRange();
                  afterRange.setStart(range.endContainer, range.endOffset);
                  afterRange.setEnd(quoteEl, quoteEl.childNodes.length);
                  const afterText = extractNodeText(afterRange.cloneContents()).replace(/\n/g, '').trim();
                  if (!afterText) {
                    const beforeRange = doc.createRange();
                    beforeRange.setStart(quoteEl, 0);
                    beforeRange.setEnd(range.startContainer, range.startOffset);
                    const beforeRaw = extractNodeText(beforeRange.cloneContents());
                    if (/\n$/.test(beforeRaw)) {
                      exitQuote = true;
                    }
                  }
                }
              }

              if (exitQuote) {
                if (emptyInnerBlock && emptyInnerBlock.parentNode === quoteEl) {
                  emptyInnerBlock.remove();
                } else {
                  while (quoteEl.lastChild) {
                    const last = quoteEl.lastChild;
                    if (last.nodeType === 1 && last.tagName === 'BR') {
                      last.remove();
                      continue;
                    }
                    if (last.nodeType === 3) {
                      const stripped = (last.nodeValue || '').replace(/\u200B/g, '');
                      if (!stripped || /^\n+$/.test(stripped)) {
                        last.remove();
                        continue;
                      }
                      if (/\n+$/.test(last.nodeValue || '')) {
                        last.nodeValue = last.nodeValue.replace(/\n+$/, '');
                      }
                    }
                    break;
                  }
                }
                if (!(quoteEl.textContent || '').replace(/\u200B/g, '').trim()) {
                  quoteEl.innerHTML = '<br>';
                }
                const p = doc.createElement('p');
                p.appendChild(doc.createElement('br'));
                if (quoteEl.parentNode) quoteEl.parentNode.insertBefore(p, quoteEl.nextSibling);
                setCaretInsideStart(p);
              } else if (range && quoteEl.contains(range.startContainer)) {
                if (!range.collapsed && typeof range.deleteContents === 'function') {
                  range.deleteContents();
                }
                const br = doc.createElement('br');
                range.insertNode(br);
                let hasVisibleAfter = false;
                try {
                  const afterBr = doc.createRange();
                  afterBr.setStartAfter(br);
                  afterBr.setEnd(quoteEl, quoteEl.childNodes.length);
                  const afterText = extractNodeText(afterBr.cloneContents()).replace(/\u200B/g, '');
                  hasVisibleAfter = afterText.length > 0;
                } catch (err) {}
                const nextR = doc.createRange();
                if (!hasVisibleAfter) {
                  const zwsp = doc.createTextNode('\u200B');
                  if (br.parentNode) {
                    br.parentNode.insertBefore(zwsp, br.nextSibling);
                    nextR.setStart(zwsp, 1);
                    nextR.collapse(true);
                  } else {
                    nextR.setStartAfter(br);
                    nextR.collapse(true);
                  }
                } else {
                  nextR.setStartAfter(br);
                  nextR.collapse(true);
                }
                if (sel) {
                  sel.removeAllRanges();
                  sel.addRange(nextR);
                }
              }
              syncWysiwygEmptyFlag(wysiwygEl);
              syncBadgeForSendBox(sendBox);
              return true;
            }
          }

          // 空标题按 Backspace / Delete 还原为普通段落
          if ((e.key === 'Backspace' || e.key === 'Delete') && hEl && isHeadingEmpty(hEl)) {
            e.preventDefault();
            pushUndoSnapshot(sendBox);
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            if (hEl.parentNode) hEl.parentNode.replaceChild(p, hEl);
            setCaretInsideStart(p);
            syncWysiwygEmptyFlag(wysiwygEl);
            syncBadgeForSendBox(sendBox);
            return true;
          }

          // 空引用块 / 空代码块行首按 Backspace 还原为普通段落
          if (e.key === 'Backspace' && (quoteEl || preEl) && range && range.collapsed) {
            const box = preEl || quoteEl;
            const txt = (box.textContent || '').replace(/\u200B/g, '').trim();
            if (!txt) {
              e.preventDefault();
              pushUndoSnapshot(sendBox);
              const p = doc.createElement('p');
              p.appendChild(doc.createElement('br'));
              box.parentNode.replaceChild(p, box);
              setCaretInsideStart(p);
              syncWysiwygEmptyFlag(wysiwygEl);
              syncBadgeForSendBox(sendBox);
              return true;
            }
          }

          return false;
        }

        function onKeyDown(e) {
          if (!enabled) return;
          if (e.isComposing || e.keyCode === 229) return;
          const mod = e.metaKey || e.ctrlKey;
          const keyLower = String(e.key || '').toLowerCase();

          // 优先接管预览态下的 Undo / Redo（含焦点停留在选区浮条但未在编辑链接框时）
          if (mod && !e.altKey && (keyLower === 'z' || (!e.metaKey && !e.shiftKey && keyLower === 'y'))) {
            const directFound = findAnyQxEditor(e.target);
            const targetSendBox =
              directFound && directFound.isWysiwyg
                ? directFound.sendBox
                : bubbleHost &&
                    (e.target === bubbleHost || doc.activeElement === bubbleHost) &&
                    (!linkBoxEl || linkBoxEl.hidden) &&
                    savedSendBox &&
                    getBoxState(savedSendBox).wysiwygActive
                  ? savedSendBox
                  : null;
            if (targetSendBox) {
              const isRedo = keyLower === 'y' || e.shiftKey;
              const handled = isRedo ? performWysiwygRedo(targetSendBox) : performWysiwygUndo(targetSendBox);
              if (handled) {
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
              }
            }
          }

          const found = findAnyQxEditor(e.target);
          if (!found) return;

          const { editor, sendBox, isWysiwyg } = found;

          // Ctrl/Cmd + Shift + M：一键切换预览模式 / 源码模式
          if (mod && e.shiftKey && !e.altKey && keyLower === 'm') {
            if (!readCfg().richTextWysiwyg && !isWysiwyg) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (isWysiwyg) {
              exitWysiwygMode(sendBox, true);
            } else {
              const rawText = extractEditorText(editor);
              const safety = inspectSafetyBlock(editor, sendBox, rawText, win, doc, sendCoordinator);
              if (!safety.blocked) enterWysiwygMode(sendBox, rawText);
            }
            return;
          }

          // Ctrl/Cmd + Alt + 1 / 2 / 3 / 0：设置一级/二级/三级大标题或还原正文（折叠光标同样生效）
          if (mod && e.altKey && !e.shiftKey && (keyLower === '1' || keyLower === '2' || keyLower === '3' || keyLower === '0')) {
            const headingAct = keyLower === '0' ? 'p' : 'h' + keyLower;
            const cap = captureCurrentSelection(editor, sendBox, isWysiwyg);
            if (cap) {
              e.preventDefault();
              e.stopPropagation();
              applyToolbarAction(headingAct);
              return;
            }
            if (isWysiwyg) {
              const sel = doc.getSelection && doc.getSelection();
              if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).startContainer)) {
                e.preventDefault();
                e.stopPropagation();
                savedEditor = editor;
                savedSendBox = sendBox;
                savedIsWysiwyg = true;
                savedRange = sel.getRangeAt(0).cloneRange();
                savedSelectedText = '';
                applyWysiwygFormat(headingAct);
                return;
              }
            }
          }

          // 选区快捷键（仅选区非空时生效）
          if (mod && !e.altKey) {
            let shortcutAct = '';
            if (!e.shiftKey && keyLower === 'b') shortcutAct = 'bold';
            else if (!e.shiftKey && keyLower === 'i') shortcutAct = 'italic';
            else if (!e.shiftKey && keyLower === 'e') shortcutAct = 'code';
            else if (e.shiftKey && keyLower === 'x') shortcutAct = 'strike';

            if (shortcutAct) {
              const cap = captureCurrentSelection(editor, sendBox, isWysiwyg);
              if (cap) {
                e.preventDefault();
                e.stopPropagation();
                applyToolbarAction(shortcutAct);
                return;
              }
            }
          }

          if (e.key === 'Escape') {
            hideBubble();
            return;
          }

          // 所见即所得框内的专属按键处理（代码块换行、列表续项、@无缝退回）
          if (isWysiwyg && handleWysiwygSpecialKeys(e, editor, sendBox)) {
            return;
          }

          // 发送快捷键拦截（统一交由 sendCoordinator 仲裁富文本与自动 @Bot，零竞态）
          if (e.key === 'Enter' || e.keyCode === 13) {
            if (!isWysiwyg && isAtMenuVisible(doc, win)) return;

            // Ctrl/Cmd + Shift + Enter 强制富文本发送
            const isForceRich = Boolean(mod && e.shiftKey && !e.altKey);
            if (!isForceRich) {
              const hotkey = bridge.getHotkey();
              const isSendTrigger =
                hotkey === 1
                  ? Boolean(e.ctrlKey && !e.shiftKey && !e.altKey)
                  : Boolean(!e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey);
              if (!isSendTrigger) return;
            }

            const decision = evaluateSendMode(sendBox);
            if (sendCoordinator && typeof sendCoordinator.coordinateSend === 'function') {
              const currentText = isWysiwyg
                ? (decision.model ? decision.model.markdownText || decision.model.plainText || '' : extractEditorText(editor))
                : extractEditorText(editor);
              const nativeEd = findNativeEditorInSendBox(sendBox);
              const btnSend = sendBox.querySelector('.btn-send');
              const coord = sendCoordinator.coordinateSend({
                trigger: 'enter',
                isWysiwyg,
                willSendRich: Boolean(decision.willSendRich),
                forceRich: isForceRich,
                text: currentText,
                nativeEd,
                btnSend,
                exitWysiwyg: (suffix) => exitWysiwygMode(sendBox, true, suffix)
              });
              if (coord.mode === 'rich') {
                e.preventDefault();
                e.stopImmediatePropagation();
                performRichSend(sendBox, isForceRich);
                return;
              }
              if (coord.preventDefault) {
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
              }
              if (decision.state === 'plain') {
                win.setTimeout(() => syncBadgeForSendBox(sendBox), 80);
              }
              return;
            }

            if (isForceRich || isWysiwyg || decision.willSendRich) {
              e.preventDefault();
              e.stopImmediatePropagation();
              performRichSend(sendBox, isForceRich);
              return;
            }
            if (decision.state === 'plain') {
              win.setTimeout(() => syncBadgeForSendBox(sendBox), 80);
            }
          }
        }

        function onClickCapture(e) {
          if (!enabled) return;
          if (sendCoordinator && typeof sendCoordinator.isBypassingSend === 'function' && sendCoordinator.isBypassingSend()) {
            return;
          }
          const target = e.target;
          if (!target || typeof target.closest !== 'function') return;

          // 切换左侧会话列表时，异步检查是否已切群并防串草稿
          if (target.closest('.f-qx-session-list-wrapper, .session-list, [data-chatid]')) {
            win.setTimeout(exitAllWysiwygIfChatChanged, 80);
          }

          // 点空白处收起浮条
          const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
          const insideBubble = Boolean(
            bubbleHost && (target === bubbleHost || bubbleHost.contains(target) || path.includes(bubbleHost))
          );
          if (bubbleHost && !insideBubble) {
            const insideEditor = Boolean(findAnyQxEditor(target));
            if (!insideEditor) hideBubble();
          }

          // 点击企信输入栏工具按钮（表情 / 图片 / 文件 / @）时，若处于预览模式则自动无损交还原版框
          const toolbarBtn = target.closest('.f-qx-send-wrapper .toolbar [class*="item-"], .f-qx-send-wrapper .toolbar li, .f-qx-send-wrapper .toolbar button');
          if (toolbarBtn) {
            const sb = findSendBox(toolbarBtn);
            if (sb && getBoxState(sb).wysiwygActive) {
              exitWysiwygMode(sb, true);
            }
            return;
          }

          // 点击企信原生「发送」按钮时按统一协调器接管（排除右侧切快捷键下拉箭头）
          if (target.closest('.switch-send-hotkey, .send-hotkey-wrapper')) return;
          const btnSend = target.closest('.btn-send');
          if (!btnSend) return;
          const sendBox = findSendBox(btnSend);
          if (!sendBox) return;
          const st = getBoxState(sendBox);
          const decision = evaluateSendMode(sendBox);

          if (sendCoordinator && typeof sendCoordinator.coordinateSend === 'function') {
            const nativeEd = findNativeEditorInSendBox(sendBox);
            const currentText = st.wysiwygActive && decision.model
              ? decision.model.markdownText || decision.model.plainText || ''
              : extractEditorText(nativeEd);
            const coord = sendCoordinator.coordinateSend({
              trigger: 'click',
              isWysiwyg: Boolean(st.wysiwygActive),
              willSendRich: Boolean(decision.willSendRich),
              forceRich: false,
              text: currentText,
              nativeEd,
              btnSend,
              exitWysiwyg: (suffix) => exitWysiwygMode(sendBox, true, suffix)
            });
            if (coord.mode === 'rich') {
              e.preventDefault();
              e.stopImmediatePropagation();
              performRichSend(sendBox, false);
              return;
            }
            if (coord.preventDefault) {
              e.preventDefault();
              e.stopImmediatePropagation();
            }
            return;
          }

          if (st.wysiwygActive) {
            e.preventDefault();
            e.stopImmediatePropagation();
            performRichSend(sendBox, false);
            return;
          }

          if (!decision.willSendRich) return;

          e.preventDefault();
          e.stopImmediatePropagation();
          performRichSend(sendBox, false);
        }

        function onScrollOrResize() {
          if (!enabled) return;
          if (bubbleEl && !bubbleEl.hidden && (!linkBoxEl || linkBoxEl.hidden)) {
            hideBubble();
          }
        }

        function mountExistingSendBoxes() {
          if (!enabled) return;
          exitAllWysiwygIfChatChanged();
          const sendBtns = doc.querySelectorAll('.btn-send');
          for (let i = 0; i < sendBtns.length; i += 1) {
            const sendBox = findSendBox(sendBtns[i]);
            if (sendBox) {
              syncBadgeForSendBox(sendBox);
            }
          }
        }

        function bindListeners() {
          if (listenersBound) return;
          listenersBound = true;
          doc.addEventListener('selectionchange', onSelectionChange, true);
          doc.addEventListener('mouseup', onMouseUp, true);
          doc.addEventListener('focusin', onFocusIn, true);
          doc.addEventListener('beforeinput', onBeforeInput, true);
          doc.addEventListener('input', onInput, true);
          doc.addEventListener('paste', onPaste, true);
          doc.addEventListener('keydown', onKeyDown, true);
          doc.addEventListener('click', onClickCapture, true);
          win.addEventListener('scroll', onScrollOrResize, true);
          win.addEventListener('resize', onScrollOrResize);
        }

        function unbindListeners() {
          if (!listenersBound) return;
          listenersBound = false;
          doc.removeEventListener('selectionchange', onSelectionChange, true);
          doc.removeEventListener('mouseup', onMouseUp, true);
          doc.removeEventListener('focusin', onFocusIn, true);
          doc.removeEventListener('beforeinput', onBeforeInput, true);
          doc.removeEventListener('input', onInput, true);
          doc.removeEventListener('paste', onPaste, true);
          doc.removeEventListener('keydown', onKeyDown, true);
          doc.removeEventListener('click', onClickCapture, true);
          win.removeEventListener('scroll', onScrollOrResize, true);
          win.removeEventListener('resize', onScrollOrResize);
        }

        function removeAllBadgesAndWysiwyg() {
          activeWysiwygBoxes.forEach((sendBox) => {
            exitWysiwygMode(sendBox, true);
          });
          activeWysiwygBoxes.clear();

          mountedBadges.forEach((entry) => {
            if (entry.host && entry.host.isConnected) {
              entry.host.remove();
            }
          });
          mountedBadges.clear();

          const leftovers = doc.querySelectorAll('.' + BADGE_HOST_CLASS + ', .' + WYSIWYG_CLASS);
          for (let i = 0; i < leftovers.length; i += 1) {
            leftovers[i].remove();
          }
          const hiddenHosts = doc.querySelectorAll('[' + HIDDEN_ATTR + '="1"]');
          for (let i = 0; i < hiddenHosts.length; i += 1) {
            hiddenHosts[i].removeAttribute(HIDDEN_ATTR);
          }
          removeWysiwygStyle();
        }

        function setEnabled(nextEnabled) {
          const flag = Boolean(nextEnabled);
          if (flag === enabled) {
            if (flag) {
              mountExistingSendBoxes();
              syncAppearance();
            }
            return;
          }
          enabled = flag;
          if (enabled) {
            bindListeners();
            bridge.refreshHotkeyAsync();
            mountExistingSendBoxes();
            syncAppearance();
          } else {
            hideBubble();
            removeAllBadgesAndWysiwyg();
            if (bubbleHost && bubbleHost.isConnected) {
              bubbleHost.remove();
              bubbleHost = null;
              bubbleEl = null;
            }
            unbindListeners();
          }
        }

        function syncAppearance() {
          applyThemeToBubble();
          applyThemeToAllBadges();
          if (enabled) {
            mountExistingSendBoxes();
          }
        }

        function syncSettings() {
          if (!enabled) return;
          const cfg = readCfg();
          if (!cfg.richTextWysiwyg) {
            activeWysiwygBoxes.forEach((sendBox) => {
              exitWysiwygMode(sendBox, true);
            });
            activeWysiwygBoxes.clear();
          }
          if (!cfg.richTextBadge) {
            removeAllBadgesOnly();
          } else {
            mountExistingSendBoxes();
          }
          syncAppearance();
        }

        function destroy() {
          setEnabled(false);
        }

        return {
          setEnabled,
          syncSettings,
          syncAppearance,
          syncDom: mountExistingSendBoxes,
          destroy
        };
      }

      return {
        createController,
        extractContainerLinesText,
        extractEditorText,
        extractRangeText,
        stripCodeForAtCheck
      };
    })();
  },

  'qx-at-bot': function (module, exports, require) {
    /**
     * 纷享开发者助手 - 群聊自动 @Bot 与统一发送协调器
     * - 保持 localStorage 键 'fs_auto_bot_sessions' 兼容
     * - 共享 sendCoordinator 统一仲裁 Enter / Send click，杜绝 stopImmediatePropagation 竞态
     * - 使用 --he-* 主题令牌，适配深浅色模式
     */
    'use strict';

    const { injectStyle, removeStyle } = require('./settings');

    const BOT_STORAGE_KEY = 'fs_auto_bot_sessions';
    const STYLE_ID = 'fs-dev-at-bot-style';

    function buildAtBotStyles() {
      return `
        .fs-auto-bot-control {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin-left: 8px;
          flex-shrink: 0;
        }
        .fs-auto-bot-dot {
          display: inline-block;
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: var(--he-border, rgba(54, 45, 32, 0.28));
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.16s ease, transform 0.12s ease;
        }
        .fs-auto-bot-dot[data-enabled="1"] {
          background: #2f8f62;
        }
        .fs-auto-bot-dot:hover {
          transform: scale(1.15);
        }
        .fs-auto-bot-input {
          width: 86px;
          height: 22px;
          line-height: 22px;
          padding: 0 6px;
          font-size: 12px;
          border: 1px solid var(--he-border, rgba(54, 45, 32, 0.18));
          border-radius: var(--he-radius-sm, 5px);
          outline: none;
          box-sizing: border-box;
          flex-shrink: 0;
          color: var(--he-text, #231f1a);
          background: var(--he-surface-bg, #faf9f5);
          transition: opacity 0.15s ease, border-color 0.15s ease;
        }
        .fs-auto-bot-input:focus {
          border-color: var(--he-primary, #2e6f7d);
        }
        html[data-he-mode="dark"] .fs-auto-bot-input,
        html[data-fdt-theme="dark"] .fs-auto-bot-input {
          border-color: var(--he-border, rgba(255, 255, 255, 0.18));
          color: var(--he-text, #e8ecf2);
          background: var(--he-surface-bg, #282d36);
        }
        .fs-auto-bot-input:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
      `;
    }

    function normalizeBotHandle(name) {
      return String(name || '').trim().replace(/^@+/, '');
    }

    function hasAtBot(text, botName) {
      const clean = normalizeBotHandle(botName);
      if (!text || !clean) return false;
      return String(text).includes('@' + clean);
    }

    /**
     * 纯函数决策：供 sendCoordinator 与单元测试共同使用
     * 返回:
     *   { preventDefault, mode, appendSuffix }
     *   mode: 'rich' | 'bot-exit-send' | 'bot-click-send' | 'bot-inline' | 'wysiwyg-plain' | 'native'
     */
    function decideSendAction(params) {
      const p = params || {};
      const trigger = p.trigger === 'click' ? 'click' : 'enter';
      const isWysiwyg = Boolean(p.isWysiwyg);
      const willSendRich = Boolean(p.willSendRich);
      const forceRich = Boolean(p.forceRich);
      const text = String(p.text || '');
      const hasText = text.trim().length > 0;
      const botActive = Boolean(p.autoBotActive);
      const botName = normalizeBotHandle(p.botName);
      const strategy = p.strategy === 'rich-first' ? 'rich-first' : 'bot-first';
      const wantBot = botActive && Boolean(p.triggerBotEnabled) && Boolean(botName);
      const needsSuffix = wantBot && hasText && !hasAtBot(text, botName);
      const appendSuffix = needsSuffix ? ' @' + botName : '';

      if (!botActive) {
        if (forceRich || willSendRich || isWysiwyg) {
          return { preventDefault: true, mode: 'rich', appendSuffix: '' };
        }
        return { preventDefault: false, mode: 'native', appendSuffix: '' };
      }

      if (strategy === 'bot-first') {
        if (!hasText) {
          return { preventDefault: false, mode: 'native', appendSuffix: '' };
        }
        if (isWysiwyg) {
          if (wantBot) {
            return { preventDefault: true, mode: 'bot-exit-send', appendSuffix };
          }
          return { preventDefault: true, mode: 'wysiwyg-plain', appendSuffix: '' };
        }
        if (needsSuffix) {
          if (trigger === 'click') {
            return { preventDefault: true, mode: 'bot-click-send', appendSuffix };
          }
          return { preventDefault: false, mode: 'bot-inline', appendSuffix };
        }
        return { preventDefault: false, mode: 'native', appendSuffix: '' };
      }

      // rich-first: 若将发送富文本，直接发富文本且不追加 @Bot；否则纯文本仍追加 @Bot
      if (forceRich || willSendRich) {
        return { preventDefault: true, mode: 'rich', appendSuffix: '' };
      }
      if (!hasText) {
        return { preventDefault: false, mode: 'native', appendSuffix: '' };
      }
      if (isWysiwyg) {
        if (wantBot) {
          return { preventDefault: true, mode: 'bot-exit-send', appendSuffix };
        }
        return { preventDefault: true, mode: 'wysiwyg-plain', appendSuffix: '' };
      }
      if (needsSuffix) {
        if (trigger === 'click') {
          return { preventDefault: true, mode: 'bot-click-send', appendSuffix };
        }
        return { preventDefault: false, mode: 'bot-inline', appendSuffix };
      }
      return { preventDefault: false, mode: 'native', appendSuffix: '' };
    }

    function createSendCoordinator(opts) {
      const getSettings = opts.getSettings;
      const isGroupChat = opts.isGroupChat;
      const getBotState = opts.getBotState;
      const appendSuffixToEl = opts.appendSuffixToEl;
      const win = opts.win;

      let bypassSendDepth = 0;

      function isAutoBotActive() {
        const s = getSettings();
        if (!s || !s.autoAtBotEnabled) return false;
        if (!isGroupChat()) return false;
        const bot = getBotState();
        return Boolean(bot && bot.enabled && normalizeBotHandle(bot.botName));
      }

      function getConflictStrategy() {
        const s = getSettings();
        return s && s.autoAtBotConflictStrategy === 'rich-first' ? 'rich-first' : 'bot-first';
      }

      function shouldTriggerAtBot(trigger) {
        if (!isAutoBotActive()) return false;
        const s = getSettings();
        if (trigger === 'click') return Boolean(s.autoAtBotOnClick);
        return Boolean(s.autoAtBotOnEnter);
      }

      function getBotBlockInfo() {
        if (!isAutoBotActive()) return null;
        if (getConflictStrategy() !== 'bot-first') return null;
        return { blocked: true, reason: 'auto-at-bot', label: '@Bot·原版' };
      }

      function isRichUiActive() {
        const s = getSettings();
        return Boolean(s && s.richTextEnabled);
      }

      function isBypassingSend() {
        return bypassSendDepth > 0;
      }

      function runBypassSend(fn) {
        bypassSendDepth += 1;
        try {
          return fn();
        } finally {
          bypassSendDepth -= 1;
        }
      }

      function resolveSendDecision(ctx) {
        const s = getSettings();
        const bot = getBotState();
        const trigger = ctx && ctx.trigger === 'click' ? 'click' : 'enter';
        return decideSendAction({
          trigger,
          isWysiwyg: Boolean(ctx && ctx.isWysiwyg),
          willSendRich: Boolean(ctx && ctx.willSendRich),
          forceRich: Boolean(ctx && ctx.forceRich),
          text: ctx && ctx.text ? ctx.text : '',
          autoBotActive: isAutoBotActive(),
          botName: bot ? bot.botName : '',
          strategy: getConflictStrategy(),
          triggerBotEnabled: trigger === 'click' ? Boolean(s && s.autoAtBotOnClick) : Boolean(s && s.autoAtBotOnEnter),
        });
      }

      function scheduleNativeSend(btnSend) {
        if (!btnSend || !win) return;
        win.setTimeout(function () {
          if (btnSend && btnSend.isConnected) {
            runBypassSend(function () {
              btnSend.click();
            });
          }
        }, 30);
      }

      function coordinateSend(ctx) {
        const decision = resolveSendDecision(ctx);
        if (decision.mode === 'bot-inline' && decision.appendSuffix && ctx.nativeEd) {
          appendSuffixToEl(ctx.nativeEd, decision.appendSuffix);
        } else if (decision.mode === 'bot-click-send' && decision.appendSuffix && ctx.nativeEd) {
          appendSuffixToEl(ctx.nativeEd, decision.appendSuffix);
          scheduleNativeSend(ctx.btnSend);
        } else if (decision.mode === 'bot-exit-send') {
          if (typeof ctx.exitWysiwyg === 'function') {
            ctx.exitWysiwyg(decision.appendSuffix);
          }
          scheduleNativeSend(ctx.btnSend);
        } else if (decision.mode === 'wysiwyg-plain') {
          if (typeof ctx.exitWysiwyg === 'function') {
            ctx.exitWysiwyg('');
          }
          scheduleNativeSend(ctx.btnSend);
        }
        return decision;
      }

      return {
        isAutoBotActive,
        getConflictStrategy,
        shouldTriggerAtBot,
        getBotBlockInfo,
        isRichUiActive,
        isBypassingSend,
        runBypassSend,
        resolveSendDecision,
        coordinateSend,
      };
    }

    function createAtBotModule(opts) {
      const win = opts.win;
      const doc = opts.doc;
      const getSettings = opts.getSettings;
      const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};

      let currentBotName = '';
      let isEnabled = false;
      let currentSessionName = '';
      let botInputEl = null;
      let indicatorEl = null;
      let sessionObserver = null;
      let pnObserver = null;
      let observedSessionParent = null;
      let observedPnParent = null;
      let listenersBound = false;
      let coordinator = null;

      function setCoordinator(c) {
        coordinator = c;
      }

      function loadSession(sessionName) {
        if (!sessionName) return { botName: '', enabled: false };
        try {
          const raw = win.localStorage.getItem(BOT_STORAGE_KEY);
          if (raw) {
            const sessions = JSON.parse(raw);
            const s = sessions && sessions[sessionName];
            if (s) return { botName: s.botName || '', enabled: Boolean(s.enabled) };
          }
        } catch (e) { /* ignore */ }
        return { botName: '', enabled: false };
      }

      function saveSession(sessionName, botName, enabled) {
        if (!sessionName) return;
        try {
          const raw = win.localStorage.getItem(BOT_STORAGE_KEY);
          const sessions = raw ? JSON.parse(raw) : {};
          sessions[sessionName] = { botName: botName || '', enabled: Boolean(enabled) };
          win.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(sessions));
        } catch (e) { /* ignore */ }
      }

      function getOriginalSendBtn() {
        const btns = doc.querySelectorAll('.btn-send');
        for (let i = 0; i < btns.length; i += 1) {
          if (!btns[i].classList.contains('fs-auto-at-btn')) return btns[i];
        }
        return null;
      }

      function getCurrentSessionName() {
        const el = doc.querySelector('h3.j-session-name.name');
        return el ? (el.textContent || '').trim() : '';
      }

      function getInputEl() {
        return (
          doc.querySelector('.j-textarea[contenteditable]') ||
          doc.querySelector('.j-tiptap-editor [contenteditable="true"]') ||
          doc.querySelector('.ProseMirror[contenteditable="true"]')
        );
      }

      function isGroupChat() {
        const el = doc.querySelector('.session-people-number');
        if (!el) return false;
        return (el.textContent || '').trim() !== '';
      }

      function getBotState() {
        return {
          sessionName: currentSessionName,
          botName: currentBotName,
          enabled: isEnabled,
        };
      }

      function appendSuffixToEl(targetEl, suffix) {
        if (!targetEl || !suffix) return;
        const text = (targetEl.textContent || '').trim();
        const handle = normalizeBotHandle(suffix.replace(/^\s*@?/, ''));
        if (!handle || hasAtBot(text, handle)) return;
        const finalSuffix = ' @' + handle;

        if (targetEl.tagName && targetEl.tagName.toLowerCase() === 'textarea') {
          targetEl.value = (targetEl.value || '') + finalSuffix;
          targetEl.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }

        try {
          if (typeof targetEl.focus === 'function') targetEl.focus();
          const sel = doc.getSelection ? doc.getSelection() : win.getSelection ? win.getSelection() : null;
          if (sel && typeof doc.createRange === 'function') {
            const range = doc.createRange();
            range.selectNodeContents(targetEl);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
          }
          if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, finalSuffix)) {
            return;
          }
        } catch (e) { /* fallback */ }

        const nextText = text + finalSuffix;
        targetEl.textContent = nextText;
        if (nextText) targetEl.classList.remove('empty');
        else targetEl.classList.add('empty');
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      }

      function updateControlUI() {
        if (indicatorEl) {
          indicatorEl.setAttribute('data-enabled', isEnabled ? '1' : '0');
        }
        if (botInputEl) {
          botInputEl.disabled = !isEnabled;
          if (doc.activeElement !== botInputEl && botInputEl.value !== currentBotName) {
            botInputEl.value = currentBotName;
          }
        }
      }

      function removeBotControl() {
        const controls = doc.querySelectorAll('.fs-auto-bot-control');
        for (let i = 0; i < controls.length; i += 1) {
          controls[i].remove();
        }
        botInputEl = null;
        indicatorEl = null;
      }

      function switchToSession(sessionName) {
        const group = isGroupChat();
        if (group) {
          const state = loadSession(sessionName);
          currentBotName = state.botName;
          isEnabled = state.enabled;
        } else {
          currentBotName = '';
          isEnabled = false;
        }
        currentSessionName = sessionName;
        updateControlUI();
        onStateChange();
      }

      function ensureBotControl() {
        const s = getSettings();
        if (!s.autoAtBotEnabled || !isGroupChat()) {
          removeBotControl();
          return;
        }
        injectStyle(doc, STYLE_ID, buildAtBotStyles());
        const toolbar = doc.querySelector('.f-qx-send-wrapper [class*="toolbar"]');
        if (!toolbar) return;

        const existing = toolbar.querySelector('.fs-auto-bot-control');
        if (existing) {
          indicatorEl = existing.querySelector('.fs-auto-bot-dot');
          botInputEl = existing.querySelector('.fs-auto-bot-input');
          updateControlUI();
          return;
        }

        const wrap = doc.createElement('div');
        wrap.className = 'fs-auto-bot-control';

        indicatorEl = doc.createElement('span');
        indicatorEl.className = 'fs-auto-bot-dot';
        indicatorEl.setAttribute('data-enabled', isEnabled ? '1' : '0');
        indicatorEl.title = '点击切换当前群自动 @Bot';
        indicatorEl.addEventListener('click', function () {
          isEnabled = !isEnabled;
          saveSession(currentSessionName, currentBotName, isEnabled);
          updateControlUI();
          onStateChange();
        });

        botInputEl = doc.createElement('input');
        botInputEl.type = 'text';
        botInputEl.className = 'fs-auto-bot-input';
        botInputEl.value = currentBotName;
        botInputEl.placeholder = 'Bot名称';
        botInputEl.autocomplete = 'off';
        botInputEl.addEventListener('focus', function () {
          this.select();
        });
        botInputEl.addEventListener('input', function () {
          currentBotName = this.value.trim();
          saveSession(currentSessionName, currentBotName, isEnabled);
          onStateChange();
        });
        botInputEl.addEventListener('change', function () {
          currentBotName = this.value.trim();
          saveSession(currentSessionName, currentBotName, isEnabled);
          onStateChange();
        });
        botInputEl.addEventListener('blur', function () {
          const next = this.value.trim();
          if (next !== currentBotName || this.value !== next) {
            currentBotName = next;
            this.value = next;
          }
          saveSession(currentSessionName, currentBotName, isEnabled);
          onStateChange();
        });
        botInputEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.stopPropagation();
            this.blur();
          }
        });

        wrap.appendChild(indicatorEl);
        wrap.appendChild(botInputEl);
        toolbar.appendChild(wrap);
        updateControlUI();
      }

      function disconnectSessionObservers() {
        if (sessionObserver) {
          sessionObserver.disconnect();
          sessionObserver = null;
        }
        if (pnObserver) {
          pnObserver.disconnect();
          pnObserver = null;
        }
        observedSessionParent = null;
        observedPnParent = null;
      }

      function ensureSessionObservers() {
        if (typeof MutationObserver !== 'function') return;
        const stEl = doc.querySelector('h3.j-session-name.name');
        const stParent = stEl && stEl.parentElement;
        if (stParent !== observedSessionParent) {
          if (sessionObserver) sessionObserver.disconnect();
          observedSessionParent = stParent || null;
          if (stParent) {
            sessionObserver = new MutationObserver(function () {
              syncSession();
            });
            sessionObserver.observe(stParent, { characterData: true, childList: true, subtree: true });
          }
        }

        const pnEl = doc.querySelector('.session-people-number');
        const pnParent = pnEl && pnEl.parentElement;
        if (pnParent !== observedPnParent) {
          if (pnObserver) pnObserver.disconnect();
          observedPnParent = pnParent || null;
          if (pnParent) {
            pnObserver = new MutationObserver(function () {
              syncSession();
            });
            pnObserver.observe(pnParent, { characterData: true, childList: true, subtree: true });
          }
        }
      }

      function syncSession() {
        const newName = getCurrentSessionName();
        if (newName !== currentSessionName) {
          switchToSession(newName);
        }
        ensureBotControl();
      }

      // 当 richTextEnabled 关闭时，由本模块接管原生 Enter / Send click；
      // 当 richTextEnabled 开启时，由 qx-rich-ui 通过同一个 sendCoordinator 统一调度，绝不竞态。
      function onKeyDownFallback(e) {
        if (!coordinator || coordinator.isRichUiActive() || coordinator.isBypassingSend()) return;
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
        const input = getInputEl();
        if (!input) return;
        const target = e.target;
        if (target !== input && !(input.contains && input.contains(target))) return;
        const text = (input.textContent || input.value || '').trim();
        const res = coordinator.coordinateSend({
          trigger: 'enter',
          isWysiwyg: false,
          willSendRich: false,
          text,
          nativeEd: input,
          btnSend: getOriginalSendBtn(),
        });
        if (res.preventDefault) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }

      function onClickFallback(e) {
        if (!coordinator || coordinator.isRichUiActive() || coordinator.isBypassingSend()) return;
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest('.switch-send-hotkey, .send-hotkey-wrapper')) return;
        const btnSend = target.closest('.btn-send');
        if (!btnSend || btnSend.classList.contains('fs-auto-at-btn')) return;
        const input = getInputEl();
        if (!input) return;
        const text = (input.textContent || input.value || '').trim();
        const res = coordinator.coordinateSend({
          trigger: 'click',
          isWysiwyg: false,
          willSendRich: false,
          text,
          nativeEd: input,
          btnSend,
        });
        if (res.preventDefault) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }

      function bindFallbackListeners() {
        if (listenersBound) return;
        listenersBound = true;
        doc.addEventListener('keydown', onKeyDownFallback, true);
        doc.addEventListener('click', onClickFallback, true);
      }

      function unbindFallbackListeners() {
        if (!listenersBound) return;
        listenersBound = false;
        doc.removeEventListener('keydown', onKeyDownFallback, true);
        doc.removeEventListener('click', onClickFallback, true);
      }

      function syncDom() {
        const s = getSettings();
        if (!s.autoAtBotEnabled) {
          removeBotControl();
          disconnectSessionObservers();
          unbindFallbackListeners();
          removeStyle(doc, STYLE_ID);
          return;
        }
        bindFallbackListeners();
        injectStyle(doc, STYLE_ID, buildAtBotStyles());
        if (!getInputEl() && !doc.querySelector('.f-qx-send-wrapper')) {
          removeBotControl();
          return;
        }
        ensureSessionObservers();
        const newName = getCurrentSessionName();
        if (newName !== currentSessionName) {
          switchToSession(newName);
        }
        ensureBotControl();
      }

      function applySettings() {
        const s = getSettings();
        if (!s.autoAtBotEnabled) {
          removeBotControl();
          disconnectSessionObservers();
          unbindFallbackListeners();
          removeStyle(doc, STYLE_ID);
          onStateChange();
          return;
        }
        syncDom();
        onStateChange();
      }

      function destroy() {
        removeBotControl();
        disconnectSessionObservers();
        unbindFallbackListeners();
        removeStyle(doc, STYLE_ID);
      }

      return {
        BOT_STORAGE_KEY,
        isGroupChat,
        getBotState,
        appendSuffixToEl,
        setCoordinator,
        syncDom,
        applySettings,
        syncTheme() {
          // CSS 变量自动跟随 data-he-mode / data-fdt-theme 切换
        },
        destroy,
      };
    }

    module.exports = {
      BOT_STORAGE_KEY,
      normalizeBotHandle,
      hasAtBot,
      decideSendAction,
      createSendCoordinator,
      createAtBotModule,
    };
  },

  'qx-pinned': function (module, exports, require) {
    /**
     * 纷享开发者助手 - 企信会话收藏胶囊模块
     * - 对所有聊天会话右键菜单注入「收藏到顶部胶囊 / 取消胶囊收藏」
     * - 收藏按域名 + 企业 ID (fx-ea-*) 隔离存储，原会话列表保留不隐藏（新消息照常自动上浮）
     * - 支持打开已滚出 DOM 的老会话 (FS.QX_MODULE.qxJsApi.openChat)
     * - 保留流内推挤展开全称、正下方预览卡、多行横向滚动、右键改简称/换色点/取消收藏
     * - 跨标签页同步收藏列表与简称/色点 (GM_setValue + GM_addValueChangeListener)
     */
    'use strict';

    const { injectStyle, removeStyle, clampInt } = require('./settings');

    const FAV_STORAGE_KEY = 'fs_dev_qx_favorites_v1';
    const PINNED_META_KEY = 'fs_dev_pinned_meta_v1';
    const STYLE_ID = 'fs-dev-pinned-style';

    const PINNED_COLORS = Object.freeze([
      {
        id: 'teal',
        label: '青黛',
        light: '#2e6f7d',
        dark: '#5ab0c2',
        tintLight: 'rgba(46, 111, 125, 0.07)',
        tintDark: 'rgba(90, 176, 194, 0.11)',
        tintHoverLight: 'rgba(46, 111, 125, 0.12)',
        tintHoverDark: 'rgba(90, 176, 194, 0.18)',
        tintActiveLight: 'rgba(46, 111, 125, 0.16)',
        tintActiveDark: 'rgba(90, 176, 194, 0.23)',
        borderLight: 'rgba(46, 111, 125, 0.20)',
        borderDark: 'rgba(90, 176, 194, 0.24)',
        borderActiveLight: 'rgba(46, 111, 125, 0.48)',
        borderActiveDark: 'rgba(90, 176, 194, 0.52)',
      },
      {
        id: 'terracotta',
        label: '陶土',
        light: '#b85d43',
        dark: '#e0866c',
        tintLight: 'rgba(184, 93, 67, 0.07)',
        tintDark: 'rgba(224, 134, 108, 0.11)',
        tintHoverLight: 'rgba(184, 93, 67, 0.12)',
        tintHoverDark: 'rgba(224, 134, 108, 0.18)',
        tintActiveLight: 'rgba(184, 93, 67, 0.16)',
        tintActiveDark: 'rgba(224, 134, 108, 0.23)',
        borderLight: 'rgba(184, 93, 67, 0.20)',
        borderDark: 'rgba(224, 134, 108, 0.24)',
        borderActiveLight: 'rgba(184, 93, 67, 0.48)',
        borderActiveDark: 'rgba(224, 134, 108, 0.52)',
      },
      {
        id: 'bamboo',
        label: '竹青',
        light: '#5b7a59',
        dark: '#85b082',
        tintLight: 'rgba(91, 122, 89, 0.07)',
        tintDark: 'rgba(133, 176, 130, 0.11)',
        tintHoverLight: 'rgba(91, 122, 89, 0.12)',
        tintHoverDark: 'rgba(133, 176, 130, 0.18)',
        tintActiveLight: 'rgba(91, 122, 89, 0.16)',
        tintActiveDark: 'rgba(133, 176, 130, 0.23)',
        borderLight: 'rgba(91, 122, 89, 0.20)',
        borderDark: 'rgba(133, 176, 130, 0.24)',
        borderActiveLight: 'rgba(91, 122, 89, 0.48)',
        borderActiveDark: 'rgba(133, 176, 130, 0.52)',
      },
      {
        id: 'ochre',
        label: '赭石',
        light: '#8c6d46',
        dark: '#c9a46b',
        tintLight: 'rgba(140, 109, 70, 0.07)',
        tintDark: 'rgba(201, 164, 107, 0.11)',
        tintHoverLight: 'rgba(140, 109, 70, 0.12)',
        tintHoverDark: 'rgba(201, 164, 107, 0.18)',
        tintActiveLight: 'rgba(140, 109, 70, 0.16)',
        tintActiveDark: 'rgba(201, 164, 107, 0.23)',
        borderLight: 'rgba(140, 109, 70, 0.20)',
        borderDark: 'rgba(201, 164, 107, 0.24)',
        borderActiveLight: 'rgba(140, 109, 70, 0.48)',
        borderActiveDark: 'rgba(201, 164, 107, 0.52)',
      },
      {
        id: 'wisteria',
        label: '藤紫',
        light: '#6c5b8e',
        dark: '#a28fd0',
        tintLight: 'rgba(108, 91, 142, 0.07)',
        tintDark: 'rgba(162, 143, 208, 0.11)',
        tintHoverLight: 'rgba(108, 91, 142, 0.12)',
        tintHoverDark: 'rgba(162, 143, 208, 0.18)',
        tintActiveLight: 'rgba(108, 91, 142, 0.16)',
        tintActiveDark: 'rgba(162, 143, 208, 0.23)',
        borderLight: 'rgba(108, 91, 142, 0.20)',
        borderDark: 'rgba(162, 143, 208, 0.24)',
        borderActiveLight: 'rgba(108, 91, 142, 0.48)',
        borderActiveDark: 'rgba(162, 143, 208, 0.52)',
      },
      {
        id: 'crimson',
        label: '绛红',
        light: '#9e5a63',
        dark: '#d48690',
        tintLight: 'rgba(158, 90, 99, 0.07)',
        tintDark: 'rgba(212, 134, 144, 0.11)',
        tintHoverLight: 'rgba(158, 90, 99, 0.12)',
        tintHoverDark: 'rgba(212, 134, 144, 0.18)',
        tintActiveLight: 'rgba(158, 90, 99, 0.16)',
        tintActiveDark: 'rgba(212, 134, 144, 0.23)',
        borderLight: 'rgba(158, 90, 99, 0.20)',
        borderDark: 'rgba(212, 134, 144, 0.24)',
        borderActiveLight: 'rgba(158, 90, 99, 0.48)',
        borderActiveDark: 'rgba(212, 134, 144, 0.52)',
      },
    ]);

    const COLOR_BY_ID = Object.create(null);
    for (let i = 0; i < PINNED_COLORS.length; i += 1) {
      COLOR_BY_ID[PINNED_COLORS[i].id] = PINNED_COLORS[i];
    }

    function pickAutoColor(chatId) {
      const s = String(chatId || '');
      let hash = 2166136261;
      for (let i = 0; i < s.length; i += 1) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const idx = (hash >>> 0) % PINNED_COLORS.length;
      return PINNED_COLORS[idx];
    }

    function resolveColor(colorId, chatId) {
      if (colorId && COLOR_BY_ID[colorId]) return COLOR_BY_ID[colorId];
      return pickAutoColor(chatId);
    }

    const LEADING_BRACKET_RE = /^(?:【[^】]{1,12}】|\[[^\]]{1,12}\]|（[^）]{1,12}）|\([^)]{1,12}\))\s*/;
    const LEADING_YEAR_RE = /^20\d{2}(?:\s*Q[1-4]|年|[-_/.\s]+)\s*/i;
    const TRAILING_SUFFIX_RE = /(?:工作讨论群|沟通讨论群|交流讨论群|项目讨论群|研发讨论群|内部讨论群|工作沟通群|项目沟通群|进度沟通群|讨论群|沟通群|交流群|项目群|工作群|内部群|应急群|专项群|项目组|工作组|进度沟通|讨论组|群)$/;
    const EDGE_SEP_RE = /^[-_/·:：\s]+|[-_/·:：\s]+$/g;

    function stripGroupBoilerplate(rawName) {
      const original = String(rawName || '').trim();
      if (!original) return '';
      let cur = original;

      // Strip up to 2 leading bracket tags
      for (let i = 0; i < 2; i += 1) {
        const next = cur.replace(LEADING_BRACKET_RE, '').replace(EDGE_SEP_RE, '');
        if (next !== cur && next.length >= 2) {
          cur = next;
        } else {
          break;
        }
      }

      // Strip leading year / quarter
      const noYear = cur.replace(LEADING_YEAR_RE, '').replace(EDGE_SEP_RE, '');
      if (noYear !== cur && noYear.length >= 2) {
        cur = noYear;
      }

      // Strip trailing generic group suffix
      const noSuffix = cur.replace(TRAILING_SUFFIX_RE, '').replace(EDGE_SEP_RE, '');
      if (noSuffix !== cur && noSuffix.length >= 2) {
        cur = noSuffix;
      }

      return cur || original;
    }

    function longestCommonPrefix(strings) {
      if (!strings || strings.length < 2) return '';
      let prefix = strings[0];
      for (let i = 1; i < strings.length; i += 1) {
        const s = strings[i];
        let j = 0;
        const maxLen = Math.min(prefix.length, s.length);
        while (j < maxLen && prefix[j] === s[j]) j += 1;
        prefix = prefix.slice(0, j);
        if (!prefix) break;
      }
      return prefix;
    }

    function firstCharOf(str) {
      const chars = Array.from(String(str || ''));
      return chars.length > 0 ? chars[0] : '';
    }

    function computeDisplayNames(items, metaMap) {
      const map = metaMap && typeof metaMap === 'object' ? metaMap : {};
      const list = Array.isArray(items) ? items : [];
      const results = list.map(function (item) {
        const chatId = String((item && item.chatId) || '');
        const rawName = String((item && item.rawName) || '').trim();
        const meta = map[chatId];
        const alias = meta && typeof meta.alias === 'string' ? meta.alias.trim() : '';
        if (alias) {
          return {
            displayName: alias,
            isCustom: true,
            stripped: stripGroupBoilerplate(rawName),
            resolved: true,
          };
        }
        const stripped = stripGroupBoilerplate(rawName);
        return {
          displayName: stripped,
          isCustom: false,
          stripped,
          resolved: false,
        };
      });

      // Pass 1: delimiter-separated shared first segment (len >= 2)
      const segGroups = new Map();
      const SEG_RE = /^([^-\s_/·:：]{2,})[\s\-_/·:：]+(.+)$/;
      for (let i = 0; i < results.length; i += 1) {
        const r = results[i];
        if (r.resolved || r.isCustom) continue;
        const m = r.stripped.match(SEG_RE);
        if (!m) continue;
        const seg0 = m[1].trim();
        const rem = m[2].trim();
        if (seg0.length < 2 || !rem) continue;
        if (!segGroups.has(seg0)) segGroups.set(seg0, []);
        segGroups.get(seg0).push({ index: i, seg0, rem });
      }
      segGroups.forEach(function (members, seg0) {
        if (members.length < 2) return;
        const allHaveRem = members.every(function (m) {
          return m.rem.length >= 1;
        });
        if (!allHaveRem) return;
        const lead = firstCharOf(seg0);
        for (let i = 0; i < members.length; i += 1) {
          const m = members[i];
          results[m.index].displayName = `${lead}·${m.rem}`;
          results[m.index].resolved = true;
        }
      });

      // Pass 2: continuous common prefix (len >= 3) among remaining non-custom items
      const prefixGroups = new Map();
      for (let i = 0; i < results.length; i += 1) {
        const r = results[i];
        if (r.resolved || r.isCustom) continue;
        if (r.stripped.length < 5) continue;
        const key3 = r.stripped.slice(0, 3);
        if (!prefixGroups.has(key3)) prefixGroups.set(key3, []);
        prefixGroups.get(key3).push(i);
      }
      prefixGroups.forEach(function (indices) {
        if (indices.length < 2) return;
        const texts = indices.map(function (idx) {
          return results[idx].stripped;
        });
        const lcp = longestCommonPrefix(texts).replace(EDGE_SEP_RE, '');
        if (lcp.length < 3) return;
        const eligible = indices.filter(function (idx) {
          const rem = results[idx].stripped.slice(lcp.length).replace(EDGE_SEP_RE, '');
          return rem.length >= 2;
        });
        if (eligible.length < 2) return;
        const lead = firstCharOf(lcp);
        for (let i = 0; i < eligible.length; i += 1) {
          const idx = eligible[i];
          const rem = results[idx].stripped.slice(lcp.length).replace(EDGE_SEP_RE, '');
          results[idx].displayName = `${lead}·${rem}`;
          results[idx].resolved = true;
        }
      });

      return results.map(function (r) {
        return {
          displayName: r.displayName,
          isCustom: r.isCustom,
        };
      });
    }

    function sortPinnedEntries(entries) {
      const list = Array.isArray(entries) ? entries.slice() : [];
      return list
        .map(function (entry, idx) {
          const origIdx = typeof entry.origIndex === 'number' ? entry.origIndex : idx;
          let rank = 2;
          if (entry.hasAtMe) rank = 0;
          else if (Number(entry.unreadCount) > 0) rank = 1;
          return { entry, rank, origIdx };
        })
        .sort(function (a, b) {
          if (a.rank !== b.rank) return a.rank - b.rank;
          return a.origIdx - b.origIdx;
        })
        .map(function (wrap) {
          return wrap.entry;
        });
    }

    function reorderFavList(list, fromIdx, insertIdx) {
      if (!Array.isArray(list) || fromIdx < 0 || fromIdx >= list.length) return null;
      const clampedInsert = Math.max(0, Math.min(list.length, Number(insertIdx)));
      if (!Number.isFinite(clampedInsert)) return null;
      if (clampedInsert === fromIdx || clampedInsert === fromIdx + 1) return null;
      const next = list.slice();
      const moved = next.splice(fromIdx, 1)[0];
      const destIdx = clampedInsert > fromIdx ? clampedInsert - 1 : clampedInsert;
      next.splice(destIdx, 0, moved);
      return next;
    }

    function reorderFavByChatId(list, dragChatId, beforeChatId) {
      if (!Array.isArray(list) || list.length < 2) return null;
      const dragId = String(dragChatId || '').trim();
      if (!dragId) return null;
      const fromIdx = list.findIndex(function (f) {
        return f && String(f.chatId || '').trim() === dragId;
      });
      if (fromIdx < 0) return null;
      const targetId = String(beforeChatId || '').trim();
      let insertIdx = list.length;
      if (targetId) {
        insertIdx = list.findIndex(function (f) {
          return f && String(f.chatId || '').trim() === targetId;
        });
        if (insertIdx < 0) return null;
      }
      return reorderFavList(list, fromIdx, insertIdx);
    }

    function partitionChipWidths(widths, availW, maxRows, gap) {
      if (!Array.isArray(widths) || widths.length === 0) return [];
      const safeMaxRows = Math.max(1, clampInt(maxRows, 1, 4, 2));
      const safeGap = Number.isFinite(Number(gap)) && Number(gap) >= 0 ? Number(gap) : 5;
      const safeAvail = Math.max(1, Number(availW) || 120);

      if (safeMaxRows === 1) {
        return [widths.map(function (_w, i) { return i; })];
      }

      function packWithLimit(limit) {
        const rows = [];
        let cur = [];
        let curW = 0;
        for (let i = 0; i < widths.length; i += 1) {
          const w = Math.max(1, Number(widths[i]) || 1);
          const nextW = cur.length > 0 ? curW + safeGap + w : w;
          if (cur.length > 0 && nextW > limit) {
            rows.push(cur);
            cur = [i];
            curW = w;
          } else {
            cur.push(i);
            curW = nextW;
          }
        }
        if (cur.length > 0) rows.push(cur);
        return rows;
      }

      const greedy = packWithLimit(safeAvail);
      if (greedy.length <= safeMaxRows) return greedy;

      let maxChipW = 1;
      let totalOneRowW = 0;
      for (let i = 0; i < widths.length; i += 1) {
        const w = Math.max(1, Number(widths[i]) || 1);
        if (w > maxChipW) maxChipW = w;
        totalOneRowW += i > 0 ? safeGap + w : w;
      }

      let lo = Math.max(safeAvail, maxChipW);
      let hi = Math.max(lo, totalOneRowW);
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (packWithLimit(mid).length <= safeMaxRows) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      return packWithLimit(lo);
    }

    const AT_ME_RE = /\[有人@我\]|\[@所有人\]|有人@我|@所有人/;

    function parseUnreadInfo(li, lastMsg) {
      const noticeEl = li.querySelector('.notice-status');
      const statusAttr = noticeEl ? String(noticeEl.getAttribute('data-notice-status') || '').trim() : '';
      const noticeText = noticeEl ? String(noticeEl.textContent || '').trim() : '';
      let unreadCount = 0;
      let unreadText = '';
      let hasMutedUnread = false;

      if (/^\d+\+?$/.test(noticeText)) {
        const parsed = parseInt(noticeText, 10);
        if (parsed > 0 || noticeText.includes('+')) {
          unreadCount = parsed > 0 ? parsed : 99;
          unreadText = noticeText;
        }
      } else if (statusAttr && statusAttr !== 'none') {
        hasMutedUnread = true;
      }

      const hasAtMe = AT_ME_RE.test(String(lastMsg || '') + ' ' + noticeText);
      return { unreadCount, unreadText, hasMutedUnread, hasAtMe };
    }

    function extractPinnedEntry(li, origIndex) {
      const nameEl = li.querySelector('.name .j-name') || li.querySelector('.name');
      const rawName = nameEl ? String(nameEl.textContent || '').trim() : '';
      const chatId = String(li.getAttribute('data-chatid') || rawName || '');
      const msgEl = li.querySelector('.last-msg');
      const lastMsg = msgEl ? String(msgEl.textContent || '').trim() : '';
      const timeEl = li.querySelector('.time');
      const time = timeEl ? String(timeEl.textContent || '').trim() : '';
      const isActive = li.classList.contains('state-active');
      const unread = parseUnreadInfo(li, lastMsg);

      return {
        el: li,
        origIndex,
        chatId,
        rawName,
        lastMsg,
        time,
        isActive,
        unreadCount: unread.unreadCount,
        unreadText: unread.unreadText,
        hasMutedUnread: unread.hasMutedUnread,
        hasAtMe: unread.hasAtMe,
      };
    }

    function buildPinnedStyles() {
      return `
        .f-qx-session-list-wrapper.fs-qixin-has-pinned-bar > .j-session-list {
          top: var(--fs-pinned-dock-h, 0px) !important;
        }
        .fs-qixin-pinned-dock {
          --fs-pin-dock-bg: var(--fs-he-sidebar-bg, var(--he-surface-bg, #faf9f5));
          position: absolute;
          top: 0;
          right: 0;
          left: 0;
          z-index: 3;
          box-sizing: border-box;
          border-bottom: 1px solid var(--he-border, rgba(54, 45, 32, 0.14));
          background: var(--fs-pin-dock-bg);
          color: var(--he-text, #2f281f);
          font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
          user-select: none;
        }
        html[data-he-mode="dark"] .fs-qixin-pinned-dock,
        html[data-fdt-theme="dark"] .fs-qixin-pinned-dock {
          --fs-pin-dock-bg: var(--fs-he-sidebar-bg, var(--he-surface-bg, #1f232a));
          border-bottom-color: var(--he-border, rgba(255, 255, 255, 0.14));
          background: var(--fs-pin-dock-bg);
          color: var(--he-text, #e6ebf2);
        }
        html.fs-dev-hide-qx-filter .f-qx-session-list-header #btn-filter-session,
        html.fs-dev-hide-qx-filter .f-qx-session-list-header .btn-filter-session {
          display: none !important;
        }
        html.fs-dev-hide-qx-filter .f-qx-session-list-header .f-qx-search-wrapper {
          left: 10px !important;
        }
        .fs-qx-scroll-top {
          position: absolute;
          right: 12px;
          bottom: 14px;
          z-index: 4;
          appearance: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          padding: 0;
          border-radius: 50%;
          border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
          background: var(--he-panel-bg, rgba(255, 255, 255, 0.94));
          color: var(--he-text-secondary, #5c5449);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.10);
          cursor: pointer;
          opacity: 0;
          pointer-events: none;
          transform: translateY(6px) scale(0.92);
          transition: opacity 160ms ease, transform 160ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
        }
        .fs-qx-scroll-top[data-visible="1"] {
          opacity: 0.92;
          pointer-events: auto;
          transform: translateY(0) scale(1);
        }
        .fs-qx-scroll-top[data-visible="1"]:hover {
          opacity: 1;
          color: var(--he-primary, #2e6f7d);
          border-color: var(--he-primary, #2e6f7d);
          transform: translateY(-1px) scale(1);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);
        }
        .fs-qx-scroll-top:focus {
          outline: none;
        }
        .fs-qx-scroll-top:focus-visible {
          outline: 1.5px solid var(--he-primary, #2e6f7d);
          outline-offset: 2px;
        }
        html[data-he-mode="dark"] .fs-qx-scroll-top,
        html[data-fdt-theme="dark"] .fs-qx-scroll-top {
          background: var(--he-panel-bg, rgba(34, 38, 46, 0.94));
          color: var(--he-text-secondary, #b5bfce);
          border-color: var(--he-border, rgba(255, 255, 255, 0.16));
          box-shadow: 0 3px 10px rgba(0, 0, 0, 0.42);
        }
        html[data-he-mode="dark"] .fs-qx-scroll-top[data-visible="1"]:hover,
        html[data-fdt-theme="dark"] .fs-qx-scroll-top[data-visible="1"]:hover {
          color: var(--he-primary, #5ab0c2);
          border-color: var(--he-primary, #5ab0c2);
        }
        .fs-fav-menu-group {
          border-top: 1px solid var(--he-border, rgba(54, 45, 32, 0.12));
        }
        html[data-he-mode="dark"] .fs-fav-menu-group,
        html[data-fdt-theme="dark"] .fs-fav-menu-group {
          border-top-color: var(--he-border, rgba(255, 255, 255, 0.12));
        }
        .fs-pin-viewport {
          position: relative;
          display: flex;
          align-items: stretch;
          overflow: hidden;
        }
        .fs-pin-scroll-wrap {
          position: relative;
          flex: 1;
          min-width: 0;
          overflow: hidden;
        }
        .fs-pin-scroll {
          overflow-x: auto;
          overflow-y: hidden;
          scrollbar-width: none;
          padding: 2px 8px 5px;
          box-sizing: border-box;
        }
        .fs-pin-scroll::-webkit-scrollbar {
          display: none;
          width: 0;
          height: 0;
        }
        .fs-pin-viewport[data-overflow="1"] .fs-pin-scroll {
          padding: 2px 4px 5px;
        }
        .fs-pin-rows {
          display: flex;
          flex-direction: column;
          gap: 5px;
          width: max-content;
          min-width: 100%;
          box-sizing: border-box;
        }
        .fs-pin-scroll-wrap::before,
        .fs-pin-scroll-wrap::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          width: 14px;
          z-index: 2;
          pointer-events: none;
          display: none;
        }
        .fs-pin-scroll-wrap::before {
          left: 0;
          background: linear-gradient(to right, var(--fs-pin-dock-bg, #faf9f5), transparent);
        }
        .fs-pin-scroll-wrap::after {
          right: 0;
          background: linear-gradient(to left, var(--fs-pin-dock-bg, #faf9f5), transparent);
        }
        .fs-pin-viewport[data-can-left="1"] .fs-pin-scroll-wrap::before,
        .fs-pin-viewport[data-can-right="1"] .fs-pin-scroll-wrap::after {
          display: block;
        }
        .fs-pin-row {
          display: flex;
          flex-wrap: nowrap;
          align-items: center;
          gap: 5px;
        }
        .fs-pin-nav {
          appearance: none;
          display: none;
          align-items: center;
          justify-content: center;
          width: 16px;
          flex-shrink: 0;
          margin: 1px 1px 5px 1px;
          padding: 0;
          border: 0;
          border-radius: 4px;
          background: transparent;
          color: var(--he-text-secondary, #5c5449);
          cursor: pointer;
          opacity: 0.82;
          transition: background-color 0.14s ease, color 0.14s ease, opacity 0.14s ease;
        }
        .fs-pin-viewport[data-overflow="1"] .fs-pin-nav {
          display: inline-flex;
        }
        .fs-pin-nav:hover:not(:disabled) {
          opacity: 1;
          color: var(--he-primary, #2e6f7d);
          background: rgba(46, 111, 125, 0.10);
        }
        .fs-pin-nav:disabled {
          opacity: 0.24;
          cursor: default;
          pointer-events: none;
        }
        html[data-he-mode="dark"] .fs-pin-nav,
        html[data-fdt-theme="dark"] .fs-pin-nav {
          color: var(--he-text-secondary, #c0c8d4);
        }
        html[data-he-mode="dark"] .fs-pin-nav:hover:not(:disabled),
        html[data-fdt-theme="dark"] .fs-pin-nav:hover:not(:disabled) {
          color: var(--he-primary, #5ab0c2);
          background: rgba(90, 176, 194, 0.16);
        }
        .fs-pin-chip[hidden] {
          display: none !important;
        }
        .fs-pin-chip {
          appearance: none;
          box-sizing: border-box;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 24px;
          max-width: 132px;
          flex-shrink: 0;
          padding: 0 8px 0 7px;
          border-radius: 999px;
          border: 1px solid var(--chip-border, rgba(46, 111, 125, 0.20));
          background: var(--chip-bg, rgba(46, 111, 125, 0.07));
          color: var(--he-text, #2f281f);
          font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
          font-size: 11.5px;
          line-height: 1;
          cursor: pointer;
          vertical-align: middle;
          min-width: 0;
          transition: width 180ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
        }
        .fs-pin-chip:focus {
          outline: none;
        }
        .fs-pin-chip:focus-visible {
          outline: 1.5px solid var(--he-primary, #2e6f7d);
          outline-offset: 1px;
        }
        html[data-he-mode="dark"] .fs-pin-chip,
        html[data-fdt-theme="dark"] .fs-pin-chip {
          border-color: var(--chip-border-dark, rgba(90, 176, 194, 0.24));
          background: var(--chip-bg-dark, rgba(90, 176, 194, 0.11));
          color: var(--he-text, #e8ecf2);
        }
        .fs-pin-chip:hover,
        .fs-pin-chip.is-expanded {
          background: var(--chip-bg-hover, rgba(46, 111, 125, 0.12));
          border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
        }
        html[data-he-mode="dark"] .fs-pin-chip:hover,
        html[data-fdt-theme="dark"] .fs-pin-chip:hover,
        html[data-he-mode="dark"] .fs-pin-chip.is-expanded,
        html[data-fdt-theme="dark"] .fs-pin-chip.is-expanded {
          background: var(--chip-bg-hover-dark, rgba(90, 176, 194, 0.18));
          border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
        }
        .fs-pin-chip.is-active {
          background: var(--chip-bg-active, rgba(46, 111, 125, 0.16));
          border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
          box-shadow: none;
          font-weight: 600;
        }
        html[data-he-mode="dark"] .fs-pin-chip.is-active,
        html[data-fdt-theme="dark"] .fs-pin-chip.is-active {
          background: var(--chip-bg-active-dark, rgba(90, 176, 194, 0.23));
          border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
          box-shadow: none;
        }
        .fs-pin-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          flex-shrink: 0;
          background: var(--chip-dot, #2e6f7d);
          transition: transform 0.14s ease;
        }
        .fs-pin-chip.is-active .fs-pin-dot {
          transform: scale(1.12);
        }
        html[data-he-mode="dark"] .fs-pin-dot,
        html[data-fdt-theme="dark"] .fs-pin-dot {
          background: var(--chip-dot-dark, #5ab0c2);
        }
        .fs-pin-label {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .fs-pin-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 15px;
          height: 15px;
          padding: 0 4px;
          border-radius: 999px;
          background: #c94a38;
          color: #ffffff;
          font-size: 9.5px;
          font-weight: 600;
          line-height: 15px;
          flex-shrink: 0;
          font-variant-numeric: tabular-nums;
          box-sizing: border-box;
        }
        .fs-pin-badge.is-at {
          background: #d03828;
        }
        .fs-pin-muted-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #c94a38;
          flex-shrink: 0;
        }
        /* 悬浮预览卡 / 右键编辑浮层 */
        .fs-pin-preview,
        .fs-pin-edit-pop {
          position: fixed;
          z-index: 2147483640;
          box-sizing: border-box;
          border-radius: var(--he-radius-sm, 8px);
          border: 1px solid var(--he-border, rgba(54, 45, 32, 0.18));
          background: var(--he-panel-bg, #ffffff);
          color: var(--he-text, #2f281f);
          box-shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.16));
          font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
        }
        html[data-he-mode="dark"] .fs-pin-preview,
        html[data-he-mode="dark"] .fs-pin-edit-pop,
        html[data-fdt-theme="dark"] .fs-pin-preview,
        html[data-fdt-theme="dark"] .fs-pin-edit-pop {
          border-color: var(--he-border, rgba(255, 255, 255, 0.16));
          background: var(--he-panel-bg, #22262e);
          color: var(--he-text, #e8ecf2);
          box-shadow: var(--he-shadow-md, 0 12px 30px rgba(0, 0, 0, 0.48));
        }
        .fs-pin-preview {
          width: 232px;
          padding: 8px 10px;
          pointer-events: none;
        }
        .fs-pin-pv-title {
          font-size: 12.5px;
          font-weight: 600;
          line-height: 1.4;
          margin-bottom: 4px;
          word-break: break-word;
        }
        .fs-pin-pv-msg {
          font-size: 11.5px;
          line-height: 1.42;
          color: var(--he-text-secondary, #665f54);
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          margin-bottom: 6px;
          word-break: break-word;
        }
        html[data-he-mode="dark"] .fs-pin-pv-msg,
        html[data-fdt-theme="dark"] .fs-pin-pv-msg {
          color: var(--he-text-secondary, #a2adbc);
        }
        .fs-pin-pv-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 10.5px;
          color: var(--he-text-secondary, #857b6d);
          margin-bottom: 0;
        }
        .fs-pin-pv-status {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .fs-pin-pv-hint {
          font-size: 10.5px;
          color: var(--he-primary, #2e6f7d);
          flex-shrink: 0;
          white-space: nowrap;
        }
        html[data-he-mode="dark"] .fs-pin-pv-hint,
        html[data-fdt-theme="dark"] .fs-pin-pv-hint {
          color: var(--he-primary, #5ab0c2);
        }

        .fs-pin-edit-pop {
          width: 244px;
          padding: 10px 12px;
        }
        .fs-pin-ed-title {
          font-size: 12px;
          font-weight: 600;
          margin-bottom: 3px;
        }
        .fs-pin-ed-raw {
          font-size: 10.5px;
          color: var(--he-text-secondary, #7c7366);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          margin-bottom: 7px;
        }
        html[data-he-mode="dark"] .fs-pin-ed-raw,
        html[data-fdt-theme="dark"] .fs-pin-ed-raw {
          color: var(--he-text-secondary, #a2adbc);
        }
        .fs-pin-ed-form {
          display: flex;
          gap: 6px;
          margin-bottom: 9px;
        }
        .fs-pin-ed-input {
          flex: 1;
          min-width: 0;
          height: 26px;
          padding: 0 7px;
          border-radius: 5px;
          border: 1px solid var(--he-border, rgba(54, 45, 32, 0.22));
          background: var(--he-surface-bg, #faf9f5);
          color: var(--he-text, #2f281f);
          font-size: 12px;
          box-sizing: border-box;
          outline: none;
        }
        html[data-he-mode="dark"] .fs-pin-ed-input,
        html[data-fdt-theme="dark"] .fs-pin-ed-input {
          border-color: var(--he-border, rgba(255, 255, 255, 0.2));
          background: var(--he-surface-bg, #1b1f26);
          color: var(--he-text, #e8ecf2);
        }
        .fs-pin-ed-input:focus {
          border-color: var(--he-primary, #2e6f7d);
        }
        .fs-pin-ed-save {
          appearance: none;
          height: 26px;
          padding: 0 10px;
          border: 0;
          border-radius: 5px;
          background: var(--he-primary, #2e6f7d);
          color: var(--he-on-primary, #ffffff);
          font-size: 11.5px;
          font-weight: 500;
          cursor: pointer;
          flex-shrink: 0;
        }
        .fs-pin-ed-colors {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4px;
        }
        .fs-pin-ed-swatches {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .fs-pin-swatch {
          appearance: none;
          width: 14px;
          height: 14px;
          padding: 0;
          border-radius: 50%;
          border: 1.5px solid transparent;
          cursor: pointer;
          box-sizing: border-box;
        }
        .fs-pin-swatch.is-auto {
          background: conic-gradient(#2e6f7d, #b85d43, #5b7a59, #8c6d46, #6c5b8e, #9e5a63, #2e6f7d);
        }
        .fs-pin-swatch.is-selected {
          box-shadow: 0 0 0 2px var(--he-panel-bg, #fff), 0 0 0 3.5px var(--he-text, #2f281f);
        }
        html[data-he-mode="dark"] .fs-pin-swatch.is-selected,
        html[data-fdt-theme="dark"] .fs-pin-swatch.is-selected {
          box-shadow: 0 0 0 2px var(--he-panel-bg, #22262e), 0 0 0 3.5px var(--he-text, #e8ecf2);
        }
        .fs-pin-ed-reset {
          appearance: none;
          border: 0;
          padding: 0 2px;
          background: transparent;
          color: var(--he-text-secondary, #857b6d);
          font-size: 11px;
          cursor: pointer;
        }
        .fs-pin-ed-reset:hover {
          color: var(--he-primary, #2e6f7d);
          text-decoration: underline;
        }
        .fs-pin-ed-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-top: 9px;
          padding-top: 8px;
          border-top: 1px dashed var(--he-border, rgba(54, 45, 32, 0.16));
        }
        html[data-he-mode="dark"] .fs-pin-ed-actions,
        html[data-fdt-theme="dark"] .fs-pin-ed-actions {
          border-top-color: var(--he-border, rgba(255, 255, 255, 0.14));
        }
        .fs-pin-ed-unfav {
          appearance: none;
          border: 0;
          padding: 2px 4px;
          border-radius: 4px;
          background: transparent;
          color: #c94a38;
          font-size: 11px;
          font-weight: 500;
          cursor: pointer;
        }
        .fs-pin-ed-unfav:hover {
          background: rgba(201, 74, 56, 0.10);
        }
        html[data-he-mode="dark"] .fs-pin-ed-unfav,
        html[data-fdt-theme="dark"] .fs-pin-ed-unfav {
          color: #e5796a;
        }
        html[data-he-mode="dark"] .fs-pin-ed-unfav:hover,
        html[data-fdt-theme="dark"] .fs-pin-ed-unfav:hover {
          background: rgba(229, 121, 106, 0.14);
        }
        html.fs-pin-dragging,
        html.fs-pin-dragging * {
          cursor: grabbing !important;
          user-select: none !important;
        }
        .fs-pin-chip.is-dragging {
          opacity: 0.34;
          border-style: dashed;
        }
        .fs-pin-drag-ghost {
          position: fixed;
          z-index: 2147483641;
          pointer-events: none;
          transition: none !important;
          max-width: 132px;
          margin: 0;
          transform: scale(1.04);
          background: var(--he-panel-bg, #ffffff);
          border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
        }
        html[data-he-mode="dark"] .fs-pin-drag-ghost,
        html[data-fdt-theme="dark"] .fs-pin-drag-ghost {
          background: var(--he-panel-bg, #22262e);
          border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
          box-shadow: 0 8px 22px rgba(0, 0, 0, 0.52);
        }
        .fs-pin-drop-indicator {
          position: fixed;
          z-index: 2147483640;
          width: 2.5px;
          border-radius: 999px;
          pointer-events: none;
          background: var(--he-primary, #2e6f7d);
          box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.78);
        }
        .fs-pin-drop-indicator::before {
          content: '';
          position: absolute;
          top: -2.5px;
          left: 50%;
          width: 5px;
          height: 5px;
          border-radius: 50%;
          transform: translateX(-50%);
          background: var(--he-primary, #2e6f7d);
        }
        html[data-he-mode="dark"] .fs-pin-drop-indicator,
        html[data-fdt-theme="dark"] .fs-pin-drop-indicator {
          background: var(--he-primary, #5ab0c2);
          box-shadow: 0 0 0 1px rgba(20, 24, 30, 0.78);
        }
        html[data-he-mode="dark"] .fs-pin-drop-indicator::before,
        html[data-fdt-theme="dark"] .fs-pin-drop-indicator::before {
          background: var(--he-primary, #5ab0c2);
        }
      `;
    }

    function normalizeFavList(raw) {
      if (!Array.isArray(raw)) return [];
      const seen = new Set();
      const out = [];
      for (let i = 0; i < raw.length; i += 1) {
        const item = raw[i];
        if (!item || typeof item !== 'object') continue;
        const chatId = String(item.chatId || '').trim();
        if (!chatId || seen.has(chatId)) continue;
        seen.add(chatId);
        out.push({
          chatId,
          rawName: typeof item.rawName === 'string' ? item.rawName.trim() : '',
          addedAt: Number.isFinite(Number(item.addedAt)) ? Number(item.addedAt) : 0,
        });
      }
      return out;
    }

    function normalizeAllFavs(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out = {};
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i += 1) {
        const k = String(keys[i] || '').trim();
        if (!k) continue;
        const list = normalizeFavList(raw[k]);
        if (list.length > 0) out[k] = list;
      }
      return out;
    }

    function normalizeMetaMap(raw) {
      if (!raw || typeof raw !== 'object') return {};
      const out = {};
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = raw[k];
        if (!v || typeof v !== 'object') continue;
        const alias = typeof v.alias === 'string' ? v.alias.trim().slice(0, 16) : '';
        const color = typeof v.color === 'string' && COLOR_BY_ID[v.color] ? v.color : '';
        if (alias || color) {
          out[k] = {};
          if (alias) out[k].alias = alias;
          if (color) out[k].color = color;
        }
      }
      return out;
    }

    function createPinnedModule(opts) {
      const win = opts.win;
      const doc = opts.doc;
      const getSettings = opts.getSettings;
      const onToast = typeof opts.onToast === 'function' ? opts.onToast : function () {};

      let allFavs = readAllFavs();
      let metaMap = readMetaMap();
      let pinnedObserver = null;
      let dockResizeObserver = null;
      let pinnedListEl = null;
      let observedDockEl = null;
      let updateTimer = null;
      let expandTimer = null;
      let hoverTimer = null;
      let lastRenderSig = '';
      let lastDockEl = null;
      let lastDockWidth = 0;
      let savedScrollLeft = 0;
      let lastViewportEl = null;
      let lastScrollEl = null;
      let lastLeftNavEl = null;
      let lastRightNavEl = null;
      let lastRowsWrap = null;
      let lastChipNodes = [];
      let lastMaxRows = 2;

      let expandedChipEl = null;
      let expandSyncTimer = null;
      let previewEl = null;
      let editEl = null;
      let docListenersBound = false;
      let pendingCtxTarget = null;
      let menuInjectTimers = [];
      const DRAG_THRESHOLD = 5;
      const AUTO_SCROLL_EDGE = 34;
      const SCROLL_TOP_THRESHOLD = 160;
      let dragState = null;
      let suppressClickUntil = 0;
      let deferredUpdate = false;
      let scrollTopBtnEl = null;
      let boundScrollListEl = null;
      let scrollTopRaf = 0;

      function anyFeatureEnabled(s) {
        return Boolean(s && (s.pinnedCollapseEnabled || s.qxHideFilterBtn || s.qxScrollTopEnabled));
      }

      function syncFilterBtnHide(enabled) {
        if (!doc.documentElement || !doc.documentElement.classList) return;
        doc.documentElement.classList.toggle('fs-dev-hide-qx-filter', Boolean(enabled));
      }

      function createScrollTopIcon() {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('viewBox', '0 0 14 14');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M7 11.2V3.2M3.6 6.6L7 3.2L10.4 6.6');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.7');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
        return svg;
      }

      function syncScrollTopVisibility() {
        if (!scrollTopBtnEl) return;
        if (!boundScrollListEl || !boundScrollListEl.isConnected) {
          scrollTopBtnEl.setAttribute('data-visible', '0');
          return;
        }
        const cs = win.getComputedStyle ? win.getComputedStyle(boundScrollListEl) : null;
        const listVisible =
          boundScrollListEl.clientHeight > 0 &&
          (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'));
        const show = listVisible && (boundScrollListEl.scrollTop || 0) > SCROLL_TOP_THRESHOLD;
        scrollTopBtnEl.setAttribute('data-visible', show ? '1' : '0');
      }

      function onSessionListScroll() {
        if (scrollTopRaf) return;
        if (typeof win.requestAnimationFrame === 'function') {
          scrollTopRaf = win.requestAnimationFrame(function () {
            scrollTopRaf = 0;
            syncScrollTopVisibility();
          });
        } else {
          syncScrollTopVisibility();
        }
      }

      function removeScrollTopControl() {
        if (scrollTopRaf) {
          if (typeof win.cancelAnimationFrame === 'function') {
            win.cancelAnimationFrame(scrollTopRaf);
          }
          scrollTopRaf = 0;
        }
        if (boundScrollListEl) {
          boundScrollListEl.removeEventListener('scroll', onSessionListScroll);
          boundScrollListEl = null;
        }
        if (scrollTopBtnEl) {
          scrollTopBtnEl.remove();
          scrollTopBtnEl = null;
        }
        const stray = doc.querySelectorAll('.fs-qx-scroll-top');
        for (let i = 0; i < stray.length; i += 1) {
          stray[i].remove();
        }
      }

      function syncScrollTopControl(enabled) {
        if (!enabled) {
          removeScrollTopControl();
          return;
        }
        const jList = doc.querySelector('.j-session-list');
        const wrapper = jList && jList.parentElement;
        if (!jList || !wrapper) return;

        if (
          boundScrollListEl !== jList ||
          !scrollTopBtnEl ||
          !scrollTopBtnEl.isConnected ||
          scrollTopBtnEl.parentElement !== wrapper
        ) {
          removeScrollTopControl();
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'fs-qx-scroll-top';
          btn.setAttribute('data-visible', '0');
          btn.setAttribute('title', '返回会话列表顶部');
          btn.setAttribute('aria-label', '返回会话列表顶部');
          btn.appendChild(createScrollTopIcon());
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof jList.scrollTo === 'function') {
              jList.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              jList.scrollTop = 0;
            }
            syncScrollTopVisibility();
          });
          wrapper.appendChild(btn);
          jList.addEventListener('scroll', onSessionListScroll, { passive: true });
          scrollTopBtnEl = btn;
          boundScrollListEl = jList;
        }
        syncScrollTopVisibility();
      }

      function resolveScopeKey() {
        const host = String((win.location && win.location.hostname) || 'default').toLowerCase();
        const rootCls = String((doc.documentElement && doc.documentElement.className) || '');
        const eaMatch = rootCls.match(/\bfx-ea-([A-Za-z0-9_-]+)\b/);
        return eaMatch ? `${host}:${eaMatch[1]}` : host;
      }

      function readAllFavs() {
        try {
          if (typeof GM_getValue === 'function') {
            return normalizeAllFavs(GM_getValue(FAV_STORAGE_KEY, null));
          }
        } catch (e) { /* ignore */ }
        try {
          const raw = win.localStorage.getItem(FAV_STORAGE_KEY);
          return raw ? normalizeAllFavs(JSON.parse(raw)) : {};
        } catch (e) {
          return {};
        }
      }

      function writeAllFavs(nextAll) {
        const clean = normalizeAllFavs(nextAll);
        allFavs = clean;
        try {
          if (typeof GM_setValue === 'function') {
            GM_setValue(FAV_STORAGE_KEY, clean);
            return;
          }
        } catch (e) { /* ignore */ }
        try {
          win.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(clean));
        } catch (e) { /* ignore */ }
      }

      function getScopedFavs() {
        const key = resolveScopeKey();
        return Array.isArray(allFavs[key]) ? allFavs[key].slice() : [];
      }

      function writeScopedFavs(list) {
        const key = resolveScopeKey();
        const next = Object.assign({}, allFavs);
        const cleanList = normalizeFavList(list);
        if (cleanList.length > 0) next[key] = cleanList;
        else delete next[key];
        writeAllFavs(next);
      }

      function isFavorited(chatId) {
        const cid = String(chatId || '').trim();
        if (!cid) return false;
        return getScopedFavs().some(function (f) {
          return f.chatId === cid;
        });
      }

      function toggleFavorite(chatId, rawName) {
        const cid = String(chatId || '').trim();
        if (!cid) return false;
        const list = getScopedFavs();
        const idx = list.findIndex(function (f) {
          return f.chatId === cid;
        });
        let added = false;
        if (idx >= 0) {
          list.splice(idx, 1);
          added = false;
        } else {
          list.push({
            chatId: cid,
            rawName: String(rawName || '').trim(),
            addedAt: Date.now(),
          });
          added = true;
        }
        writeScopedFavs(list);
        lastRenderSig = '';
        update();
        return added;
      }

      function removeFavorite(chatId) {
        const cid = String(chatId || '').trim();
        if (!cid) return;
        const list = getScopedFavs();
        const next = list.filter(function (f) {
          return f.chatId !== cid;
        });
        if (next.length === list.length) return;
        writeScopedFavs(next);
        lastRenderSig = '';
        update();
      }

      function readMetaMap() {
        try {
          if (typeof GM_getValue === 'function') {
            return normalizeMetaMap(GM_getValue(PINNED_META_KEY, null));
          }
        } catch (e) { /* ignore */ }
        try {
          const raw = win.localStorage.getItem(PINNED_META_KEY);
          return raw ? normalizeMetaMap(JSON.parse(raw)) : {};
        } catch (e) {
          return {};
        }
      }

      function writeMetaMap(nextMap) {
        const clean = normalizeMetaMap(nextMap);
        metaMap = clean;
        try {
          if (typeof GM_setValue === 'function') {
            GM_setValue(PINNED_META_KEY, clean);
            return;
          }
        } catch (e) { /* ignore */ }
        try {
          win.localStorage.setItem(PINNED_META_KEY, JSON.stringify(clean));
        } catch (e) { /* ignore */ }
      }

      function getPageWin() {
        try {
          if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
            return unsafeWindow;
          }
        } catch (e) { /* ignore */ }
        return win;
      }

      function findSessionLi(chatId) {
        const cid = String(chatId || '').trim();
        if (!cid) return null;
        const items = doc.querySelectorAll('.j-session-list .user-list > li[data-chatid]');
        for (let i = 0; i < items.length; i += 1) {
          if (String(items[i].getAttribute('data-chatid') || '').trim() === cid) {
            return items[i];
          }
        }
        return null;
      }

      function getCurrentOpenChatId() {
        const activeLi = doc.querySelector('.j-session-list .user-list > li.state-active[data-chatid]');
        if (activeLi) {
          const cid = String(activeLi.getAttribute('data-chatid') || '').trim();
          if (cid) return cid;
        }
        try {
          const pageWin = getPageWin();
          const openChat =
            pageWin &&
            pageWin.FS &&
            pageWin.FS.QX_MODULE &&
            pageWin.FS.QX_MODULE.GLOBAL_STATUS &&
            pageWin.FS.QX_MODULE.GLOBAL_STATUS.openChat;
          if (openChat && openChat.id) {
            return String(openChat.id).trim();
          }
        } catch (e) { /* ignore */ }
        return '';
      }

      function cancelPreview() {
        if (hoverTimer) {
          win.clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        if (previewEl) {
          previewEl.remove();
          previewEl = null;
        }
      }

      function collapseChipInFlow(chip) {
        if (!chip) return;
        if (expandedChipEl === chip) expandedChipEl = null;
        if (chip.__fsCollapseTimer) {
          win.clearTimeout(chip.__fsCollapseTimer);
          chip.__fsCollapseTimer = null;
        }
        if (!chip.isConnected) return;
        if (!chip.classList.contains('is-expanded') && !chip.style.width) return;

        const curW = Math.ceil(chip.getBoundingClientRect().width || 0);
        const compactW = chip.__fsCompactW || Math.min(132, curW);
        chip.style.width = `${curW}px`;
        void chip.offsetWidth;
        chip.classList.remove('is-expanded');
        chip.style.width = `${compactW}px`;

        chip.__fsCollapseTimer = win.setTimeout(function () {
          chip.__fsCollapseTimer = null;
          if (!chip.isConnected || chip.classList.contains('is-expanded')) return;
          const labelEl = chip.querySelector('.fs-pin-label');
          if (labelEl && chip.__fsDisplayName !== undefined) {
            labelEl.textContent = chip.__fsDisplayName;
          }
          chip.style.width = '';
          chip.style.maxWidth = '';
          chip.__fsCompactW = null;
          if (lastViewportEl && lastScrollEl) {
            syncScrollIndicators(lastViewportEl, lastScrollEl);
          }
        }, 190);
      }

      function cancelHover() {
        if (expandTimer) {
          win.clearTimeout(expandTimer);
          expandTimer = null;
        }
        if (expandSyncTimer) {
          win.clearTimeout(expandSyncTimer);
          expandSyncTimer = null;
        }
        if (expandedChipEl) {
          collapseChipInFlow(expandedChipEl);
        }
        cancelPreview();
      }

      function closeEdit() {
        if (editEl) {
          editEl.remove();
          editEl = null;
        }
      }

      function collapseChipImmediate(chip) {
        if (!chip) return;
        if (expandedChipEl === chip) expandedChipEl = null;
        if (chip.__fsCollapseTimer) {
          win.clearTimeout(chip.__fsCollapseTimer);
          chip.__fsCollapseTimer = null;
        }
        if (!chip.isConnected) return;
        const hadExpanded = chip.classList.contains('is-expanded') || Boolean(chip.style.width) || Boolean(chip.style.maxWidth);
        chip.classList.remove('is-expanded');
        const labelEl = chip.querySelector('.fs-pin-label');
        if (labelEl && chip.__fsDisplayName !== undefined) {
          labelEl.textContent = chip.__fsDisplayName;
        }
        chip.style.width = '';
        chip.style.maxWidth = '';
        chip.style.transition = '';
        chip.__fsCompactW = null;
        if (hadExpanded) {
          void chip.offsetWidth;
        }
      }

      function stopAutoScroll() {
        if (dragState && dragState.autoScrollRaf) {
          if (typeof win.cancelAnimationFrame === 'function') {
            win.cancelAnimationFrame(dragState.autoScrollRaf);
          } else {
            win.clearTimeout(dragState.autoScrollRaf);
          }
          dragState.autoScrollRaf = 0;
        }
      }

      function cleanupDrag(preserveSuppress) {
        if (!dragState) return;
        stopAutoScroll();
        const state = dragState;
        dragState = null;

        win.removeEventListener('pointermove', onDragPointerMove, true);
        win.removeEventListener('pointerup', onDragPointerUp, true);
        win.removeEventListener('pointercancel', onDragPointerCancel, true);
        win.removeEventListener('blur', onDragWindowBlur);

        if (state.ghostEl) state.ghostEl.remove();
        if (state.indicatorEl) state.indicatorEl.remove();
        if (state.chip && state.chip.classList) {
          state.chip.classList.remove('is-dragging');
        }
        if (doc.documentElement && doc.documentElement.classList) {
          doc.documentElement.classList.remove('fs-pin-dragging');
        }
        if (deferredUpdate && !preserveSuppress) {
          deferredUpdate = false;
          update();
        }
      }

      function cancelDrag() {
        if (!dragState) return;
        if (dragState.active) {
          suppressClickUntil = Date.now() + 300;
        }
        cleanupDrag(false);
      }

      function computeDropTarget(clientX, clientY) {
        if (!dragState || !lastRowsWrap || !lastViewportEl || !lastRowsWrap.isConnected) return null;
        const rowEls = Array.from(lastRowsWrap.querySelectorAll('.fs-pin-row'));
        if (rowEls.length === 0) return null;

        const rowsData = [];
        let flatIdx = 0;
        let liveFromIdx = dragState.fromIdx;

        for (let r = 0; r < rowEls.length; r += 1) {
          const rowEl = rowEls[r];
          const rowRect = rowEl.getBoundingClientRect();
          const chips = Array.from(rowEl.querySelectorAll('.fs-pin-chip'));
          const chipItems = [];
          for (let c = 0; c < chips.length; c += 1) {
            const chipEl = chips[c];
            const cid = String(chipEl.getAttribute('data-chatid') || '').trim();
            if (cid === dragState.chatId) liveFromIdx = flatIdx;
            chipItems.push({
              el: chipEl,
              chatId: cid,
              flatIdx,
              rect: chipEl.getBoundingClientRect(),
            });
            flatIdx += 1;
          }
          if (chipItems.length > 0) {
            rowsData.push({ rowRect, chipItems });
          }
        }
        if (rowsData.length === 0 || flatIdx < 2) return null;

        let bestRowIdx = 0;
        let bestDist = Infinity;
        for (let r = 0; r < rowsData.length; r += 1) {
          const rr = rowsData[r].rowRect;
          let dist = 0;
          if (clientY < rr.top) dist = rr.top - clientY;
          else if (clientY > rr.bottom) dist = clientY - rr.bottom;
          if (dist < bestDist) {
            bestDist = dist;
            bestRowIdx = r;
          }
        }

        const row = rowsData[bestRowIdx];
        const items = row.chipItems;
        let insertIndex = items[items.length - 1].flatIdx + 1;
        let beforeChatId = '';
        if (bestRowIdx + 1 < rowsData.length) {
          beforeChatId = rowsData[bestRowIdx + 1].chipItems[0].chatId;
        }
        let indicatorX = items[items.length - 1].rect.right + 2.5;

        for (let i = 0; i < items.length; i += 1) {
          const it = items[i];
          const midX = it.rect.left + it.rect.width / 2;
          if (clientX < midX) {
            insertIndex = it.flatIdx;
            beforeChatId = it.chatId;
            if (i === 0) {
              indicatorX = it.rect.left - 2.5;
            } else {
              indicatorX = (items[i - 1].rect.right + it.rect.left) / 2;
            }
            break;
          }
        }

        const boundEl = lastScrollEl && lastScrollEl.isConnected ? lastScrollEl : lastViewportEl;
        const clampRect = boundEl.getBoundingClientRect();
        const clampedX = Math.max(clampRect.left + 2, Math.min(clampRect.right - 2, indicatorX));
        const indicatorTop = Math.round(row.rowRect.top + 1);
        const indicatorHeight = Math.max(18, Math.round(row.rowRect.height - 2));
        const isNoOp = liveFromIdx >= 0 && (insertIndex === liveFromIdx || insertIndex === liveFromIdx + 1);

        return {
          insertIndex,
          beforeChatId,
          indicatorX: clampedX,
          indicatorTop,
          indicatorHeight,
          isNoOp,
        };
      }

      function applyDropIndicator(target) {
        if (!dragState || !dragState.indicatorEl) return;
        dragState.lastTarget = target || null;
        if (!target || target.isNoOp) {
          dragState.indicatorEl.style.display = 'none';
          return;
        }
        dragState.indicatorEl.style.display = 'block';
        dragState.indicatorEl.style.left = `${(target.indicatorX - 1.25).toFixed(1)}px`;
        dragState.indicatorEl.style.top = `${target.indicatorTop}px`;
        dragState.indicatorEl.style.height = `${target.indicatorHeight}px`;
      }

      function stepDragAutoScroll() {
        if (!dragState || !dragState.active || !dragState.autoScrollSpeed || !lastScrollEl || !lastScrollEl.isConnected) {
          if (dragState) dragState.autoScrollRaf = 0;
          return;
        }
        const maxScroll = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
        const prev = lastScrollEl.scrollLeft || 0;
        const next = Math.max(0, Math.min(maxScroll, prev + dragState.autoScrollSpeed));
        if (next === prev) {
          dragState.autoScrollRaf = 0;
          return;
        }
        lastScrollEl.scrollLeft = next;
        savedScrollLeft = next;
        if (lastViewportEl) {
          syncScrollIndicators(lastViewportEl, lastScrollEl);
        }
        applyDropIndicator(computeDropTarget(dragState.lastClientX, dragState.lastClientY));
        if (typeof win.requestAnimationFrame === 'function') {
          dragState.autoScrollRaf = win.requestAnimationFrame(stepDragAutoScroll);
        } else {
          dragState.autoScrollRaf = win.setTimeout(stepDragAutoScroll, 16);
        }
      }

      function updateDragAutoScroll(clientX, clientY) {
        if (!dragState || !dragState.active || !lastViewportEl || !lastScrollEl || !lastScrollEl.isConnected) {
          stopAutoScroll();
          return;
        }
        const maxScroll = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
        if (maxScroll <= 2) {
          stopAutoScroll();
          return;
        }
        const boundRect = lastScrollEl.getBoundingClientRect();
        let speed = 0;
        if (clientY >= boundRect.top - 24 && clientY <= boundRect.bottom + 24) {
          if (clientX >= boundRect.left - 24 && clientX < boundRect.left + AUTO_SCROLL_EDGE) {
            const ratio = Math.min(1, Math.max(0, (boundRect.left + AUTO_SCROLL_EDGE - clientX) / AUTO_SCROLL_EDGE));
            speed = -(3 + Math.round(ratio * 7));
          } else if (clientX <= boundRect.right + 24 && clientX > boundRect.right - AUTO_SCROLL_EDGE) {
            const ratio = Math.min(1, Math.max(0, (clientX - (boundRect.right - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE));
            speed = 3 + Math.round(ratio * 7);
          }
        }
        dragState.autoScrollSpeed = speed;
        if (speed === 0) {
          stopAutoScroll();
          return;
        }
        if (!dragState.autoScrollRaf) {
          if (typeof win.requestAnimationFrame === 'function') {
            dragState.autoScrollRaf = win.requestAnimationFrame(stepDragAutoScroll);
          } else {
            dragState.autoScrollRaf = win.setTimeout(stepDragAutoScroll, 16);
          }
        }
      }

      function activateDrag(clientX, clientY) {
        if (!dragState || dragState.active) return;
        if (expandTimer) {
          win.clearTimeout(expandTimer);
          expandTimer = null;
        }
        if (hoverTimer) {
          win.clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        if (expandSyncTimer) {
          win.clearTimeout(expandSyncTimer);
          expandSyncTimer = null;
        }
        cancelPreview();
        if (expandedChipEl) collapseChipImmediate(expandedChipEl);
        collapseChipImmediate(dragState.chip);

        if (!dragState.chip.isConnected) {
          cleanupDrag(false);
          return;
        }

        const rect = dragState.chip.getBoundingClientRect();
        const maxOffsetX = Math.max(10, rect.width - 10);
        const maxOffsetY = Math.max(4, rect.height - 4);
        const offsetX = Math.max(10, Math.min(maxOffsetX, clientX - rect.left));
        const offsetY = Math.max(4, Math.min(maxOffsetY, clientY - rect.top));

        const ghost = dragState.chip.cloneNode(true);
        ghost.classList.remove('is-expanded', 'is-dragging');
        ghost.classList.add('fs-pin-drag-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.tabIndex = -1;
        applyChipColorVars(ghost, dragState.entry.colorDef);
        ghost.style.width = `${Math.ceil(rect.width)}px`;
        ghost.style.left = `${Math.round(clientX - offsetX)}px`;
        ghost.style.top = `${Math.round(clientY - offsetY)}px`;
        doc.body.appendChild(ghost);

        const indicator = doc.createElement('div');
        indicator.className = 'fs-pin-drop-indicator';
        indicator.style.display = 'none';
        doc.body.appendChild(indicator);

        dragState.chip.classList.add('is-dragging');
        if (doc.documentElement && doc.documentElement.classList) {
          doc.documentElement.classList.add('fs-pin-dragging');
        }

        dragState.active = true;
        dragState.offsetX = offsetX;
        dragState.offsetY = offsetY;
        dragState.ghostEl = ghost;
        dragState.indicatorEl = indicator;
      }

      function onDragPointerMove(e) {
        if (!dragState) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        dragState.lastClientX = e.clientX;
        dragState.lastClientY = e.clientY;

        if (!dragState.active) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          activateDrag(e.clientX, e.clientY);
          if (!dragState || !dragState.active) return;
        }

        e.preventDefault();
        if (dragState.ghostEl) {
          dragState.ghostEl.style.left = `${Math.round(e.clientX - dragState.offsetX)}px`;
          dragState.ghostEl.style.top = `${Math.round(e.clientY - dragState.offsetY)}px`;
        }
        applyDropIndicator(computeDropTarget(e.clientX, e.clientY));
        updateDragAutoScroll(e.clientX, e.clientY);
      }

      function onDragPointerUp(e) {
        if (!dragState) return;
        if (!dragState.active) {
          cleanupDrag(false);
          return;
        }
        const dragChatId = dragState.chatId;
        const target = computeDropTarget(e.clientX, e.clientY) || dragState.lastTarget;
        suppressClickUntil = Date.now() + 300;
        cleanupDrag(true);

        if (target && !target.isNoOp) {
          const next = reorderFavByChatId(getScopedFavs(), dragChatId, target.beforeChatId);
          if (next) {
            deferredUpdate = false;
            writeScopedFavs(next);
            lastRenderSig = '';
            update();
            return;
          }
        }
        if (deferredUpdate) {
          deferredUpdate = false;
          update();
        }
      }

      function onDragPointerCancel() {
        cancelDrag();
      }

      function onDragWindowBlur() {
        cancelDrag();
      }

      function startChipPointerDrag(e, chip, entry) {
        if (e.button !== 0 || e.isPrimary === false) return;
        if (editEl || lastChipNodes.length < 2) return;
        if (dragState) cleanupDrag(false);

        if (expandTimer) {
          win.clearTimeout(expandTimer);
          expandTimer = null;
        }
        cancelPreview();

        dragState = {
          chip,
          entry,
          chatId: entry.chatId,
          fromIdx: lastChipNodes.indexOf(chip),
          startX: e.clientX,
          startY: e.clientY,
          lastClientX: e.clientX,
          lastClientY: e.clientY,
          offsetX: 0,
          offsetY: 0,
          active: false,
          ghostEl: null,
          indicatorEl: null,
          lastTarget: null,
          autoScrollRaf: 0,
          autoScrollSpeed: 0,
        };

        win.addEventListener('pointermove', onDragPointerMove, true);
        win.addEventListener('pointerup', onDragPointerUp, true);
        win.addEventListener('pointercancel', onDragPointerCancel, true);
        win.addEventListener('blur', onDragWindowBlur);
      }

      function closeFloatingPopovers() {
        cancelDrag();
        cancelHover();
        closeEdit();
      }

      function clampPosition(left, top, elW, elH) {
        const vw = win.innerWidth || 1280;
        const vh = win.innerHeight || 720;
        const safeLeft = Math.max(8, Math.min(vw - elW - 8, left));
        const safeTop = Math.max(8, Math.min(vh - elH - 8, top));
        return { left: Math.round(safeLeft), top: Math.round(safeTop) };
      }

      function applyChipColorVars(el, colorDef) {
        el.style.setProperty('--chip-dot', colorDef.light);
        el.style.setProperty('--chip-dot-dark', colorDef.dark);
        el.style.setProperty('--chip-bg', colorDef.tintLight);
        el.style.setProperty('--chip-bg-dark', colorDef.tintDark);
        el.style.setProperty('--chip-bg-hover', colorDef.tintHoverLight);
        el.style.setProperty('--chip-bg-hover-dark', colorDef.tintHoverDark);
        el.style.setProperty('--chip-bg-active', colorDef.tintActiveLight);
        el.style.setProperty('--chip-bg-active-dark', colorDef.tintActiveDark);
        el.style.setProperty('--chip-border', colorDef.borderLight);
        el.style.setProperty('--chip-border-dark', colorDef.borderDark);
        el.style.setProperty('--chip-border-active', colorDef.borderActiveLight);
        el.style.setProperty('--chip-border-active-dark', colorDef.borderActiveDark);
      }

      function createBadgeNode(entry) {
        if (entry.hasAtMe) {
          const b = doc.createElement('span');
          b.className = 'fs-pin-badge is-at';
          b.textContent = '@';
          return b;
        }
        if (entry.unreadCount > 0) {
          const b = doc.createElement('span');
          b.className = 'fs-pin-badge';
          b.textContent = entry.unreadText || String(entry.unreadCount);
          return b;
        }
        if (entry.hasMutedUnread) {
          const d = doc.createElement('span');
          d.className = 'fs-pin-muted-dot';
          return d;
        }
        return null;
      }

      function expandChipInFlow(chip, entry, mouseX) {
        if (editEl || !chip || !chip.isConnected) return;
        if (expandedChipEl && expandedChipEl !== chip) {
          collapseChipInFlow(expandedChipEl);
        }
        if (chip.__fsCollapseTimer) {
          win.clearTimeout(chip.__fsCollapseTimer);
          chip.__fsCollapseTimer = null;
        }

        const labelEl = chip.querySelector('.fs-pin-label');
        if (!labelEl) return;

        const curRect = chip.getBoundingClientRect();
        const curW = Math.ceil(curRect.width || 0);
        if (!curW) return;
        if (chip.__fsCompactW == null) {
          chip.__fsCompactW = curW;
        }

        chip.style.transition = 'none';
        labelEl.textContent = entry.rawName || entry.displayName;
        chip.style.maxWidth = '250px';
        chip.style.width = 'max-content';
        const natW = Math.ceil(chip.getBoundingClientRect().width || curW);
        const targetW = Math.max(chip.__fsCompactW, Math.min(250, natW));

        if (targetW <= chip.__fsCompactW + 1) {
          labelEl.textContent = chip.__fsDisplayName !== undefined ? chip.__fsDisplayName : entry.displayName;
          chip.style.width = '';
          chip.style.maxWidth = '';
          chip.style.transition = '';
          chip.__fsCompactW = null;
          return;
        }

        chip.style.width = `${curW}px`;
        void chip.offsetWidth;
        chip.style.transition = '';
        chip.classList.add('is-expanded');
        chip.style.width = `${targetW}px`;
        expandedChipEl = chip;

        if (lastViewportEl && lastScrollEl) {
          syncScrollIndicators(lastViewportEl, lastScrollEl);
        }
        if (expandSyncTimer) win.clearTimeout(expandSyncTimer);
        expandSyncTimer = win.setTimeout(function () {
          expandSyncTimer = null;
          if (lastViewportEl && lastScrollEl) {
            syncScrollIndicators(lastViewportEl, lastScrollEl);
          }
        }, 200);

        // 若右侧接近容器边缘，在鼠标仍落在胶囊内的安全范围内轻推横向滚动条
        if (lastScrollEl && lastScrollEl.isConnected) {
          const scrollRect = lastScrollEl.getBoundingClientRect();
          if (curRect.left + targetW > scrollRect.right - 12) {
            const overflowRight = Math.ceil(curRect.left + targetW - (scrollRect.right - 12));
            const maxSafeNudge =
              typeof mouseX === 'number' ? Math.max(0, Math.floor(mouseX - curRect.left - 12)) : 0;
            const nudge = Math.min(overflowRight, maxSafeNudge);
            if (nudge > 2) {
              lastScrollEl.scrollBy({ left: nudge, behavior: 'smooth' });
            }
          }
        }
      }

      function scheduleHoverInteractions(anchorEl, entry, mouseX) {
        cancelHover();
        if (editEl || (dragState && dragState.active)) return;
        if (anchorEl.__fsCollapseTimer) {
          win.clearTimeout(anchorEl.__fsCollapseTimer);
          anchorEl.__fsCollapseTimer = null;
        }

        const labelEl = anchorEl.querySelector('.fs-pin-label');
        const isTruncated = Boolean(labelEl && labelEl.scrollWidth > labelEl.clientWidth + 1);
        const isAbbreviated = Boolean(entry.rawName && entry.rawName !== entry.displayName);

        if (isTruncated || isAbbreviated) {
          expandTimer = win.setTimeout(function () {
            expandTimer = null;
            expandChipInFlow(anchorEl, entry, mouseX);
          }, 90);
        }

        hoverTimer = win.setTimeout(function () {
          hoverTimer = null;
          if (editEl || !anchorEl.isConnected) return;

          const card = doc.createElement('div');
          card.className = 'fs-pin-preview';

          const title = doc.createElement('div');
          title.className = 'fs-pin-pv-title';
          title.textContent = entry.rawName || entry.displayName;
          card.appendChild(title);

          if (entry.lastMsg) {
            const msg = doc.createElement('div');
            msg.className = 'fs-pin-pv-msg';
            msg.textContent = entry.lastMsg;
            card.appendChild(msg);
          }

          const meta = doc.createElement('div');
          meta.className = 'fs-pin-pv-meta';
          const statusParts = [];
          if (entry.isOffDom && !entry.lastMsg) {
            statusParts.push('点击直接打开会话');
          } else {
            if (entry.hasAtMe) statusParts.push('有人@我');
            if (entry.unreadCount > 0) statusParts.push(`未读 ${entry.unreadText || entry.unreadCount}`);
            else if (entry.hasMutedUnread) statusParts.push('有新消息');
            else statusParts.push('无未读');
            if (entry.time) statusParts.push(entry.time);
          }
          const status = doc.createElement('span');
          status.className = 'fs-pin-pv-status';
          status.textContent = statusParts.join(' · ');

          const hint = doc.createElement('span');
          hint.className = 'fs-pin-pv-hint';
          hint.textContent = '右键修改';

          meta.appendChild(status);
          meta.appendChild(hint);
          card.appendChild(meta);

          doc.body.appendChild(card);
          previewEl = card;

          const aRect = anchorEl.getBoundingClientRect();
          const dockRect = lastDockEl && lastDockEl.isConnected ? lastDockEl.getBoundingClientRect() : aRect;
          const cRect = card.getBoundingClientRect();
          const cardW = cRect.width || 232;
          const cardH = cRect.height || 88;
          const vh = win.innerHeight || 720;
          const left = Math.max(dockRect.left + 6, aRect.left);
          let top = aRect.bottom + 6;
          if (top + cardH > vh - 8) {
            top = aRect.top - cardH - 6;
          }
          const pos = clampPosition(left, top, cardW, cardH);
          card.style.left = `${pos.left}px`;
          card.style.top = `${pos.top}px`;
        }, 380);
      }

      function triggerEntryClick(entry) {
        closeFloatingPopovers();
        if (!entry || !entry.chatId) return;
        const li = findSessionLi(entry.chatId);
        if (li && typeof li.click === 'function') {
          li.click();
          return;
        }
        try {
          const pageWin = getPageWin();
          const qxJsApi =
            pageWin && pageWin.FS && pageWin.FS.QX_MODULE && pageWin.FS.QX_MODULE.qxJsApi;
          if (qxJsApi && typeof qxJsApi.openChat === 'function') {
            qxJsApi.openChat(entry.chatId, 'chat');
          } else if (
            pageWin &&
            pageWin.FS &&
            pageWin.FS.MEDIATOR &&
            typeof pageWin.FS.MEDIATOR.trigger === 'function'
          ) {
            pageWin.FS.MEDIATOR.trigger('qx.openChat', entry.chatId, 'chat');
          }
          win.setTimeout(function () {
            lastRenderSig = '';
            update();
          }, 180);
        } catch (e) { /* ignore */ }
      }

      function openEditPopover(anchorEl, entry) {
        if (dragState && dragState.active) return;
        cancelHover();
        closeEdit();

        const currentMeta = metaMap[entry.chatId] || {};
        let selectedColor = currentMeta.color || '';

        const pop = doc.createElement('div');
        pop.className = 'fs-pin-edit-pop';
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', '自定义收藏简称与色点');

        const title = doc.createElement('div');
        title.className = 'fs-pin-ed-title';
        title.textContent = '自定义简称与色点';
        pop.appendChild(title);

        const raw = doc.createElement('div');
        raw.className = 'fs-pin-ed-raw';
        raw.textContent = `原名：${entry.rawName}`;
        raw.title = entry.rawName;
        pop.appendChild(raw);

        const form = doc.createElement('div');
        form.className = 'fs-pin-ed-form';

        const input = doc.createElement('input');
        input.type = 'text';
        input.className = 'fs-pin-ed-input';
        input.maxLength = 16;
        input.placeholder = '输入 2~4 字简称';
        input.value = currentMeta.alias || '';

        const saveBtn = doc.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'fs-pin-ed-save';
        saveBtn.textContent = '保存';

        form.appendChild(input);
        form.appendChild(saveBtn);
        pop.appendChild(form);

        const colorsRow = doc.createElement('div');
        colorsRow.className = 'fs-pin-ed-colors';

        const swatches = doc.createElement('div');
        swatches.className = 'fs-pin-ed-swatches';
        const swatchBtns = [];

        function syncSwatches() {
          swatchBtns.forEach(function (info) {
            info.btn.classList.toggle('is-selected', info.colorId === selectedColor);
          });
        }

        PINNED_COLORS.forEach(function (c) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'fs-pin-swatch';
          btn.title = c.label;
          btn.style.background = c.light;
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            selectedColor = c.id;
            syncSwatches();
          });
          swatches.appendChild(btn);
          swatchBtns.push({ btn, colorId: c.id });
        });

        const autoBtn = doc.createElement('button');
        autoBtn.type = 'button';
        autoBtn.className = 'fs-pin-swatch is-auto';
        autoBtn.title = '自动分配色点';
        autoBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          selectedColor = '';
          syncSwatches();
        });
        swatches.appendChild(autoBtn);
        swatchBtns.push({ btn: autoBtn, colorId: '' });
        syncSwatches();

        const resetBtn = doc.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'fs-pin-ed-reset';
        resetBtn.textContent = '恢复自动';

        const unfavBtn = doc.createElement('button');
        unfavBtn.type = 'button';
        unfavBtn.className = 'fs-pin-ed-unfav';
        unfavBtn.textContent = '取消收藏';

        colorsRow.appendChild(swatches);
        pop.appendChild(colorsRow);

        const actionsRow = doc.createElement('div');
        actionsRow.className = 'fs-pin-ed-actions';
        actionsRow.appendChild(resetBtn);
        actionsRow.appendChild(unfavBtn);
        pop.appendChild(actionsRow);

        function commitSave() {
          const alias = input.value.trim().slice(0, 16);
          const next = Object.assign({}, metaMap);
          if (alias || selectedColor) {
            next[entry.chatId] = {};
            if (alias) next[entry.chatId].alias = alias;
            if (selectedColor) next[entry.chatId].color = selectedColor;
          } else {
            delete next[entry.chatId];
          }
          writeMetaMap(next);
          closeEdit();
          lastRenderSig = '';
          update();
        }

        saveBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          commitSave();
        });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commitSave();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeEdit();
          }
        });
        resetBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          const next = Object.assign({}, metaMap);
          delete next[entry.chatId];
          writeMetaMap(next);
          closeEdit();
          lastRenderSig = '';
          update();
        });
        unfavBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          closeEdit();
          removeFavorite(entry.chatId);
          onToast('已取消胶囊收藏');
        });

        doc.body.appendChild(pop);
        editEl = pop;

        const aRect = anchorEl.getBoundingClientRect();
        const pRect = pop.getBoundingClientRect();
        const pos = clampPosition(aRect.left, aRect.bottom + 6, pRect.width || 244, pRect.height || 136);
        pop.style.left = `${pos.left}px`;
        pop.style.top = `${pos.top}px`;
        try {
          input.focus();
          input.select();
        } catch (e) { /* ignore */ }
      }

      function clearMenuInjectTimers() {
        for (let i = 0; i < menuInjectTimers.length; i += 1) {
          const entry = menuInjectTimers[i];
          if (entry.raf && typeof win.cancelAnimationFrame === 'function') {
            win.cancelAnimationFrame(entry.id);
          } else {
            win.clearTimeout(entry.id);
          }
        }
        menuInjectTimers = [];
      }

      function dismissContextMenu(root) {
        const mask = root && root.querySelector ? root.querySelector('.mask') : null;
        if (mask && typeof mask.click === 'function') {
          mask.click();
          return;
        }
        if (root && root.style) {
          root.style.display = 'none';
        }
      }

      function tryInjectContextMenuItem() {
        if (!pendingCtxTarget) return;
        if (Date.now() - pendingCtxTarget.ts > 600) {
          pendingCtxTarget = null;
          return;
        }
        const s = getSettings();
        if (!s.pinnedCollapseEnabled) {
          pendingCtxTarget = null;
          return;
        }

        const root = doc.querySelector('.f-g-right-click-container');
        if (!root) return;
        if (win.getComputedStyle && win.getComputedStyle(root).display === 'none') return;
        const container = root.querySelector('.container');
        if (!container) return;

        const prevGroups = container.querySelectorAll('.fs-fav-menu-group');
        for (let i = 0; i < prevGroups.length; i += 1) {
          prevGroups[i].remove();
        }

        const target = pendingCtxTarget;
        const favNow = isFavorited(target.chatId);

        const ul = doc.createElement('ul');
        ul.className = 'group fs-fav-menu-group';
        const li = doc.createElement('li');
        li.className = 'no-submenu fs-fav-menu-item';
        li.style.webkitAppRegion = 'no-drag';
        li.textContent = favNow ? '取消胶囊收藏' : '收藏到顶部胶囊';

        li.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          pendingCtxTarget = null;
          clearMenuInjectTimers();
          const added = toggleFavorite(target.chatId, target.rawName);
          onToast(added ? '已收藏到顶部胶囊' : '已取消胶囊收藏');
          dismissContextMenu(root);
        });

        ul.appendChild(li);
        container.appendChild(ul);

        const vh = win.innerHeight || 720;
        const rect = container.getBoundingClientRect();
        if (rect.bottom > vh - 8) {
          const curTop = parseFloat(container.style.top || String(rect.top)) || rect.top;
          const nextTop = Math.max(8, Math.round(curTop - (rect.bottom - (vh - 8))));
          container.style.top = `${nextTop}px`;
        }
      }

      function scheduleContextMenuInject() {
        clearMenuInjectTimers();
        if (typeof win.requestAnimationFrame === 'function') {
          const rafId = win.requestAnimationFrame(tryInjectContextMenuItem);
          menuInjectTimers.push({ id: rafId, raf: true });
        }
        menuInjectTimers.push({ id: win.setTimeout(tryInjectContextMenuItem, 30), raf: false });
        menuInjectTimers.push({ id: win.setTimeout(tryInjectContextMenuItem, 100), raf: false });
      }

      function onSessionContextMenu(e) {
        const t = e && e.target;
        if (!t || typeof t.closest !== 'function') return;
        if (t.closest('.fs-qixin-pinned-dock, .fs-pin-edit-pop')) return;
        const li = t.closest('.j-session-list .user-list > li[data-chatid], .j-search-list li[data-chatid]');
        if (!li) return;
        const chatId = String(li.getAttribute('data-chatid') || '').trim();
        if (!chatId) return;
        const nameEl = li.querySelector('.name .j-name') || li.querySelector('.name');
        const rawName = nameEl ? String(nameEl.textContent || '').trim() : '';
        pendingCtxTarget = { chatId, rawName, ts: Date.now() };
        scheduleContextMenuInject();
      }

      function onDocPointerDown(e) {
        const t = e.target;
        if (editEl && !editEl.contains(t)) {
          closeEdit();
        }
      }

      function onDocKeyDown(e) {
        if (e.key === 'Escape') {
          if (dragState) {
            e.preventDefault();
            e.stopPropagation();
            cancelDrag();
            return;
          }
          closeFloatingPopovers();
        }
      }

      function bindDocListeners() {
        if (docListenersBound) return;
        doc.addEventListener('mousedown', onDocPointerDown, true);
        doc.addEventListener('keydown', onDocKeyDown, true);
        doc.addEventListener('contextmenu', onSessionContextMenu, true);
        docListenersBound = true;
      }

      function unbindDocListeners() {
        clearMenuInjectTimers();
        pendingCtxTarget = null;
        if (!docListenersBound) return;
        doc.removeEventListener('mousedown', onDocPointerDown, true);
        doc.removeEventListener('keydown', onDocKeyDown, true);
        doc.removeEventListener('contextmenu', onSessionContextMenu, true);
        docListenersBound = false;
      }

      function syncDockHeightVar(wrapper, dock) {
        if (!wrapper || !dock) return;
        const h = Math.max(0, Math.round(dock.offsetHeight || dock.getBoundingClientRect().height || 0));
        wrapper.style.setProperty('--fs-pinned-dock-h', `${h}px`);
      }

      function disconnectDockResizeObserver() {
        if (dockResizeObserver) {
          dockResizeObserver.disconnect();
          dockResizeObserver = null;
        }
        observedDockEl = null;
      }

      function syncScrollIndicators(viewport, scrollEl) {
        if (!viewport || !scrollEl) return;
        const cw = scrollEl.clientWidth || 0;
        const sw = scrollEl.scrollWidth || 0;
        const maxScroll = Math.max(0, sw - cw);
        const isOverflow = maxScroll > 2;
        const sl = Math.max(0, Math.min(maxScroll, scrollEl.scrollLeft || 0));
        const canLeft = isOverflow && sl > 2;
        const canRight = isOverflow && sl < maxScroll - 2;

        const overflowVal = isOverflow ? '1' : '0';
        const canLeftVal = canLeft ? '1' : '0';
        const canRightVal = canRight ? '1' : '0';

        viewport.setAttribute('data-overflow', overflowVal);
        viewport.setAttribute('data-can-left', canLeftVal);
        viewport.setAttribute('data-can-right', canRightVal);
        if (lastDockEl && lastDockEl.isConnected) {
          lastDockEl.setAttribute('data-overflow', overflowVal);
          lastDockEl.setAttribute('data-can-left', canLeftVal);
          lastDockEl.setAttribute('data-can-right', canRightVal);
        }
        if (lastLeftNavEl) lastLeftNavEl.disabled = !canLeft;
        if (lastRightNavEl) lastRightNavEl.disabled = !canRight;
      }

      function ensureDockResizeObserver(wrapper, dock) {
        if (typeof ResizeObserver !== 'function') return;
        if (observedDockEl === dock && dockResizeObserver) return;
        disconnectDockResizeObserver();
        observedDockEl = dock;
        dockResizeObserver = new ResizeObserver(function () {
          if (!dock.isConnected) return;
          const dockW = Math.round(dock.clientWidth || dock.getBoundingClientRect().width || 0);
          if (
            lastScrollEl &&
            lastRowsWrap &&
            lastChipNodes.length > 0 &&
            dockW > 0 &&
            Math.abs(dockW - lastDockWidth) >= 2
          ) {
            lastDockWidth = dockW;
            if (lastViewportEl) {
              lastViewportEl.setAttribute('data-overflow', '0');
            }
            layoutPinnedRows(lastScrollEl, lastRowsWrap, lastChipNodes, lastMaxRows);
            const maxS = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
            lastScrollEl.scrollLeft = Math.min(savedScrollLeft, maxS);
            if (lastViewportEl) {
              syncScrollIndicators(lastViewportEl, lastScrollEl);
              syncScrollIndicators(lastViewportEl, lastScrollEl);
            }
          } else if (lastViewportEl && lastScrollEl) {
            syncScrollIndicators(lastViewportEl, lastScrollEl);
          }
          syncDockHeightVar(wrapper, dock);
        });
        dockResizeObserver.observe(dock);
      }

      function resetScrollRefs() {
        lastViewportEl = null;
        lastScrollEl = null;
        lastLeftNavEl = null;
        lastRightNavEl = null;
        lastRowsWrap = null;
        lastChipNodes = [];
        lastDockWidth = 0;
      }

      function removeControlBar() {
        disconnectDockResizeObserver();
        resetScrollRefs();
        lastDockEl = null;
        const docks = doc.querySelectorAll('.fs-qixin-pinned-dock, .fs-qixin-pinned-bar');
        for (let i = 0; i < docks.length; i += 1) {
          docks[i].remove();
        }
        const wrappers = doc.querySelectorAll('.f-qx-session-list-wrapper.fs-qixin-has-pinned-bar');
        for (let i = 0; i < wrappers.length; i += 1) {
          wrappers[i].classList.remove('fs-qixin-has-pinned-bar');
          wrappers[i].style.removeProperty('--fs-pinned-dock-h');
        }
      }

      function unhideAll() {
        const hiddenItems = doc.querySelectorAll('.fs-qixin-pinned-hidden');
        for (let i = 0; i < hiddenItems.length; i += 1) {
          hiddenItems[i].classList.remove('fs-qixin-pinned-hidden');
        }
      }

      function disconnectListObserver() {
        if (pinnedObserver) {
          pinnedObserver.disconnect();
          pinnedObserver = null;
        }
        pinnedListEl = null;
      }

      function layoutPinnedRows(scrollEl, rowsWrap, chipNodes, maxRows) {
        while (rowsWrap.firstChild) rowsWrap.removeChild(rowsWrap.firstChild);
        if (!chipNodes || chipNodes.length === 0) return;

        const safeMaxRows = Math.max(1, clampInt(maxRows, 1, 4, 2));
        const probeRow = doc.createElement('div');
        probeRow.className = 'fs-pin-row';
        chipNodes.forEach(function (node) {
          probeRow.appendChild(node);
        });
        rowsWrap.appendChild(probeRow);

        const widths = chipNodes.map(function (node) {
          return Math.ceil(node.getBoundingClientRect().width || node.offsetWidth || 64);
        });

        const GAP = 5;
        const availW = Math.max(120, Math.round((scrollEl.clientWidth || 296) - 16));
        // Sequential contiguous partition keeps row order monotonic for drag sorting
        const rowIndices = partitionChipWidths(widths, availW, safeMaxRows, GAP);

        while (rowsWrap.firstChild) rowsWrap.removeChild(rowsWrap.firstChild);
        for (let r = 0; r < rowIndices.length; r += 1) {
          const idxs = rowIndices[r];
          if (!idxs || idxs.length === 0) continue;
          const rowEl = doc.createElement('div');
          rowEl.className = 'fs-pin-row';
          for (let i = 0; i < idxs.length; i += 1) {
            rowEl.appendChild(chipNodes[idxs[i]]);
          }
          rowsWrap.appendChild(rowEl);
        }
      }

      function createNavChevron(dir) {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '12');
        svg.setAttribute('height', '12');
        svg.setAttribute('viewBox', '0 0 12 12');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', dir < 0 ? 'M7.5 2.5L4 6L7.5 9.5' : 'M4.5 2.5L8 6L4.5 9.5');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.6');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
        return svg;
      }

      function renderDock(entries, maxRows) {
        const sessionList = doc.querySelector('.j-session-list');
        const wrapper = sessionList && sessionList.parentElement;
        if (!sessionList || !wrapper) return;

        cancelHover();

        let dock = wrapper.querySelector('.fs-qixin-pinned-dock');
        if (!dock) {
          removeControlBar();
          dock = doc.createElement('div');
          dock.className = 'fs-qixin-pinned-dock';
          dock.setAttribute('role', 'region');
          dock.setAttribute('aria-label', '收藏会话');
          wrapper.insertBefore(dock, sessionList);
        }
        lastDockEl = dock;
        dock.setAttribute('data-overflow', '0');
        dock.setAttribute('data-can-left', '0');
        dock.setAttribute('data-can-right', '0');
        wrapper.classList.add('fs-qixin-has-pinned-bar');

        while (dock.firstChild) dock.removeChild(dock.firstChild);

        const viewport = doc.createElement('div');
        viewport.className = 'fs-pin-viewport';
        viewport.setAttribute('data-overflow', '0');
        viewport.setAttribute('data-can-left', '0');
        viewport.setAttribute('data-can-right', '0');

        const scrollWrap = doc.createElement('div');
        scrollWrap.className = 'fs-pin-scroll-wrap';

        const scrollEl = doc.createElement('div');
        scrollEl.className = 'fs-pin-scroll';

        const rowsWrap = doc.createElement('div');
        rowsWrap.className = 'fs-pin-rows';
        const chipNodes = [];

        entries.forEach(function (entry) {
          const chip = doc.createElement('button');
          chip.type = 'button';
          chip.className = 'fs-pin-chip' + (entry.isActive ? ' is-active' : '');
          chip.setAttribute('data-chatid', entry.chatId);
          chip.setAttribute('aria-label', entry.rawName || entry.displayName);
          chip.__fsDisplayName = entry.displayName;
          chip.__fsRawName = entry.rawName || entry.displayName;
          chip.__fsCompactW = null;
          chip.__fsCollapseTimer = null;
          applyChipColorVars(chip, entry.colorDef);

          const dot = doc.createElement('span');
          dot.className = 'fs-pin-dot';
          chip.appendChild(dot);

          const label = doc.createElement('span');
          label.className = 'fs-pin-label';
          label.textContent = entry.displayName;
          chip.appendChild(label);

          const badge = createBadgeNode(entry);
          if (badge) chip.appendChild(badge);

          chip.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (Date.now() < suppressClickUntil) return;
            triggerEntryClick(entry);
          });
          chip.addEventListener('pointerdown', function (e) {
            startChipPointerDrag(e, chip, entry);
          });
          chip.addEventListener('dragstart', function (e) {
            e.preventDefault();
          });
          chip.addEventListener('mouseenter', function (e) {
            scheduleHoverInteractions(chip, entry, e.clientX);
          });
          chip.addEventListener('mouseleave', function () {
            cancelHover();
          });
          chip.addEventListener('mousedown', cancelPreview);
          chip.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            e.stopPropagation();
            openEditPopover(chip, entry);
          });
          chip.addEventListener('dblclick', function (e) {
            e.preventDefault();
            e.stopPropagation();
            openEditPopover(chip, entry);
          });

          chipNodes.push(chip);
        });

        const leftNav = doc.createElement('button');
        leftNav.type = 'button';
        leftNav.className = 'fs-pin-nav is-left';
        leftNav.setAttribute('aria-label', '向左滚动收藏会话');
        leftNav.title = '向左滚动';
        leftNav.appendChild(createNavChevron(-1));
        leftNav.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          cancelHover();
          scrollEl.scrollBy({ left: -180, behavior: 'smooth' });
        });

        const rightNav = doc.createElement('button');
        rightNav.type = 'button';
        rightNav.className = 'fs-pin-nav is-right';
        rightNav.setAttribute('aria-label', '向右滚动收藏会话');
        rightNav.title = '向右滚动';
        rightNav.appendChild(createNavChevron(1));
        rightNav.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          cancelHover();
          scrollEl.scrollBy({ left: 180, behavior: 'smooth' });
        });

        scrollEl.addEventListener('scroll', function () {
          savedScrollLeft = scrollEl.scrollLeft || 0;
          cancelPreview();
          syncScrollIndicators(viewport, scrollEl);
          if (dragState && dragState.active) {
            applyDropIndicator(computeDropTarget(dragState.lastClientX, dragState.lastClientY));
          }
        });
        scrollEl.addEventListener(
          'wheel',
          function (e) {
            if (scrollEl.scrollWidth <= scrollEl.clientWidth + 2) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.preventDefault();
              cancelHover();
              scrollEl.scrollLeft += e.deltaY;
              savedScrollLeft = scrollEl.scrollLeft;
              syncScrollIndicators(viewport, scrollEl);
            }
          },
          { passive: false }
        );

        scrollEl.appendChild(rowsWrap);
        scrollWrap.appendChild(scrollEl);
        viewport.appendChild(leftNav);
        viewport.appendChild(scrollWrap);
        viewport.appendChild(rightNav);
        dock.appendChild(viewport);

        lastViewportEl = viewport;
        lastScrollEl = scrollEl;
        lastLeftNavEl = leftNav;
        lastRightNavEl = rightNav;
        lastRowsWrap = rowsWrap;
        lastChipNodes = chipNodes;
        lastMaxRows = maxRows;
        lastDockWidth = Math.round(dock.clientWidth || dock.getBoundingClientRect().width || 0);

        layoutPinnedRows(scrollEl, rowsWrap, chipNodes, maxRows);
        const maxScroll = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
        scrollEl.scrollLeft = Math.min(savedScrollLeft, maxScroll);
        syncScrollIndicators(viewport, scrollEl);
        // 二次同步：若 data-overflow 从 0 变为 1 切换了两侧箭头与内边距，确保状态一致
        syncScrollIndicators(viewport, scrollEl);

        syncDockHeightVar(wrapper, dock);
        ensureDockResizeObserver(wrapper, dock);
      }

      function update() {
        const s = getSettings();
        const anyOn = anyFeatureEnabled(s);
        syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
        if (anyOn) {
          injectStyle(doc, STYLE_ID, buildPinnedStyles());
        } else {
          removeStyle(doc, STYLE_ID);
        }
        syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

        if (!s.pinnedCollapseEnabled) {
          deferredUpdate = false;
          closeFloatingPopovers();
          unbindDocListeners();
          unhideAll();
          removeControlBar();
          disconnectListObserver();
          lastRenderSig = '';
          return anyOn;
        }

        if (dragState && dragState.active) {
          deferredUpdate = true;
          return true;
        }

        // 始终清理旧版残留隐藏类，确保原生会话列表完整展示
        unhideAll();
        bindDocListeners();

        const list = doc.querySelector('.j-session-list .user-list');
        if (!list) {
          pinnedListEl = null;
          return false;
        }

        const favs = getScopedFavs();
        if (favs.length === 0) {
          closeFloatingPopovers();
          removeControlBar();
          lastRenderSig = '';
          return true;
        }

        const domMap = Object.create(null);
        const children = Array.from(list.children || []);
        for (let i = 0; i < children.length; i += 1) {
          const li = children[i];
          if (!li || !li.getAttribute) continue;
          const cid = String(li.getAttribute('data-chatid') || '').trim();
          if (cid) domMap[cid] = li;
        }

        const activeChatId = getCurrentOpenChatId();
        let namesChanged = false;
        const updatedFavs = favs.map(function (fav) {
          return Object.assign({}, fav);
        });

        const rawEntries = updatedFavs.map(function (fav, idx) {
          const li = domMap[fav.chatId];
          if (li) {
            const entry = extractPinnedEntry(li, idx);
            if (entry.rawName && entry.rawName !== fav.rawName) {
              fav.rawName = entry.rawName;
              namesChanged = true;
            }
            entry.rawName = entry.rawName || fav.rawName || fav.chatId;
            entry.isOffDom = false;
            return entry;
          }
          return {
            el: null,
            origIndex: idx,
            chatId: fav.chatId,
            rawName: fav.rawName || fav.chatId,
            lastMsg: '',
            time: '',
            isActive: Boolean(activeChatId && activeChatId === fav.chatId),
            unreadCount: 0,
            unreadText: '',
            hasMutedUnread: false,
            hasAtMe: false,
            isOffDom: true,
          };
        });

        if (namesChanged) {
          writeScopedFavs(updatedFavs);
        }

        const maxRows = clampInt(s.pinnedMaxRows, 1, 4, 2);
        const displayInfos = computeDisplayNames(rawEntries, metaMap);
        const enriched = rawEntries.map(function (entry, idx) {
          const meta = metaMap[entry.chatId] || {};
          return Object.assign({}, entry, {
            displayName: displayInfos[idx].displayName,
            isCustom: displayInfos[idx].isCustom,
            colorDef: resolveColor(meta.color, entry.chatId),
          });
        });
        // Preserve user's manual favorite capsule order (unread badges show in place)
        const sorted = enriched;

        const sig =
          `${maxRows}|` +
          sorted
            .map(function (e) {
              return `${e.chatId}\t${e.rawName}\t${e.displayName}\t${e.colorDef.id}\t${e.lastMsg}\t${e.time}\t${e.isActive ? 1 : 0}\t${e.unreadText}\t${e.hasMutedUnread ? 1 : 0}\t${e.hasAtMe ? 1 : 0}\t${e.isOffDom ? 1 : 0}`;
            })
            .join('\n');

        const sessionList = doc.querySelector('.j-session-list');
        const wrapper = sessionList && sessionList.parentElement;
        const dockExists = Boolean(wrapper && wrapper.querySelector('.fs-qixin-pinned-dock'));

        if (sig !== lastRenderSig || !dockExists) {
          lastRenderSig = sig;
          renderDock(sorted, maxRows);
        } else if (wrapper && lastDockEl) {
          syncDockHeightVar(wrapper, lastDockEl);
        }

        return true;
      }

      function scheduleUpdate() {
        if (updateTimer) win.clearTimeout(updateTimer);
        updateTimer = win.setTimeout(function () {
          updateTimer = null;
          update();
        }, 120);
      }

      function handleListMutations(records) {
        let meaningful = false;
        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          if (rec.type === 'childList' || rec.type === 'characterData') {
            meaningful = true;
            break;
          }
          if (rec.type === 'attributes') {
            // Skip class flips caused purely by our own hide toggle
            if (rec.attributeName === 'data-notice-status') {
              meaningful = true;
              break;
            }
            if (rec.attributeName === 'class') {
              const t = rec.target;
              if (t && t.tagName === 'LI') {
                meaningful = true;
                break;
              }
            }
          }
        }
        if (meaningful) scheduleUpdate();
      }

      function syncDom() {
        const s = getSettings();
        const anyOn = anyFeatureEnabled(s);
        syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
        if (anyOn) {
          injectStyle(doc, STYLE_ID, buildPinnedStyles());
        } else {
          removeStyle(doc, STYLE_ID);
        }
        syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

        if (!s.pinnedCollapseEnabled) {
          deferredUpdate = false;
          closeFloatingPopovers();
          unbindDocListeners();
          unhideAll();
          removeControlBar();
          disconnectListObserver();
          lastRenderSig = '';
          return anyOn;
        }

        if (dragState && dragState.active) {
          deferredUpdate = true;
          return true;
        }

        const list = doc.querySelector('.j-session-list .user-list');
        if (!list) {
          if (pinnedListEl) disconnectListObserver();
          return false;
        }

        if (list !== pinnedListEl || !pinnedObserver) {
          disconnectListObserver();
          pinnedListEl = list;
          if (typeof MutationObserver === 'function') {
            pinnedObserver = new MutationObserver(handleListMutations);
            pinnedObserver.observe(list, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['class', 'data-notice-status'],
              characterData: true,
            });
          }
        }

        return update();
      }

      // Cross-tab sync for favorites and custom aliases/colors
      try {
        if (typeof GM_addValueChangeListener === 'function') {
          GM_addValueChangeListener(FAV_STORAGE_KEY, function (_name, _oldVal, newVal) {
            allFavs = normalizeAllFavs(newVal);
            lastRenderSig = '';
            update();
          });
          GM_addValueChangeListener(PINNED_META_KEY, function (_name, _oldVal, newVal) {
            metaMap = normalizeMetaMap(newVal);
            lastRenderSig = '';
            update();
          });
        }
      } catch (e) { /* ignore */ }

      function applySettings() {
        const s = getSettings();
        const anyOn = anyFeatureEnabled(s);
        syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
        if (anyOn) {
          injectStyle(doc, STYLE_ID, buildPinnedStyles());
        } else {
          removeStyle(doc, STYLE_ID);
        }
        syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

        if (!s.pinnedCollapseEnabled) {
          deferredUpdate = false;
          closeFloatingPopovers();
          unbindDocListeners();
          unhideAll();
          removeControlBar();
          disconnectListObserver();
          lastRenderSig = '';
          return;
        }
        lastRenderSig = '';
        syncDom();
      }

      function destroy() {
        deferredUpdate = false;
        if (updateTimer) {
          win.clearTimeout(updateTimer);
          updateTimer = null;
        }
        syncFilterBtnHide(false);
        removeScrollTopControl();
        closeFloatingPopovers();
        unbindDocListeners();
        unhideAll();
        removeControlBar();
        disconnectListObserver();
        removeStyle(doc, STYLE_ID);
        lastRenderSig = '';
      }

      return {
        FAV_STORAGE_KEY,
        PINNED_META_KEY,
        syncDom,
        applySettings,
        syncTheme() {
          // CSS 变量自动跟随 data-he-mode / data-fdt-theme 切换
        },
        destroy,
      };
    }

    module.exports = {
      FAV_STORAGE_KEY,
      PINNED_META_KEY,
      PINNED_COLORS,
      pickAutoColor,
      stripGroupBoilerplate,
      computeDisplayNames,
      sortPinnedEntries,
      reorderFavList,
      reorderFavByChatId,
      partitionChipWidths,
      createPinnedModule,
    };
  },

  'qx-input-height': function (module, exports, require) {
    /**
     * 纷享开发者助手 - 企信输入框高度记忆模块
     * - 默认提高聊天框高度（180px，原生仅 120px / 编辑区 44px）
     * - 拖动原生 .f-qx-resizer-handle 后自动记忆并跨标签页同步
     * - 仅在可见 .f-qx-window / .f-qx-send-wrapper 下生效，避免隐藏时写入 0px
     */
    'use strict';

    const MIN_HEIGHT = 120;
    const MAX_HEIGHT = 600;
    const DEFAULT_HEIGHT = 180;
    const MARK_ATTR = 'data-fs-dev-input-h';

    function clampHeightForWindow(desired, winHeight) {
      const num = Number(desired);
      let target = Number.isFinite(num) ? Math.round(num) : DEFAULT_HEIGHT;
      target = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, target));
      const wh = Number(winHeight);
      if (Number.isFinite(wh) && wh > 0) {
        const cap = Math.max(MIN_HEIGHT, Math.floor(wh * 0.6));
        if (target > cap) target = cap;
      }
      return target;
    }

    function findVisibleQxWindow(doc) {
      if (!doc || typeof doc.querySelectorAll !== 'function') return null;
      const wins = doc.querySelectorAll('.f-qx-window');
      for (let i = 0; i < wins.length; i += 1) {
        const w = wins[i];
        if (!w || w.offsetHeight <= 0) continue;
        const sendBox = w.querySelector('.f-qx-send-wrapper');
        if (sendBox && sendBox.offsetHeight > 0) {
          return { qxWin: w, sendBox };
        }
      }
      return null;
    }

    function syncSiblings(qxWin, sendBox) {
      if (!qxWin || !sendBox || sendBox.offsetHeight <= 0 || qxWin.offsetHeight <= 0) {
        return;
      }
      const sendOuter = sendBox.offsetHeight;
      const bridge = qxWin.querySelector('.f-qx-message-bridge-area');
      const topWrap = qxWin.querySelector('.f-qx-chat-sendbox-top-wrapper');
      const msgPanel = qxWin.querySelector('.f-message-panel-wrapper');
      const bridgeH = bridge ? bridge.offsetHeight : 0;
      const topWrapH = topWrap ? topWrap.offsetHeight : 0;

      if (bridge) {
        const next = `${sendOuter}px`;
        if (bridge.style.bottom !== next) bridge.style.bottom = next;
      }
      if (topWrap) {
        const next = `${sendOuter + bridgeH}px`;
        if (topWrap.style.bottom !== next) topWrap.style.bottom = next;
      }
      if (msgPanel) {
        const next = `${sendOuter + bridgeH + topWrapH}px`;
        if (msgPanel.style.bottom !== next) msgPanel.style.bottom = next;
      }
    }

    function createInputHeightModule(opts) {
      const win = opts.win;
      const doc = opts.doc;
      const store = opts.store;
      const getSettings = opts.getSettings;

      let isUserDragging = false;
      let dragSendBox = null;
      let dragEndTimer = 0;
      let resizeTimer = 0;

      function applyHeight() {
        if (isUserDragging) return;
        const found = findVisibleQxWindow(doc);
        if (!found) return;
        const { qxWin, sendBox } = found;
        const s = getSettings();

        if (!s.qxInputHeightEnabled) {
          if (sendBox.hasAttribute(MARK_ATTR)) {
            sendBox.style.height = '';
            sendBox.removeAttribute(MARK_ATTR);
            syncSiblings(qxWin, sendBox);
          }
          return;
        }

        const targetH = clampHeightForWindow(s.qxInputHeight, qxWin.offsetHeight);
        const prevOuter = sendBox.offsetHeight;
        const currentInline = Math.round(parseFloat(sendBox.style.height) || 0);
        const scroller = qxWin.querySelector('.msg-list-panel-inner');
        const wasAtBottom = scroller
          ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 40
          : false;

        if (currentInline !== targetH) {
          sendBox.style.height = `${targetH}px`;
          sendBox.setAttribute(MARK_ATTR, String(targetH));
          syncSiblings(qxWin, sendBox);
          if (wasAtBottom && scroller && sendBox.offsetHeight > prevOuter) {
            scroller.scrollTop = scroller.scrollHeight;
          }
          return;
        }

        // 即使高度已匹配，也做一次容错同步以兼容带快捷栏/引用条的会话切换
        sendBox.setAttribute(MARK_ATTR, String(targetH));
        syncSiblings(qxWin, sendBox);
      }

      function onDragStart(e) {
        if (!e || !e.target || typeof e.target.closest !== 'function') return;
        const handle = e.target.closest('.f-qx-resizer-handle');
        if (!handle) return;
        const s = getSettings();
        if (!s.qxInputHeightEnabled) return;
        const sendBox = handle.closest('.f-qx-send-wrapper');
        if (!sendBox) return;
        if (dragEndTimer) {
          win.clearTimeout(dragEndTimer);
          dragEndTimer = 0;
        }
        isUserDragging = true;
        dragSendBox = sendBox;
      }

      function onDragEnd() {
        if (!isUserDragging) return;
        const box = dragSendBox;
        isUserDragging = false;
        dragSendBox = null;
        if (dragEndTimer) win.clearTimeout(dragEndTimer);
        dragEndTimer = win.setTimeout(function () {
          dragEndTimer = 0;
          if (!box || !box.isConnected) return;
          if (!getSettings().qxInputHeightEnabled) return;
          const inlineH = parseFloat(box.style.height);
          const computedH = Number.isFinite(inlineH)
            ? inlineH
            : parseFloat(win.getComputedStyle(box).height);
          const finalH = Math.round(computedH || 0);
          if (!Number.isFinite(finalH) || finalH < MIN_HEIGHT) return;
          const clamped = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, finalH));
          box.setAttribute(MARK_ATTR, String(clamped));
          store.update({ qxInputHeight: clamped });
        }, 30);
      }

      function onResize() {
        if (resizeTimer) win.clearTimeout(resizeTimer);
        resizeTimer = win.setTimeout(function () {
          resizeTimer = 0;
          applyHeight();
        }, 120);
      }

      doc.addEventListener('mousedown', onDragStart, true);
      doc.addEventListener('pointerdown', onDragStart, true);
      win.addEventListener('mouseup', onDragEnd, true);
      win.addEventListener('pointerup', onDragEnd, true);
      win.addEventListener('pointercancel', onDragEnd, true);
      win.addEventListener('resize', onResize);

      function destroy() {
        if (dragEndTimer) {
          win.clearTimeout(dragEndTimer);
          dragEndTimer = 0;
        }
        if (resizeTimer) {
          win.clearTimeout(resizeTimer);
          resizeTimer = 0;
        }
        doc.removeEventListener('mousedown', onDragStart, true);
        doc.removeEventListener('pointerdown', onDragStart, true);
        win.removeEventListener('mouseup', onDragEnd, true);
        win.removeEventListener('pointerup', onDragEnd, true);
        win.removeEventListener('pointercancel', onDragEnd, true);
        win.removeEventListener('resize', onResize);
      }

      return {
        syncDom: applyHeight,
        applySettings: applyHeight,
        destroy,
      };
    }

    module.exports = {
      createInputHeightModule,
      MIN_HEIGHT,
      MAX_HEIGHT,
      DEFAULT_HEIGHT,
      clampHeightForWindow,
    };
  },

  'crm-list-id': function (module, exports, require) {
    /**
     * 纷享开发者助手 - CRM 列表数据 ID 显示与复制模块
     * - 支持主数据 ID (data-id-kind="primary") 与关联字段 ID (data-id-kind="lookup") 独立开关
     * - 支持实时修改末尾显示位数 (4-24)
     * - 仅在 CRM 列表单元格存在时扫描，企信视图下零开销
     * - 使用 --he-* 主题令牌，适配深浅色模式
     */
    'use strict';

    const { injectStyle, removeStyle } = require('./settings');

    const STYLE_ID = 'fs-dev-crm-id-style';
    const PRIMARY_MARK = 'data-fs-dev-primary-id';
    const LOOKUP_MARK = 'data-fs-dev-lookup-id';
    const FLEX_CELL_CLASS = 'luo-id-cell-flex';
    const TEXT_WRAP_CLASS = 'luo-id-text-wrap';
    const ANY_CELL_SELECTOR = '.td-name .tb-cell[data-id], .j-show-lookup[data-id]';

    function buildCrmIdStyles() {
      return `
        .${FLEX_CELL_CLASS} {
          display: flex !important;
          align-items: center !important;
          min-width: 0 !important;
        }
        .${FLEX_CELL_CLASS} > a:not(.luo-id-link):not(.j-icon-newtab),
        .${FLEX_CELL_CLASS} > .${TEXT_WRAP_CLASS},
        .${FLEX_CELL_CLASS} > .j-show-lookup,
        .${FLEX_CELL_CLASS} > div,
        .${FLEX_CELL_CLASS} > span:not(.luo-id-link):not([class*="icon"]):not([class*="avatar"]):not([class*="tag"]):not([class*="dot"]) {
          min-width: 0 !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
          flex: 0 1 auto !important;
        }
        .${FLEX_CELL_CLASS} > .luo-id-link,
        .${FLEX_CELL_CLASS} > .j-icon-newtab {
          flex: 0 0 auto !important;
        }
        .luo-id-link {
          display: inline-flex !important;
          align-items: center !important;
          flex: 0 0 auto !important;
          height: 17px;
          line-height: 15px;
          padding: 0 5px;
          margin-left: 4px !important;
          border: 1px solid var(--he-border, rgba(54, 45, 32, 0.2));
          border-radius: var(--he-radius-sm, 4px);
          background: var(--he-surface-bg, #faf9f5);
          color: var(--he-ink, #235966) !important;
          font-size: 10.5px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          text-decoration: none !important;
          vertical-align: middle;
          white-space: nowrap !important;
          cursor: pointer;
          box-sizing: border-box;
          transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
        }
        .luo-id-link:hover {
          border-color: var(--he-primary, #2e6f7d);
          background: var(--he-panel-bg, #ffffff);
          color: var(--he-primary, #2e6f7d) !important;
        }
        html[data-he-mode="dark"] .luo-id-link,
        html[data-fdt-theme="dark"] .luo-id-link {
          border-color: var(--he-border, rgba(255, 255, 255, 0.2));
          background: var(--he-surface-bg, rgba(255, 255, 255, 0.08));
          color: var(--he-primary, #7ec8d6) !important;
        }
        html[data-he-mode="dark"] .luo-id-link:hover,
        html[data-fdt-theme="dark"] .luo-id-link:hover {
          border-color: var(--he-ink, #98d8e4);
          background: var(--he-panel-bg, rgba(255, 255, 255, 0.14));
          color: var(--he-ink, #98d8e4) !important;
        }
        .luo-id-link.id-copy-ok {
          background-color: #2f8f62 !important;
          color: #ffffff !important;
          border-color: #2f8f62 !important;
        }
      `;
    }

    function copyText(win, text) {
      if (typeof GM_setClipboard === 'function') {
        try {
          GM_setClipboard(text);
          return;
        } catch (e) { /* fallback */ }
      }
      if (win && win.navigator && win.navigator.clipboard && typeof win.navigator.clipboard.writeText === 'function') {
        win.navigator.clipboard.writeText(text).catch(function () {});
      }
    }

    function createCrmListIdModule(opts) {
      const win = opts.win;
      const doc = opts.doc;
      const getSettings = opts.getSettings;

      function getDigits() {
        const s = getSettings();
        const n = Math.round(Number(s.crmIdDigits));
        if (!Number.isFinite(n)) return 6;
        return Math.max(4, Math.min(24, n));
      }

      function createPill(dataId, kind, labelPrefix) {
        const digits = getDigits();
        const pill = doc.createElement('a');
        pill.className = 'luo-id-link';
        pill.href = 'javascript:void(0);';
        pill.setAttribute('data-id-kind', kind);
        pill.setAttribute('data-full-id', dataId);
        pill.title = `${labelPrefix}: ${dataId} (点击复制)`;
        pill.textContent = dataId.slice(-digits);

        pill.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          copyText(win, dataId);
          pill.textContent = 'OK!';
          pill.classList.add('id-copy-ok');
          win.setTimeout(function () {
            if (!pill.isConnected) return;
            pill.textContent = dataId.slice(-getDigits());
            pill.classList.remove('id-copy-ok');
          }, 800);
        });

        return pill;
      }

      function wrapLooseTextNodes(container) {
        if (!container || !container.childNodes) return;
        const nodes = Array.from(container.childNodes);
        for (let i = 0; i < nodes.length; i += 1) {
          const node = nodes[i];
          if (!node || node.nodeType !== 3) continue;
          if (!String(node.nodeValue || '').trim()) continue;
          const wrap = doc.createElement('span');
          wrap.className = TEXT_WRAP_CLASS;
          container.insertBefore(wrap, node);
          wrap.appendChild(node);
        }
      }

      function ensureCellFlex(container) {
        if (!container) return;
        wrapLooseTextNodes(container);
        if (container.classList && typeof container.classList.add === 'function') {
          container.classList.add(FLEX_CELL_CLASS);
        }
      }

      function cleanupCellFlex(container) {
        if (!container) return;
        if (container.querySelector && container.querySelector('.luo-id-link')) return;
        if (container.classList && typeof container.classList.remove === 'function') {
          container.classList.remove(FLEX_CELL_CLASS);
        }
        if (container.querySelectorAll) {
          const wraps = container.querySelectorAll('.' + TEXT_WRAP_CLASS);
          for (let i = 0; i < wraps.length; i += 1) {
            const w = wraps[i];
            if (!w.parentNode) continue;
            while (w.firstChild) {
              w.parentNode.insertBefore(w.firstChild, w);
            }
            w.parentNode.removeChild(w);
          }
          if (typeof container.normalize === 'function') container.normalize();
        }
      }

      function insertPill(container, pill) {
        ensureCellFlex(container);
        const newTabIcon = container.querySelector('.j-icon-newtab');
        if (newTabIcon) {
          container.insertBefore(pill, newTabIcon);
        } else {
          container.appendChild(pill);
        }
      }

      function removeKind(kind, markAttr, legacyAttr) {
        const affectedParents = new Set();
        const pills = doc.querySelectorAll(`.luo-id-link[data-id-kind="${kind}"]`);
        for (let i = 0; i < pills.length; i += 1) {
          const p = pills[i];
          if (p.parentElement) affectedParents.add(p.parentElement);
          p.remove();
        }
        affectedParents.forEach(cleanupCellFlex);
        const marked = doc.querySelectorAll(`[${markAttr}]`);
        for (let i = 0; i < marked.length; i += 1) {
          const el = marked[i];
          el.removeAttribute(markAttr);
          cleanupCellFlex(el);
        }
        if (legacyAttr) {
          const legacy = doc.querySelectorAll(`[${legacyAttr}]`);
          for (let i = 0; i < legacy.length; i += 1) {
            legacy[i].removeAttribute(legacyAttr);
          }
        }
        if (!doc.querySelector('.luo-id-link')) {
          const leftoverFlex = doc.querySelectorAll('.' + FLEX_CELL_CLASS);
          for (let i = 0; i < leftoverFlex.length; i += 1) {
            cleanupCellFlex(leftoverFlex[i]);
          }
        }
      }

      function refreshAllPillDigits() {
        const digits = getDigits();
        const pills = doc.querySelectorAll('.luo-id-link[data-full-id]');
        for (let i = 0; i < pills.length; i += 1) {
          const pill = pills[i];
          if (pill.classList.contains('id-copy-ok')) continue;
          const fullId = pill.getAttribute('data-full-id') || '';
          if (fullId) {
            pill.textContent = fullId.slice(-digits);
          }
        }
      }

      function syncDom() {
        const s = getSettings();
        const wantPrimary = Boolean(s.crmPrimaryIdEnabled);
        const wantLookup = Boolean(s.crmLookupIdEnabled);

        if (!wantPrimary && !wantLookup) {
          removeKind('primary', PRIMARY_MARK, 'data-id-luo-v3');
          removeKind('lookup', LOOKUP_MARK, 'data-lookup-id-processed');
          removeStyle(doc, STYLE_ID);
          return;
        }

        // 企信视图下快速短路，零扫描开销
        if (!doc.querySelector(ANY_CELL_SELECTOR)) {
          return;
        }

        injectStyle(doc, STYLE_ID, buildCrmIdStyles());

        if (wantPrimary) {
          const nameDivs = doc.querySelectorAll(`.td-name .tb-cell[data-id]:not([${PRIMARY_MARK}])`);
          for (let i = 0; i < nameDivs.length; i += 1) {
            const div = nameDivs[i];
            const dataId = div.getAttribute('data-id');
            if (!dataId) continue;
            if (!div.querySelector('.luo-id-link[data-id-kind="primary"]')) {
              insertPill(div, createPill(dataId, 'primary', '完整 ID'));
            } else {
              ensureCellFlex(div);
            }
            div.setAttribute(PRIMARY_MARK, '1');
          }
        } else {
          removeKind('primary', PRIMARY_MARK, 'data-id-luo-v3');
        }

        if (wantLookup) {
          const lookupLinks = doc.querySelectorAll(`.j-show-lookup[data-id]:not([${LOOKUP_MARK}])`);
          for (let i = 0; i < lookupLinks.length; i += 1) {
            const lookupLink = lookupLinks[i];
            const lookupId = lookupLink.getAttribute('data-id');
            if (!lookupId) continue;
            const parentDiv = lookupLink.closest('.tb-cell');
            if (!parentDiv) continue;
            if (!parentDiv.querySelector(`.luo-id-link[data-id-kind="lookup"][data-full-id="${lookupId}"]`)) {
              insertPill(parentDiv, createPill(lookupId, 'lookup', '关联数据完整 ID'));
            } else {
              ensureCellFlex(parentDiv);
            }
            lookupLink.setAttribute(LOOKUP_MARK, '1');
          }
        } else {
          removeKind('lookup', LOOKUP_MARK, 'data-lookup-id-processed');
        }
      }

      function applySettings(prev) {
        const s = getSettings();
        if (!s.crmPrimaryIdEnabled) {
          removeKind('primary', PRIMARY_MARK, 'data-id-luo-v3');
        }
        if (!s.crmLookupIdEnabled) {
          removeKind('lookup', LOOKUP_MARK, 'data-lookup-id-processed');
        }
        if (!s.crmPrimaryIdEnabled && !s.crmLookupIdEnabled) {
          removeStyle(doc, STYLE_ID);
          return;
        }
        if (prev && prev.crmIdDigits !== s.crmIdDigits) {
          refreshAllPillDigits();
        }
        syncDom();
      }

      function destroy() {
        removeKind('primary', PRIMARY_MARK, 'data-id-luo-v3');
        removeKind('lookup', LOOKUP_MARK, 'data-lookup-id-processed');
        removeStyle(doc, STYLE_ID);
      }

      return {
        syncDom,
        applySettings,
        refreshAllPillDigits,
        destroy,
      };
    }

    module.exports = {
      createCrmListIdModule,
    };
  },

  'entry': function (module, exports, require) {
    /**
     * 纷享开发者助手 - 入口模块
     * - 单一共享防抖 MutationObserver (document.body) + hashchange/popstate/visibilitychange（零 setInterval）
     * - 独立主题属性观察器 (document.documentElement: data-he-mode, data-he-palette, data-he-texture, data-fdt-theme)
     * - 全局快捷键 Alt+Shift+D (设置面板) / Alt+Shift+I (切换 CRM 数据 ID 显隐)
     * - ScriptCat 菜单命令注册与多标签页实时同步
     */
    'use strict';

    const {
      createSettingsStore,
      createToastManager,
      createSettingsPanel,
    } = require('./settings');
    const richParser = require('./qx-rich-parser');
    const richUiLib = require('./qx-rich-ui');
    const { createSendCoordinator, createAtBotModule } = require('./qx-at-bot');
    const { createPinnedModule } = require('./qx-pinned');
    const { createInputHeightModule } = require('./qx-input-height');
    const { createCrmListIdModule } = require('./crm-list-id');

    function bootstrap() {
      const win = typeof window !== 'undefined' ? window : globalThis;
      const doc = typeof document !== 'undefined' ? document : null;
      if (!doc || !doc.body) return null;

      let disposed = false;
      let lastCrmIdState = { primary: true, lookup: true };
      let richUi = null;
      let atBot = null;
      let pinned = null;
      let inputHeight = null;
      let crmId = null;
      let settingsPanel = null;
      let toast = null;

      function applySettings(next, prev) {
        if (disposed) return;
        if (pinned) pinned.applySettings(prev);
        if (inputHeight) inputHeight.applySettings(prev);
        if (atBot) atBot.applySettings(prev);
        if (richUi) {
          richUi.setEnabled(Boolean(next.richTextEnabled));
          richUi.syncSettings(prev);
        }
        if (crmId) crmId.applySettings(prev);
        if (settingsPanel) settingsPanel.syncValues();
      }

      const store = createSettingsStore({
        win,
        doc,
        onChange: applySettings,
      });

      toast = createToastManager(win, doc);

      atBot = createAtBotModule({
        win,
        doc,
        getSettings: () => store.get(),
        onStateChange() {
          if (richUi && store.get().richTextEnabled) {
            richUi.syncDom();
          }
        },
      });

      const sendCoordinator = createSendCoordinator({
        win,
        getSettings: () => store.get(),
        isGroupChat: () => atBot.isGroupChat(),
        getBotState: () => atBot.getBotState(),
        appendSuffixToEl: (el, suffix) => atBot.appendSuffixToEl(el, suffix),
      });
      atBot.setCoordinator(sendCoordinator);

      richUi = richUiLib.createController(win, doc, {
        parser: richParser,
        getSettings: () => store.get(),
        sendCoordinator,
      });

      pinned = createPinnedModule({
        win,
        doc,
        getSettings: () => store.get(),
        onToast: (msg) => toast.show(msg),
      });

      inputHeight = createInputHeightModule({
        win,
        doc,
        store,
        getSettings: () => store.get(),
      });

      crmId = createCrmListIdModule({
        win,
        doc,
        getSettings: () => store.get(),
      });

      settingsPanel = createSettingsPanel({
        win,
        doc,
        store,
        onToast: (msg) => toast.show(msg),
      });

      function toggleCrmIds() {
        const s = store.get();
        if (s.crmPrimaryIdEnabled || s.crmLookupIdEnabled) {
          lastCrmIdState = {
            primary: s.crmPrimaryIdEnabled,
            lookup: s.crmLookupIdEnabled,
          };
          store.update({
            crmPrimaryIdEnabled: false,
            crmLookupIdEnabled: false,
          });
          toast.show('CRM 数据 ID 已隐藏');
        } else {
          const restorePrimary = lastCrmIdState.primary || (!lastCrmIdState.primary && !lastCrmIdState.lookup);
          const restoreLookup = lastCrmIdState.lookup || (!lastCrmIdState.primary && !lastCrmIdState.lookup);
          store.update({
            crmPrimaryIdEnabled: restorePrimary,
            crmLookupIdEnabled: restoreLookup,
          });
          toast.show('CRM 数据 ID 已显示');
        }
      }

      function toggleAutoAtBot() {
        const next = !store.get().autoAtBotEnabled;
        store.update({ autoAtBotEnabled: next });
        toast.show(next ? '群聊自动 @Bot 已开启' : '群聊自动 @Bot 已关闭');
      }

      function resetAllSettings() {
        store.reset();
        toast.show('已恢复默认设置');
      }

      function syncAllDom() {
        if (disposed) return;
        const s = store.get();
        if (pinned && (s.pinnedCollapseEnabled || s.qxHideFilterBtn || s.qxScrollTopEnabled)) pinned.syncDom();
        if (inputHeight) inputHeight.syncDom();
        if (atBot && s.autoAtBotEnabled) atBot.syncDom();
        if (richUi && s.richTextEnabled) richUi.syncDom();
        if (crmId && (s.crmPrimaryIdEnabled || s.crmLookupIdEnabled)) crmId.syncDom();
        if (settingsPanel) settingsPanel.syncDom();
      }

      function syncAllTheme() {
        if (disposed) return;
        if (settingsPanel) settingsPanel.syncTheme();
        if (toast) toast.syncTheme();
        if (richUi) richUi.syncAppearance();
        if (atBot) atBot.syncTheme();
        if (pinned) pinned.syncTheme();
      }

      // 初次应用全部设置
      const initial = store.get();
      if (pinned) pinned.syncDom();
      if (inputHeight) inputHeight.syncDom();
      if (atBot) atBot.syncDom();
      if (richUi) richUi.setEnabled(Boolean(initial.richTextEnabled));
      if (crmId) crmId.syncDom();
      syncAllTheme();

      // 单一共享防抖 MutationObserver（监听 body 子树）
      let domTimer = 0;
      function scheduleDomSync(delayMs) {
        if (disposed) return;
        if (domTimer) win.clearTimeout(domTimer);
        domTimer = win.setTimeout(function () {
          domTimer = 0;
          syncAllDom();
        }, delayMs || 120);
      }

      let bodyObserver = null;
      if (typeof MutationObserver === 'function') {
        bodyObserver = new MutationObserver(function () {
          scheduleDomSync(120);
        });
        bodyObserver.observe(doc.body, { childList: true, subtree: true });
      }

      // 独立主题属性观察器
      let themeObserver = null;
      if (typeof MutationObserver === 'function' && doc.documentElement) {
        themeObserver = new MutationObserver(function () {
          syncAllTheme();
        });
        themeObserver.observe(doc.documentElement, {
          attributes: true,
          attributeFilter: ['data-he-mode', 'data-he-palette', 'data-he-texture', 'data-fdt-theme'],
        });
      }

      function onRouteChange() {
        scheduleDomSync(220);
      }

      function onVisibilityChange() {
        if (doc.visibilityState === 'visible') {
          scheduleDomSync(100);
        }
      }

      function onGlobalKeyDown(e) {
        if (!e || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
        const key = String(e.key || '').toLowerCase();
        if (key === 'd') {
          e.preventDefault();
          e.stopPropagation();
          settingsPanel.toggle();
        } else if (key === 'i') {
          e.preventDefault();
          e.stopPropagation();
          toggleCrmIds();
        }
      }

      win.addEventListener('hashchange', onRouteChange);
      win.addEventListener('popstate', onRouteChange);
      doc.addEventListener('visibilitychange', onVisibilityChange);
      doc.addEventListener('keydown', onGlobalKeyDown, true);

      if (typeof GM_registerMenuCommand === 'function') {
        try {
          GM_registerMenuCommand('打开开发者助手设置 (Alt+Shift+D)', () => settingsPanel.open());
          GM_registerMenuCommand('切换 CRM 数据 ID 显示 (Alt+Shift+I)', toggleCrmIds);
          GM_registerMenuCommand('切换群聊自动 @Bot', toggleAutoAtBot);
          GM_registerMenuCommand('恢复默认设置', resetAllSettings);
        } catch (e) { /* ignore */ }
      }

      function destroy() {
        disposed = true;
        if (domTimer) {
          win.clearTimeout(domTimer);
          domTimer = 0;
        }
        if (bodyObserver) bodyObserver.disconnect();
        if (themeObserver) themeObserver.disconnect();
        win.removeEventListener('hashchange', onRouteChange);
        win.removeEventListener('popstate', onRouteChange);
        doc.removeEventListener('visibilitychange', onVisibilityChange);
        doc.removeEventListener('keydown', onGlobalKeyDown, true);
        if (settingsPanel) settingsPanel.destroy();
        if (toast) toast.destroy();
        if (richUi) richUi.destroy();
        if (atBot) atBot.destroy();
        if (pinned) pinned.destroy();
        if (inputHeight) inputHeight.destroy();
        if (crmId) crmId.destroy();
        store.destroy();
      }

      return { store, sendCoordinator, destroy };
    }

    bootstrap();

    module.exports = { bootstrap };
  }
  };

  function __require(id) {
    const key = String(id || '').replace(/^\.\//, '').replace(/\.js$/, '');
    if (__cache[key]) return __cache[key].exports;
    if (!Object.prototype.hasOwnProperty.call(__mods, key)) {
      throw new Error('[fs-dev] Unknown module: ' + id);
    }
    const mod = { exports: {} };
    __cache[key] = mod;
    __mods[key](mod, mod.exports, __require);
    return mod.exports;
  }

  __require('entry');
})();
