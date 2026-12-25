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

export function createWorkflowList({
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
