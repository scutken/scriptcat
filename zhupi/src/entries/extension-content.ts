import { createExtensionBridge } from '../core/runtime';
import { createChromeStorageAdapter } from '../core/storage';
import { mountZhupi, type ZhupiInstance } from '../ui/mount';

declare global {
  interface Window {
    __ZHUPI_EXT_INSTANCE__?: ZhupiInstance;
  }
}

function bootstrapExtension() {
  if (window.top !== window.self) return;

  if (window.__ZHUPI_EXT_INSTANCE__) {
    void window.__ZHUPI_EXT_INSTANCE__.store.toggleActive();
    return;
  }

  const instance = mountZhupi({
    storage: createChromeStorageAdapter(),
    bridge: createExtensionBridge(),
    allowLauncher: false,
    startActive: true,
  });

  window.__ZHUPI_EXT_INSTANCE__ = instance;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'ZHUPI_TOGGLE') {
      void instance.store.toggleActive().then(() => {
        sendResponse({ ok: true, active: instance.store.state.active });
      });
      return true;
    }
    return false;
  });
}

bootstrapExtension();
