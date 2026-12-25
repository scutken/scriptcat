import { findCategory, PALETTE_SWATCHES } from '../core/categories';
import { formatFrameworkBadge, isZhupiElement } from '../core/inspector';
import type { RenderArea, ZhupiStore } from '../core/store';
import type { Annotation, ExportDetail } from '../core/types';

/**
 * 通过 CSSOM setProperty() 逐条写入内联样式，避免使用 setAttribute('style', ...)。
 * 在 style-src 'nonce-...' 或 default-src 'none' 等严格 CSP 页面中，
 * HTML style 属性会被 style-src-attr 拦截，而 CSSOM 写入不受该限制且支持 --zp-* 自定义属性。
 */
function applyInlineStyle(node: HTMLElement, styleText: string): void {
  for (const decl of styleText.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim();
    const rawVal = decl.slice(colonIdx + 1).trim();
    if (!prop || !rawVal) continue;
    const important = rawVal.endsWith('!important');
    const val = important ? rawVal.slice(0, -'!important'.length).trim() : rawVal;
    node.style.setProperty(prop, val, important ? 'important' : '');
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | boolean | undefined>,
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === false) continue;
      if (value === true) {
        node.setAttribute(key, '');
      } else if (key === 'className') {
        node.className = value;
      } else if (key === 'style') {
        applyInlineStyle(node, value);
      } else {
        node.setAttribute(key, value);
      }
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function svgIcon(innerSvg: string, size = 15): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = innerSvg;
  return svg;
}

const ICON_EYE = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
const ICON_EYE_OFF =
  '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-6.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';
const ICON_GEAR =
  '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>';
const ICON_CLOSE = '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>';

interface DragAnchor {
  clientX: number;
  clientY: number;
  pageX: number;
  pageY: number;
  startEl: Element | null;
}

export function renderZhupiApp(
  container: HTMLElement,
  store: ZhupiStore,
  options: { allowLauncher: boolean }
): () => void {
  const root = el('div', { className: 'zp-root', 'data-theme': store.state.settings.theme });
  const launcherLayer = el('div');
  const overlayLayer = el('div');
  const toolbarLayer = el('div');
  const popoverLayer = el('div');
  const drawerLayer = el('div');
  const toastLayer = el('div');

  root.append(launcherLayer, overlayLayer, toolbarLayer, popoverLayer, drawerLayer, toastLayer);
  container.appendChild(root);

  let hoveredPin: Annotation | null = null;
  let toolbarPos: { x: number; y: number } | null = null;
  let popoverKey = '';
  let newCatName = '';
  let newCatColor = PALETTE_SWATCHES[5];

  let dragAnchor: DragAnchor | null = null;
  let suppressNextClick = false;
  let suppressClickTimer: number | null = null;
  let altUsedForPick = false;
  let scrollRaf: number | null = null;

  function toViewport(docX: number, docY: number) {
    return {
      left: docX - store.state.scrollX,
      top: docY - store.state.scrollY,
    };
  }

  function getPinAnchor(item: Annotation) {
    if (item.kind === 'region') {
      return { x: item.rect.x, y: item.rect.y };
    }
    const wideOrCell =
      item.rect.width > 120 ||
      item.element?.tagName === 'td' ||
      item.element?.tagName === 'th' ||
      item.element?.tagName === 'tr';
    if (wideOrCell) {
      return { x: item.rect.x + 14, y: item.rect.y + 12 };
    }
    return { x: item.rect.x + item.rect.width, y: item.rect.y };
  }

  function renderLauncher() {
    launcherLayer.replaceChildren();
    if (!options.allowLauncher || store.state.active || !store.state.settings.showLauncher) return;
    const count = store.openCount();
    const btn = el(
      'button',
      { type: 'button', className: 'zp-launcher', title: '点击开启朱批网页批注（Alt+Shift+A）' },
      el('span', { className: 'zp-seal' }, '批'),
      el('span', { className: 'zp-launcher-label' }, count > 0 ? `朱批 (${count})` : '朱批')
    );
    btn.addEventListener('click', () => void store.setActive(true));
    launcherLayer.appendChild(btn);
  }

  function renderOverlay() {
    overlayLayer.replaceChildren();
    const s = store.state;
    if (!s.active) return;

    const picking = store.isPicking();
    if (picking) {
      overlayLayer.appendChild(el('div', { className: 'zp-pick-veil', 'aria-hidden': 'true' }));
    }

    if (s.hover && !s.dragRect && picking) {
      const pos = toViewport(s.hover.rect.x, s.hover.rect.y);
      overlayLayer.appendChild(
        el('div', {
          className: 'zp-hover-box',
          style: `left:${pos.left}px;top:${pos.top}px;width:${s.hover.rect.width}px;height:${s.hover.rect.height}px;`,
        })
      );

      const above = pos.top > 34;
      const tipTop = above
        ? Math.max(6, pos.top - 28)
        : Math.min(s.viewportHeight - 32, pos.top + s.hover.rect.height + 6);
      const tipLeft = Math.max(8, Math.min(s.viewportWidth - 368, pos.left));
      overlayLayer.appendChild(
        el(
          'div',
          { className: 'zp-hover-tip', style: `left:${tipLeft}px;top:${tipTop}px;` },
          el('code', {}, s.hover.selector),
          el('span', { className: 'zp-dim' }, `${s.hover.rect.width}×${s.hover.rect.height}`),
          s.hover.frameworkText ? el('span', {}, s.hover.frameworkText) : null
        )
      );
    }

    if (s.dragRect) {
      const pos = toViewport(s.dragRect.x, s.dragRect.y);
      overlayLayer.appendChild(
        el(
          'div',
          {
            className: 'zp-drag-box',
            style: `left:${pos.left}px;top:${pos.top}px;width:${s.dragRect.width}px;height:${s.dragRect.height}px;`,
          },
          el('span', { className: 'zp-drag-size' }, `${s.dragRect.width} × ${s.dragRect.height}`)
        )
      );
    }

    if (!s.hideMarkers) {
      for (const item of store.filteredAnnotations()) {
        const cat = findCategory(s.settings.categories, item.categoryId);
        const boxPos = toViewport(item.rect.x, item.rect.y);

        if (item.kind === 'region') {
          overlayLayer.appendChild(
            el('div', {
              className: `zp-region-frame${item.status === 'resolved' ? ' is-resolved' : ''}${s.highlightId === item.id ? ' is-highlight' : ''}`,
              style: `left:${boxPos.left}px;top:${boxPos.top}px;width:${item.rect.width}px;height:${item.rect.height}px;--zp-cat-color:${cat.color};`,
            })
          );
        } else if (
          hoveredPin?.id === item.id ||
          s.highlightId === item.id ||
          s.editingId === item.id
        ) {
          overlayLayer.appendChild(
            el('div', {
              className: 'zp-pin-hover-outline',
              style: `left:${boxPos.left}px;top:${boxPos.top}px;width:${item.rect.width}px;height:${item.rect.height}px;--zp-cat-color:${cat.color};`,
            })
          );
        }

        const anchor = getPinAnchor(item);
        const pinPos = toViewport(anchor.x, anchor.y);
        const pin = el(
          'button',
          {
            type: 'button',
            className: `zp-pin${item.status === 'resolved' ? ' is-resolved' : ''}${s.highlightId === item.id ? ' is-highlight' : ''}`,
            style: `left:${pinPos.left}px;top:${pinPos.top}px;--zp-cat-color:${cat.color};`,
            title: `#${item.seq} [${cat.name}] ${item.note}`,
          },
          el('span', {}, String(item.seq)),
          item.status === 'resolved' ? el('span', {}, '✓') : null
        );

        pin.addEventListener('mouseenter', () => {
          hoveredPin = item;
          renderOverlay();
        });
        pin.addEventListener('mouseleave', () => {
          if (hoveredPin?.id === item.id) {
            hoveredPin = null;
            renderOverlay();
          }
        });
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          hoveredPin = null;
          store.openEdit(item.id);
        });
        overlayLayer.appendChild(pin);
      }
    }

    // 防止批注被清除后悬停预览卡片残留失效引用
    if (hoveredPin && !s.annotations.some((a) => a.id === hoveredPin!.id)) {
      hoveredPin = null;
    }

    if (hoveredPin && !s.draft && !s.editingId) {
      const cat = findCategory(s.settings.categories, hoveredPin.categoryId);
      const anchor = getPinAnchor(hoveredPin);
      const pos = toViewport(anchor.x, anchor.y);
      const left = Math.max(10, Math.min(s.viewportWidth - 274, pos.left + 14));
      const top = Math.max(10, Math.min(s.viewportHeight - 104, pos.top - 10));
      overlayLayer.appendChild(
        el(
          'div',
          { className: 'zp-pin-preview', style: `left:${left}px;top:${top}px;` },
          el(
            'div',
            { className: 'zp-pin-preview-head' },
            el('span', { className: 'zp-cat-swatch', style: `--zp-cat-color:${cat.color};` }),
            el('span', {}, `#${hoveredPin.seq} · ${cat.name}`),
            el('span', {}, `· ${hoveredPin.kind === 'region' ? '框选' : '元素'}`)
          ),
          el('div', { className: 'zp-pin-preview-text' }, hoveredPin.note || '（无说明）')
        )
      );
    }
  }

  function renderToolbar() {
    toolbarLayer.replaceChildren();
    const s = store.state;
    if (!s.active) return;

    const barStyle = toolbarPos
      ? `left:${toolbarPos.x}px;top:${toolbarPos.y}px;`
      : 'left:50%;bottom:18px;transform:translateX(-50%);';

    const bar = el('div', {
      className: 'zp-toolbar',
      style: barStyle,
      role: 'toolbar',
      'aria-label': '朱批工具栏',
    });

    const handle = el(
      'div',
      { className: 'zp-drag-handle', title: '按住拖动工具栏' },
      el('span', { className: 'zp-seal' }, '批'),
      el('span', { className: 'zp-brand-name' }, '朱批')
    );
    handle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = bar.getBoundingClientRect();
      toolbarPos = { x: rect.left, y: rect.top };
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;

      const onMove = (ev: MouseEvent) => {
        const w = bar.offsetWidth;
        const h = bar.offsetHeight;
        toolbarPos = {
          x: Math.max(8, Math.min(window.innerWidth - w - 8, ev.clientX - offsetX)),
          y: Math.max(8, Math.min(window.innerHeight - h - 8, ev.clientY - offsetY)),
        };
        bar.style.left = `${toolbarPos.x}px`;
        bar.style.top = `${toolbarPos.y}px`;
        bar.style.bottom = '';
        bar.style.transform = '';
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('mouseup', onUp, true);
      };
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
    });

    const statusText = s.altPressed
      ? '拾取中 · 点选或框选'
      : s.pickLocked
        ? '已锁定拾取'
        : '按住 Alt 选元素 / 框选';

    const pickBtn = el(
      'button',
      {
        type: 'button',
        className: `zp-pill-btn${store.isPicking() ? ' is-active' : ''}`,
        title: '默认按住 Alt 键点选元素或拖拽框选；点击可切换免按 Alt 锁定模式',
      },
      el('span', { className: 'zp-dot' }),
      el('span', {}, statusText)
    );
    pickBtn.addEventListener('click', () => store.togglePickLock());

    const listBtn = el(
      'button',
      {
        type: 'button',
        className: `zp-pill-btn${s.drawerOpen && s.drawerTab === 'list' ? ' is-active' : ''}`,
      },
      el('span', {}, '批注'),
      s.annotations.length > 0
        ? el('span', { className: 'zp-badge' }, `${store.openCount()}/${s.annotations.length}`)
        : null
    );
    listBtn.addEventListener('click', () => {
      if (s.drawerOpen && s.drawerTab === 'list') {
        store.setDrawer(false);
      } else {
        store.setDrawer(true, 'list');
      }
    });

    const copyBtn = el(
      'button',
      {
        type: 'button',
        className: 'zp-pill-btn',
        disabled: s.annotations.length === 0,
        title: '复制结构化中文 Markdown 给 AI 编程助手',
      },
      '复制'
    );
    copyBtn.addEventListener('click', () => void store.copyMarkdown(false));

    const copyCloseBtn = el(
      'button',
      {
        type: 'button',
        className: 'zp-pill-btn is-primary',
        disabled: s.annotations.length === 0,
        title: '复制结构化中文 Markdown 并关闭朱批模式',
      },
      '复制并关闭'
    );
    copyCloseBtn.addEventListener('click', () => void store.copyMarkdownAndClose(false));

    bar.append(handle, el('span', { className: 'zp-sep' }), pickBtn, listBtn, copyBtn, copyCloseBtn);

    if (store.bridge.canCaptureScreenshot) {
      const shotBtn = el(
        'button',
        { type: 'button', className: 'zp-pill-btn', title: '截取当前带批注标点的页面画面' },
        '截图'
      );
      shotBtn.addEventListener('click', () => void store.captureScreenshot());
      bar.appendChild(shotBtn);
    }

    const eyeBtn = el(
      'button',
      {
        type: 'button',
        className: `zp-icon-btn${s.hideMarkers ? ' is-active' : ''}`,
        title: s.hideMarkers ? '显示页面标点' : '暂时隐藏页面标点',
      },
      svgIcon(s.hideMarkers ? ICON_EYE_OFF : ICON_EYE)
    );
    eyeBtn.addEventListener('click', () => store.toggleHideMarkers());

    const gearBtn = el(
      'button',
      {
        type: 'button',
        className: `zp-icon-btn${s.drawerOpen && s.drawerTab === 'settings' ? ' is-active' : ''}`,
        title: '分类与导出设置',
      },
      svgIcon(ICON_GEAR)
    );
    gearBtn.addEventListener('click', () => {
      if (s.drawerOpen && s.drawerTab === 'settings') {
        store.setDrawer(false);
      } else {
        store.setDrawer(true, 'settings');
      }
    });

    const closeBtn = el(
      'button',
      { type: 'button', className: 'zp-icon-btn', title: '关闭朱批模式（Esc）' },
      svgIcon(ICON_CLOSE)
    );
    closeBtn.addEventListener('click', () => void store.setActive(false));

    bar.append(el('span', { className: 'zp-sep' }), eyeBtn, gearBtn, closeBtn);
    toolbarLayer.appendChild(bar);
  }

  function renderPopover() {
    const s = store.state;
    const editing = store.editingAnnotation();
    const draft = s.draft;

    if (!s.active || (!draft && !editing)) {
      popoverKey = '';
      popoverLayer.replaceChildren();
      return;
    }

    const nextKey = editing
      ? `edit:${editing.id}:${s.settings.categories.map((c) => c.id).join(',')}`
      : `draft:${draft!.kind}:${draft!.rect.x},${draft!.rect.y}:${s.settings.categories.map((c) => c.id).join(',')}`;

    if (nextKey === popoverKey && popoverLayer.firstElementChild) {
      return;
    }
    popoverKey = nextKey;
    popoverLayer.replaceChildren();

    let selectedCatId = editing ? editing.categoryId : s.settings.defaultCategoryId;
    if (!s.settings.categories.some((c) => c.id === selectedCatId)) {
      selectedCatId = s.settings.categories[0].id;
    }

    let cx = Math.round(s.viewportWidth / 2 - 188);
    let cy = Math.round(s.viewportHeight / 2 - 120);
    if (draft) {
      cx = draft.anchorClient.x + 14;
      cy = draft.anchorClient.y + 14;
    } else if (editing) {
      cx = editing.rect.x + editing.rect.width - s.scrollX + 14;
      cy = editing.rect.y - s.scrollY + 14;
    }
    const left = Math.max(12, Math.min(s.viewportWidth - 392, cx));
    const top = Math.max(12, Math.min(s.viewportHeight - 280, cy));

    let title = '';
    let sub = '';
    if (editing) {
      if (editing.kind === 'region' && editing.region) {
        title = `编辑 #${editing.seq} · 区域框选`;
        sub = `${editing.rect.width}×${editing.rect.height}px · 命中 ${editing.region.elements.length} 个元素`;
      } else {
        const fw = formatFrameworkBadge(editing.element?.framework);
        title = `编辑 #${editing.seq} · <${editing.element?.tagName ?? 'el'}>`;
        sub = fw ? `${fw} · ${editing.element?.selector ?? ''}` : editing.element?.selector ?? '';
      }
    } else if (draft) {
      if (draft.kind === 'region' && draft.region) {
        title = '新增区域批注';
        sub = `${draft.rect.width}×${draft.rect.height}px · 命中 ${draft.region.elements.length} 个元素`;
      } else {
        const fw = formatFrameworkBadge(draft.element?.framework);
        title = `新增元素批注 · <${draft.element?.tagName ?? 'el'}>`;
        sub = fw ? `${fw} · ${draft.element?.selector ?? ''}` : draft.element?.selector ?? '';
      }
    }

    const popover = el('div', {
      className: 'zp-popover',
      style: `left:${left}px;top:${top}px;`,
      role: 'dialog',
      tabindex: '-1',
      'aria-label': title,
    });

    const closeBtn = el(
      'button',
      { type: 'button', className: 'zp-icon-btn', title: '关闭（Esc）' },
      svgIcon(ICON_CLOSE, 14)
    );
    closeBtn.addEventListener('click', () => store.cancelPopover());

    const head = el(
      'div',
      { className: 'zp-popover-head' },
      el(
        'div',
        { className: 'zp-target-meta' },
        el('div', { className: 'zp-target-title' }, title),
        el('div', { className: 'zp-target-sub', title: sub }, sub)
      ),
      closeBtn
    );

    const catRow = el('div', { className: 'zp-cat-row', role: 'radiogroup', 'aria-label': '批注分类' });
    const chipMap = new Map<string, HTMLButtonElement>();
    const selectCat = (catId: string) => {
      selectedCatId = catId;
      for (const [id, btn] of chipMap) {
        btn.classList.toggle('is-selected', id === catId);
      }
    };

    s.settings.categories.forEach((cat, idx) => {
      const chip = el(
        'button',
        {
          type: 'button',
          className: `zp-cat-chip${selectedCatId === cat.id ? ' is-selected' : ''}`,
          style: `--zp-cat-color:${cat.color};`,
          title: idx < 9 ? `快捷键 Alt+${idx + 1}` : cat.name,
        },
        el('span', { className: 'zp-cat-swatch', style: `--zp-cat-color:${cat.color};` }),
        el('span', {}, cat.name)
      );
      chip.addEventListener('click', () => selectCat(cat.id));
      chipMap.set(cat.id, chip);
      catRow.appendChild(chip);
    });

    const textarea = el('textarea', {
      className: 'zp-textarea',
      placeholder: '写下这里的问题、要改成的效果或补充说明…',
    });
    textarea.value = editing ? editing.note : '';

    const handleSave = () => {
      if (!textarea.value.trim()) {
        store.notify('请填写批注内容', 'err');
        textarea.focus();
        return;
      }
      if (editing) {
        store.updateAnnotation(editing.id, selectedCatId, textarea.value);
      } else {
        store.saveDraft(selectedCatId, textarea.value);
      }
    };

    popover.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleSave();
        return;
      }
      if (e.altKey && e.key >= '1' && e.key <= '9') {
        const cat = s.settings.categories[Number(e.key) - 1];
        if (cat) {
          e.preventDefault();
          e.stopPropagation();
          selectCat(cat.id);
        }
      }
    });

    const btnGroup = el('div', { className: 'zp-btn-group' });
    if (editing) {
      const delBtn = el('button', { type: 'button', className: 'zp-link-btn is-danger' }, '删除');
      delBtn.addEventListener('click', () => store.deleteAnnotation(editing.id));
      btnGroup.appendChild(delBtn);
    }

    const cancelBtn = el('button', { type: 'button', className: 'zp-pill-btn' }, '取消');
    cancelBtn.addEventListener('click', () => store.cancelPopover());

    const saveBtn = el('button', { type: 'button', className: 'zp-pill-btn is-primary' }, '保存');
    saveBtn.addEventListener('click', handleSave);
    btnGroup.append(cancelBtn, saveBtn);

    const foot = el(
      'div',
      { className: 'zp-popover-foot' },
      el('span', { className: 'zp-hint' }, 'Ctrl+Enter 保存 · Alt+1~5 切分类'),
      btnGroup
    );

    const body = el('div', { className: 'zp-popover-body' }, catRow, textarea, foot);
    popover.append(head, body);
    popoverLayer.appendChild(popover);
    queueMicrotask(() => textarea.focus());
  }

  function renderDrawer() {
    drawerLayer.replaceChildren();
    const s = store.state;
    if (!s.active || !s.drawerOpen) return;

    const drawer = el('aside', { className: 'zp-drawer', 'aria-label': '朱批面板' });

    const listTab = el(
      'button',
      { type: 'button', className: `zp-tab-btn${s.drawerTab === 'list' ? ' is-active' : ''}` },
      `批注列表（${s.annotations.length}）`
    );
    listTab.addEventListener('click', () => store.setDrawer(true, 'list'));

    const settingsTab = el(
      'button',
      { type: 'button', className: `zp-tab-btn${s.drawerTab === 'settings' ? ' is-active' : ''}` },
      '分类与设置'
    );
    settingsTab.addEventListener('click', () => store.setDrawer(true, 'settings'));

    const closeBtn = el(
      'button',
      { type: 'button', className: 'zp-icon-btn', title: '收起面板' },
      svgIcon(ICON_CLOSE, 14)
    );
    closeBtn.addEventListener('click', () => store.setDrawer(false));

    drawer.appendChild(
      el(
        'div',
        { className: 'zp-drawer-head' },
        el('div', { className: 'zp-drawer-tabs' }, listTab, settingsTab),
        closeBtn
      )
    );

    if (s.drawerTab === 'list') {
      const catRow = el('div', { className: 'zp-cat-row' });
      const allChip = el(
        'button',
        {
          type: 'button',
          className: `zp-cat-chip${s.filterCategoryId === 'all' ? ' is-selected' : ''}`,
          style: '--zp-cat-color: var(--zp-accent);',
        },
        '全部'
      );
      allChip.addEventListener('click', () => store.setFilterCategory('all'));
      catRow.appendChild(allChip);

      for (const cat of s.settings.categories) {
        const count = s.annotations.filter((a) => a.categoryId === cat.id).length;
        const chip = el(
          'button',
          {
            type: 'button',
            className: `zp-cat-chip${s.filterCategoryId === cat.id ? ' is-selected' : ''}`,
            style: `--zp-cat-color:${cat.color};`,
          },
          el('span', { className: 'zp-cat-swatch', style: `--zp-cat-color:${cat.color};` }),
          el('span', {}, count > 0 ? `${cat.name} ${count}` : cat.name)
        );
        chip.addEventListener('click', () => store.setFilterCategory(cat.id));
        catRow.appendChild(chip);
      }

      const seg = el('div', { className: 'zp-seg' });
      const statuses: Array<{ value: 'all' | 'open' | 'resolved'; label: string }> = [
        { value: 'all', label: '全部' },
        { value: 'open', label: '待处理' },
        { value: 'resolved', label: '已解决' },
      ];
      for (const st of statuses) {
        const b = el(
          'button',
          { type: 'button', className: s.filterStatus === st.value ? 'is-active' : '' },
          st.label
        );
        b.addEventListener('click', () => store.setFilterStatus(st.value));
        seg.appendChild(b);
      }

      const statusRow = el('div', { className: 'zp-status-row' }, seg);
      if (s.annotations.length > 0) {
        const clearBtn = el('button', { type: 'button', className: 'zp-link-btn is-danger' }, '清空本页');
        clearBtn.addEventListener('click', () => store.clearAnnotations(false));
        statusRow.appendChild(clearBtn);
      }

      drawer.appendChild(el('div', { className: 'zp-drawer-filters' }, catRow, statusRow));

      const body = el('div', { className: 'zp-drawer-body' });
      const list = store.filteredAnnotations();
      if (list.length === 0) {
        const sub = el('div', { className: 'zp-empty-sub' });
        sub.innerHTML =
          '按住 <strong>Alt</strong> 单击选择元素，或按住 <strong>Alt</strong> 拖拽框选区域。<br/>悬停时可用 <strong>↑ / ↓</strong> 微调父子元素层级。';
        body.appendChild(
          el(
            'div',
            { className: 'zp-empty' },
            el('span', { className: 'zp-seal' }, '批'),
            el('div', { className: 'zp-empty-title' }, s.annotations.length === 0 ? '尚无批注' : '当前筛选下没有批注'),
            sub
          )
        );
      } else {
        for (const item of list) {
          const cat = findCategory(s.settings.categories, item.categoryId);
          const card = el('article', {
            className: `zp-card${item.status === 'resolved' ? ' is-resolved' : ''}`,
          });

          const headLeft = el(
            'div',
            { className: 'zp-card-left' },
            el('span', { className: 'zp-seq-tag', style: `--zp-cat-color:${cat.color};` }, `#${item.seq}`),
            el('span', { className: 'zp-cat-label', style: `--zp-cat-color:${cat.color};` }, cat.name),
            el('span', { className: 'zp-kind-tag' }, `· ${item.kind === 'region' ? '框选' : `<${item.element?.tagName ?? 'el'}>`}`)
          );
          card.appendChild(
            el('div', { className: 'zp-card-head' }, headLeft, item.status === 'resolved' ? el('span', { className: 'zp-kind-tag' }, '已解决') : null)
          );
          card.appendChild(el('div', { className: 'zp-card-note' }, item.note || '（无说明）'));

          if (item.kind === 'element' && item.element) {
            const fw = formatFrameworkBadge(item.element.framework);
            const selText = fw ? `${fw} · ${item.element.selector}` : item.element.selector;
            card.appendChild(el('div', { className: 'zp-card-selector', title: item.element.selector }, selText));
          } else if (item.kind === 'region' && item.region) {
            card.appendChild(
              el(
                'div',
                { className: 'zp-card-selector' },
                `区域 ${item.rect.width}×${item.rect.height}px · 命中 ${item.region.elements.length} 个元素`
              )
            );
          }

          const focusBtn = el('button', { type: 'button', className: 'zp-link-btn' }, '定位');
          focusBtn.addEventListener('click', () => store.focusAnnotation(item.id));
          const editBtn = el('button', { type: 'button', className: 'zp-link-btn' }, '编辑');
          editBtn.addEventListener('click', () => store.openEdit(item.id));
          const resolveBtn = el('button', { type: 'button', className: 'zp-link-btn' }, item.status === 'resolved' ? '重开' : '解决');
          resolveBtn.addEventListener('click', () => store.toggleResolved(item.id));
          const delBtn = el('button', { type: 'button', className: 'zp-link-btn is-danger' }, '删除');
          delBtn.addEventListener('click', () => store.deleteAnnotation(item.id));

          card.appendChild(el('div', { className: 'zp-card-actions' }, focusBtn, editBtn, resolveBtn, delBtn));
          body.appendChild(card);
        }
      }
      drawer.appendChild(body);

      const detailSeg = el('div', { className: 'zp-seg' });
      const details: Array<{ value: ExportDetail; label: string }> = [
        { value: 'compact', label: '精简' },
        { value: 'standard', label: '标准' },
        { value: 'detailed', label: '详尽' },
      ];
      for (const opt of details) {
        const b = el(
          'button',
          { type: 'button', className: s.settings.exportDetail === opt.value ? 'is-active' : '' },
          opt.label
        );
        b.addEventListener('click', () => store.updateExportDetail(opt.value));
        detailSeg.appendChild(b);
      }

      const dlBtn = el(
        'button',
        { type: 'button', className: 'zp-pill-btn', disabled: list.length === 0 },
        '下载 .md'
      );
      dlBtn.addEventListener('click', () => store.downloadMarkdown(true));

      const copyFilteredBtn = el(
        'button',
        {
          type: 'button',
          className: 'zp-pill-btn is-primary',
          style: 'flex:1;justify-content:center;',
          disabled: list.length === 0,
        },
        `复制当前筛选（${list.length}）`
      );
      copyFilteredBtn.addEventListener('click', () => void store.copyMarkdown(true));

      drawer.appendChild(
        el(
          'div',
          { className: 'zp-drawer-foot' },
          el('div', { className: 'zp-foot-row' }, el('span', { className: 'zp-hint' }, '导出档位'), detailSeg),
          el('div', { className: 'zp-foot-row' }, dlBtn, copyFilteredBtn)
        )
      );
    } else {
      const body = el('div', { className: 'zp-drawer-body' });

      // Category management
      const catSection = el('section', { className: 'zp-setting-group' }, el('div', { className: 'zp-setting-title' }, '批注分类管理'));
      for (const cat of s.settings.categories) {
        const left = el(
          'div',
          { style: 'display:flex;align-items:center;gap:8px;' },
          el('span', {
            className: 'zp-cat-swatch',
            style: `--zp-cat-color:${cat.color};width:12px;height:12px;border-radius:3px;`,
          }),
          el('span', {}, cat.name)
        );
        const row = el('div', { className: 'zp-cat-manage-item' }, left);
        if (s.settings.categories.length > 1) {
          const rmBtn = el('button', { type: 'button', className: 'zp-link-btn is-danger' }, '移除');
          rmBtn.addEventListener('click', () => store.removeCategory(cat.id));
          row.appendChild(rmBtn);
        }
        catSection.appendChild(row);
      }

      const nameInput = el('input', {
        type: 'text',
        className: 'zp-input',
        maxlength: '12',
        placeholder: '新增分类名（如：文案、交互、性能）',
      });
      nameInput.value = newCatName;
      nameInput.addEventListener('input', () => {
        newCatName = nameInput.value;
      });
      const submitNewCat = () => {
        if (store.addCategory(newCatName, newCatColor)) {
          newCatName = '';
        }
      };
      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submitNewCat();
      });

      const swatches = el('div', { className: 'zp-swatches' });
      for (const hex of PALETTE_SWATCHES) {
        const sw = el('button', {
          type: 'button',
          className: `zp-swatch-btn${newCatColor === hex ? ' is-selected' : ''}`,
          style: `background:${hex};`,
          title: hex,
        });
        sw.addEventListener('click', () => {
          newCatColor = hex;
          renderDrawer();
        });
        swatches.appendChild(sw);
      }

      const addBtn = el('button', { type: 'button', className: 'zp-pill-btn' }, '添加分类');
      addBtn.addEventListener('click', submitNewCat);
      catSection.appendChild(el('div', { className: 'zp-cat-add-form' }, nameInput, swatches, addBtn));
      body.appendChild(catSection);

      // Preferences
      const prefSection = el('section', { className: 'zp-setting-group' }, el('div', { className: 'zp-setting-title' }, '外观与导出偏好'));

      const lightBtn = el('button', { type: 'button', className: s.settings.theme === 'light' ? 'is-active' : '' }, '宣纸浅色');
      lightBtn.addEventListener('click', () => store.setTheme('light'));
      const darkBtn = el('button', { type: 'button', className: s.settings.theme === 'dark' ? 'is-active' : '' }, '松墨深色');
      darkBtn.addEventListener('click', () => store.setTheme('dark'));
      prefSection.appendChild(
        el('div', { className: 'zp-foot-row' }, el('span', {}, '界面色调'), el('div', { className: 'zp-seg' }, lightBtn, darkBtn))
      );

      const groupCb = el('input', { type: 'checkbox' });
      groupCb.checked = s.settings.groupByCategory;
      groupCb.addEventListener('change', () => store.toggleGroupByCategory());
      prefSection.appendChild(el('label', { className: 'zp-toggle-row' }, el('span', {}, '导出 Markdown 按分类分组'), groupCb));

      const clearCb = el('input', { type: 'checkbox' });
      clearCb.checked = s.settings.clearAfterCopy;
      clearCb.addEventListener('change', () => store.toggleClearAfterCopy());
      prefSection.appendChild(
        el('label', { className: 'zp-toggle-row' }, el('span', {}, '复制 Markdown 后自动清除已复制批注'), clearCb)
      );

      if (options.allowLauncher) {
        const launcherCb = el('input', { type: 'checkbox' });
        launcherCb.checked = s.settings.showLauncher;
        launcherCb.addEventListener('change', () => store.toggleShowLauncher());
        prefSection.appendChild(
          el('label', { className: 'zp-toggle-row' }, el('span', {}, '未开启时显示右下角「批」印章'), launcherCb)
        );
      }

      body.appendChild(prefSection);

      // Shortcuts
      const helpText = el('div', { className: 'zp-hint', style: 'line-height:1.8;' });
      helpText.innerHTML =
        '• <strong>Alt + Shift + A</strong> / ScriptCat 菜单：开启或关闭<br/>' +
        '• <strong>Alt + 单击</strong>：选中单个 DOM 元素并批注<br/>' +
        '• <strong>Alt + 拖拽</strong>：拉框选择页面区域并批注<br/>' +
        '• <strong>Alt + ↑ / ↓</strong>：微调父/子元素层级<br/>' +
        '• <strong>Alt + 1~5</strong>：弹窗中快速切换分类<br/>' +
        '• <strong>Ctrl + Enter</strong>：保存当前批注<br/>' +
        '• <strong>Esc</strong>：逐层关闭弹窗 / 退出朱批模式';
      body.appendChild(
        el('section', { className: 'zp-setting-group' }, el('div', { className: 'zp-setting-title' }, '快捷操作说明'), helpText)
      );

      drawer.appendChild(body);
    }

    drawerLayer.appendChild(drawer);
  }

  function renderToast() {
    toastLayer.replaceChildren();
    const t = store.state.toast;
    if (!t) return;
    toastLayer.appendChild(
      el(
        'div',
        {
          className: `zp-toast${t.tone === 'ok' ? ' is-ok' : t.tone === 'err' ? ' is-err' : ''}`,
          role: 'status',
        },
        t.text
      )
    );
  }

  function render(areas: Set<RenderArea>) {
    root.setAttribute('data-theme', store.state.settings.theme);
    const all = areas.has('all');
    if (all || areas.has('launcher')) renderLauncher();
    if (all || areas.has('overlay')) renderOverlay();
    if (all || areas.has('toolbar')) renderToolbar();
    if (all || areas.has('popover')) renderPopover();
    if (all || areas.has('drawer')) renderDrawer();
    if (all || areas.has('toast')) renderToast();
  }

  const unsub = store.subscribe(render);

  function pickElementAt(clientX: number, clientY: number): Element | null {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const node of stack) {
      if (isZhupiElement(node)) continue;
      if (node.tagName.toLowerCase() === 'html') continue;
      return node;
    }
    return null;
  }

  function scheduleSuppressClick() {
    suppressNextClick = true;
    if (suppressClickTimer !== null) window.clearTimeout(suppressClickTimer);
    suppressClickTimer = window.setTimeout(() => {
      suppressNextClick = false;
      suppressClickTimer = null;
    }, 180);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!store.state.active) return;

    if (e.key === 'Alt') {
      if (!store.state.altPressed) {
        altUsedForPick = false;
        store.setAltPressed(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (store.state.draft || store.state.editingId) {
        e.preventDefault();
        e.stopPropagation();
        store.cancelPopover();
        return;
      }
      if (dragAnchor) {
        e.preventDefault();
        e.stopPropagation();
        dragAnchor = null;
        store.setDragRect(null);
        return;
      }
      if (store.state.drawerOpen) {
        e.preventDefault();
        e.stopPropagation();
        store.setDrawer(false);
        return;
      }
      if (store.state.pickLocked) {
        e.preventDefault();
        e.stopPropagation();
        store.togglePickLock();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      void store.setActive(false);
      return;
    }

    if (store.isPicking() && store.state.hover && !dragAnchor) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        altUsedForPick = true;
        store.stepHoverParent();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        altUsedForPick = true;
        store.stepHoverChild();
      }
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (!store.state.active) return;
    if (e.key === 'Alt') {
      if (altUsedForPick) e.preventDefault();
      altUsedForPick = false;
      store.setAltPressed(false);
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!store.state.active) return;
    if (e.altKey !== store.state.altPressed) {
      store.setAltPressed(e.altKey);
    }

    if (dragAnchor) {
      const curPageX = e.clientX + window.scrollX;
      const curPageY = e.clientY + window.scrollY;
      const dx = Math.abs(e.clientX - dragAnchor.clientX);
      const dy = Math.abs(e.clientY - dragAnchor.clientY);
      if (dx >= 6 || dy >= 6) {
        altUsedForPick = true;
        store.setDragRect({
          x: Math.round(Math.min(dragAnchor.pageX, curPageX)),
          y: Math.round(Math.min(dragAnchor.pageY, curPageY)),
          width: Math.round(Math.abs(curPageX - dragAnchor.pageX)),
          height: Math.round(Math.abs(curPageY - dragAnchor.pageY)),
        });
      }
      return;
    }

    if (!store.isPicking()) return;
    if (isZhupiElement(e.target)) {
      store.updateHoverElement(null);
      return;
    }
    const target = pickElementAt(e.clientX, e.clientY);
    if (target && target !== store.state.hover?.el) {
      store.updateHoverElement(target, true);
    }
  };

  const onMouseDown = (e: MouseEvent) => {
    if (!store.state.active || !store.isPicking()) return;
    if (e.button !== 0 || isZhupiElement(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    altUsedForPick = true;
    dragAnchor = {
      clientX: e.clientX,
      clientY: e.clientY,
      pageX: e.clientX + window.scrollX,
      pageY: e.clientY + window.scrollY,
      startEl: store.state.hover?.el ?? pickElementAt(e.clientX, e.clientY),
    };
  };

  const onMouseUp = (e: MouseEvent) => {
    if (!dragAnchor) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const anchor = dragAnchor;
    dragAnchor = null;
    scheduleSuppressClick();

    const dx = Math.abs(e.clientX - anchor.clientX);
    const dy = Math.abs(e.clientY - anchor.clientY);
    if (dx >= 6 || dy >= 6) {
      const curPageX = e.clientX + window.scrollX;
      const curPageY = e.clientY + window.scrollY;
      store.startRegionDraft(
        {
          x: Math.round(Math.min(anchor.pageX, curPageX)),
          y: Math.round(Math.min(anchor.pageY, curPageY)),
          width: Math.max(8, Math.round(Math.abs(curPageX - anchor.pageX))),
          height: Math.max(8, Math.round(Math.abs(curPageY - anchor.pageY))),
        },
        { x: e.clientX, y: e.clientY }
      );
      return;
    }

    store.setDragRect(null);
    const pickedEl = anchor.startEl ?? pickElementAt(e.clientX, e.clientY);
    if (pickedEl) {
      store.startElementDraft(pickedEl, { x: e.clientX, y: e.clientY });
    }
  };

  const onClickCapture = (e: MouseEvent) => {
    if (!store.state.active || isZhupiElement(e.target)) return;
    if (suppressNextClick || store.isPicking()) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  };

  const onWindowBlur = () => {
    store.setAltPressed(false);
    dragAnchor = null;
    store.setDragRect(null);
  };

  const onScroll = () => {
    if (!store.state.active || scrollRaf !== null) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      store.syncViewport();
    });
  };

  const onResize = () => {
    if (!store.state.active) return;
    store.syncViewport();
    store.reanchorAll();
  };

  const onRouteChange = () => {
    if (store.state.active) void store.checkPageChanged();
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('mousedown', onMouseDown, true);
  window.addEventListener('mouseup', onMouseUp, true);
  window.addEventListener('click', onClickCapture, true);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('popstate', onRouteChange);
  window.addEventListener('hashchange', onRouteChange);
  window.addEventListener('urlchange', onRouteChange);
  const hrefPollTimer = window.setInterval(onRouteChange, 1500);

  void store.init();
  render(new Set<RenderArea>(['all']));

  return () => {
    unsub();
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('mousemove', onMouseMove, true);
    window.removeEventListener('mousedown', onMouseDown, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    window.removeEventListener('click', onClickCapture, true);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('popstate', onRouteChange);
    window.removeEventListener('hashchange', onRouteChange);
    window.removeEventListener('urlchange', onRouteChange);
    window.clearInterval(hrefPollTimer);
    if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
    if (suppressClickTimer !== null) window.clearTimeout(suppressClickTimer);
    root.remove();
  };
}
