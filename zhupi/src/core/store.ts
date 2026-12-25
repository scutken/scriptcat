import { createCategoryId, DEFAULT_SETTINGS, findCategory } from './categories';
import {
  captureElementSnapshot,
  collectElementsInRegion,
  detectFramework,
  formatFrameworkBadge,
  getDocumentRect,
  getViewportInfo,
  reanchorAnnotation,
} from './inspector';
import { exportAnnotationsToMarkdown } from './markdown';
import {
  getPageStorageKey,
  loadPageAnnotations,
  loadSettings,
  savePageAnnotations,
  saveSettings,
  type StorageAdapter,
} from './storage';
import type {
  Annotation,
  Category,
  ElementSnapshot,
  ExportDetail,
  HostBridge,
  RectBox,
  RegionTarget,
  ThemeMode,
  ZhupiSettings,
} from './types';

export interface DraftTarget {
  kind: 'element' | 'region';
  rect: RectBox;
  anchorClient: { x: number; y: number };
  element?: ElementSnapshot;
  region?: RegionTarget;
}

export interface HoverPreview {
  el: Element;
  rect: RectBox;
  tag: string;
  selector: string;
  frameworkText: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'err';
}

export type RenderArea = 'all' | 'overlay' | 'toolbar' | 'popover' | 'drawer' | 'launcher' | 'toast';

export interface ZhupiState {
  active: boolean;
  pickLocked: boolean;
  altPressed: boolean;
  drawerOpen: boolean;
  drawerTab: 'list' | 'settings';
  hideMarkers: boolean;
  settings: ZhupiSettings;
  annotations: Annotation[];
  currentPageKey: string;
  filterCategoryId: string;
  filterStatus: 'all' | 'open' | 'resolved';
  hover: HoverPreview | null;
  dragRect: RectBox | null;
  draft: DraftTarget | null;
  editingId: string | null;
  highlightId: string | null;
  scrollX: number;
  scrollY: number;
  viewportWidth: number;
  viewportHeight: number;
  toast: ToastMessage | null;
}

export function createZhupiStore(storage: StorageAdapter, bridge: HostBridge) {
  const state: ZhupiState = {
    active: false,
    pickLocked: false,
    altPressed: false,
    drawerOpen: false,
    drawerTab: 'list',
    hideMarkers: false,
    settings: {
      ...DEFAULT_SETTINGS,
      categories: DEFAULT_SETTINGS.categories.map((c) => ({ ...c })),
    },
    annotations: [],
    currentPageKey: getPageStorageKey(),
    filterCategoryId: 'all',
    filterStatus: 'all',
    hover: null,
    dragRect: null,
    draft: null,
    editingId: null,
    highlightId: null,
    scrollX: Math.round(window.scrollX),
    scrollY: Math.round(window.scrollY),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    toast: null,
  };

  let hoverStack: Element[] = [];
  let toastTimer: number | null = null;
  let highlightTimer: number | null = null;
  let initPromise: Promise<void> | null = null;
  const listeners = new Set<(areas: Set<RenderArea>) => void>();

  function emit(...areas: RenderArea[]) {
    const set = new Set<RenderArea>(areas.length > 0 ? areas : ['all']);
    for (const fn of listeners) fn(set);
  }

  function subscribe(fn: (areas: Set<RenderArea>) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function isPicking(): boolean {
    return state.active && (state.altPressed || state.pickLocked) && !state.draft && !state.editingId;
  }

  function openCount(): number {
    return state.annotations.filter((a) => a.status !== 'resolved').length;
  }

  function filteredAnnotations(): Annotation[] {
    return state.annotations.filter((a) => {
      if (state.filterCategoryId !== 'all' && a.categoryId !== state.filterCategoryId) return false;
      if (state.filterStatus === 'open' && a.status === 'resolved') return false;
      if (state.filterStatus === 'resolved' && a.status !== 'resolved') return false;
      return true;
    });
  }

  function editingAnnotation(): Annotation | null {
    return state.editingId ? state.annotations.find((a) => a.id === state.editingId) ?? null : null;
  }

  function syncBadge() {
    bridge.updateBadge?.(openCount(), state.active);
  }

  function notify(text: string, tone: 'info' | 'ok' | 'err' = 'info') {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    state.toast = { id: Date.now(), text, tone };
    emit('toast');
    toastTimer = window.setTimeout(() => {
      state.toast = null;
      toastTimer = null;
      emit('toast');
    }, 2400);
  }

  function reanchorAll() {
    let changed = false;
    state.annotations = state.annotations.map((item) => {
      if (item.kind !== 'element') return item;
      const fresh = reanchorAnnotation(item);
      if (
        fresh &&
        (fresh.x !== item.rect.x ||
          fresh.y !== item.rect.y ||
          fresh.width !== item.rect.width ||
          fresh.height !== item.rect.height)
      ) {
        changed = true;
        return { ...item, rect: fresh };
      }
      return item;
    });
    if (changed) emit('overlay');
  }

  function persistAnnotations() {
    const plain = JSON.parse(JSON.stringify(state.annotations)) as Annotation[];
    void savePageAnnotations(storage, plain, state.currentPageKey);
    syncBadge();
  }

  function persistSettings() {
    const plain = JSON.parse(JSON.stringify(state.settings)) as ZhupiSettings;
    void saveSettings(storage, plain);
  }

  function init(): Promise<void> {
    // 复用同一次初始化 Promise，确保并发调用 init() 或 setActive() 时都等待配置迁移与批注加载完成，
    // 避免初始化异步回写覆盖后续刚产生的批注或设置变更
    if (!initPromise) {
      initPromise = (async () => {
        state.settings = await loadSettings(storage);
        state.currentPageKey = getPageStorageKey();
        state.annotations = await loadPageAnnotations(storage, state.currentPageKey);
        reanchorAll();
        syncBadge();
        emit('all');
      })();
    }
    return initPromise;
  }

  async function checkPageChanged() {
    const nextKey = getPageStorageKey();
    if (nextKey === state.currentPageKey) return;
    state.currentPageKey = nextKey;
    state.draft = null;
    state.editingId = null;
    state.hover = null;
    state.dragRect = null;
    state.annotations = await loadPageAnnotations(storage, state.currentPageKey);
    reanchorAll();
    syncBadge();
    emit('all');
  }

  function syncViewport() {
    state.scrollX = Math.round(window.scrollX);
    state.scrollY = Math.round(window.scrollY);
    state.viewportWidth = window.innerWidth;
    state.viewportHeight = window.innerHeight;
    emit('overlay');
  }

  async function setActive(next: boolean) {
    await init();
    state.active = next;
    if (!next) {
      state.altPressed = false;
      state.pickLocked = false;
      state.hover = null;
      hoverStack = [];
      state.dragRect = null;
      state.draft = null;
      state.editingId = null;
      state.drawerOpen = false;
    } else {
      await checkPageChanged();
      state.scrollX = Math.round(window.scrollX);
      state.scrollY = Math.round(window.scrollY);
      state.viewportWidth = window.innerWidth;
      state.viewportHeight = window.innerHeight;
      reanchorAll();
    }
    syncBadge();
    emit('all');
  }

  async function toggleActive() {
    await setActive(!state.active);
  }

  function setAltPressed(pressed: boolean) {
    if (state.altPressed === pressed) return;
    state.altPressed = pressed;
    if (!pressed && !state.pickLocked) {
      state.hover = null;
      hoverStack = [];
    }
    emit('overlay', 'toolbar');
  }

  function togglePickLock() {
    state.pickLocked = !state.pickLocked;
    if (!state.pickLocked && !state.altPressed) {
      state.hover = null;
      hoverStack = [];
      state.dragRect = null;
    }
    emit('overlay', 'toolbar');
  }

  function updateHoverElement(el: Element | null, resetStack = true) {
    if (!el) {
      if (state.hover !== null) {
        state.hover = null;
        if (resetStack) hoverStack = [];
        emit('overlay');
      }
      return;
    }
    if (resetStack) hoverStack = [];
    const rect = getDocumentRect(el);
    if (rect.width === 0 && rect.height === 0) {
      state.hover = null;
      emit('overlay');
      return;
    }
    const fw = detectFramework(el);
    const idPart = el.id ? `#${el.id}` : '';
    const clsPart =
      typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
    state.hover = {
      el,
      rect,
      tag: el.tagName.toLowerCase(),
      selector: `${el.tagName.toLowerCase()}${idPart || clsPart}`,
      frameworkText: formatFrameworkBadge(fw),
    };
    emit('overlay');
  }

  function stepHoverParent() {
    if (!state.hover?.el) return;
    const parent = state.hover.el.parentElement;
    if (!parent || parent.tagName.toLowerCase() === 'html') return;
    hoverStack.push(state.hover.el);
    updateHoverElement(parent, false);
  }

  function stepHoverChild() {
    const prev = hoverStack.pop();
    if (!prev) return;
    updateHoverElement(prev, false);
  }

  function setDragRect(rect: RectBox | null) {
    state.dragRect = rect;
    emit('overlay');
  }

  function startElementDraft(el: Element, anchorClient: { x: number; y: number }) {
    const rect = getDocumentRect(el);
    const snapshot = captureElementSnapshot(el);
    state.hover = null;
    hoverStack = [];
    state.dragRect = null;
    state.editingId = null;
    state.draft = {
      kind: 'element',
      rect,
      anchorClient,
      element: snapshot,
    };
    emit('overlay', 'popover');
  }

  function startRegionDraft(docRect: RectBox, anchorClient: { x: number; y: number }) {
    const region = collectElementsInRegion(docRect);
    state.hover = null;
    hoverStack = [];
    state.dragRect = null;
    state.editingId = null;
    state.draft = {
      kind: 'region',
      rect: docRect,
      anchorClient,
      region,
    };
    emit('overlay', 'popover');
  }

  function cancelPopover() {
    state.draft = null;
    state.editingId = null;
    emit('overlay', 'popover');
  }

  function saveDraft(categoryId: string, note: string) {
    if (!state.draft) return;
    const nextSeq = state.annotations.reduce((m, a) => Math.max(m, a.seq), 0) + 1;
    const now = Date.now();
    const item: Annotation = {
      id: `zp-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      seq: nextSeq,
      kind: state.draft.kind,
      categoryId,
      note: note.trim(),
      status: 'open',
      createdAt: now,
      updatedAt: now,
      pageUrl: window.location.href,
      pageTitle: document.title,
      viewport: getViewportInfo(),
      rect: state.draft.rect,
      element: state.draft.element,
      region: state.draft.region,
    };
    state.annotations = [...state.annotations, item];
    state.settings = { ...state.settings, defaultCategoryId: categoryId };
    state.draft = null;
    persistAnnotations();
    persistSettings();
    emit('overlay', 'toolbar', 'popover', 'drawer', 'launcher');
    const cat = findCategory(state.settings.categories, categoryId);
    notify(`已记录 #${item.seq} [${cat.name}]`, 'ok');
  }

  function openEdit(id: string) {
    state.draft = null;
    state.editingId = id;
    emit('overlay', 'popover');
  }

  function updateAnnotation(id: string, categoryId: string, note: string) {
    state.annotations = state.annotations.map((a) =>
      a.id === id ? { ...a, categoryId, note: note.trim(), updatedAt: Date.now() } : a
    );
    state.editingId = null;
    persistAnnotations();
    emit('overlay', 'toolbar', 'popover', 'drawer');
    notify('批注已更新', 'ok');
  }

  function toggleResolved(id: string) {
    state.annotations = state.annotations.map((a) =>
      a.id === id
        ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved', updatedAt: Date.now() }
        : a
    );
    persistAnnotations();
    emit('overlay', 'toolbar', 'drawer', 'launcher');
  }

  function deleteAnnotation(id: string) {
    state.annotations = state.annotations.filter((a) => a.id !== id);
    if (state.editingId === id) state.editingId = null;
    persistAnnotations();
    emit('overlay', 'toolbar', 'popover', 'drawer', 'launcher');
    notify('已删除批注', 'info');
  }

  function clearAnnotations(onlyResolved = false) {
    state.annotations = onlyResolved
      ? state.annotations.filter((a) => a.status !== 'resolved')
      : [];
    state.editingId = null;
    persistAnnotations();
    emit('overlay', 'toolbar', 'popover', 'drawer', 'launcher');
    notify(onlyResolved ? '已清除已解决批注' : '已清空当前页批注', 'info');
  }

  function focusAnnotation(id: string) {
    const item = state.annotations.find((a) => a.id === id);
    if (!item) return;
    const fresh = reanchorAnnotation(item);
    const rect = fresh ?? item.rect;
    if (fresh) {
      state.annotations = state.annotations.map((a) => (a.id === id ? { ...a, rect: fresh } : a));
    }
    const targetTop = Math.max(0, rect.y - Math.round(window.innerHeight * 0.35));
    const targetLeft = Math.max(0, rect.x - Math.round(window.innerWidth * 0.35));
    window.scrollTo({ top: targetTop, left: targetLeft, behavior: 'smooth' });

    if (highlightTimer !== null) window.clearTimeout(highlightTimer);
    state.highlightId = id;
    emit('overlay');
    highlightTimer = window.setTimeout(() => {
      state.highlightId = null;
      highlightTimer = null;
      emit('overlay');
    }, 1800);
  }

  function setDrawer(open: boolean, tab?: 'list' | 'settings') {
    state.drawerOpen = open;
    if (tab) state.drawerTab = tab;
    emit('toolbar', 'drawer');
  }

  function setFilterCategory(catId: string) {
    state.filterCategoryId = catId;
    emit('overlay', 'drawer');
  }

  function setFilterStatus(status: 'all' | 'open' | 'resolved') {
    state.filterStatus = status;
    emit('overlay', 'drawer');
  }

  function toggleHideMarkers() {
    state.hideMarkers = !state.hideMarkers;
    emit('overlay', 'toolbar');
  }

  async function copyMarkdown(onlyFiltered = false): Promise<boolean> {
    const source = onlyFiltered ? filteredAnnotations() : state.annotations;
    // 抽屉筛选复制传入的 source 已经由 filteredAnnotations() 按状态过滤，
    // 工具栏全量复制则应导出当前页全部批注；统一传 includeResolved: true 可避免抽屉历史筛选态残留导致条数与导出内容不一致
    const md = exportAnnotationsToMarkdown(source, state.settings.categories, {
      detail: state.settings.exportDetail,
      groupByCategory: state.settings.groupByCategory,
      includeResolved: true,
      pageTitle: document.title,
      pageUrl: window.location.href,
    });
    if (!md) {
      notify('当前没有可导出的批注', 'err');
      return false;
    }
    const ok = await bridge.copyText(md);
    if (!ok) {
      notify('复制失败，请尝试下载 Markdown 文件', 'err');
      return false;
    }
    const copiedCount = source.length;
    if (state.settings.clearAfterCopy) {
      if (onlyFiltered) {
        // 抽屉筛选复制只清除本次被导出的批注，保留未命中筛选的其他批注，并同步清理失效的编辑/高亮引用
        const copiedIds = new Set(source.map((item) => item.id));
        state.annotations = state.annotations.filter((item) => !copiedIds.has(item.id));
        if (state.editingId && copiedIds.has(state.editingId)) {
          state.editingId = null;
        }
        if (state.highlightId && copiedIds.has(state.highlightId)) {
          state.highlightId = null;
          if (highlightTimer !== null) {
            window.clearTimeout(highlightTimer);
            highlightTimer = null;
          }
        }
      } else {
        // 工具栏全量复制后清空本页全部批注，同时重置编辑、高亮与草稿态以关闭残留浮层
        state.annotations = [];
        state.editingId = null;
        state.highlightId = null;
        state.draft = null;
        if (highlightTimer !== null) {
          window.clearTimeout(highlightTimer);
          highlightTimer = null;
        }
      }
      persistAnnotations();
      emit('overlay', 'toolbar', 'popover', 'drawer', 'launcher');
      notify(`已复制 ${copiedCount} 条批注并清除`, 'ok');
      return true;
    }
    notify(`已复制 ${copiedCount} 条批注（Markdown）`, 'ok');
    return true;
  }

  async function copyMarkdownAndClose(onlyFiltered = false): Promise<boolean> {
    const ok = await copyMarkdown(onlyFiltered);
    if (ok) {
      await setActive(false);
    }
    return ok;
  }

  function downloadMarkdown(onlyFiltered = false) {
    const source = onlyFiltered ? filteredAnnotations() : state.annotations;
    const md = exportAnnotationsToMarkdown(source, state.settings.categories, {
      detail: state.settings.exportDetail,
      groupByCategory: state.settings.groupByCategory,
      includeResolved: true,
      pageTitle: document.title,
      pageUrl: window.location.href,
    });
    if (!md) {
      notify('当前没有可导出的批注', 'err');
      return;
    }
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (document.title || 'page')
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .slice(0, 32);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zhupi-${slug}-${Date.now().toString().slice(-6)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已下载 Markdown 文件', 'ok');
  }

  async function captureScreenshot() {
    if (!bridge.canCaptureScreenshot || !bridge.captureScreenshot) {
      notify('脚本版受浏览器安全策略限制，截图请使用扩展版', 'info');
      return;
    }
    const prevDrawer = state.drawerOpen;
    state.drawerOpen = false;
    emit('drawer');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const dataUrl = await bridge.captureScreenshot();
    state.drawerOpen = prevDrawer;
    emit('drawer');
    if (!dataUrl) {
      notify('截图失败，请刷新当前页后重试', 'err');
      return;
    }
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        notify('已复制带批注截图到剪贴板', 'ok');
        return;
      }
    } catch {
      // Fallback to download below
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `zhupi-screenshot-${Date.now().toString().slice(-6)}.png`;
    a.click();
    notify('已下载带批注截图（PNG）', 'ok');
  }

  function addCategory(name: string, color: string): boolean {
    const trimmed = name.trim();
    if (!trimmed) {
      notify('请输入分类名称', 'err');
      return false;
    }
    if (state.settings.categories.some((c) => c.name === trimmed)) {
      notify('已存在同名分类', 'err');
      return false;
    }
    const cat: Category = {
      id: createCategoryId(trimmed, state.settings.categories),
      name: trimmed,
      color,
    };
    state.settings = { ...state.settings, categories: [...state.settings.categories, cat] };
    persistSettings();
    emit('drawer', 'popover');
    notify(`已添加分类「${trimmed}」`, 'ok');
    return true;
  }

  function removeCategory(id: string) {
    if (state.settings.categories.length <= 1) {
      notify('至少保留一个分类', 'err');
      return;
    }
    const remaining = state.settings.categories.filter((c) => c.id !== id);
    const fallbackId = remaining[0].id;
    state.settings = {
      ...state.settings,
      categories: remaining,
      defaultCategoryId: state.settings.defaultCategoryId === id ? fallbackId : state.settings.defaultCategoryId,
    };
    if (state.filterCategoryId === id) state.filterCategoryId = 'all';
    state.annotations = state.annotations.map((a) =>
      a.categoryId === id ? { ...a, categoryId: fallbackId } : a
    );
    persistSettings();
    persistAnnotations();
    emit('overlay', 'drawer', 'popover');
    notify('已删除分类', 'info');
  }

  function updateExportDetail(detail: ExportDetail) {
    state.settings = { ...state.settings, exportDetail: detail };
    persistSettings();
    emit('drawer');
  }

  function toggleGroupByCategory() {
    state.settings = { ...state.settings, groupByCategory: !state.settings.groupByCategory };
    persistSettings();
    emit('drawer');
  }

  function toggleClearAfterCopy() {
    state.settings = { ...state.settings, clearAfterCopy: !state.settings.clearAfterCopy };
    persistSettings();
    emit('drawer');
  }

  function toggleShowLauncher() {
    state.settings = { ...state.settings, showLauncher: !state.settings.showLauncher };
    persistSettings();
    emit('launcher', 'drawer');
    notify(state.settings.showLauncher ? '已开启右下角入口印章' : '已隐藏右下角入口印章', 'info');
  }

  function setTheme(theme: ThemeMode) {
    state.settings = { ...state.settings, theme };
    persistSettings();
    emit('all');
  }

  return {
    state,
    bridge,
    subscribe,
    isPicking,
    openCount,
    filteredAnnotations,
    editingAnnotation,
    init,
    setActive,
    toggleActive,
    setAltPressed,
    togglePickLock,
    updateHoverElement,
    stepHoverParent,
    stepHoverChild,
    setDragRect,
    startElementDraft,
    startRegionDraft,
    cancelPopover,
    saveDraft,
    openEdit,
    updateAnnotation,
    toggleResolved,
    deleteAnnotation,
    clearAnnotations,
    focusAnnotation,
    setDrawer,
    setFilterCategory,
    setFilterStatus,
    toggleHideMarkers,
    copyMarkdown,
    copyMarkdownAndClose,
    downloadMarkdown,
    captureScreenshot,
    addCategory,
    removeCategory,
    updateExportDetail,
    toggleGroupByCategory,
    toggleClearAfterCopy,
    toggleShowLauncher,
    setTheme,
    syncViewport,
    reanchorAll,
    checkPageChanged,
    notify,
  };
}

export type ZhupiStore = ReturnType<typeof createZhupiStore>;
