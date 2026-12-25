async function toggleTab(tabId: number) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'ZHUPI_TOGGLE' });
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
    } catch {
      // Restricted pages such as chrome:// or Chrome Web Store cannot be injected
    }
  }
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) {
    void toggleTab(tab.id);
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle-zhupi') return;
  void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId !== undefined) {
      void toggleTab(tabId);
    }
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'ZHUPI_BADGE_UPDATE') {
    const tabId = sender.tab?.id;
    if (tabId !== undefined) {
      const count = typeof msg.count === 'number' ? msg.count : 0;
      const active = Boolean(msg.active);
      const text = count > 0 ? String(count) : active ? '开' : '';
      void chrome.action.setBadgeText({ tabId, text });
      void chrome.action.setBadgeBackgroundColor({
        tabId,
        color: active ? '#B83B3B' : '#52504B',
      });
    }
    return false;
  }

  if (msg.type === 'ZHUPI_CAPTURE_TAB') {
    const windowId = sender.tab?.windowId;
    if (windowId === undefined) {
      sendResponse({ ok: false });
      return false;
    }
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ ok: false });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  return false;
});
