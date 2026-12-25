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
