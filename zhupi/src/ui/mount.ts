import { ZHUPI_HOST_ID } from '../core/inspector';
import { createZhupiStore, type ZhupiStore } from '../core/store';
import type { StorageAdapter } from '../core/storage';
import type { HostBridge } from '../core/types';
import { renderZhupiApp } from './app';
import cssText from './styles.css?inline';

export interface ZhupiInstance {
  store: ZhupiStore;
  destroy(): void;
}

/**
 * 从宿主页面中查找已有带 nonce 的样式节点，供回退注入 <style> 时复用。
 * 现代浏览器在 CSP 解析后会自动隐藏 getAttribute('nonce')（返回空串），
 * 但 IDL 属性 .nonce 仍保留原始值，因此优先读取 .nonce，再回退到属性读取以兼容模拟环境。
 */
function findStyleNonce(): string | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    'style[nonce], link[rel="stylesheet"][nonce]'
  );
  for (const node of candidates) {
    const idlNonce = (node as HTMLStyleElement | HTMLLinkElement).nonce;
    const nonce = idlNonce || node.getAttribute('nonce');
    if (nonce) return nonce;
  }
  return null;
}

/**
 * 向 ShadowRoot 挂载朱批样式：
 * 1. 优先使用 Constructable Stylesheets（adoptedStyleSheets），它走 CSSOM 而非内联 <style> 解析，
 *    可彻底免疫严格 CSP（如 style-src 'nonce-...'、default-src 'none'）；
 * 2. 若运行环境不支持或 replaceSync / 赋值抛错（如旧浏览器或部分 happy-dom 场景），
 *    安全回退到 <style> 标签注入，并尽量复用宿主页面已有的 nonce。
 */
function attachShadowStyles(shadow: ShadowRoot, css: string): void {
  if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in shadow) {
    try {
      const sheet = new CSSStyleSheet();
      if (typeof sheet.replaceSync === 'function') {
        sheet.replaceSync(css);
        shadow.adoptedStyleSheets = [sheet];
        return;
      }
    } catch {
      // 某些环境虽声明了 CSSStyleSheet 或 adoptedStyleSheets，但调用 replaceSync 或赋值会抛错，回退到 <style>
    }
  }

  const styleEl = document.createElement('style');
  const nonce = findStyleNonce();
  if (nonce) {
    styleEl.setAttribute('nonce', nonce);
    styleEl.nonce = nonce;
  }
  styleEl.textContent = css;
  shadow.appendChild(styleEl);
}

export function mountZhupi(options: {
  storage: StorageAdapter;
  bridge: HostBridge;
  allowLauncher?: boolean;
  startActive?: boolean;
}): ZhupiInstance {
  const existing = document.getElementById(ZHUPI_HOST_ID);
  if (existing) existing.remove();

  const host = document.createElement('div');
  host.id = ZHUPI_HOST_ID;
  host.setAttribute('data-zhupi-root', 'true');
  const shadow = host.attachShadow({ mode: 'open' });

  attachShadowStyles(shadow, cssText);

  const container = document.createElement('div');
  shadow.appendChild(container);
  (document.documentElement || document.body).appendChild(host);

  const store = createZhupiStore(options.storage, options.bridge);
  const cleanup = renderZhupiApp(container, store, {
    allowLauncher: options.allowLauncher ?? false,
  });

  if (options.startActive) {
    void store.setActive(true);
  }

  return {
    store,
    destroy() {
      cleanup();
      host.remove();
    },
  };
}
