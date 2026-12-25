export const STORAGE_KEY = 'fs_ipaas_settings_v1';
export const SCRIPT_VERSION = '1.0.2';

export const DEFAULT_SETTINGS = Object.freeze({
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

export function normalizeSettings(raw) {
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

export function isDarkMode() {
  const root = document.documentElement;
  if (!root || typeof root.getAttribute !== 'function') return false;
  return (
    root.getAttribute('data-he-mode') === 'dark' ||
    root.getAttribute('data-fdt-theme') === 'dark'
  );
}

export function observeThemeMode(callback) {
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

export function copyToClipboard(text) {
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

export function showToast(message, duration = 1400) {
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

export function createSettingsManager() {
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
