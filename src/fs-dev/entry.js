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
