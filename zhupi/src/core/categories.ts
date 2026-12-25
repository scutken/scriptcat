import type { Category, ZhupiSettings } from './types';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'bug', name: '缺陷', color: '#B83B3B', builtin: true },
  { id: 'style', name: '样式', color: '#3A5F80', builtin: true },
  { id: 'feature', name: '需求', color: '#357255', builtin: true },
  { id: 'polish', name: '优化', color: '#A66E28', builtin: true },
  { id: 'question', name: '疑问', color: '#6C4B7B', builtin: true },
];

export const PALETTE_SWATCHES = [
  '#B83B3B', // 朱砂
  '#3A5F80', // 靛蓝
  '#357255', // 松绿
  '#A66E28', // 赭石
  '#6C4B7B', // 紫檀
  '#4C6B73', // 黛青
  '#7A5238', // 檀褐
  '#9E3E52', // 胭脂
  '#5B7A4A', // 竹青
  '#52504B', // 墨灰
];

/** 当前配置版本号；v2 将复制后自动清除的默认行为调整为开启 */
export const CURRENT_SETTINGS_VERSION = 2;

export const DEFAULT_SETTINGS: ZhupiSettings = {
  settingsVersion: CURRENT_SETTINGS_VERSION,
  categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
  defaultCategoryId: 'bug',
  exportDetail: 'standard',
  groupByCategory: true,
  // 批注复制到剪贴板交付给 AI 后，页面上的旧标点通常已完成本轮使命，默认开启自动清除避免干扰后续标注
  clearAfterCopy: true,
  theme: 'light',
  showLauncher: false,
};

export function findCategory(categories: Category[], id: string): Category {
  return (
    categories.find((c) => c.id === id) ??
    categories[0] ??
    DEFAULT_CATEGORIES[0]
  );
}

export function createCategoryId(name: string, existing: Category[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cat';
  let candidate = `custom-${base}`;
  let idx = 2;
  const used = new Set(existing.map((c) => c.id));
  while (used.has(candidate)) {
    candidate = `custom-${base}-${idx++}`;
  }
  return candidate;
}
