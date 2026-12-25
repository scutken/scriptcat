/**
 * 纷享开发者助手 - 群聊自动 @Bot 与统一发送协调器
 * - 保持 localStorage 键 'fs_auto_bot_sessions' 兼容
 * - 共享 sendCoordinator 统一仲裁 Enter / Send click，杜绝 stopImmediatePropagation 竞态
 * - 使用 --he-* 主题令牌，适配深浅色模式
 */
'use strict';

const { injectStyle, removeStyle } = require('./settings');

const BOT_STORAGE_KEY = 'fs_auto_bot_sessions';
const STYLE_ID = 'fs-dev-at-bot-style';

function buildAtBotStyles() {
  return `
    .fs-auto-bot-control {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: 8px;
      flex-shrink: 0;
    }
    .fs-auto-bot-dot {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--he-border, rgba(54, 45, 32, 0.28));
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.16s ease, transform 0.12s ease;
    }
    .fs-auto-bot-dot[data-enabled="1"] {
      background: #2f8f62;
    }
    .fs-auto-bot-dot:hover {
      transform: scale(1.15);
    }
    .fs-auto-bot-input {
      width: 86px;
      height: 22px;
      line-height: 22px;
      padding: 0 6px;
      font-size: 12px;
      border: 1px solid var(--he-border, rgba(54, 45, 32, 0.18));
      border-radius: var(--he-radius-sm, 5px);
      outline: none;
      box-sizing: border-box;
      flex-shrink: 0;
      color: var(--he-text, #231f1a);
      background: var(--he-surface-bg, #faf9f5);
      transition: opacity 0.15s ease, border-color 0.15s ease;
    }
    .fs-auto-bot-input:focus {
      border-color: var(--he-primary, #2e6f7d);
    }
    html[data-he-mode="dark"] .fs-auto-bot-input,
    html[data-fdt-theme="dark"] .fs-auto-bot-input {
      border-color: var(--he-border, rgba(255, 255, 255, 0.18));
      color: var(--he-text, #e8ecf2);
      background: var(--he-surface-bg, #282d36);
    }
    .fs-auto-bot-input:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  `;
}

function normalizeBotHandle(name) {
  return String(name || '').trim().replace(/^@+/, '');
}

function hasAtBot(text, botName) {
  const clean = normalizeBotHandle(botName);
  if (!text || !clean) return false;
  return String(text).includes('@' + clean);
}

/**
 * 纯函数决策：供 sendCoordinator 与单元测试共同使用
 * 返回:
 *   { preventDefault, mode, appendSuffix }
 *   mode: 'rich' | 'bot-exit-send' | 'bot-click-send' | 'bot-inline' | 'wysiwyg-plain' | 'native'
 */
function decideSendAction(params) {
  const p = params || {};
  const trigger = p.trigger === 'click' ? 'click' : 'enter';
  const isWysiwyg = Boolean(p.isWysiwyg);
  const willSendRich = Boolean(p.willSendRich);
  const forceRich = Boolean(p.forceRich);
  const text = String(p.text || '');
  const hasText = text.trim().length > 0;
  const botActive = Boolean(p.autoBotActive);
  const botName = normalizeBotHandle(p.botName);
  const strategy = p.strategy === 'rich-first' ? 'rich-first' : 'bot-first';
  const wantBot = botActive && Boolean(p.triggerBotEnabled) && Boolean(botName);
  const needsSuffix = wantBot && hasText && !hasAtBot(text, botName);
  const appendSuffix = needsSuffix ? ' @' + botName : '';

  if (!botActive) {
    if (forceRich || willSendRich || isWysiwyg) {
      return { preventDefault: true, mode: 'rich', appendSuffix: '' };
    }
    return { preventDefault: false, mode: 'native', appendSuffix: '' };
  }

  if (strategy === 'bot-first') {
    if (!hasText) {
      return { preventDefault: false, mode: 'native', appendSuffix: '' };
    }
    if (isWysiwyg) {
      if (wantBot) {
        return { preventDefault: true, mode: 'bot-exit-send', appendSuffix };
      }
      return { preventDefault: true, mode: 'wysiwyg-plain', appendSuffix: '' };
    }
    if (needsSuffix) {
      if (trigger === 'click') {
        return { preventDefault: true, mode: 'bot-click-send', appendSuffix };
      }
      return { preventDefault: false, mode: 'bot-inline', appendSuffix };
    }
    return { preventDefault: false, mode: 'native', appendSuffix: '' };
  }

  // rich-first: 若将发送富文本，直接发富文本且不追加 @Bot；否则纯文本仍追加 @Bot
  if (forceRich || willSendRich) {
    return { preventDefault: true, mode: 'rich', appendSuffix: '' };
  }
  if (!hasText) {
    return { preventDefault: false, mode: 'native', appendSuffix: '' };
  }
  if (isWysiwyg) {
    if (wantBot) {
      return { preventDefault: true, mode: 'bot-exit-send', appendSuffix };
    }
    return { preventDefault: true, mode: 'wysiwyg-plain', appendSuffix: '' };
  }
  if (needsSuffix) {
    if (trigger === 'click') {
      return { preventDefault: true, mode: 'bot-click-send', appendSuffix };
    }
    return { preventDefault: false, mode: 'bot-inline', appendSuffix };
  }
  return { preventDefault: false, mode: 'native', appendSuffix: '' };
}

function createSendCoordinator(opts) {
  const getSettings = opts.getSettings;
  const isGroupChat = opts.isGroupChat;
  const getBotState = opts.getBotState;
  const appendSuffixToEl = opts.appendSuffixToEl;
  const win = opts.win;

  let bypassSendDepth = 0;

  function isAutoBotActive() {
    const s = getSettings();
    if (!s || !s.autoAtBotEnabled) return false;
    if (!isGroupChat()) return false;
    const bot = getBotState();
    return Boolean(bot && bot.enabled && normalizeBotHandle(bot.botName));
  }

  function getConflictStrategy() {
    const s = getSettings();
    return s && s.autoAtBotConflictStrategy === 'rich-first' ? 'rich-first' : 'bot-first';
  }

  function shouldTriggerAtBot(trigger) {
    if (!isAutoBotActive()) return false;
    const s = getSettings();
    if (trigger === 'click') return Boolean(s.autoAtBotOnClick);
    return Boolean(s.autoAtBotOnEnter);
  }

  function getBotBlockInfo() {
    if (!isAutoBotActive()) return null;
    if (getConflictStrategy() !== 'bot-first') return null;
    return { blocked: true, reason: 'auto-at-bot', label: '@Bot·原版' };
  }

  function isRichUiActive() {
    const s = getSettings();
    return Boolean(s && s.richTextEnabled);
  }

  function isBypassingSend() {
    return bypassSendDepth > 0;
  }

  function runBypassSend(fn) {
    bypassSendDepth += 1;
    try {
      return fn();
    } finally {
      bypassSendDepth -= 1;
    }
  }

  function resolveSendDecision(ctx) {
    const s = getSettings();
    const bot = getBotState();
    const trigger = ctx && ctx.trigger === 'click' ? 'click' : 'enter';
    return decideSendAction({
      trigger,
      isWysiwyg: Boolean(ctx && ctx.isWysiwyg),
      willSendRich: Boolean(ctx && ctx.willSendRich),
      forceRich: Boolean(ctx && ctx.forceRich),
      text: ctx && ctx.text ? ctx.text : '',
      autoBotActive: isAutoBotActive(),
      botName: bot ? bot.botName : '',
      strategy: getConflictStrategy(),
      triggerBotEnabled: trigger === 'click' ? Boolean(s && s.autoAtBotOnClick) : Boolean(s && s.autoAtBotOnEnter),
    });
  }

  function scheduleNativeSend(btnSend) {
    if (!btnSend || !win) return;
    win.setTimeout(function () {
      if (btnSend && btnSend.isConnected) {
        runBypassSend(function () {
          btnSend.click();
        });
      }
    }, 30);
  }

  function coordinateSend(ctx) {
    const decision = resolveSendDecision(ctx);
    if (decision.mode === 'bot-inline' && decision.appendSuffix && ctx.nativeEd) {
      appendSuffixToEl(ctx.nativeEd, decision.appendSuffix);
    } else if (decision.mode === 'bot-click-send' && decision.appendSuffix && ctx.nativeEd) {
      appendSuffixToEl(ctx.nativeEd, decision.appendSuffix);
      scheduleNativeSend(ctx.btnSend);
    } else if (decision.mode === 'bot-exit-send') {
      if (typeof ctx.exitWysiwyg === 'function') {
        ctx.exitWysiwyg(decision.appendSuffix);
      }
      scheduleNativeSend(ctx.btnSend);
    } else if (decision.mode === 'wysiwyg-plain') {
      if (typeof ctx.exitWysiwyg === 'function') {
        ctx.exitWysiwyg('');
      }
      scheduleNativeSend(ctx.btnSend);
    }
    return decision;
  }

  return {
    isAutoBotActive,
    getConflictStrategy,
    shouldTriggerAtBot,
    getBotBlockInfo,
    isRichUiActive,
    isBypassingSend,
    runBypassSend,
    resolveSendDecision,
    coordinateSend,
  };
}

function createAtBotModule(opts) {
  const win = opts.win;
  const doc = opts.doc;
  const getSettings = opts.getSettings;
  const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};

  let currentBotName = '';
  let isEnabled = false;
  let currentSessionName = '';
  let botInputEl = null;
  let indicatorEl = null;
  let sessionObserver = null;
  let pnObserver = null;
  let observedSessionParent = null;
  let observedPnParent = null;
  let listenersBound = false;
  let coordinator = null;

  function setCoordinator(c) {
    coordinator = c;
  }

  function loadSession(sessionName) {
    if (!sessionName) return { botName: '', enabled: false };
    try {
      const raw = win.localStorage.getItem(BOT_STORAGE_KEY);
      if (raw) {
        const sessions = JSON.parse(raw);
        const s = sessions && sessions[sessionName];
        if (s) return { botName: s.botName || '', enabled: Boolean(s.enabled) };
      }
    } catch (e) { /* ignore */ }
    return { botName: '', enabled: false };
  }

  function saveSession(sessionName, botName, enabled) {
    if (!sessionName) return;
    try {
      const raw = win.localStorage.getItem(BOT_STORAGE_KEY);
      const sessions = raw ? JSON.parse(raw) : {};
      sessions[sessionName] = { botName: botName || '', enabled: Boolean(enabled) };
      win.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(sessions));
    } catch (e) { /* ignore */ }
  }

  function getOriginalSendBtn() {
    const btns = doc.querySelectorAll('.btn-send');
    for (let i = 0; i < btns.length; i += 1) {
      if (!btns[i].classList.contains('fs-auto-at-btn')) return btns[i];
    }
    return null;
  }

  function getCurrentSessionName() {
    const el = doc.querySelector('h3.j-session-name.name');
    return el ? (el.textContent || '').trim() : '';
  }

  function getInputEl() {
    return (
      doc.querySelector('.j-textarea[contenteditable]') ||
      doc.querySelector('.j-tiptap-editor [contenteditable="true"]') ||
      doc.querySelector('.ProseMirror[contenteditable="true"]')
    );
  }

  function isGroupChat() {
    const el = doc.querySelector('.session-people-number');
    if (!el) return false;
    return (el.textContent || '').trim() !== '';
  }

  function getBotState() {
    return {
      sessionName: currentSessionName,
      botName: currentBotName,
      enabled: isEnabled,
    };
  }

  function appendSuffixToEl(targetEl, suffix) {
    if (!targetEl || !suffix) return;
    const text = (targetEl.textContent || '').trim();
    const handle = normalizeBotHandle(suffix.replace(/^\s*@?/, ''));
    if (!handle || hasAtBot(text, handle)) return;
    const finalSuffix = ' @' + handle;

    if (targetEl.tagName && targetEl.tagName.toLowerCase() === 'textarea') {
      targetEl.value = (targetEl.value || '') + finalSuffix;
      targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    try {
      if (typeof targetEl.focus === 'function') targetEl.focus();
      const sel = doc.getSelection ? doc.getSelection() : win.getSelection ? win.getSelection() : null;
      if (sel && typeof doc.createRange === 'function') {
        const range = doc.createRange();
        range.selectNodeContents(targetEl);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, finalSuffix)) {
        return;
      }
    } catch (e) { /* fallback */ }

    const nextText = text + finalSuffix;
    targetEl.textContent = nextText;
    if (nextText) targetEl.classList.remove('empty');
    else targetEl.classList.add('empty');
    targetEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function updateControlUI() {
    if (indicatorEl) {
      indicatorEl.setAttribute('data-enabled', isEnabled ? '1' : '0');
    }
    if (botInputEl) {
      botInputEl.disabled = !isEnabled;
      if (doc.activeElement !== botInputEl && botInputEl.value !== currentBotName) {
        botInputEl.value = currentBotName;
      }
    }
  }

  function removeBotControl() {
    const controls = doc.querySelectorAll('.fs-auto-bot-control');
    for (let i = 0; i < controls.length; i += 1) {
      controls[i].remove();
    }
    botInputEl = null;
    indicatorEl = null;
  }

  function switchToSession(sessionName) {
    const group = isGroupChat();
    if (group) {
      const state = loadSession(sessionName);
      currentBotName = state.botName;
      isEnabled = state.enabled;
    } else {
      currentBotName = '';
      isEnabled = false;
    }
    currentSessionName = sessionName;
    updateControlUI();
    onStateChange();
  }

  function ensureBotControl() {
    const s = getSettings();
    if (!s.autoAtBotEnabled || !isGroupChat()) {
      removeBotControl();
      return;
    }
    injectStyle(doc, STYLE_ID, buildAtBotStyles());
    const toolbar = doc.querySelector('.f-qx-send-wrapper [class*="toolbar"]');
    if (!toolbar) return;

    const existing = toolbar.querySelector('.fs-auto-bot-control');
    if (existing) {
      indicatorEl = existing.querySelector('.fs-auto-bot-dot');
      botInputEl = existing.querySelector('.fs-auto-bot-input');
      updateControlUI();
      return;
    }

    const wrap = doc.createElement('div');
    wrap.className = 'fs-auto-bot-control';

    indicatorEl = doc.createElement('span');
    indicatorEl.className = 'fs-auto-bot-dot';
    indicatorEl.setAttribute('data-enabled', isEnabled ? '1' : '0');
    indicatorEl.title = '点击切换当前群自动 @Bot';
    indicatorEl.addEventListener('click', function () {
      isEnabled = !isEnabled;
      saveSession(currentSessionName, currentBotName, isEnabled);
      updateControlUI();
      onStateChange();
    });

    botInputEl = doc.createElement('input');
    botInputEl.type = 'text';
    botInputEl.className = 'fs-auto-bot-input';
    botInputEl.value = currentBotName;
    botInputEl.placeholder = 'Bot名称';
    botInputEl.autocomplete = 'off';
    botInputEl.addEventListener('focus', function () {
      this.select();
    });
    botInputEl.addEventListener('input', function () {
      currentBotName = this.value.trim();
      saveSession(currentSessionName, currentBotName, isEnabled);
      onStateChange();
    });
    botInputEl.addEventListener('change', function () {
      currentBotName = this.value.trim();
      saveSession(currentSessionName, currentBotName, isEnabled);
      onStateChange();
    });
    botInputEl.addEventListener('blur', function () {
      const next = this.value.trim();
      if (next !== currentBotName || this.value !== next) {
        currentBotName = next;
        this.value = next;
      }
      saveSession(currentSessionName, currentBotName, isEnabled);
      onStateChange();
    });
    botInputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.stopPropagation();
        this.blur();
      }
    });

    wrap.appendChild(indicatorEl);
    wrap.appendChild(botInputEl);
    toolbar.appendChild(wrap);
    updateControlUI();
  }

  function disconnectSessionObservers() {
    if (sessionObserver) {
      sessionObserver.disconnect();
      sessionObserver = null;
    }
    if (pnObserver) {
      pnObserver.disconnect();
      pnObserver = null;
    }
    observedSessionParent = null;
    observedPnParent = null;
  }

  function ensureSessionObservers() {
    if (typeof MutationObserver !== 'function') return;
    const stEl = doc.querySelector('h3.j-session-name.name');
    const stParent = stEl && stEl.parentElement;
    if (stParent !== observedSessionParent) {
      if (sessionObserver) sessionObserver.disconnect();
      observedSessionParent = stParent || null;
      if (stParent) {
        sessionObserver = new MutationObserver(function () {
          syncSession();
        });
        sessionObserver.observe(stParent, { characterData: true, childList: true, subtree: true });
      }
    }

    const pnEl = doc.querySelector('.session-people-number');
    const pnParent = pnEl && pnEl.parentElement;
    if (pnParent !== observedPnParent) {
      if (pnObserver) pnObserver.disconnect();
      observedPnParent = pnParent || null;
      if (pnParent) {
        pnObserver = new MutationObserver(function () {
          syncSession();
        });
        pnObserver.observe(pnParent, { characterData: true, childList: true, subtree: true });
      }
    }
  }

  function syncSession() {
    const newName = getCurrentSessionName();
    if (newName !== currentSessionName) {
      switchToSession(newName);
    }
    ensureBotControl();
  }

  // 当 richTextEnabled 关闭时，由本模块接管原生 Enter / Send click；
  // 当 richTextEnabled 开启时，由 qx-rich-ui 通过同一个 sendCoordinator 统一调度，绝不竞态。
  function onKeyDownFallback(e) {
    if (!coordinator || coordinator.isRichUiActive() || coordinator.isBypassingSend()) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const input = getInputEl();
    if (!input) return;
    const target = e.target;
    if (target !== input && !(input.contains && input.contains(target))) return;
    const text = (input.textContent || input.value || '').trim();
    const res = coordinator.coordinateSend({
      trigger: 'enter',
      isWysiwyg: false,
      willSendRich: false,
      text,
      nativeEd: input,
      btnSend: getOriginalSendBtn(),
    });
    if (res.preventDefault) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  function onClickFallback(e) {
    if (!coordinator || coordinator.isRichUiActive() || coordinator.isBypassingSend()) return;
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest('.switch-send-hotkey, .send-hotkey-wrapper')) return;
    const btnSend = target.closest('.btn-send');
    if (!btnSend || btnSend.classList.contains('fs-auto-at-btn')) return;
    const input = getInputEl();
    if (!input) return;
    const text = (input.textContent || input.value || '').trim();
    const res = coordinator.coordinateSend({
      trigger: 'click',
      isWysiwyg: false,
      willSendRich: false,
      text,
      nativeEd: input,
      btnSend,
    });
    if (res.preventDefault) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  function bindFallbackListeners() {
    if (listenersBound) return;
    listenersBound = true;
    doc.addEventListener('keydown', onKeyDownFallback, true);
    doc.addEventListener('click', onClickFallback, true);
  }

  function unbindFallbackListeners() {
    if (!listenersBound) return;
    listenersBound = false;
    doc.removeEventListener('keydown', onKeyDownFallback, true);
    doc.removeEventListener('click', onClickFallback, true);
  }

  function syncDom() {
    const s = getSettings();
    if (!s.autoAtBotEnabled) {
      removeBotControl();
      disconnectSessionObservers();
      unbindFallbackListeners();
      removeStyle(doc, STYLE_ID);
      return;
    }
    bindFallbackListeners();
    injectStyle(doc, STYLE_ID, buildAtBotStyles());
    if (!getInputEl() && !doc.querySelector('.f-qx-send-wrapper')) {
      removeBotControl();
      return;
    }
    ensureSessionObservers();
    const newName = getCurrentSessionName();
    if (newName !== currentSessionName) {
      switchToSession(newName);
    }
    ensureBotControl();
  }

  function applySettings() {
    const s = getSettings();
    if (!s.autoAtBotEnabled) {
      removeBotControl();
      disconnectSessionObservers();
      unbindFallbackListeners();
      removeStyle(doc, STYLE_ID);
      onStateChange();
      return;
    }
    syncDom();
    onStateChange();
  }

  function destroy() {
    removeBotControl();
    disconnectSessionObservers();
    unbindFallbackListeners();
    removeStyle(doc, STYLE_ID);
  }

  return {
    BOT_STORAGE_KEY,
    isGroupChat,
    getBotState,
    appendSuffixToEl,
    setCoordinator,
    syncDom,
    applySettings,
    syncTheme() {
      // CSS 变量自动跟随 data-he-mode / data-fdt-theme 切换
    },
    destroy,
  };
}

module.exports = {
  BOT_STORAGE_KEY,
  normalizeBotHandle,
  hasAtBot,
  decideSendAction,
  createSendCoordinator,
  createAtBotModule,
};
