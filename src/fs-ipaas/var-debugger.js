export const TARGET_URL = '/FHH/EM1HERPIPAAS/cep/flowExecution/getDebugFlowInstance';
const HOOK_INSTALLED_FLAG = '__fsIpaasVarDebugHooked__';
const VAR_HOST_ID = 'fs-ipaas-var-host';

export function formatBeanPath(pathArray) {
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

export function extractFetchUrl(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input.url === 'string') return input.url;
  if (input && typeof input.href === 'string') return input.href;
  if (input && typeof input.toString === 'function') {
    const str = String(input);
    if (str !== '[object Object]') return str;
  }
  return '';
}

export function extractVariables(json) {
  const vars = json?.Value?.data?.variables;
  if (vars !== null && vars !== undefined && typeof vars === 'object') {
    return vars;
  }
  return null;
}

export function encodePathId(pathArray) {
  return JSON.stringify(pathArray);
}

export function filterVariableTree(data, query) {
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

export function createVarDebugger({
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
