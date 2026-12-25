import type { HostBridge } from './types';

declare const GM_setClipboard: undefined | ((text: string, type?: string) => void);

export async function fallbackCopyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to textarea below
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function createExtensionBridge(): HostBridge {
  return {
    mode: 'extension',
    canCaptureScreenshot: true,
    copyText: fallbackCopyText,
    async captureScreenshot(): Promise<string | null> {
      try {
        const res = (await chrome.runtime.sendMessage({ type: 'ZHUPI_CAPTURE_TAB' })) as
          | { ok?: boolean; dataUrl?: string }
          | undefined;
        return res?.ok && res.dataUrl ? res.dataUrl : null;
      } catch {
        return null;
      }
    },
    updateBadge(count: number, active: boolean): void {
      try {
        void chrome.runtime.sendMessage({
          type: 'ZHUPI_BADGE_UPDATE',
          count,
          active,
        });
      } catch {
        // Ignore if background not awake
      }
    },
  };
}

export function createUserscriptBridge(): HostBridge {
  return {
    mode: 'userscript',
    canCaptureScreenshot: false,
    async copyText(text: string): Promise<boolean> {
      try {
        if (typeof GM_setClipboard === 'function') {
          GM_setClipboard(text, 'text');
          return true;
        }
      } catch {
        // Fallback below
      }
      return fallbackCopyText(text);
    },
  };
}
