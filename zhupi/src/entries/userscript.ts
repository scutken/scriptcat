import { createUserscriptBridge } from '../core/runtime';
import { createUserscriptStorageAdapter } from '../core/storage';
import { mountZhupi, type ZhupiInstance } from '../ui/mount';

declare const GM_registerMenuCommand:
  | undefined
  | ((name: string, callback: () => void) => number | void);

declare global {
  interface Window {
    __ZHUPI_US_INSTANCE__?: ZhupiInstance;
  }
}

function bootstrapUserscript() {
  if (window.top !== window.self) return;
  if (window.__ZHUPI_US_INSTANCE__) return;

  const instance = mountZhupi({
    storage: createUserscriptStorageAdapter(),
    bridge: createUserscriptBridge(),
    allowLauncher: true,
    startActive: false,
  });

  window.__ZHUPI_US_INSTANCE__ = instance;

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('开启 / 关闭朱批模式', () => {
      void instance.store.toggleActive();
    });
    GM_registerMenuCommand('显示 / 隐藏右下角「批」印章', () => {
      instance.store.toggleShowLauncher();
    });
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        void instance.store.toggleActive();
      }
    },
    true
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapUserscript, { once: true });
} else {
  bootstrapUserscript();
}
