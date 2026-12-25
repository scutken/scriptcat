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
