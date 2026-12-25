import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZHUPI_HOST_ID } from '../src/core/inspector';
import { loadPageAnnotations, type StorageAdapter } from '../src/core/storage';
import type { HostBridge } from '../src/core/types';
import { mountZhupi, type ZhupiInstance } from '../src/ui/mount';

// Vitest 默认禁用 CSS 处理，styles.css?inline 会被解析为空串；显式 mock 以断言样式正文被完整传入两条注入路径
vi.mock('../src/ui/styles.css?inline', () => ({
  default: '.zp-root{all:initial;}',
}));

function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return (map.get(key) as T) ?? null;
    },
    async set<T>(key: string, value: T) {
      map.set(key, value);
    },
  };
}

describe('zhupi vanilla Shadow DOM UI and Alt interactions', () => {
  let instance: ZhupiInstance | null = null;
  let copied = '';

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="demo-card" style="width:200px;height:100px;">
        <button id="demo-btn">提交</button>
      </div>
    `;
    copied = '';
    const btn = document.getElementById('demo-btn')!;
    btn.getBoundingClientRect = () =>
      ({ left: 20, top: 30, width: 80, height: 32, right: 100, bottom: 62, x: 20, y: 30, toJSON() {} }) as DOMRect;

    document.elementsFromPoint = () => [btn, document.getElementById('demo-card')!, document.body];
  });

  afterEach(() => {
    instance?.destroy();
    instance = null;
  });

  it('hides corner launcher by default, opens via toggle, supports Alt+click / Alt+drag and auto-clears after full Markdown copy', async () => {
    const storage = createMemoryStorage();
    const bridge: HostBridge = {
      mode: 'userscript',
      canCaptureScreenshot: false,
      async copyText(text: string) {
        copied = text;
        return true;
      },
    };

    instance = mountZhupi({ storage, bridge, allowLauncher: true, startActive: false });
    const host = document.getElementById(ZHUPI_HOST_ID)!;
    expect(host).toBeTruthy();
    const shadow = host.shadowRoot!;

    // Corner launcher is hidden by default
    expect(shadow.querySelector('.zp-launcher')).toBeNull();
    expect(shadow.querySelector('.zp-toolbar')).toBeNull();

    // User can optionally enable corner launcher
    instance.store.toggleShowLauncher();
    expect(shadow.querySelector('.zp-launcher')).toBeTruthy();

    // Toggle active (simulating menu command or Alt+Shift+A)
    await instance.store.toggleActive();
    expect(instance.store.state.active).toBe(true);
    expect(shadow.querySelector('.zp-toolbar')).toBeTruthy();
    expect(shadow.querySelector('.zp-launcher')).toBeNull();

    // 设置面板展示最新开关文案且默认开启
    instance.store.setDrawer(true, 'settings');
    expect(shadow.querySelector('.zp-drawer')?.textContent).toContain('复制 Markdown 后自动清除已复制批注');
    expect(instance.store.state.settings.clearAfterCopy).toBe(true);
    instance.store.setDrawer(false);

    // Hold Alt + click element
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 40, clientY: 40, altKey: true }));
    window.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 40, clientY: 40, altKey: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 40, clientY: 40, altKey: true }));

    expect(instance.store.state.draft?.kind).toBe('element');
    expect(instance.store.state.draft?.element?.selector).toBe('#demo-btn');
    expect(shadow.querySelector('.zp-popover')).toBeTruthy();

    // Save with category "style"
    instance.store.saveDraft('style', '按钮边距偏窄');
    expect(instance.store.state.annotations.length).toBe(1);
    expect(instance.store.state.annotations[0].categoryId).toBe('style');
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(1);

    // Hold Alt + drag box (>6px)
    window.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 10, clientY: 10, altKey: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160, clientY: 120, altKey: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 160, clientY: 120, altKey: true }));

    expect(instance.store.state.draft?.kind).toBe('region');
    expect(instance.store.state.draft?.rect.width).toBe(150);
    expect(instance.store.state.draft?.rect.height).toBe(110);

    instance.store.saveDraft('bug', '卡片区域布局重叠');
    expect(instance.store.state.annotations.length).toBe(2);
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(2);

    // 模拟已解决批注 + 抽屉残留仅待处理筛选 + 打开编辑与高亮态，验证工具栏全量复制不受抽屉状态干扰且彻底清理状态
    const [first, second] = instance.store.state.annotations;
    instance.store.toggleResolved(second.id);
    instance.store.setFilterStatus('open');
    instance.store.focusAnnotation(first.id);
    instance.store.openEdit(first.id);
    expect(instance.store.state.editingId).toBe(first.id);
    expect(instance.store.state.highlightId).toBe(first.id);
    expect(shadow.querySelector('.zp-popover')).toBeTruthy();

    // Export Markdown (full)
    await instance.store.copyMarkdown(false);
    expect(copied).toContain('## 分类：缺陷（1）');
    expect(copied).toContain('## 分类：样式（1）');
    expect(copied).toContain('按钮边距偏窄');
    expect(copied).toContain('卡片区域布局重叠');

    // 默认开启 clearAfterCopy，复制成功后清空批注数组、标点、编辑高亮态与持久化存储
    expect(instance.store.state.annotations).toEqual([]);
    expect(instance.store.state.editingId).toBeNull();
    expect(instance.store.state.highlightId).toBeNull();
    expect(instance.store.state.draft).toBeNull();
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(0);
    expect(shadow.querySelector('.zp-popover')).toBeNull();
    expect(await loadPageAnnotations(storage)).toEqual([]);
    expect(instance.store.state.toast?.text).toBe('已复制 2 条批注并清除');
    expect(instance.store.state.toast?.tone).toBe('ok');
  });

  it('clears only copied filtered annotations on drawer copyMarkdown(true) and syncs editing/highlight state', async () => {
    const storage = createMemoryStorage();
    const bridge: HostBridge = {
      mode: 'userscript',
      canCaptureScreenshot: false,
      async copyText(text: string) {
        copied = text;
        return true;
      },
    };

    instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: true });
    await instance.store.setActive(true);
    const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
    const btn = document.getElementById('demo-btn')!;

    instance.store.startElementDraft(btn, { x: 40, y: 40 });
    instance.store.saveDraft('style', '样式需要调整');
    instance.store.startElementDraft(btn, { x: 50, y: 50 });
    instance.store.saveDraft('bug', '点击无响应');
    expect(instance.store.state.annotations.length).toBe(2);

    const styleItem = instance.store.state.annotations[0];
    const bugItem = instance.store.state.annotations[1];

    // 仅筛选 style 分类，且编辑与高亮都指向命中被复制的 style 项
    instance.store.setFilterCategory('style');
    instance.store.focusAnnotation(styleItem.id);
    instance.store.openEdit(styleItem.id);

    await instance.store.copyMarkdown(true);

    expect(copied).toContain('样式需要调整');
    expect(copied).not.toContain('点击无响应');
    expect(instance.store.state.annotations.map((a) => a.id)).toEqual([bugItem.id]);
    expect(instance.store.state.editingId).toBeNull();
    expect(instance.store.state.highlightId).toBeNull();
    expect(instance.store.state.toast?.text).toBe('已复制 1 条批注并清除');
    expect((await loadPageAnnotations(storage)).map((a) => a.id)).toEqual([bugItem.id]);

    // 切回全部分类后，未命中的 bug 批注标点仍正常显示
    instance.store.setFilterCategory('all');
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(1);
  });

  it('preserves annotations when copyText fails', async () => {
    const storage = createMemoryStorage();
    const bridge: HostBridge = {
      mode: 'userscript',
      canCaptureScreenshot: false,
      async copyText() {
        return false;
      },
    };

    instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: true });
    await instance.store.setActive(true);
    const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
    const btn = document.getElementById('demo-btn')!;

    instance.store.startElementDraft(btn, { x: 40, y: 40 });
    instance.store.saveDraft('bug', '复制失败不应清除');
    expect(instance.store.state.annotations.length).toBe(1);

    await instance.store.copyMarkdown(false);
    expect(instance.store.state.annotations.length).toBe(1);
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(1);
    expect((await loadPageAnnotations(storage)).length).toBe(1);
    expect(instance.store.state.toast?.tone).toBe('err');
  });

  it('preserves annotations after manually disabling clearAfterCopy', async () => {
    const storage = createMemoryStorage();
    const bridge: HostBridge = {
      mode: 'userscript',
      canCaptureScreenshot: false,
      async copyText(text: string) {
        copied = text;
        return true;
      },
    };

    instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: true });
    await instance.store.setActive(true);
    const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
    const btn = document.getElementById('demo-btn')!;

    instance.store.toggleClearAfterCopy();
    expect(instance.store.state.settings.clearAfterCopy).toBe(false);

    instance.store.startElementDraft(btn, { x: 40, y: 40 });
    instance.store.saveDraft('feature', '保留批注不清除');
    expect(instance.store.state.annotations.length).toBe(1);

    await instance.store.copyMarkdown(false);
    expect(copied).toContain('保留批注不清除');
    expect(instance.store.state.annotations.length).toBe(1);
    expect(shadow.querySelectorAll('.zp-pin').length).toBe(1);
    expect((await loadPageAnnotations(storage)).length).toBe(1);
    expect(instance.store.state.toast?.text).toBe('已复制 1 条批注（Markdown）');
    expect(instance.store.state.toast?.tone).toBe('ok');
  });

  it('prefers adoptedStyleSheets over <style> injection when supported', () => {
    const replaced: string[] = [];
    const OriginalCSSStyleSheet = globalThis.CSSStyleSheet;
    class FakeCSSStyleSheet {
      cssText = '';
      replaceSync(text: string) {
        this.cssText = text;
        replaced.push(text);
      }
    }
    vi.stubGlobal('CSSStyleSheet', FakeCSSStyleSheet);

    try {
      const storage = createMemoryStorage();
      const bridge: HostBridge = {
        mode: 'userscript',
        canCaptureScreenshot: false,
        async copyText() {
          return true;
        },
      };

      instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: false });
      const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;

      expect(replaced.length).toBe(1);
      expect(replaced[0]).toContain('.zp-root');
      expect(shadow.adoptedStyleSheets.length).toBe(1);
      expect(shadow.querySelector('style')).toBeNull();
    } finally {
      vi.stubGlobal('CSSStyleSheet', OriginalCSSStyleSheet);
    }
  });

  it('falls back to <style> and reuses host page nonce when CSSStyleSheet is unavailable', () => {
    const OriginalCSSStyleSheet = globalThis.CSSStyleSheet;
    const hostStyle = document.createElement('style');
    hostStyle.setAttribute('nonce', 'host-nonce-attr');
    document.head.appendChild(hostStyle);
    vi.stubGlobal('CSSStyleSheet', undefined);

    try {
      const storage = createMemoryStorage();
      const bridge: HostBridge = {
        mode: 'userscript',
        canCaptureScreenshot: false,
        async copyText() {
          return true;
        },
      };

      instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: false });
      const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
      const injected = shadow.querySelector('style');

      expect(injected).toBeTruthy();
      expect(injected!.textContent).toContain('.zp-root');
      expect(injected!.getAttribute('nonce')).toBe('host-nonce-attr');
      expect(injected!.nonce).toBe('host-nonce-attr');
    } finally {
      hostStyle.remove();
      vi.stubGlobal('CSSStyleSheet', OriginalCSSStyleSheet);
    }
  });

  it('falls back to <style> and reads hidden IDL nonce when replaceSync throws', () => {
    const OriginalCSSStyleSheet = globalThis.CSSStyleSheet;
    const hostStyle = document.createElement('style');
    // 模拟现代浏览器隐藏 nonce 属性后的状态：attribute 为空串，IDL .nonce 保留真实值
    hostStyle.setAttribute('nonce', '');
    Object.defineProperty(hostStyle, 'nonce', { value: 'idl-hidden-nonce', configurable: true });
    document.head.appendChild(hostStyle);

    class ThrowingCSSStyleSheet {
      replaceSync() {
        throw new Error('replaceSync blocked');
      }
    }
    vi.stubGlobal('CSSStyleSheet', ThrowingCSSStyleSheet);

    try {
      const storage = createMemoryStorage();
      const bridge: HostBridge = {
        mode: 'userscript',
        canCaptureScreenshot: false,
        async copyText() {
          return true;
        },
      };

      instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: false });
      const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
      const injected = shadow.querySelector('style');

      expect(injected).toBeTruthy();
      expect(injected!.textContent).toContain('.zp-root');
      expect(injected!.getAttribute('nonce')).toBe('idl-hidden-nonce');
      expect(injected!.nonce).toBe('idl-hidden-nonce');
    } finally {
      hostStyle.remove();
      vi.stubGlobal('CSSStyleSheet', OriginalCSSStyleSheet);
    }
  });

  it('applies inline styles via CSSOM setProperty instead of setAttribute("style")', async () => {
    const setPropSpy = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    const setAttrSpy = vi.spyOn(Element.prototype, 'setAttribute');
    try {
      const storage = createMemoryStorage();
      const bridge: HostBridge = {
        mode: 'userscript',
        canCaptureScreenshot: false,
        async copyText() {
          return true;
        },
      };

      instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: true });
      await instance.store.setActive(true);
      const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;
      const toolbar = shadow.querySelector<HTMLElement>('.zp-toolbar')!;

      expect(toolbar).toBeTruthy();
      expect(toolbar.style.left).toBe('50%');
      expect(toolbar.style.bottom).toBe('18px');
      expect(toolbar.style.transform).toBe('translateX(-50%)');
      expect(setPropSpy).toHaveBeenCalledWith('left', '50%', '');
      expect(setPropSpy).toHaveBeenCalledWith('bottom', '18px', '');
      expect(setPropSpy).toHaveBeenCalledWith('transform', 'translateX(-50%)', '');
      // el() 不再把整段 raw style 字符串直接传给 setAttribute('style', ...)
      const rawStyleAttrCalls = setAttrSpy.mock.calls.filter(
        ([name, value]) => name === 'style' && value === 'left:50%;bottom:18px;transform:translateX(-50%);'
      );
      expect(rawStyleAttrCalls).toEqual([]);
    } finally {
      setPropSpy.mockRestore();
      setAttrSpy.mockRestore();
    }
  });

  it('renames toolbar copy button to 复制, adds 复制并关闭, and handles success/failure correctly', async () => {
    const storage = createMemoryStorage();
    let shouldSucceed = true;
    const bridge: HostBridge = {
      mode: 'userscript',
      canCaptureScreenshot: false,
      async copyText(text: string) {
        if (!shouldSucceed) return false;
        copied = text;
        return true;
      },
    };

    instance = mountZhupi({ storage, bridge, allowLauncher: false, startActive: true });
    await instance.store.setActive(true);
    const shadow = document.getElementById(ZHUPI_HOST_ID)!.shadowRoot!;

    const getToolbarBtn = (label: string) =>
      Array.from(shadow.querySelectorAll<HTMLButtonElement>('.zp-toolbar button')).find(
        (b) => b.textContent?.trim() === label
      );

    expect(getToolbarBtn('复制 Markdown')).toBeUndefined();
    const copyBtnEmpty = getToolbarBtn('复制');
    const copyCloseBtnEmpty = getToolbarBtn('复制并关闭');
    expect(copyBtnEmpty).toBeTruthy();
    expect(copyCloseBtnEmpty).toBeTruthy();
    expect(copyBtnEmpty!.disabled).toBe(true);
    expect(copyCloseBtnEmpty!.disabled).toBe(true);
    expect(copyCloseBtnEmpty!.classList.contains('is-primary')).toBe(true);
    expect(copyBtnEmpty!.classList.contains('is-primary')).toBe(false);

    // Add one annotation and verify both buttons enable
    const btn = document.getElementById('demo-btn')!;
    instance.store.startElementDraft(btn, { x: 40, y: 40 });
    instance.store.saveDraft('bug', '按钮文字需缩短');

    const copyBtn = getToolbarBtn('复制')!;
    const copyCloseBtn = getToolbarBtn('复制并关闭')!;
    expect(copyBtn.disabled).toBe(false);
    expect(copyCloseBtn.disabled).toBe(false);

    // When copy fails, 复制并关闭 keeps toolbar open and preserves annotations
    shouldSucceed = false;
    copyCloseBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(instance.store.state.active).toBe(true);
    expect(shadow.querySelector('.zp-toolbar')).toBeTruthy();
    expect(instance.store.state.annotations.length).toBe(1);
    expect(instance.store.state.toast?.tone).toBe('err');

    // When copy succeeds, 复制并关闭 copies, clears annotations, closes toolbar, and keeps ok toast visible
    shouldSucceed = true;
    getToolbarBtn('复制并关闭')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(copied).toContain('按钮文字需缩短');
    expect(instance.store.state.annotations).toEqual([]);
    expect(instance.store.state.active).toBe(false);
    expect(shadow.querySelector('.zp-toolbar')).toBeNull();
    expect(shadow.querySelector('.zp-toast')?.textContent).toBe('已复制 1 条批注并清除');
    expect((await loadPageAnnotations(storage)).length).toBe(0);
  });
});
