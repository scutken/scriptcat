import { CURRENT_SETTINGS_VERSION, DEFAULT_SETTINGS } from './categories';
import type { Annotation, ZhupiSettings } from './types';

export interface StorageAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
}

const SETTINGS_KEY = 'zhupi:settings:v1';

export function getPageStorageKey(urlLike = window.location.href): string {
  try {
    const u = new URL(urlLike);
    return `zhupi:page:v1:${u.origin}${u.pathname}`;
  } catch {
    return `zhupi:page:v1:${urlLike}`;
  }
}

export function createChromeStorageAdapter(): StorageAdapter {
  return {
    async get<T>(key: string): Promise<T | null> {
      try {
        const res = await chrome.storage.local.get(key);
        return (res[key] as T) ?? null;
      } catch {
        return null;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      try {
        await chrome.storage.local.set({ [key]: value });
      } catch {
        // Ignore quota or context invalidated errors
      }
    },
  };
}

declare const GM_getValue: undefined | ((key: string, fallback?: string) => string | undefined);
declare const GM_setValue: undefined | ((key: string, value: string) => void);

export function createUserscriptStorageAdapter(): StorageAdapter {
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  return {
    async get<T>(key: string): Promise<T | null> {
      try {
        const raw = hasGM ? GM_getValue!(key) : window.localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      try {
        const raw = JSON.stringify(value);
        if (hasGM) {
          GM_setValue!(key, raw);
        } else {
          window.localStorage.setItem(key, raw);
        }
      } catch {
        // Ignore storage errors
      }
    },
  };
}

export async function loadSettings(adapter: StorageAdapter): Promise<ZhupiSettings> {
  const saved = await adapter.get<Partial<ZhupiSettings>>(SETTINGS_KEY);
  if (!saved) {
    return {
      ...DEFAULT_SETTINGS,
      categories: DEFAULT_SETTINGS.categories.map((c) => ({ ...c })),
    };
  }
  const categories =
    Array.isArray(saved.categories) && saved.categories.length > 0
      ? saved.categories
      : DEFAULT_SETTINGS.categories.map((c) => ({ ...c }));

  const merged: ZhupiSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    categories,
  };

  if ((saved.settingsVersion ?? 1) < CURRENT_SETTINGS_VERSION) {
    // 旧版本每次保存批注都会把整份 settings（含旧默认值 clearAfterCopy: false）持久化到本地，
    // 若不按版本号做一次性迁移，老用户升级后不会生效；迁移后立即写回 v2，确保后续手动关闭开关会被严格保留
    const migrated: ZhupiSettings = {
      ...merged,
      clearAfterCopy: true,
      settingsVersion: CURRENT_SETTINGS_VERSION,
    };
    await saveSettings(adapter, migrated);
    return migrated;
  }

  return merged;
}

export async function saveSettings(adapter: StorageAdapter, settings: ZhupiSettings): Promise<void> {
  await adapter.set(SETTINGS_KEY, settings);
}

export async function loadPageAnnotations(
  adapter: StorageAdapter,
  pageKey = getPageStorageKey()
): Promise<Annotation[]> {
  const saved = await adapter.get<Annotation[]>(pageKey);
  return Array.isArray(saved) ? saved : [];
}

export async function savePageAnnotations(
  adapter: StorageAdapter,
  annotations: Annotation[],
  pageKey = getPageStorageKey()
): Promise<void> {
  await adapter.set(pageKey, annotations);
}
