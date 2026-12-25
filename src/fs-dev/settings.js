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
