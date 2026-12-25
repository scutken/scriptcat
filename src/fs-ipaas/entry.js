import {
  copyToClipboard,
  createSettingsManager,
  isDarkMode,
  observeThemeMode,
  showToast,
} from './settings.js';
import { createWorkflowList } from './workflow-list.js';
import { createVarDebugger } from './var-debugger.js';

const settingsManager = createSettingsManager();

const varDebugger = createVarDebugger({
  getSettings: settingsManager.getSettings,
  subscribeSettings: settingsManager.subscribe,
  isDarkMode,
  observeThemeMode,
  copyToClipboard,
  showToast,
});

// document-start: 安装轻量网络钩子（禁用时快速直通，零克隆零解析）
varDebugger.installHooks();

let uiMounted = false;
let workflowList = null;

function registerMenus() {
  if (typeof GM_registerMenuCommand !== 'function') return;

  GM_registerMenuCommand('打开设置 (Alt+Shift+P)', () => {
    settingsManager.openPanel();
  });

  GM_registerMenuCommand('切换流程变量调试器', () => {
    const nextEnabled = !settingsManager.getSettings().varDebugEnabled;
    settingsManager.updateSettings({ varDebugEnabled: nextEnabled });
    showToast(nextEnabled ? '流程变量调试器已开启' : '流程变量调试器已关闭');
  });

  GM_registerMenuCommand('查看最近捕获变量', () => {
    if (!settingsManager.getSettings().varDebugEnabled) {
      showToast('请先开启「流程变量调试器」');
      return;
    }
    if (!varDebugger.openDrawer()) {
      showToast('暂无捕获的调试变量');
    }
  });

  GM_registerMenuCommand('恢复默认设置', () => {
    settingsManager.resetSettings();
    showToast('已恢复默认设置');
  });
}

function handleHotkey(event) {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
  const isKeyP = event.code === 'KeyP' || (event.key && event.key.toLowerCase() === 'p');
  if (!isKeyP) return;
  event.preventDefault();
  settingsManager.togglePanel();
}

function mountUI() {
  if (uiMounted || !document.body) return;
  uiMounted = true;

  workflowList = createWorkflowList({
    getSettings: settingsManager.getSettings,
    subscribeSettings: settingsManager.subscribe,
    openSettings: settingsManager.openPanel,
    copyToClipboard,
    showToast,
  });
  workflowList.mount();
  varDebugger.mountUI();

  window.addEventListener('keydown', handleHotkey);
  registerMenus();
}

if (document.body) {
  mountUI();
} else if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountUI, { once: true });
} else {
  window.addEventListener('load', mountUI, { once: true });
}
