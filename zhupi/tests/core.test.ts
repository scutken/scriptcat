import { describe, expect, it, beforeEach } from 'vitest';
import {
  createCategoryId,
  CURRENT_SETTINGS_VERSION,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  findCategory,
} from '../src/core/categories';
import {
  buildUniqueSelector,
  buildXPath,
  captureElementSnapshot,
  detectFramework,
  formatFrameworkBadge,
  isZhupiElement,
  ZHUPI_HOST_ID,
} from '../src/core/inspector';
import { exportAnnotationsToMarkdown } from '../src/core/markdown';
import { loadSettings, type StorageAdapter } from '../src/core/storage';
import type { Annotation, ZhupiSettings } from '../src/core/types';

describe('categories', () => {
  it('creates unique custom category ids', () => {
    const id1 = createCategoryId('文案', DEFAULT_CATEGORIES);
    expect(id1).toBe('custom-文案');
    const id2 = createCategoryId('文案', [
      ...DEFAULT_CATEGORIES,
      { id: id1, name: '文案', color: '#4C6B73' },
    ]);
    expect(id2).toBe('custom-文案-2');
  });

  it('falls back to first category when id not found', () => {
    expect(findCategory(DEFAULT_CATEGORIES, 'missing').id).toBe('bug');
  });
});

describe('inspector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('prefers data-testid and unique id for CSS selectors', () => {
    document.body.innerHTML = `
      <main id="app-shell">
        <button data-testid="save-btn" class="px-4 py-2 primary-action">保存</button>
        <ul class="nav-list">
          <li><span>首页</span></li>
          <li><span>设置</span></li>
        </ul>
      </main>
    `;

    const btn = document.querySelector('button')!;
    expect(buildUniqueSelector(btn)).toBe('[data-testid="save-btn"]');

    const secondLi = document.querySelectorAll('li')[1];
    const sel = buildUniqueSelector(secondLi);
    expect(document.querySelectorAll(sel).length).toBe(1);
    expect(document.querySelector(sel)).toBe(secondLi);
    expect(buildXPath(btn)).toContain('button');
  });

  it('detects React, Vue, and Svelte framework metadata', () => {
    const reactEl = document.createElement('button');
    (reactEl as unknown as Record<string, unknown>).__reactFiber$abc = {
      type: { displayName: 'SubmitButton' },
      _debugSource: { fileName: 'src/components/SubmitButton.tsx', lineNumber: 42 },
      return: { type: { name: 'CheckoutForm' }, return: null },
    };
    const rInfo = detectFramework(reactEl);
    expect(rInfo?.framework).toBe('React');
    expect(rInfo?.componentName).toBe('SubmitButton');
    expect(rInfo?.lineNumber).toBe(42);
    expect(formatFrameworkBadge(rInfo)).toContain('SubmitButton');
    expect(formatFrameworkBadge(rInfo)).toContain('SubmitButton.tsx:42');

    const vueEl = document.createElement('div');
    (vueEl as unknown as Record<string, unknown>).__vueParentComponent = {
      type: { __name: 'OrderCard', __file: 'src/views/OrderCard.vue' },
    };
    const vInfo = detectFramework(vueEl);
    expect(vInfo?.framework).toBe('Vue');
    expect(vInfo?.componentName).toBe('OrderCard');

    const svelteEl = document.createElement('section');
    (svelteEl as unknown as Record<string, unknown>).__svelte_meta = {
      loc: { file: 'src/lib/Header.svelte', line: 9, column: 2 },
    };
    const sInfo = detectFramework(svelteEl);
    expect(sInfo?.framework).toBe('Svelte');
    expect(sInfo?.componentName).toBe('Header');
    expect(sInfo?.lineNumber).toBe(10);
  });

  it('identifies nodes inside Zhupi shadow host', () => {
    const host = document.createElement('div');
    host.id = ZHUPI_HOST_ID;
    const child = document.createElement('button');
    host.appendChild(child);
    document.body.appendChild(host);

    expect(isZhupiElement(host)).toBe(true);
    expect(isZhupiElement(child)).toBe(true);
    expect(isZhupiElement(document.body)).toBe(false);
  });

  it('captures concise element snapshot with table context and filters minified component names', () => {
    document.body.innerHTML = `
      <main>
        <h1>项目管理</h1>
        <table>
          <thead><tr><th>项目名称</th><th>所属组织</th></tr></thead>
          <tbody>
            <tr>
              <td class="px-2 py-3 align-middle whitespace-nowrap">集成开发</td>
              <td class="px-2 py-3 align-middle">研发中心</td>
            </tr>
          </tbody>
        </table>
      </main>
    `;
    const td = document.querySelector('td')!;
    (td as unknown as Record<string, unknown>).__reactFiber$min = {
      type: { name: 'c' },
      return: { type: { name: 't' }, return: null },
    };

    const snap = captureElementSnapshot(td);
    expect(snap.framework).toBeUndefined();
    expect(snap.selector).not.toContain('align-middle');
    expect(snap.selector).toContain('tbody');
    expect(snap.contextHint).toContain('表头「项目名称」');
    expect(snap.contextHint).toContain('第 1 行');
    expect(snap.contextHint).toContain('项目管理');
  });

  it('captures concise element snapshot', () => {
    document.body.innerHTML = `<a id="docs-link" href="/docs" aria-label="查看文档">使用说明</a>`;
    const el = document.getElementById('docs-link')!;
    const snap = captureElementSnapshot(el);
    expect(snap.tagName).toBe('a');
    expect(snap.selector).toBe('#docs-link');
    expect(snap.textPreview).toBe('使用说明');
    expect(snap.attributes.href).toBe('/docs');
    expect(snap.attributes['aria-label']).toBe('查看文档');
  });
});

describe('markdown exporter', () => {
  const sample: Annotation[] = [
    {
      id: 'a1',
      seq: 1,
      kind: 'element',
      categoryId: 'bug',
      note: '提交按钮点击后无加载态，容易重复提交',
      status: 'open',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      pageUrl: 'http://localhost:5173/orders',
      pageTitle: '订单管理',
      viewport: { width: 1440, height: 900, scrollX: 0, scrollY: 0, dpr: 2 },
      rect: { x: 100, y: 200, width: 96, height: 36 },
      element: {
        tagName: 'button',
        selector: '[data-testid="submit-order"]',
        xpath: '/html[1]/body[1]/button[1]',
        classes: ['btn-primary'],
        textPreview: '提交订单',
        attributes: { 'data-testid': 'submit-order', type: 'submit' },
        outerHtmlSnippet: '<button data-testid="submit-order">提交订单</button>',
        styles: { display: 'inline-flex', fontSize: '14px' },
        framework: {
          framework: 'Svelte',
          componentName: 'OrderFooter',
          sourceFile: 'src/lib/OrderFooter.svelte',
          lineNumber: 28,
        },
      },
    },
    {
      id: 'a2',
      seq: 2,
      kind: 'region',
      categoryId: 'style',
      note: '这一块卡片间距太紧，建议增加到 16px',
      status: 'open',
      createdAt: 1700000001000,
      updatedAt: 1700000001000,
      pageUrl: 'http://localhost:5173/orders',
      pageTitle: '订单管理',
      viewport: { width: 1440, height: 900, scrollX: 0, scrollY: 0, dpr: 2 },
      rect: { x: 40, y: 300, width: 420, height: 180 },
      region: {
        rect: { x: 40, y: 300, width: 420, height: 180 },
        elements: [
          { tagName: 'h3', selector: '.card-title', textPreview: '收货信息' },
        ],
      },
    },
  ];

  it('exports grouped standard Chinese markdown cleanly', () => {
    const md = exportAnnotationsToMarkdown(sample, DEFAULT_CATEGORIES, {
      detail: 'standard',
      groupByCategory: true,
    });
    expect(md).toContain('# 网页批注清单');
    expect(md).toContain('## 分类：缺陷（1）');
    expect(md).toContain('## 分类：样式（1）');
    expect(md).toContain('[data-testid="submit-order"]');
    expect(md).toContain('OrderFooter');
    expect(md).toContain('框选区域');
    expect(md).not.toContain('```html');
  });

  it('includes XPath and HTML snippet in detailed mode', () => {
    const md = exportAnnotationsToMarkdown(sample, DEFAULT_CATEGORIES, {
      detail: 'detailed',
      groupByCategory: false,
    });
    expect(md).toContain('### #1 [缺陷] 元素');
    expect(md).toContain('XPath');
    expect(md).toContain('```html');
  });
});

describe('settings migration', () => {
  function createMemoryStorage(initial?: Record<string, unknown>): StorageAdapter {
    const map = new Map<string, unknown>(Object.entries(initial ?? {}));
    return {
      async get<T>(key: string) {
        return (map.get(key) as T) ?? null;
      },
      async set<T>(key: string, value: T) {
        map.set(key, value);
      },
    };
  }

  it('enables clearAfterCopy by default at settingsVersion 2', () => {
    expect(DEFAULT_SETTINGS.clearAfterCopy).toBe(true);
    expect(DEFAULT_SETTINGS.settingsVersion).toBe(CURRENT_SETTINGS_VERSION);
    expect(CURRENT_SETTINGS_VERSION).toBe(2);
  });

  it('migrates legacy settings without settingsVersion to clearAfterCopy: true while preserving user preferences', async () => {
    const customCategories = [
      ...DEFAULT_CATEGORIES,
      { id: 'custom-copy', name: '文案', color: '#4C6B73' },
    ];
    const storage = createMemoryStorage({
      'zhupi:settings:v1': {
        categories: customCategories,
        defaultCategoryId: 'custom-copy',
        exportDetail: 'detailed',
        groupByCategory: false,
        clearAfterCopy: false,
        theme: 'dark',
        showLauncher: true,
      },
    });

    const loaded = await loadSettings(storage);
    expect(loaded.clearAfterCopy).toBe(true);
    expect(loaded.settingsVersion).toBe(2);
    expect(loaded.categories).toEqual(customCategories);
    expect(loaded.defaultCategoryId).toBe('custom-copy');
    expect(loaded.exportDetail).toBe('detailed');
    expect(loaded.groupByCategory).toBe(false);
    expect(loaded.theme).toBe('dark');
    expect(loaded.showLauncher).toBe(true);

    // 校验迁移结果已写回存储，避免后续重复迁移覆盖用户设置
    const persisted = await storage.get<ZhupiSettings>('zhupi:settings:v1');
    expect(persisted?.settingsVersion).toBe(2);
    expect(persisted?.clearAfterCopy).toBe(true);
  });

  it('respects clearAfterCopy: false when settingsVersion is already 2', async () => {
    const storage = createMemoryStorage({
      'zhupi:settings:v1': {
        settingsVersion: 2,
        categories: DEFAULT_CATEGORIES,
        defaultCategoryId: 'style',
        exportDetail: 'compact',
        groupByCategory: true,
        clearAfterCopy: false,
        theme: 'light',
        showLauncher: false,
      },
    });

    const loaded = await loadSettings(storage);
    expect(loaded.settingsVersion).toBe(2);
    expect(loaded.clearAfterCopy).toBe(false);
    expect(loaded.defaultCategoryId).toBe('style');
    expect(loaded.exportDetail).toBe('compact');
  });
});
