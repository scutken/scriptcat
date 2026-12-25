import { Editor } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Strike from '@tiptap/extension-strike';
import Code from '@tiptap/extension-code';
import CodeBlock from '@tiptap/extension-code-block';
import Heading from '@tiptap/extension-heading';
import BulletList from '@tiptap/extension-bullet-list';
import OrderedList from '@tiptap/extension-ordered-list';
import ListItem from '@tiptap/extension-list-item';
import Blockquote from '@tiptap/extension-blockquote';
import HardBreak from '@tiptap/extension-hard-break';
import History from '@tiptap/extension-history';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import {
  FontSize,
  DEFAULT_FONT_SIZE,
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
  clampFontSizeNumber
} from './qx-rich-font-size.mjs';
import {
  TEXT_COLOR_PALETTE,
  sanitizeLinkHref,
  resolveTextColorHex,
  resolveTextSizeNumber,
  hasRichMarkdownSyntax,
  analyzeTiptapDoc,
  analyzeRawMarkdown,
  buildRtcPayloadFromTiptapJson,
  buildRtcPayloadFromRawMarkdown,
  formatSelectionMarkdown,
  tiptapJsonToMarkdown,
  tiptapJsonToPlainText,
  markdownToTiptapHtml,
  clipboardHtmlToMarkdown
} from './qx-rich-serializer.mjs';
import { injectStyle, removeStyle } from './settings.js';

const HOST_CLASS = 'fqtt-editor-host';
const EDITOR_CLASS = 'fqtt-prosemirror';
const BADGE_ATTR = 'data-fs-dev-rich-badge';
const STYLE_ID = 'fs-dev-qx-tiptap-style';
const BUBBLE_ID = 'fqtt-bubble-host';
const HIDDEN_ATTR = 'data-fqtt-hidden';

const NATIVE_EDITOR_SELECTOR = [
  '.j-tiptap-editor .ProseMirror[contenteditable="true"]',
  '.j-tiptap-editor[contenteditable="true"]',
  `.f-qx-send-wrapper [contenteditable="true"]:not(.${EDITOR_CLASS})`,
  `.f-qx-send-box [contenteditable="true"]:not(.${EDITOR_CLASS})`,
  `.send-box [contenteditable="true"]:not(.${EDITOR_CLASS})`,
  '.msg-edit-area[contenteditable="true"]',
  'textarea.j-tiptap-editor',
  '.f-qx-send-wrapper textarea'
].join(', ');

const TOOLBAR_CLICK_SELECTOR = [
  '.toolbar button', '.toolbar a', '.toolbar [role="button"]',
  '.tool-bar button', '.tool-bar a', '.tool-bar [role="button"]',
  '.j-toolbar button', '.j-toolbar a', '.j-toolbar [role="button"]',
  '.send-tool button', '.send-tool a', '.send-tool i', '.send-tool span',
  '.btn-emoji', '.btn-pic', '.btn-image', '.btn-file', '.btn-at',
  '.j-at', '.j-face', '.j-emoji', '.j-upload', '.j-upload-img', '.j-upload-file',
  '[title*="表情"]', '[title*="图片"]', '[title*="文件"]', '[title*="截图"]', '[title*="@"]',
  '[aria-label*="表情"]', '[aria-label*="图片"]', '[aria-label*="文件"]', '[aria-label*="@"]'
].join(', ');

// 扩展 CodeBlock：支持 Tab 缩进 / Shift+Tab 反缩进 / 末尾空行回车退出代码块
const SmartCodeBlock = CodeBlock.extend({
  addKeyboardShortcuts() {
    const base = this.parent ? this.parent() : {};
    return {
      ...base,
      Tab: () => {
        if (!this.editor.isActive('codeBlock')) return false;
        return this.editor.commands.insertContent('  ');
      },
      'Shift-Tab': () => {
        if (!this.editor.isActive('codeBlock')) return false;
        const { state } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty || $from.parent.type.name !== 'codeBlock') return true;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n');
        const lineStartOffset = textBefore.lastIndexOf('\n') + 1;
        const linePrefix = textBefore.slice(lineStartOffset);
        const match = linePrefix.match(/^ {1,2}/);
        if (!match) return true;
        const delFrom = $from.start() + lineStartOffset;
        const delTo = delFrom + match[0].length;
        return this.editor.commands.deleteRange({ from: delFrom, to: delTo });
      },
      Enter: () => {
        if (!this.editor.isActive('codeBlock')) return false;
        const { state } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty || $from.parent.type.name !== 'codeBlock') return false;
        const parentText = $from.parent.textContent;
        const atEnd = $from.parentOffset === parentText.length;
        if (atEnd && parentText.endsWith('\n')) {
          const from = $from.pos - 1;
          const to = $from.pos;
          return this.editor
            .chain()
            .deleteRange({ from, to })
            .exitCode()
            .run();
        }
        return this.editor.commands.newlineInCode();
      }
    };
  }
});

// ---------- Page Window / Fxiaoke RTC Bridge ----------

function getPageWindow() {
  try {
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
      return unsafeWindow;
    }
  } catch (e) {}
  return typeof window !== 'undefined' ? window : null;
}

function findQxHelperDirect(pageWin) {
  try {
    const sea = pageWin && pageWin.seajs;
    if (sea && sea.cache && typeof sea.cache === 'object') {
      const keys = Object.keys(sea.cache);
      for (let i = 0; i < keys.length; i += 1) {
        const exp = sea.cache[keys[i]] && sea.cache[keys[i]].exports;
        if (exp && typeof exp.getOpenedChatId === 'function' && typeof exp.getHotkey === 'function') {
          return exp;
        }
      }
    }
  } catch (e) {}
  return null;
}

function readHotkeyFromDom(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return -1;
  try {
    const activeItems = doc.querySelectorAll('.send-hotkey-list .active, .hotkey-list .active, .j-hotkey-menu .active, [class*="hotkey"] li.selected');
    for (let i = 0; i < activeItems.length; i += 1) {
      const labelText = String(activeItems[i].textContent || '').replace(/\s+/g, '');
      if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(labelText)) return 1;
      if (/enter/i.test(labelText)) return 0;
    }
    const tips = doc.querySelectorAll('.btn-send, .send-btn-wrap, .j-btn-send');
    for (let i = 0; i < tips.length; i += 1) {
      const txt = String(tips[i].getAttribute('title') || '') + ' ' + String(tips[i].getAttribute('aria-label') || '');
      if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(txt)) return 1;
    }
  } catch (e) {}
  return -1;
}

function readHotkeyDirect(pageWin, doc) {
  const helper = findQxHelperDirect(pageWin);
  if (helper) {
    try {
      const v = helper.getHotkey();
      if (v === 0 || v === 1 || v === '0' || v === '1') return Number(v);
    } catch (e) {}
  }
  try {
    const raw = pageWin && pageWin.localStorage && pageWin.localStorage.getItem('sendHotkey');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.val === 0 || parsed.val === 1 || parsed.val === '0' || parsed.val === '1')) {
        return Number(parsed.val);
      }
    }
  } catch (e) {}
  const fromDom = readHotkeyFromDom(doc);
  return fromDom >= 0 ? fromDom : 0;
}

function readActiveChatIdDirect(pageWin, doc) {
  const helper = findQxHelperDirect(pageWin);
  if (helper) {
    try {
      const opened = helper.getOpenedChatId();
      if (opened && opened.current) return String(opened.current);
    } catch (e) {}
  }
  try {
    const activeNode =
      doc.querySelector('[data-chatid].state-active') ||
      doc.querySelector('.session-list .state-active[data-chatid]') ||
      doc.querySelector('.session-list .cur[data-chatid]') ||
      doc.querySelector('.session-list .active[data-chatid]');
    const domId = activeNode && activeNode.getAttribute('data-chatid');
    if (domId) return String(domId);
  } catch (e) {}
  return '';
}

function sendDirectOnPageWindow(pageWin, doc, payload, hintChatId) {
  if (!pageWin) return { ok: false, chatId: '', error: '页面上下文不可用' };
  const caches = pageWin.__messageCache;
  if (!caches || typeof caches !== 'object') {
    return { ok: false, chatId: '', error: '会话缓存未就绪' };
  }
  const keys = Object.keys(caches);
  if (keys.length === 0) {
    return { ok: false, chatId: '', error: '当前无已打开会话' };
  }
  const helper = findQxHelperDirect(pageWin);
  const candidates = [];
  if (hintChatId) candidates.push(hintChatId);
  const activeId = readActiveChatIdDirect(pageWin, doc);
  if (activeId) candidates.push(activeId);
  try {
    const openChat =
      pageWin.FS &&
      pageWin.FS.QX_MODULE &&
      pageWin.FS.QX_MODULE.GLOBAL_STATUS &&
      pageWin.FS.QX_MODULE.GLOBAL_STATUS.openChat;
    if (openChat && openChat.id) candidates.push(openChat.id);
  } catch (e) {}

  let pickedKey = '';
  for (let i = 0; i < candidates.length; i += 1) {
    const cid = candidates[i];
    if (cid && caches[cid] && typeof caches[cid].sendRtcMessage === 'function') {
      pickedKey = cid;
      break;
    }
  }
  if (!pickedKey && helper && typeof helper.getSessionDataByChatId === 'function') {
    for (let i = 0; i < candidates.length && !pickedKey; i += 1) {
      const cid = candidates[i];
      for (let k = 0; k < keys.length; k += 1) {
        try {
          const sess = helper.getSessionDataByChatId(keys[k]);
          if (sess && (sess.id === cid || sess.chatId === cid) && typeof caches[keys[k]].sendRtcMessage === 'function') {
            pickedKey = keys[k];
            break;
          }
        } catch (e) {}
      }
    }
  }
  if (!pickedKey && keys.length === 1 && typeof caches[keys[0]].sendRtcMessage === 'function') {
    pickedKey = keys[0];
  }
  if (!pickedKey) {
    return { ok: false, chatId: '', error: '未精确识别当前会话，已取消发送' };
  }
  try {
    caches[pickedKey].sendRtcMessage(payload);
    try {
      if (pageWin.FS && pageWin.FS.MEDIATOR && typeof pageWin.FS.MEDIATOR.trigger === 'function') {
        pageWin.FS.MEDIATOR.trigger('qx.sendBox.afterSendText', pickedKey);
      }
    } catch (e) {}
    return { ok: true, chatId: pickedKey, error: '' };
  } catch (err) {
    return { ok: false, chatId: pickedKey, error: err && err.message ? String(err.message) : '发送失败' };
  }
}

// ---------- DOM & Safety Helpers ----------

function isElementVisible(el, win) {
  if (!el || el.nodeType !== 1 || el.hidden) return false;
  try {
    const style = win.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  } catch (e) {
    return false;
  }
}

function findSendBox(el) {
  if (!el || typeof el.closest !== 'function') return null;
  const direct = el.closest('.f-qx-send-wrapper, .f-qx-send-box, .send-box, .j-send-box, .chat-send-box, .qx-send-box');
  if (direct && direct.querySelector('.btn-send')) return direct;
  let cur = el.parentElement;
  let depth = 0;
  while (cur && depth < 8) {
    if (cur.querySelector && cur.querySelector('.btn-send')) return cur;
    cur = cur.parentElement;
    depth += 1;
  }
  return null;
}

function findNativeHostElement(sendBox) {
  if (!sendBox) return null;
  return sendBox.querySelector('.j-tiptap-editor') || findNativeEditorInSendBox(sendBox);
}

function findNativeEditorInSendBox(sendBox) {
  if (!sendBox || typeof sendBox.querySelector !== 'function') return null;
  return sendBox.querySelector(NATIVE_EDITOR_SELECTOR);
}

function extractNodeText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return (node.nodeValue || '').replace(/\u200B/g, '');
  if (node.nodeType === 1) {
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') {
      return node.classList && node.classList.contains('ProseMirror-trailingBreak') ? '' : '\n';
    }
  } else if (node.nodeType !== 11 && !node.childNodes) {
    return '';
  }
  let out = '';
  for (const child of node.childNodes || []) {
    out += extractNodeText(child);
  }
  return out;
}

function extractContainerLinesText(container) {
  if (!container) return '';
  const children = container.childNodes;
  if (!children || children.length === 0) return '';
  const blockTags = new Set(['p', 'div', 'li', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
  let hasBlockChild = false;
  for (let i = 0; i < children.length; i += 1) {
    if (children[i].nodeType === 1 && blockTags.has(children[i].tagName.toLowerCase())) {
      hasBlockChild = true;
      break;
    }
  }
  if (!hasBlockChild) return extractNodeText(container).replace(/\r\n?/g, '\n');

  const lines = [];
  let inlineBuf = '';
  const flushInline = () => {
    if (inlineBuf !== '') {
      lines.push(inlineBuf.replace(/\n$/, ''));
      inlineBuf = '';
    }
  };
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c.nodeType === 3) {
      inlineBuf += (c.nodeValue || '').replace(/\u200B/g, '');
    } else if (c.nodeType === 1) {
      const tag = c.tagName.toLowerCase();
      if (blockTags.has(tag)) {
        flushInline();
        const onlyBr = c.childNodes.length === 1 && c.childNodes[0].nodeType === 1 && c.childNodes[0].tagName.toLowerCase() === 'br';
        lines.push(onlyBr ? '' : extractContainerLinesText(c).replace(/\n$/, ''));
      } else if (tag === 'br') {
        if (c.classList && c.classList.contains('ProseMirror-trailingBreak')) continue;
        flushInline();
        if (lines.length === 0 || (i > 0 && children[i - 1].nodeType === 1 && children[i - 1].tagName.toLowerCase() === 'br')) {
          lines.push('');
        }
      } else {
        inlineBuf += extractNodeText(c);
      }
    }
  }
  flushInline();
  return lines.join('\n').replace(/\r\n?/g, '\n');
}

function extractEditorText(editor) {
  if (!editor) return '';
  if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
    return String(editor.value || '').replace(/\r\n?/g, '\n');
  }
  return extractContainerLinesText(editor).replace(/\n$/, '');
}

function stripCodeForAtCheck(rawText) {
  return String(rawText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]+`/g, ' ');
}

function inspectSafetyBlock(nativeEditor, sendBox, rawText, win, doc, sendCoordinator) {
  if (sendCoordinator && typeof sendCoordinator.getBotBlockInfo === 'function') {
    const botBlock = sendCoordinator.getBotBlockInfo();
    if (botBlock && botBlock.blocked) return botBlock;
  }
  if (!sendBox) return { blocked: false, reason: '', label: '' };
  if (nativeEditor && nativeEditor.querySelector && nativeEditor.querySelector('img')) {
    return { blocked: true, reason: 'img', label: '图文·原版' };
  }
  const fileItems = sendBox.querySelectorAll('.j-send-files li, .upload-file-area li, .j-upload-file-area li, .file-list li');
  if (fileItems && fileItems.length > 0) {
    return { blocked: true, reason: 'file', label: '附件·原版' };
  }
  const chatContainer = sendBox.parentElement || doc;
  const replyBoard =
    sendBox.querySelector('.msg-reply-board') ||
    (chatContainer && chatContainer.querySelector('.f-qx-message-bridge-area .msg-reply-board, .msg-reply-board'));
  if (replyBoard && isElementVisible(replyBoard, win) && (replyBoard.textContent || '').trim().length > 0) {
    return { blocked: true, reason: 'reply', label: '引用·原版' };
  }
  if (
    nativeEditor &&
    nativeEditor.querySelector &&
    nativeEditor.querySelector('.at-item, .at-user, [data-type="mention"], [data-mention], span.mention')
  ) {
    return { blocked: true, reason: 'at', label: '含@·原版' };
  }
  const atPanel = doc.querySelector('.f-qx-at-panel, .atwho-view, .qx-at-trigger-menu');
  if (atPanel && isElementVisible(atPanel, win)) {
    return { blocked: true, reason: 'at-menu', label: '含@·原版' };
  }
  const cleanText = stripCodeForAtCheck(rawText);
  if (/(?:^|[\s，。！？；：、(\[【（])@[\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_.-]{0,28}/.test(cleanText)) {
    return { blocked: true, reason: 'at', label: '含@·原版' };
  }
  return { blocked: false, reason: '', label: '' };
}

function clearNativeEditor(editor, doc) {
  if (!editor) return;
  if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
    editor.value = '';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  try {
    editor.focus();
    const sel = doc.getSelection && doc.getSelection();
    if (sel) {
      const range = doc.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
      if (typeof doc.execCommand === 'function') {
        doc.execCommand('delete', false);
      }
    }
  } catch (e) {}
  if (extractEditorText(editor).trim().length > 0) {
    editor.innerHTML = '';
  }
  try {
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  } catch (e) {}
}

function textMatchesWritten(actual, expected) {
  const norm = (s) =>
    String(s || '')
      .replace(/\u200B/g, '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
  const stripMdMarkers = (s) =>
    norm(s)
      .split('\n')
      .map((l) => l.replace(/^(?:#{1,6}\s+|>\s*|(?:[-*+]|\d+\.)\s+)/, '').trim())
      .filter(Boolean)
      .join('\n');
  const a = norm(actual);
  const e = norm(expected);
  if (!e) return true;
  if (!a) return false;
  if (a === e || a.includes(e)) return true;
  const as = stripMdMarkers(a);
  const es = stripMdMarkers(e);
  return Boolean(es && (as === es || as.includes(es)));
}

function selectAllContents(editor, doc) {
  try {
    const sel = doc && doc.getSelection && doc.getSelection();
    if (sel) {
      const range = doc.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (doc && typeof doc.dispatchEvent === 'function' && typeof Event === 'function') {
      doc.dispatchEvent(new Event('selectionchange'));
    }
  } catch (e) {}
}

function placeCaretInEditor(editor, val, caretOffset, doc) {
  try {
    const sel = doc && doc.getSelection && doc.getSelection();
    if (!sel) return;
    const targetOffset =
      typeof caretOffset === 'number'
        ? Math.max(0, Math.min(val.length, caretOffset))
        : val.length;
    if (typeof caretOffset === 'number' && targetOffset < val.length && typeof doc.createTreeWalker === 'function') {
      const walker = doc.createTreeWalker(editor, 4 /* NodeFilter.SHOW_TEXT */);
      let remaining = targetOffset;
      let node = walker.nextNode();
      let placed = false;
      while (node) {
        const len = (node.nodeValue || '').length;
        if (remaining <= len) {
          const r = doc.createRange();
          r.setStart(node, remaining);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
          placed = true;
          break;
        }
        remaining -= len;
        node = walker.nextNode();
      }
      if (!placed) {
        const r = doc.createRange();
        r.selectNodeContents(editor);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    } else {
      const r = doc.createRange();
      r.selectNodeContents(editor);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    if (typeof doc.dispatchEvent === 'function' && typeof Event === 'function') {
      doc.dispatchEvent(new Event('selectionchange'));
    }
  } catch (e) {}
}

function insertTextViaExecCommand(editor, val, doc) {
  try {
    editor.focus();
    selectAllContents(editor, doc);
    if (typeof doc.execCommand === 'function') {
      const lines = val.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]) doc.execCommand('insertText', false, lines[i]);
        if (i < lines.length - 1) {
          if (!doc.execCommand('insertLineBreak', false)) {
            doc.execCommand('insertText', false, '\n');
          }
        }
      }
    }
  } catch (e) {}
  if (!textMatchesWritten(extractEditorText(editor), val)) {
    try {
      editor.textContent = val;
      if (typeof editor.dispatchEvent === 'function' && typeof Event === 'function') {
        editor.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) {}
  }
}

export function writeTextToNativeEditor(editor, text, doc, options = {}) {
  const { caretOffset = null, setInternalGuard, nativeHost = null, win = null } = options;
  if (!editor) return;
  const winRef = win || (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
  const host = nativeHost || (typeof editor.closest === 'function' ? editor.closest('.j-tiptap-editor') : null);
  if (host && typeof host.hasAttribute === 'function' && host.hasAttribute(HIDDEN_ATTR)) {
    host.removeAttribute(HIDDEN_ATTR);
  }
  // 强制同步布局，避免从 display:none 恢复后 focus/selection/paste 被忽略
  if (host) void host.offsetHeight;
  else void editor.offsetHeight;

  const val = String(text || '');
  if (!val) {
    clearNativeEditor(editor, doc);
    return;
  }
  if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
    editor.focus();
    editor.value = val;
    if (typeof caretOffset === 'number') {
      editor.selectionStart = editor.selectionEnd = Math.max(0, Math.min(val.length, caretOffset));
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  // 先聚焦并全选原生编辑器内容，通过一次受守卫的 paste 事务原子替换（避免先 innerHTML='' 破坏 ProseMirror 状态）
  editor.focus();
  selectAllContents(editor, doc);

  let pasteHandled = false;
  const DTCtor = (winRef && winRef.DataTransfer) || (typeof DataTransfer === 'function' ? DataTransfer : null);
  const CECtor = (winRef && winRef.ClipboardEvent) || (typeof ClipboardEvent === 'function' ? ClipboardEvent : null);
  const isProseMirror = (editor.classList && editor.classList.contains('ProseMirror')) || Boolean(host);

  if (isProseMirror && DTCtor && CECtor) {
    try {
      const dt = new DTCtor();
      dt.setData('text/plain', val);
      const evt = new CECtor('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      if (setInternalGuard) setInternalGuard(true);
      try {
        editor.dispatchEvent(evt);
      } finally {
        if (setInternalGuard) setInternalGuard(false);
      }
      pasteHandled = Boolean(evt.defaultPrevented);
    } catch (e) {
      if (setInternalGuard) setInternalGuard(false);
    }
  }

  const matchedNow = textMatchesWritten(extractEditorText(editor), val);
  if (!pasteHandled && !matchedNow) {
    insertTextViaExecCommand(editor, val, doc);
    placeCaretInEditor(editor, val, caretOffset, doc);
    return;
  }

  if (matchedNow) {
    placeCaretInEditor(editor, val, caretOffset, doc);
  }

  const schedule =
    winRef && typeof winRef.setTimeout === 'function'
      ? (fn) => winRef.setTimeout(fn, 0)
      : typeof setTimeout === 'function'
        ? (fn) => setTimeout(fn, 0)
        : null;

  if (schedule) {
    const verifyAndRecover = (onlyIfEmpty) => {
      if (editor.isConnected === false) return;
      const actual = extractEditorText(editor);
      if (onlyIfEmpty) {
        if (!actual.trim()) {
          insertTextViaExecCommand(editor, val, doc);
          placeCaretInEditor(editor, val, caretOffset, doc);
        }
        return;
      }
      if (!textMatchesWritten(actual, val)) {
        insertTextViaExecCommand(editor, val, doc);
        placeCaretInEditor(editor, val, caretOffset, doc);
      } else {
        placeCaretInEditor(editor, val, caretOffset, doc);
      }
    };

    schedule(() => {
      verifyAndRecover(matchedNow);
      if (winRef && typeof winRef.requestAnimationFrame === 'function') {
        winRef.requestAnimationFrame(() => {
          verifyAndRecover(true);
        });
      }
    });
  }
}

export function getRelativeLuminance(colorStr) {
  const raw = String(colorStr || '').trim();
  if (!raw) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  const hexMatch = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  } else {
    const rgbMatch = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i);
    if (!rgbMatch) return null;
    r = Math.max(0, Math.min(255, Number(rgbMatch[1])));
    g = Math.max(0, Math.min(255, Number(rgbMatch[2])));
    b = Math.max(0, Math.min(255, Number(rgbMatch[3])));
  }
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function resolveDarkBubbleText(rawText) {
  const lum = getRelativeLuminance(rawText);
  if (lum !== null && lum >= 0.45) {
    return String(rawText).trim();
  }
  return '#EDE7DC';
}

function forwardImagePasteToNative(nativeEditor, imageFiles, setInternalGuard) {
  if (!nativeEditor || !imageFiles || imageFiles.length === 0) return false;
  if (typeof DataTransfer !== 'function' || typeof ClipboardEvent !== 'function') return false;
  try {
    const dt = new DataTransfer();
    for (const file of imageFiles) {
      dt.items.add(file);
    }
    const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    if (setInternalGuard) setInternalGuard(true);
    try {
      nativeEditor.focus();
      nativeEditor.dispatchEvent(evt);
    } finally {
      if (setInternalGuard) setInternalGuard(false);
    }
    return true;
  } catch (e) {
    if (setInternalGuard) setInternalGuard(false);
    return false;
  }
}

function computeReplacedFullText(editor, range, replacement, doc) {
  if (!editor || !range) return replacement;
  try {
    const beforeRange = doc.createRange();
    beforeRange.selectNodeContents(editor);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const afterRange = doc.createRange();
    afterRange.selectNodeContents(editor);
    afterRange.setStart(range.endContainer, range.endOffset);
    const beforeText = extractContainerLinesText(beforeRange.cloneContents()).replace(/\r\n?/g, '\n');
    const afterText = extractContainerLinesText(afterRange.cloneContents()).replace(/\r\n?/g, '\n');
    return beforeText + replacement + afterText;
  } catch (e) {
    return extractEditorText(editor);
  }
}

// ---------- Styles (Tiptap Canvas + Shadow DOM BubbleMenu & Badge) ----------

export function createEditorStyles() {
  return `
    [${HIDDEN_ATTR}="1"] {
      display: none !important;
    }
    .${HOST_CLASS} {
      display: block;
      width: 100%;
      min-height: 100%;
      height: auto;
      overflow-y: visible;
      box-sizing: border-box;
      padding: 4px 6px;
      cursor: text;
    }
    .${HOST_CLASS}[hidden] {
      display: none !important;
    }
    .${EDITOR_CLASS} {
      outline: none;
      border: none;
      min-height: 100%;
      background: transparent;
      color: var(--he-text, #1f2329);
      font-size: 14px;
      line-height: 1.62;
      font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif));
      white-space: pre-wrap;
      word-break: break-word;
      caret-color: var(--he-primary, var(--fdt-accent, #2E6F7D));
    }
    .${EDITOR_CLASS} p.is-editor-empty:first-child::before {
      content: attr(data-placeholder);
      float: left;
      height: 0;
      pointer-events: none;
      color: rgba(31, 35, 41, 0.38);
    }
    .${EDITOR_CLASS} p {
      margin: 0 0 4px 0;
    }
    .${EDITOR_CLASS} h1, .${EDITOR_CLASS} h2, .${EDITOR_CLASS} h3 {
      margin: 6px 0 5px 0;
      font-weight: 700;
      line-height: 1.38;
      color: var(--he-text, #111827);
    }
    .${EDITOR_CLASS} h1 { font-size: 20px; line-height: 1.36; }
    .${EDITOR_CLASS} h2 { font-size: 17px; line-height: 1.42; }
    .${EDITOR_CLASS} h3 { font-size: 15px; font-weight: 600; line-height: 1.46; }
    .${EDITOR_CLASS} strong { font-weight: 700; }
    .${EDITOR_CLASS} em { font-style: italic; }
    .${EDITOR_CLASS} s { text-decoration: line-through; opacity: 0.72; }
    .${EDITOR_CLASS} a {
      color: var(--he-primary, var(--fdt-accent, #2E6F7D));
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .${EDITOR_CLASS} code:not(pre code) {
      font-family: var(--fs-he-font-mono, var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace));
      font-size: 12.5px;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(15, 23, 42, 0.06);
      border: 1px solid rgba(15, 23, 42, 0.09);
      color: #c2410c;
    }
    .${EDITOR_CLASS} pre {
      margin: 6px 0;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(15, 23, 42, 0.045);
      border: 1px solid rgba(15, 23, 42, 0.10);
      font-family: var(--fs-he-font-mono, var(--he-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace));
      font-size: 12.5px;
      line-height: 1.55;
      white-space: pre-wrap;
      overflow-x: auto;
    }
    .${EDITOR_CLASS} pre code {
      font-family: inherit;
      font-size: inherit;
      background: transparent;
      border: none;
      padding: 0;
      color: inherit;
    }
    .${EDITOR_CLASS} blockquote {
      margin: 5px 0;
      padding: 4px 10px;
      border-left: 3px solid var(--he-primary, var(--fdt-accent, #2E6F7D));
      background: rgba(15, 23, 42, 0.03);
      border-radius: 0 6px 6px 0;
      color: #4b5563;
    }
    .${EDITOR_CLASS} ul, .${EDITOR_CLASS} ol {
      margin: 4px 0;
      padding-left: 20px;
    }
    .${EDITOR_CLASS} ul { list-style-type: disc; }
    .${EDITOR_CLASS} ul ul { list-style-type: circle; }
    .${EDITOR_CLASS} ul ul ul { list-style-type: square; }
    .${EDITOR_CLASS} ol { list-style-type: decimal; }
    .${EDITOR_CLASS} li { margin: 2px 0; }
    .${EDITOR_CLASS} li > p { margin: 0; }
    html[data-he-mode="dark"] .${EDITOR_CLASS},
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} {
      color: var(--he-text, var(--fdt-text-1, #e5e9f0));
    }
    html[data-he-mode="dark"] .${EDITOR_CLASS} p.is-editor-empty:first-child::before,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} p.is-editor-empty:first-child::before {
      color: rgba(229, 233, 240, 0.36);
    }
    html[data-he-mode="dark"] .${EDITOR_CLASS} h1,
    html[data-he-mode="dark"] .${EDITOR_CLASS} h2,
    html[data-he-mode="dark"] .${EDITOR_CLASS} h3,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} h1,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} h2,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} h3 {
      color: var(--he-text, #f3f6fb);
    }
    html[data-he-mode="dark"] .${EDITOR_CLASS} code:not(pre code),
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} code:not(pre code) {
      background: rgba(255, 255, 255, 0.09);
      border-color: rgba(255, 255, 255, 0.14);
      color: #fbbf24;
    }
    html[data-he-mode="dark"] .${EDITOR_CLASS} pre,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} pre {
      background: rgba(12, 15, 21, 0.72);
      border-color: rgba(255, 255, 255, 0.12);
      color: #e2e8f0;
    }
    html[data-he-mode="dark"] .${EDITOR_CLASS} blockquote,
    html:not([data-he-mode])[data-fdt-theme="dark"] .${EDITOR_CLASS} blockquote {
      background: rgba(255, 255, 255, 0.05);
      color: #b8c2cf;
    }
  `;
}

function createBubbleStyles() {
  return `
    :host {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 2147483640;
      pointer-events: none;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
    }
    .bubble {
      position: fixed;
      pointer-events: none;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      user-select: none;
    }
    .bubble[data-flip="1"] {
      flex-direction: column-reverse;
    }
    .bubble[hidden] { display: none !important; }
    .bar, .pop {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 4px 5px;
      border-radius: 10px;
      background: var(--b-surface, rgba(255, 255, 255, 0.96));
      border: 1px solid var(--b-border, rgba(15, 23, 42, 0.12));
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: var(--b-text, #1f2329);
    }
    .bubble[data-dark="1"] .bar,
    .bubble[data-dark="1"] .pop {
      background: var(--b-surface-dark, rgba(30, 35, 43, 0.96));
      border-color: var(--b-border-dark, rgba(255, 255, 255, 0.14));
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.28);
      color: var(--b-text-dark, #e6ebf2);
    }
    .pop { gap: 6px; padding: 5px 8px; }
    .pop[hidden], .tools[hidden], .link-box[hidden] { display: none !important; }
    .tools, .link-box { display: inline-flex; align-items: center; gap: 2px; }
    .sep {
      width: 1px;
      height: 16px;
      margin: 0 3px;
      background: rgba(15, 23, 42, 0.12);
    }
    .bubble[data-dark="1"] .sep { background: rgba(255, 255, 255, 0.14); }
    .btn {
      appearance: none;
      border: none;
      background: transparent;
      color: inherit;
      height: 27px;
      min-width: 27px;
      padding: 0 6px;
      border-radius: 7px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;
    }
    .btn:hover, .btn.active {
      background: color-mix(in srgb, var(--b-accent, #2E6F7D) 16%, transparent);
      color: var(--b-accent, #2E6F7D);
    }
    .btn-color {
      position: relative;
      padding: 0 7px;
    }
    .btn-color::after {
      content: "";
      position: absolute;
      left: 6px;
      right: 6px;
      bottom: 4px;
      height: 2.5px;
      border-radius: 2px;
      background: var(--a-color, #EF4444);
    }
    .swatch {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid transparent;
      padding: 0;
      cursor: pointer;
      transition: transform 0.1s ease, border-color 0.1s ease;
    }
    .swatch:hover { transform: scale(1.12); }
    .swatch.active { border-color: var(--b-text, #111827); }
    .bubble[data-dark="1"] .swatch.active { border-color: #ffffff; }
    .swatch-reset {
      appearance: none;
      border: 1px solid rgba(15, 23, 42, 0.18);
      background: transparent;
      color: inherit;
      height: 22px;
      padding: 0 6px;
      border-radius: 6px;
      font-size: 11px;
      cursor: pointer;
    }
    .bubble[data-dark="1"] .swatch-reset { border-color: rgba(255, 255, 255, 0.22); }
    .size-ctrl {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      margin-left: 2px;
      padding-left: 6px;
      border-left: 1px solid rgba(15, 23, 42, 0.12);
    }
    .bubble[data-dark="1"] .size-ctrl { border-left-color: rgba(255, 255, 255, 0.14); }
    .size-input {
      width: 44px;
      height: 22px;
      padding: 0 4px;
      border-radius: 5px;
      border: 1px solid rgba(15, 23, 42, 0.18);
      background: transparent;
      color: inherit;
      font-size: 12px;
      text-align: center;
      outline: none;
    }
    .bubble[data-dark="1"] .size-input { border-color: rgba(255, 255, 255, 0.22); }
    .size-input:focus { border-color: var(--b-accent, #2E6F7D); }
    .size-unit { font-size: 11px; opacity: 0.65; }
    .size-step {
      appearance: none;
      border: 1px solid rgba(15, 23, 42, 0.15);
      background: transparent;
      color: inherit;
      width: 20px;
      height: 22px;
      border-radius: 5px;
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
    }
    .bubble[data-dark="1"] .size-step { border-color: rgba(255, 255, 255, 0.20); }
    .link-input {
      width: 205px;
      height: 26px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(15, 23, 42, 0.18);
      background: rgba(248, 250, 252, 0.92);
      color: #1f2329;
      font-size: 12px;
      outline: none;
    }
    .bubble[data-dark="1"] .link-input {
      border-color: rgba(255, 255, 255, 0.18);
      background: rgba(18, 22, 28, 0.92);
      color: #eef2f7;
    }
    .link-input:focus { border-color: var(--b-accent, #2E6F7D); }
    .link-ok {
      height: 26px;
      padding: 0 10px;
      border-radius: 6px;
      border: none;
      background: var(--b-accent, #2E6F7D);
      color: #ffffff;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .link-cancel {
      height: 26px;
      padding: 0 7px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: inherit;
      opacity: 0.72;
      font-size: 12px;
      cursor: pointer;
    }
    .link-cancel:hover { opacity: 1; }
  `;
}

function createBadgeStyles() {
  return `
    :host {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
      margin-right: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
    }
    :host([data-abs="1"]) {
      position: absolute;
      margin-right: 0;
      z-index: 2;
    }
    .pill {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      height: 28px;
      border-radius: 999px;
      border: 1px solid rgba(15, 23, 42, 0.12);
      background: rgba(15, 23, 42, 0.035);
      color: rgba(31, 35, 41, 0.62);
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      user-select: none;
      overflow: hidden;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }
    .pill[data-dark="1"] {
      border-color: rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: rgba(230, 235, 242, 0.60);
    }
    .pill[data-state="active"] {
      border-color: var(--p-accent, #2E6F7D);
      background: color-mix(in srgb, var(--p-accent, #2E6F7D) 14%, transparent);
      color: var(--p-accent, #2E6F7D);
    }
    .pill[data-state="plain"] {
      border-color: rgba(15, 23, 42, 0.18);
      background: rgba(15, 23, 42, 0.04);
      color: rgba(31, 35, 41, 0.72);
    }
    .pill[data-dark="1"][data-state="plain"] {
      border-color: rgba(255, 255, 255, 0.18);
      background: rgba(255, 255, 255, 0.07);
      color: rgba(230, 235, 242, 0.76);
    }
    .pill[data-state="blocked"] { border-style: dashed; opacity: 0.74; }
    .pill[data-state="error"] {
      border-color: #ef4444;
      background: rgba(239, 68, 68, 0.12);
      color: #ef4444;
    }
    .pill-main, .pill-close, .pill-restore {
      appearance: none;
      border: none;
      margin: 0;
      height: 100%;
      background: transparent;
      color: inherit;
      font: inherit;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .pill-main[hidden], .pill-close[hidden], .pill-restore[hidden] { display: none !important; }
    .pill-main { gap: 5px; padding: 0 10px; }
    .pill[data-state="active"] .pill-main,
    .pill[data-state="plain"] .pill-main { padding: 0 8px 0 10px; }
    .pill[data-state="plain"] .pill-main,
    .pill[data-state="blocked"] .pill-main,
    .pill[data-state="error"] .pill-main { cursor: default; }
    .pill-main:hover { background: color-mix(in srgb, var(--p-accent, #2E6F7D) 10%, transparent); }
    .pill-close {
      width: 24px;
      padding: 0;
      border-left: 1px solid color-mix(in srgb, var(--p-accent, #2E6F7D) 30%, transparent);
    }
    .pill-close:hover { background: rgba(239, 68, 68, 0.16); color: #ef4444; }
    .pill-restore {
      padding: 0 9px 0 8px;
      font-size: 11px;
      border-left: 1px solid rgba(15, 23, 42, 0.12);
      color: var(--p-accent, #2E6F7D);
    }
    .pill[data-dark="1"] .pill-restore { border-left-color: rgba(255, 255, 255, 0.14); }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      opacity: 0.45;
      flex-shrink: 0;
    }
    .pill[data-state="active"] .dot { opacity: 1; }
    .pill[data-state="plain"] .dot { display: none; }
  `;
}

// ---------- Main Controller ----------

export function createTiptapComposer(win, doc, options = {}) {
  const getSettings = typeof options.getSettings === 'function' ? options.getSettings : null;
  const sendCoordinator = options.sendCoordinator || null;

  function readCfg() {
    const s = getSettings ? getSettings() : null;
    return {
      richTextEnabled: s ? Boolean(s.richTextEnabled) : enabled,
      richTextWysiwyg: s ? Boolean(s.richTextWysiwyg) : true,
      richTextPasteConvert: s ? Boolean(s.richTextPasteConvert) : true,
      richTextBadge: s ? Boolean(s.richTextBadge) : true
    };
  }

  let enabled = false;
  let listenersBound = false;
  let isInternalPasteDispatch = false;
  let isDark = false;
  let accentHex = '#2E6F7D';

  let bubbleHost = null;
  let bubbleEl = null;
  let toolsEl = null;
  let stylePopEl = null;
  let linkBoxEl = null;
  let linkInputEl = null;
  let sizeInputEl = null;
  let colorBtnEl = null;
  let lastCommittedSize = null;
  let lastAnchorRect = null;
  let bubbleContext = null; // { mode: 'tiptap'|'native', sendBox, selectionFrom, selectionTo, nativeRange, nativeEditor, nativeText }

  const boxStates = new WeakMap();
  const mountedBadges = new Set();
  const activeBoxes = new Set();

  function getBoxState(sendBox) {
    let st = boxStates.get(sendBox);
    if (!st) {
      st = {
        active: false,
        editor: null,
        hostEl: null,
        chatId: '',
        manualOverride: null, // null | 'plain'
        forcedEngine: null, // null | 'marks' | 'markdown'
        sending: false,
        flashError: '',
        flashTimer: 0,
        badgeHost: null,
        badgePill: null,
        badgeMain: null,
        badgeText: null,
        badgeClose: null,
        badgeRestore: null,
        btnSend: null
      };
      boxStates.set(sendBox, st);
    }
    return st;
  }

  function readThemeState() {
    const root = doc.documentElement;
    if (!root) {
      isDark = false;
      accentHex = '#2E6F7D';
      return { isDark, accentHex, surface: '', border: '', text: '' };
    }
    const heMode = root.getAttribute('data-he-mode');
    const fdtTheme = root.getAttribute('data-fdt-theme');
    isDark = heMode ? heMode === 'dark' : fdtTheme === 'dark';
    let surface = '';
    let border = '';
    let text = '';
    try {
      const cs = win.getComputedStyle(root);
      const hePrimary = cs.getPropertyValue('--he-primary').trim();
      const fdtAccent = cs.getPropertyValue('--fdt-accent').trim();
      accentHex = hePrimary || fdtAccent || '#2E6F7D';
      surface = cs.getPropertyValue('--he-surface').trim();
      border = cs.getPropertyValue('--he-border').trim();
      text = cs.getPropertyValue('--he-text').trim();
    } catch (e) {
      accentHex = '#2E6F7D';
    }
    return { isDark, accentHex, surface, border, text };
  }

  function applyThemeToUi() {
    const theme = readThemeState();
    if (bubbleEl) {
      bubbleEl.setAttribute('data-dark', theme.isDark ? '1' : '0');
      bubbleEl.style.setProperty('--b-accent', theme.accentHex);
      if (theme.surface) {
        bubbleEl.style.setProperty(theme.isDark ? '--b-surface-dark' : '--b-surface', theme.surface);
      }
      if (theme.border) {
        bubbleEl.style.setProperty(theme.isDark ? '--b-border-dark' : '--b-border', theme.border);
      }
      if (theme.isDark) {
        bubbleEl.style.setProperty('--b-text-dark', resolveDarkBubbleText(theme.text));
      } else if (theme.text) {
        bubbleEl.style.setProperty('--b-text', theme.text);
      }
    }
    mountedBadges.forEach((entry) => {
      if (!entry.host || !entry.host.isConnected) {
        mountedBadges.delete(entry);
        return;
      }
      if (entry.pill) {
        entry.pill.setAttribute('data-dark', theme.isDark ? '1' : '0');
        entry.pill.style.setProperty('--p-accent', theme.accentHex);
      }
      if (entry.btnSend) alignBadgeWithSendBtn(entry.host, entry.btnSend);
    });
  }

  function alignBadgeWithSendBtn(host, btnSend) {
    if (!host || !btnSend || !host.isConnected || !btnSend.isConnected) return;
    try {
      const cs = win.getComputedStyle(btnSend);
      if (cs && (cs.position === 'absolute' || cs.position === 'fixed')) {
        host.setAttribute('data-abs', '1');
        const parent = btnSend.offsetParent || btnSend.parentElement;
        const pRect = parent && parent.getBoundingClientRect ? parent.getBoundingClientRect() : null;
        const bRect = btnSend.getBoundingClientRect();
        if (pRect && pRect.width > 0 && bRect.width > 0) {
          const pCs = win.getComputedStyle(parent);
          const pBorderRight = (pCs && parseFloat(pCs.borderRightWidth)) || 0;
          const pBorderBottom = (pCs && parseFloat(pCs.borderBottomWidth)) || 0;
          const rightDist = Math.max(0, Math.round(pRect.right - pBorderRight - bRect.left + 8));
          const bottomDist = Math.max(0, Math.round(pRect.bottom - pBorderBottom - bRect.bottom + Math.max(0, (bRect.height - 28) / 2)));
          host.style.right = `${rightDist}px`;
          host.style.bottom = `${bottomDist}px`;
          host.style.top = 'auto';
          host.style.left = 'auto';
        } else {
          host.style.right = '96px';
          host.style.bottom = cs.bottom && cs.bottom !== 'auto' ? cs.bottom : '8px';
          host.style.top = 'auto';
          host.style.left = 'auto';
        }
      } else {
        host.removeAttribute('data-abs');
        host.style.right = '';
        host.style.bottom = '';
        host.style.top = '';
        host.style.left = '';
      }
    } catch (e) {}
  }

  function updateBadge(sendBox) {
    const st = getBoxState(sendBox);
    if (!st.badgeHost || !st.badgePill || !st.badgeMain || !st.badgeText) return;
    const cfg = readCfg();
    st.badgeHost.hidden = !cfg.richTextBadge;
    if (!cfg.richTextBadge) return;

    const nativeEditor = findNativeEditorInSendBox(sendBox);
    const currentText = st.active && st.editor ? tiptapJsonToPlainText(st.editor.getJSON()) : extractEditorText(nativeEditor);
    const safety = inspectSafetyBlock(nativeEditor, sendBox, currentText, win, doc, sendCoordinator);

    let state = 'idle';
    let text = '富文本';
    let title = cfg.richTextWysiwyg
      ? '点击进入富文本实时预览（Ctrl/Cmd+Shift+M）'
      : '当前为源码模式：支持选区排版或手写 Markdown 发送';
    let showClose = false;
    let showRestore = false;

    if (st.flashError) {
      state = 'error';
      text = st.flashError;
      title = st.flashError;
    } else if (safety.blocked) {
      state = 'blocked';
      text = safety.label;
      title = '检测到图片、附件、引用、@提及或自动 @Bot，自动使用原版通道发送';
    } else if (st.manualOverride === 'plain') {
      state = 'plain';
      text = '纯文本';
      title = '当前按原版纯文本发送，点击右侧恢复富文本';
      showRestore = true;
    } else if (st.active && st.editor) {
      const analysis = analyzeTiptapDoc(st.editor.getJSON());
      const effectiveEngine = st.forcedEngine || analysis.suggestedEngine;
      state = 'active';
      showClose = true;
      if (effectiveEngine === 'markdown') {
        text = '富文本 · MD';
        title = '当前以 Markdown/混排 RTC V2 发送；点击切换引擎，× 退回纯文本';
      } else {
        text = '富文本 · 预览';
        title = '当前以 Marks RTC V2 发送（三端真彩色/字号）；点击切换引擎，× 退回纯文本';
      }
    } else if (currentText.trim()) {
      const rawAna = analyzeRawMarkdown(currentText);
      if (rawAna.hasStrongTrigger) {
        const effectiveEngine = st.forcedEngine || rawAna.suggestedEngine;
        state = 'active';
        showClose = true;
        text = effectiveEngine === 'markdown' ? '富文本 · MD' : '富文本 · 预览';
        title = cfg.richTextWysiwyg
          ? '已识别富文本语法，发送时自动渲染；点击切换预览/引擎'
          : '源码模式已识别富文本语法，发送时自动渲染；点击切换引擎';
      }
    }

    st.badgePill.setAttribute('data-state', state);
    st.badgeText.textContent = text;
    st.badgeMain.title = title;
    st.badgeClose.hidden = !showClose;
    st.badgeRestore.hidden = !showRestore;
  }

  function flashError(sendBox, message) {
    const st = getBoxState(sendBox);
    if (st.flashTimer) win.clearTimeout(st.flashTimer);
    st.flashError = String(message || '发送失败').slice(0, 18);
    updateBadge(sendBox);
    st.flashTimer = win.setTimeout(() => {
      st.flashTimer = 0;
      st.flashError = '';
      updateBadge(sendBox);
    }, 2600);
  }

  function checkChatChanged() {
    if (!enabled || activeBoxes.size === 0) return;
    const curId = readActiveChatIdDirect(getPageWindow(), doc);
    if (!curId) return;
    Array.from(activeBoxes).forEach((box) => {
      const st = getBoxState(box);
      if (!box.isConnected) {
        exitTiptap(box, { writeBack: false, focusNative: false });
        return;
      }
      if (st.chatId && st.chatId !== curId) {
        exitTiptap(box, { writeBack: false, focusNative: false, clearAfter: true });
      }
    });
  }

  function sendFromNativeMarkdown(sendBox, { forcedEngine = null } = {}) {
    const st = getBoxState(sendBox);
    if (st.sending) return false;
    const nativeEditor = findNativeEditorInSendBox(sendBox);
    if (!nativeEditor) return false;
    const rawText = extractEditorText(nativeEditor);
    if (!rawText.trim()) return false;

    const safety = inspectSafetyBlock(nativeEditor, sendBox, rawText, win, doc, sendCoordinator);
    if (safety.blocked) {
      flashError(sendBox, safety.label);
      return false;
    }

    const pageWin = getPageWindow();
    const activeChatId = readActiveChatIdDirect(pageWin, doc);
    const useEngine = forcedEngine || st.forcedEngine || undefined;
    const built = buildRtcPayloadFromRawMarkdown(rawText, useEngine);
    if (!built || !built.payload) return false;

    st.sending = true;
    const res = sendDirectOnPageWindow(pageWin, doc, built.payload, activeChatId);
    st.sending = false;
    if (res && res.ok) {
      hideBubble();
      clearNativeEditor(nativeEditor, doc);
      st.manualOverride = null;
      st.forcedEngine = null;
      updateBadge(sendBox);
      return true;
    }
    flashError(sendBox, (res && res.error) || '发送失败');
    return false;
  }

  function sendFromTiptap(sendBox, { forcedEngine = null } = {}) {
    const st = getBoxState(sendBox);
    if (!st.active || !st.editor || st.sending) return;
    const json = st.editor.getJSON();
    const plain = tiptapJsonToPlainText(json);
    if (!plain.trim()) return;

    const nativeEditor = findNativeEditorInSendBox(sendBox);
    const safety = inspectSafetyBlock(nativeEditor, sendBox, plain, win, doc, sendCoordinator);
    if (safety.blocked) {
      exitTiptap(sendBox, { writeBack: true, plainFallback: true, focusNative: true });
      flashError(sendBox, safety.label);
      return;
    }

    const pageWin = getPageWindow();
    const activeChatId = readActiveChatIdDirect(pageWin, doc);
    if (st.chatId && activeChatId && st.chatId !== activeChatId) {
      exitTiptap(sendBox, { writeBack: false, focusNative: false, clearAfter: true });
      flashError(sendBox, '会话已切换');
      return;
    }

    const useEngine = forcedEngine || st.forcedEngine || undefined;
    const built = buildRtcPayloadFromTiptapJson(json, useEngine);
    if (!built || !built.payload) return;

    st.sending = true;
    const res = sendDirectOnPageWindow(pageWin, doc, built.payload, st.chatId || activeChatId);
    st.sending = false;
    if (res && res.ok) {
      hideBubble();
      exitTiptap(sendBox, { writeBack: false, focusNative: true, clearNative: true, clearAfter: true });
    } else {
      flashError(sendBox, (res && res.error) || '发送失败');
    }
  }

  function routeSendTrigger({ trigger, sendBox, forceRich = false }) {
    const st = getBoxState(sendBox);
    const isWysiwyg = Boolean(st.active && st.editor);
    const nativeEd = findNativeEditorInSendBox(sendBox);
    const btnSend = sendBox.querySelector('.btn-send');
    const text = isWysiwyg
      ? tiptapJsonToMarkdown(st.editor.getJSON(), { compactBlocks: true })
      : extractEditorText(nativeEd);
    const trimmed = text.trim();
    const safety = inspectSafetyBlock(nativeEd, sendBox, text, win, doc, sendCoordinator);

    let willSendRich = false;
    if (forceRich && trimmed) {
      willSendRich = true;
    } else if (isWysiwyg && trimmed && !safety.blocked && st.manualOverride !== 'plain') {
      willSendRich = true;
    } else if (!isWysiwyg && trimmed && !safety.blocked && st.manualOverride !== 'plain') {
      willSendRich = Boolean(analyzeRawMarkdown(text).hasStrongTrigger);
    }

    if (sendCoordinator && typeof sendCoordinator.coordinateSend === 'function') {
      const coord = sendCoordinator.coordinateSend({
        trigger,
        isWysiwyg,
        willSendRich,
        forceRich,
        text,
        nativeEd,
        btnSend,
        exitWysiwyg: (suffix) => {
          const base = isWysiwyg ? tiptapJsonToPlainText(st.editor.getJSON()) : text;
          const merged = suffix ? `${base}${suffix}` : base;
          if (isWysiwyg) {
            exitTiptap(sendBox, { writeBack: true, overrideText: merged, focusNative: true });
          } else if (nativeEd && suffix) {
            writeTextToNativeEditor(nativeEd, merged, doc, { win, setInternalGuard: (v) => { isInternalPasteDispatch = v; } });
          }
        }
      });
      if (coord.mode === 'rich') {
        if (isWysiwyg) sendFromTiptap(sendBox);
        else sendFromNativeMarkdown(sendBox);
      }
      return Boolean(coord.preventDefault);
    }

    if (willSendRich || (isWysiwyg && trimmed)) {
      if (isWysiwyg) sendFromTiptap(sendBox);
      else sendFromNativeMarkdown(sendBox);
      return true;
    }
    return false;
  }

  function createEditorInstance(sendBox, hostEl, initialHtml) {
    const pageWin = getPageWindow();
    const editor = new Editor({
      element: hostEl,
      extensions: [
        Document,
        Paragraph,
        Text,
        Bold,
        Italic,
        Strike,
        Code,
        SmartCodeBlock,
        Heading.configure({ levels: [1, 2, 3] }),
        BulletList,
        OrderedList,
        ListItem,
        Blockquote,
        HardBreak,
        History,
        Link.configure({
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' }
        }),
        Placeholder.configure({
          placeholder: '支持 # 标题、- 列表、> 引用、``` 代码块、**粗体**；输入 @ 自动切回原版'
        }),
        TextStyle,
        Color,
        FontSize
      ],
      content: initialHtml || '<p></p>',
      editorProps: {
        attributes: {
          class: EDITOR_CLASS,
          spellcheck: 'false'
        },
        handleKeyDown: (view, event) => {
          if (event.isComposing || view.composing || event.keyCode === 229) return false;
          const mod = event.metaKey || event.ctrlKey;

          // Ctrl/Cmd+Shift+M 切换回原版（保留 Markdown 文本）
          if (mod && event.shiftKey && event.key.toLowerCase() === 'm') {
            event.preventDefault();
            exitTiptap(sendBox, { writeBack: true, plainFallback: false, focusNative: true });
            return true;
          }

          // Ctrl/Cmd+Shift+Enter 强制富文本直发
          if (mod && event.shiftKey && event.key === 'Enter') {
            event.preventDefault();
            routeSendTrigger({ trigger: 'enter', sendBox, forceRich: true });
            return true;
          }

          // Ctrl/Cmd+Alt+0 还原为正文段落（1/2/3 由 Heading 扩展自带快捷键处理）
          if (mod && event.altKey && !event.shiftKey && event.key === '0') {
            event.preventDefault();
            editor.chain().focus().setParagraph().run();
            return true;
          }

          if (event.key === 'Escape' && bubbleEl && !bubbleEl.hidden) {
            event.preventDefault();
            hideBubble();
            return true;
          }

          if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
            const hotkey = readHotkeyDirect(pageWin, doc);
            if (hotkey === 1 && mod) {
              event.preventDefault();
              routeSendTrigger({ trigger: 'enter', sendBox, forceRich: false });
              return true;
            }
            if (hotkey === 0 && !mod) {
              const inBlock =
                editor.isActive('heading') ||
                editor.isActive('codeBlock') ||
                editor.isActive('bulletList') ||
                editor.isActive('orderedList') ||
                editor.isActive('blockquote');
              if (!inBlock) {
                event.preventDefault();
                routeSendTrigger({ trigger: 'enter', sendBox, forceRich: false });
                return true;
              }
            }
          }
          return false;
        },
        handleTextInput: (view, from, to, text) => {
          // 普通文本输入 @ 时无损退回原版并触发企信 @ 选择面板（代码块/行内代码内除外）
          if (text === '@' && !view.composing) {
            if (!editor.isActive('codeBlock') && !editor.isActive('code')) {
              const docSize = view.state.doc.content.size;
              const safeFrom = Math.max(0, Math.min(from, docSize));
              const safeTo = Math.max(safeFrom, Math.min(to, docSize));
              const beforeText = view.state.doc.textBetween(0, safeFrom, '\n', '\n');
              const afterText = view.state.doc.textBetween(safeTo, docSize, '\n', '\n');
              let backText = `${beforeText}@${afterText}`;
              if (!afterText && !backText.endsWith('@')) {
                backText += '@';
              }
              const caretPos = beforeText.length + 1;
              win.setTimeout(() => {
                const stNow = getBoxState(sendBox);
                if (!stNow.active) return;
                exitTiptap(sendBox, {
                  writeBack: true,
                  overrideText: backText,
                  caretOffset: caretPos,
                  focusNative: true
                });
              }, 0);
              return true;
            }
          }
          return false;
        },
        handlePaste: (view, event) => {
          const cd = event.clipboardData;
          if (!cd) return false;
          const imageFiles = [];
          const items = cd.items || [];
          for (let i = 0; i < items.length; i += 1) {
            if (items[i].kind === 'file' && /^image\//i.test(items[i].type)) {
              const f = items[i].getAsFile();
              if (f) imageFiles.push(f);
            }
          }
          const html = cd.getData('text/html') || '';
          const hasImgHtml = /inner-img/i.test(html) || /<img(?:\s|>)/i.test(html);
          if (imageFiles.length > 0 || hasImgHtml) {
            event.preventDefault();
            const nativeEditor = findNativeEditorInSendBox(sendBox);
            const curPlain = tiptapJsonToPlainText(editor.getJSON());
            exitTiptap(sendBox, { writeBack: Boolean(curPlain), overrideText: curPlain, focusNative: true });
            if (imageFiles.length > 0 && nativeEditor) {
              win.setTimeout(() => {
                forwardImagePasteToNative(nativeEditor, imageFiles, (v) => {
                  isInternalPasteDispatch = v;
                });
              }, 20);
            }
            return true;
          }

          // 关闭「粘贴自动转 Markdown」时，仅以纯文本插入
          if (!readCfg().richTextPasteConvert) {
            const rawPlain = cd.getData('text/plain') || '';
            if (rawPlain) {
              event.preventDefault();
              editor.commands.insertContent(
                rawPlain
                  .replace(/\r\n?/g, '\n')
                  .split('\n')
                  .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') || '<br>'}</p>`)
                  .join('')
              );
              return true;
            }
            return false;
          }

          // 若粘贴的富 HTML 含结构化内容且光标不在代码块内，转成干净 Markdown 再解析为 Tiptap 节点
          if (html && !editor.isActive('codeBlock')) {
            const conv = clipboardHtmlToMarkdown(html);
            if (!conv.hasImage && conv.hasStructured && conv.markdown) {
              event.preventDefault();
              editor.commands.insertContent(markdownToTiptapHtml(conv.markdown));
              return true;
            }
          }

          // 纯文本带强 Markdown 语法（且不在代码块内）
          const plain = cd.getData('text/plain') || '';
          if (plain && !editor.isActive('codeBlock') && hasRichMarkdownSyntax(plain)) {
            event.preventDefault();
            editor.commands.insertContent(markdownToTiptapHtml(plain));
            return true;
          }
          return false;
        }
      },
      onUpdate: () => {
        updateBadge(sendBox);
      },
      onSelectionUpdate: () => {
        scheduleBubbleSync(sendBox, editor);
      },
      onBlur: () => {
        win.setTimeout(() => {
          const active = doc.activeElement;
          if (bubbleHost && (active === bubbleHost || (bubbleHost.shadowRoot && bubbleHost.shadowRoot.activeElement))) {
            return;
          }
          hideBubble();
        }, 120);
      }
    });
    return editor;
  }

  function enterTiptap(sendBox, options = {}) {
    if (!enabled || !readCfg().richTextWysiwyg || !sendBox) return false;
    const nativeHost = findNativeHostElement(sendBox);
    const nativeEditor = findNativeEditorInSendBox(sendBox);
    if (!nativeHost || !nativeEditor) return false;

    const st = getBoxState(sendBox);
    const seedText = typeof options.seedText === 'string' ? options.seedText : extractEditorText(nativeEditor);
    const safety = inspectSafetyBlock(nativeEditor, sendBox, seedText, win, doc, sendCoordinator);
    if (safety.blocked) {
      updateBadge(sendBox);
      return false;
    }

    st.manualOverride = null;
    if (st.active && st.editor) {
      if (typeof options.seedText === 'string') {
        st.editor.commands.setContent(markdownToTiptapHtml(options.seedText), false);
      }
      if (options.focus !== false) st.editor.commands.focus('end');
      updateBadge(sendBox);
      return true;
    }

    const html = typeof options.seedHtml === 'string' ? options.seedHtml : markdownToTiptapHtml(seedText);
    const hostEl = doc.createElement('div');
    hostEl.className = HOST_CLASS;
    hostEl.addEventListener('mousedown', (evt) => {
      if (evt.target === hostEl && st.active && st.editor) {
        evt.preventDefault();
        st.editor.commands.focus('end');
      }
    });
    nativeHost.setAttribute(HIDDEN_ATTR, '1');
    if (nativeHost.parentNode) {
      nativeHost.parentNode.insertBefore(hostEl, nativeHost.nextSibling);
    }

    const editor = createEditorInstance(sendBox, hostEl, html);
    st.active = true;
    st.editor = editor;
    st.hostEl = hostEl;
    st.chatId = readActiveChatIdDirect(getPageWindow(), doc);
    st.btnSend = sendBox.querySelector('.btn-send');
    activeBoxes.add(sendBox);

    updateBadge(sendBox);
    if (options.focus !== false) {
      win.setTimeout(() => {
        if (st.active && st.editor) st.editor.commands.focus('end');
      }, 0);
    }
    return true;
  }

  function exitTiptap(sendBox, options = {}) {
    const {
      writeBack = true,
      plainFallback = false,
      overrideText = null,
      caretOffset = null,
      focusNative = false,
      clearNative = false,
      setPlainOverride = false,
      clearAfter = false
    } = options;
    const st = getBoxState(sendBox);
    const nativeHost = findNativeHostElement(sendBox);
    const nativeEditor = findNativeEditorInSendBox(sendBox);

    let outText = '';
    if (st.editor) {
      const json = st.editor.getJSON();
      if (typeof overrideText === 'string') {
        outText = overrideText;
      } else if (plainFallback) {
        outText = tiptapJsonToPlainText(json);
      } else {
        outText = tiptapJsonToMarkdown(json, { compactBlocks: true });
      }
      if (clearAfter) {
        try { st.editor.commands.clearContent(false); } catch (e) {}
      }
      try { st.editor.destroy(); } catch (e) {}
    }

    if (st.hostEl && st.hostEl.parentNode) st.hostEl.parentNode.removeChild(st.hostEl);
    st.active = false;
    st.editor = null;
    st.hostEl = null;
    st.chatId = '';
    st.forcedEngine = null;
    activeBoxes.delete(sendBox);

    if (nativeHost) {
      nativeHost.removeAttribute(HIDDEN_ATTR);
      void nativeHost.offsetHeight;
    }
    if (nativeEditor) {
      if (clearNative) {
        clearNativeEditor(nativeEditor, doc);
      } else if (writeBack) {
        writeTextToNativeEditor(nativeEditor, outText, doc, {
          nativeHost,
          win,
          caretOffset,
          setInternalGuard: (v) => { isInternalPasteDispatch = v; }
        });
      }
      if (focusNative) {
        try { nativeEditor.focus(); } catch (e) {}
      }
    }

    // 防止写回过程中派发的合成 input 事件误清 plain 标记
    if (setPlainOverride && outText.trim()) {
      st.manualOverride = 'plain';
    } else if (clearNative || !outText.trim()) {
      st.manualOverride = null;
    }

    hideBubble();
    updateBadge(sendBox);
  }

  // ---------- Shadow DOM BubbleMenu ----------

  function ensureBubbleMenu() {
    if (bubbleHost && bubbleHost.isConnected) return;
    bubbleHost = doc.createElement('div');
    bubbleHost.id = BUBBLE_ID;
    const shadow = bubbleHost.attachShadow({ mode: 'open' });

    const style = doc.createElement('style');
    style.textContent = createBubbleStyles();
    shadow.appendChild(style);

    bubbleEl = doc.createElement('div');
    bubbleEl.className = 'bubble';
    bubbleEl.hidden = true;

    const bar = doc.createElement('div');
    bar.className = 'bar';

    toolsEl = doc.createElement('div');
    toolsEl.className = 'tools';

    const mkBtn = (label, title, act, cls = '') => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = `btn${cls ? ' ' + cls : ''}`;
      b.textContent = label;
      b.title = title;
      b.setAttribute('data-act', act);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', (e) => {
        e.preventDefault();
        handleBubbleAction(act);
      });
      return b;
    };

    toolsEl.appendChild(mkBtn('H1', '一级标题', 'h1'));
    toolsEl.appendChild(mkBtn('H2', '二级标题', 'h2'));
    toolsEl.appendChild(mkBtn('H3', '三级标题', 'h3'));

    const sep1 = doc.createElement('span');
    sep1.className = 'sep';
    toolsEl.appendChild(sep1);

    toolsEl.appendChild(mkBtn('B', '加粗', 'bold'));
    toolsEl.appendChild(mkBtn('I', '斜体', 'italic'));
    toolsEl.appendChild(mkBtn('S', '删除线', 'strike'));
    toolsEl.appendChild(mkBtn('</>', '行内代码', 'code'));

    const sep2 = doc.createElement('span');
    sep2.className = 'sep';
    toolsEl.appendChild(sep2);

    colorBtnEl = mkBtn('A', '文字颜色与字号（12–36px）', 'style-pop', 'btn-color');
    toolsEl.appendChild(colorBtnEl);
    toolsEl.appendChild(mkBtn('链', '插入/编辑链接', 'link'));
    toolsEl.appendChild(mkBtn('清', '清除格式', 'clear'));

    // Link box
    linkBoxEl = doc.createElement('div');
    linkBoxEl.className = 'link-box';
    linkBoxEl.hidden = true;
    linkInputEl = doc.createElement('input');
    linkInputEl.type = 'text';
    linkInputEl.className = 'link-input';
    linkInputEl.placeholder = '输入 https:// 链接，回车确认';
    linkInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyLink();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeLinkBox();
      }
    });
    const okBtn = doc.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'link-ok';
    okBtn.textContent = '确定';
    okBtn.addEventListener('click', applyLink);
    const cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'link-cancel';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeLinkBox);
    linkBoxEl.appendChild(linkInputEl);
    linkBoxEl.appendChild(okBtn);
    linkBoxEl.appendChild(cancelBtn);

    bar.appendChild(toolsEl);
    bar.appendChild(linkBoxEl);

    // Color & fontSize popover
    stylePopEl = doc.createElement('div');
    stylePopEl.className = 'pop';
    stylePopEl.hidden = true;
    stylePopEl.addEventListener('mousedown', (e) => {
      if (e.target !== sizeInputEl) e.preventDefault();
    });

    TEXT_COLOR_PALETTE.forEach((c) => {
      const sw = doc.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch';
      sw.style.background = c.hex;
      sw.title = c.label;
      sw.setAttribute('data-color', c.hex);
      sw.addEventListener('click', () => applyColor(c.hex));
      stylePopEl.appendChild(sw);
    });

    const resetColorBtn = doc.createElement('button');
    resetColorBtn.type = 'button';
    resetColorBtn.className = 'swatch-reset';
    resetColorBtn.textContent = '默认';
    resetColorBtn.title = '恢复默认文字颜色与字号';
    resetColorBtn.addEventListener('click', () => applyResetTextStyle());
    stylePopEl.appendChild(resetColorBtn);

    const sizeCtrl = doc.createElement('div');
    sizeCtrl.className = 'size-ctrl';
    const commitFontSize = (rawVal) => {
      const next = clampFontSizeNumber(rawVal);
      sizeInputEl.value = String(next);
      if (lastCommittedSize === next) return;
      lastCommittedSize = next;
      applyFontSize(next);
    };
    const decBtn = doc.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'size-step';
    decBtn.textContent = '−';
    decBtn.addEventListener('click', () => {
      commitFontSize((Number(sizeInputEl.value) || DEFAULT_FONT_SIZE) - 1);
    });
    sizeInputEl = doc.createElement('input');
    sizeInputEl.type = 'number';
    sizeInputEl.min = String(MIN_FONT_SIZE);
    sizeInputEl.max = String(MAX_FONT_SIZE);
    sizeInputEl.value = String(DEFAULT_FONT_SIZE);
    sizeInputEl.className = 'size-input';
    sizeInputEl.title = `字号 ${MIN_FONT_SIZE}–${MAX_FONT_SIZE}px`;
    sizeInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitFontSize(sizeInputEl.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        stylePopEl.hidden = true;
      }
    });
    sizeInputEl.addEventListener('change', () => {
      commitFontSize(sizeInputEl.value);
    });
    const unitSpan = doc.createElement('span');
    unitSpan.className = 'size-unit';
    unitSpan.textContent = 'px';
    const incBtn = doc.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'size-step';
    incBtn.textContent = '+';
    incBtn.addEventListener('click', () => {
      commitFontSize((Number(sizeInputEl.value) || DEFAULT_FONT_SIZE) + 1);
    });
    sizeCtrl.appendChild(decBtn);
    sizeCtrl.appendChild(sizeInputEl);
    sizeCtrl.appendChild(unitSpan);
    sizeCtrl.appendChild(incBtn);
    stylePopEl.appendChild(sizeCtrl);

    bubbleEl.appendChild(stylePopEl);
    bubbleEl.appendChild(bar);
    shadow.appendChild(bubbleEl);
    (doc.body || doc.documentElement).appendChild(bubbleHost);
    applyThemeToUi();
  }

  function closeLinkBox() {
    if (linkBoxEl) linkBoxEl.hidden = true;
    if (toolsEl) toolsEl.hidden = false;
  }

  function hideBubble() {
    if (!bubbleEl) return;
    bubbleEl.hidden = true;
    if (stylePopEl) stylePopEl.hidden = true;
    closeLinkBox();
    lastCommittedSize = null;
    bubbleContext = null;
  }

  function positionBubble(rect) {
    if (!bubbleEl || !rect) return;
    lastAnchorRect = rect;
    const vw = win.innerWidth || 1280;
    const vh = win.innerHeight || 720;
    const margin = 8;
    const bWidth = bubbleEl.offsetWidth || 340;
    const bHeight = bubbleEl.offsetHeight || 38;

    const sendBox = bubbleContext && bubbleContext.sendBox;
    const container =
      sendBox && typeof sendBox.closest === 'function'
        ? sendBox.closest('.f-qx-send-wrapper, .f-qx-window') || sendBox
        : sendBox;

    // 水平方向：限制在输入容器与视口的交集内，留 8px 边距，防止压到左侧会话栏
    let minLeft = margin;
    let maxLeft = Math.max(margin, vw - bWidth - margin);
    if (container && typeof container.getBoundingClientRect === 'function') {
      try {
        const cRect = container.getBoundingClientRect();
        if (cRect && cRect.width > 0) {
          const boundLeft = Math.max(margin, cRect.left + margin);
          const boundRight = Math.min(vw - margin, cRect.right - margin);
          if (boundRight - boundLeft >= bWidth) {
            minLeft = boundLeft;
            maxLeft = boundRight - bWidth;
          } else {
            const clampedStart = Math.max(margin, Math.min(Math.max(margin, vw - bWidth - margin), boundLeft));
            minLeft = clampedStart;
            maxLeft = clampedStart;
          }
        }
      } catch (e) {}
    }
    const left = Math.max(minLeft, Math.min(maxLeft, rect.left + rect.width / 2 - bWidth / 2));

    // 垂直方向：默认选区上方；上方不足翻转到下方；避开输入区 .toolbar
    let top = rect.top - bHeight - 10;
    let flip = '0';
    if (top < margin) {
      top = rect.bottom + 10;
      flip = '1';
    }
    const toolbar =
      (sendBox && typeof sendBox.querySelector === 'function' && sendBox.querySelector('.toolbar')) ||
      (container && typeof container.querySelector === 'function' && container.querySelector('.toolbar'));
    if (toolbar && typeof toolbar.getBoundingClientRect === 'function') {
      try {
        const tRect = toolbar.getBoundingClientRect();
        if (tRect && tRect.width > 0 && tRect.height > 0) {
          if (top + bHeight > tRect.top - margin && top < tRect.bottom) {
            top = Math.max(margin, tRect.top - bHeight - margin);
            flip = '0';
          }
        }
      } catch (e) {}
    }
    top = Math.max(margin, Math.min(Math.max(margin, vh - bHeight - margin), top));

    bubbleEl.setAttribute('data-flip', flip);
    bubbleEl.style.top = `${Math.round(top)}px`;
    bubbleEl.style.left = `${Math.round(left)}px`;
  }

  function syncBubbleActiveStates(editor) {
    if (!toolsEl) return;
    const setAct = (act, on) => {
      const btn = toolsEl.querySelector(`[data-act="${act}"]`);
      if (btn) btn.classList.toggle('active', Boolean(on));
    };
    if (!editor) {
      ['h1', 'h2', 'h3', 'bold', 'italic', 'strike', 'code', 'link'].forEach((a) => setAct(a, false));
      if (colorBtnEl) colorBtnEl.style.setProperty('--a-color', '#EF4444');
      if (sizeInputEl) sizeInputEl.value = String(DEFAULT_FONT_SIZE);
      lastCommittedSize = DEFAULT_FONT_SIZE;
      return;
    }
    setAct('h1', editor.isActive('heading', { level: 1 }));
    setAct('h2', editor.isActive('heading', { level: 2 }));
    setAct('h3', editor.isActive('heading', { level: 3 }));
    setAct('bold', editor.isActive('bold'));
    setAct('italic', editor.isActive('italic'));
    setAct('strike', editor.isActive('strike'));
    setAct('code', editor.isActive('code'));
    setAct('link', editor.isActive('link'));

    const tsAttrs = editor.getAttributes('textStyle') || {};
    const curColor = resolveTextColorHex(tsAttrs.color);
    const curSize = resolveTextSizeNumber(tsAttrs.fontSize);
    if (colorBtnEl) colorBtnEl.style.setProperty('--a-color', curColor || '#EF4444');
    if (sizeInputEl && doc.activeElement !== bubbleHost) {
      sizeInputEl.value = String(curSize);
    }
    lastCommittedSize = curSize;
    if (stylePopEl) {
      stylePopEl.querySelectorAll('.swatch').forEach((sw) => {
        const hx = resolveTextColorHex(sw.getAttribute('data-color'));
        sw.classList.toggle('active', Boolean(curColor && hx === curColor));
      });
    }
  }

  function scheduleBubbleSync(sendBox, editor) {
    if (!enabled || !editor || !editor.view) return;
    const { from, to, empty } = editor.state.selection;
    if (empty || from === to) {
      hideBubble();
      return;
    }
    ensureBubbleMenu();
    applyThemeToUi();
    bubbleContext = { mode: 'tiptap', sendBox, selectionFrom: from, selectionTo: to };
    syncBubbleActiveStates(editor);
    closeLinkBox();
    bubbleEl.hidden = false;

    try {
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to);
      const rect = {
        top: Math.min(start.top, end.top),
        bottom: Math.max(start.bottom, end.bottom),
        left: Math.min(start.left, end.left),
        right: Math.max(start.right, end.right),
        width: Math.max(12, Math.abs(end.right - start.left))
      };
      positionBubble(rect);
    } catch (e) {
      const sel = doc.getSelection && doc.getSelection();
      if (sel && sel.rangeCount > 0) {
        positionBubble(sel.getRangeAt(0).getBoundingClientRect());
      }
    }
  }

  function ensureTiptapContextAndRun(fn) {
    if (!bubbleContext) return;
    if (bubbleContext.mode === 'tiptap') {
      const st = getBoxState(bubbleContext.sendBox);
      if (st.active && st.editor) {
        if (typeof bubbleContext.selectionFrom === 'number' && typeof bubbleContext.selectionTo === 'number') {
          st.editor.commands.setTextSelection({
            from: bubbleContext.selectionFrom,
            to: bubbleContext.selectionTo
          });
        }
        fn(st.editor, bubbleContext.sendBox);
        syncBubbleActiveStates(st.editor);
        updateBadge(bubbleContext.sendBox);
      }
      return;
    }

    // 原版输入框选中文字后点击浮动条：平滑切入 Tiptap 并应用对应格式
    const { sendBox, nativeEditor, nativeRange, nativeText } = bubbleContext;
    if (!sendBox || !nativeEditor || !nativeRange || !nativeText) return;
    const fullText = computeReplacedFullText(nativeEditor, nativeRange, nativeText, doc);
    let prefixLen = 0;
    try {
      const beforeRange = doc.createRange();
      beforeRange.selectNodeContents(nativeEditor);
      beforeRange.setEnd(nativeRange.startContainer, nativeRange.startOffset);
      prefixLen = extractContainerLinesText(beforeRange.cloneContents()).length;
    } catch (e) {}

    const wrap = (before, after) => {
      const replaced = computeReplacedFullText(nativeEditor, nativeRange, `${before}${nativeText}${after}`, doc);
      if (readCfg().richTextWysiwyg) {
        enterTiptap(sendBox, { seedText: replaced, focus: true });
      } else {
        writeTextToNativeEditor(nativeEditor, replaced, doc, {
          win,
          setInternalGuard: (v) => { isInternalPasteDispatch = v; }
        });
        updateBadge(sendBox);
      }
      hideBubble();
    };
    const res = fn(null, sendBox, { wrap, fullText, prefixLen, selected: nativeText });
    if (res === false) hideBubble();
  }

  function handleBubbleAction(act) {
    if (!bubbleContext) return;
    if (act === 'style-pop') {
      if (stylePopEl) {
        stylePopEl.hidden = !stylePopEl.hidden;
        if (lastAnchorRect) positionBubble(lastAnchorRect);
      }
      return;
    }
    if (act === 'link') {
      if (bubbleContext.mode === 'tiptap') {
        const st = getBoxState(bubbleContext.sendBox);
        const curHref = st.editor ? (st.editor.getAttributes('link').href || '') : '';
        toolsEl.hidden = true;
        linkBoxEl.hidden = false;
        linkInputEl.value = curHref;
        linkInputEl.focus();
        linkInputEl.select();
        if (lastAnchorRect) positionBubble(lastAnchorRect);
      } else {
        toolsEl.hidden = true;
        linkBoxEl.hidden = false;
        linkInputEl.value = '';
        linkInputEl.focus();
      }
      return;
    }

    ensureTiptapContextAndRun((editor, _box, nativeOps) => {
      if (editor) {
        switch (act) {
          case 'h1': editor.chain().focus().toggleHeading({ level: 1 }).run(); break;
          case 'h2': editor.chain().focus().toggleHeading({ level: 2 }).run(); break;
          case 'h3': editor.chain().focus().toggleHeading({ level: 3 }).run(); break;
          case 'bold': editor.chain().focus().toggleBold().run(); break;
          case 'italic': editor.chain().focus().toggleItalic().run(); break;
          case 'strike': editor.chain().focus().toggleStrike().run(); break;
          case 'code': editor.chain().focus().toggleCode().run(); break;
          case 'clear': editor.chain().focus().unsetAllMarks().clearNodes().run(); break;
          default: break;
        }
      } else if (nativeOps) {
        const hPrefix = nativeOps.prefixLen > 0 && !nativeOps.fullText.slice(0, nativeOps.prefixLen).endsWith('\n') ? '\n' : '';
        switch (act) {
          case 'h1': nativeOps.wrap(`${hPrefix}# `, ''); break;
          case 'h2': nativeOps.wrap(`${hPrefix}## `, ''); break;
          case 'h3': nativeOps.wrap(`${hPrefix}### `, ''); break;
          case 'bold': nativeOps.wrap('**', '**'); break;
          case 'italic': nativeOps.wrap('*', '*'); break;
          case 'strike': nativeOps.wrap('~~', '~~'); break;
          case 'code': nativeOps.wrap('`', '`'); break;
          case 'clear': return false;
          default: break;
        }
      }
    });
  }

  function applyColor(hex) {
    ensureTiptapContextAndRun((editor, _box, nativeOps) => {
      if (editor) {
        editor.chain().focus().setColor(hex).run();
      } else if (nativeOps) {
        nativeOps.wrap(`==[${hex}]`, '==');
      }
    });
  }

  function applyFontSize(sizeNum) {
    const clamped = clampFontSizeNumber(sizeNum);
    const px = `${clamped}px`;
    ensureTiptapContextAndRun((editor, _box, nativeOps) => {
      if (editor) {
        const curSize = resolveTextSizeNumber((editor.getAttributes('textStyle') || {}).fontSize);
        if (curSize === clamped) return;
        if (clamped === DEFAULT_FONT_SIZE) {
          editor.chain().focus().unsetFontSize().run();
        } else {
          editor.chain().focus().setFontSize(px).run();
        }
      } else if (nativeOps) {
        nativeOps.wrap(`==[${px}]`, '==');
      }
    });
  }

  function applyResetTextStyle() {
    lastCommittedSize = DEFAULT_FONT_SIZE;
    ensureTiptapContextAndRun((editor) => {
      if (editor) {
        editor.chain().focus().unsetColor().unsetFontSize().run();
      }
    });
  }

  function applyLink() {
    const raw = linkInputEl ? linkInputEl.value : '';
    const href = sanitizeLinkHref(raw);
    if (!raw.trim()) {
      ensureTiptapContextAndRun((editor) => {
        if (editor) editor.chain().focus().unsetLink().run();
      });
      closeLinkBox();
      return;
    }
    if (!href) return;
    ensureTiptapContextAndRun((editor, _box, nativeOps) => {
      if (editor) {
        editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
      } else if (nativeOps) {
        nativeOps.wrap('[', `](${href})`);
      }
    });
    closeLinkBox();
  }

  // ---------- Badge Mounting ----------

  function mountBadgeOnSendBox(sendBox) {
    if (!sendBox) return;
    const st = getBoxState(sendBox);
    if (st.badgeHost && st.badgeHost.isConnected) {
      if (st.btnSend) alignBadgeWithSendBtn(st.badgeHost, st.btnSend);
      updateBadge(sendBox);
      return;
    }
    const btnSend = sendBox.querySelector('.btn-send');
    if (!btnSend || !btnSend.parentNode) return;

    const host = doc.createElement('span');
    host.setAttribute(BADGE_ATTR, '1');
    const shadow = host.attachShadow({ mode: 'open' });

    const style = doc.createElement('style');
    style.textContent = createBadgeStyles();
    shadow.appendChild(style);

    const pill = doc.createElement('div');
    pill.className = 'pill';
    pill.setAttribute('data-dark', isDark ? '1' : '0');
    pill.style.setProperty('--p-accent', accentHex);

    const mainBtn = doc.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'pill-main';
    const dot = doc.createElement('span');
    dot.className = 'dot';
    const textSpan = doc.createElement('span');
    textSpan.textContent = '富文本';
    mainBtn.appendChild(dot);
    mainBtn.appendChild(textSpan);

    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pill-close';
    closeBtn.textContent = '×';
    closeBtn.title = '退出富文本，退回原版纯文本输入框';
    closeBtn.hidden = true;

    const restoreBtn = doc.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'pill-restore';
    restoreBtn.textContent = '恢复';
    restoreBtn.title = '恢复富文本编辑模式';
    restoreBtn.hidden = true;

    mainBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cfg = readCfg();
      if (st.active && st.editor) {
        const analysis = analyzeTiptapDoc(st.editor.getJSON());
        const currentEff = st.forcedEngine || analysis.suggestedEngine;
        st.forcedEngine = currentEff === 'markdown' ? 'marks' : 'markdown';
        updateBadge(sendBox);
      } else if (!cfg.richTextWysiwyg && st.manualOverride !== 'plain') {
        const nativeEd = findNativeEditorInSendBox(sendBox);
        const curText = extractEditorText(nativeEd);
        const ana = analyzeRawMarkdown(curText);
        if (ana.hasStrongTrigger) {
          const currentEff = st.forcedEngine || ana.suggestedEngine;
          st.forcedEngine = currentEff === 'markdown' ? 'marks' : 'markdown';
          updateBadge(sendBox);
        }
      } else if (st.manualOverride !== 'plain') {
        enterTiptap(sendBox);
      }
    });

    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (st.active) {
        exitTiptap(sendBox, { writeBack: true, plainFallback: false, setPlainOverride: true, focusNative: true });
      } else {
        st.manualOverride = 'plain';
        updateBadge(sendBox);
      }
    });

    restoreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      st.manualOverride = null;
      enterTiptap(sendBox);
    });

    pill.appendChild(mainBtn);
    pill.appendChild(closeBtn);
    pill.appendChild(restoreBtn);
    shadow.appendChild(pill);
    btnSend.parentNode.insertBefore(host, btnSend);

    st.badgeHost = host;
    st.badgePill = pill;
    st.badgeMain = mainBtn;
    st.badgeText = textSpan;
    st.badgeClose = closeBtn;
    st.badgeRestore = restoreBtn;
    st.btnSend = btnSend;

    mountedBadges.add({ host, pill, btnSend, sendBox });
    alignBadgeWithSendBtn(host, btnSend);
    updateBadge(sendBox);
  }

  function unmountAllBadges() {
    mountedBadges.forEach((entry) => {
      if (entry.host && entry.host.parentNode) entry.host.parentNode.removeChild(entry.host);
      if (entry.sendBox) {
        const st = getBoxState(entry.sendBox);
        st.badgeHost = null;
        st.badgePill = null;
        st.badgeMain = null;
        st.badgeText = null;
        st.badgeClose = null;
        st.badgeRestore = null;
      }
    });
    mountedBadges.clear();
  }

  // ---------- Global Document Event Handlers ----------

  function applyNativeSelectionShortcut(nativeEditor, sendBox, act) {
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    if (!nativeEditor.contains(range.startContainer)) return false;
    const selectedText = String(sel.toString() || '');
    if (!selectedText.trim()) return false;
    const safety = inspectSafetyBlock(nativeEditor, sendBox, extractEditorText(nativeEditor), win, doc, sendCoordinator);
    if (safety.blocked) return false;
    const formatted = formatSelectionMarkdown(selectedText, act);
    const replaced = computeReplacedFullText(nativeEditor, range, formatted, doc);
    if (readCfg().richTextWysiwyg) {
      enterTiptap(sendBox, { seedText: replaced, focus: true });
    } else {
      writeTextToNativeEditor(nativeEditor, replaced, doc, {
        win,
        setInternalGuard: (v) => { isInternalPasteDispatch = v; }
      });
      updateBadge(sendBox);
    }
    return true;
  }

  function onDocumentInput(e) {
    if (!enabled) return;
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest(`.${EDITOR_CLASS}`)) return;
    const nativeEditor = target.closest(NATIVE_EDITOR_SELECTOR);
    if (!nativeEditor) return;
    const sendBox = findSendBox(nativeEditor);
    if (!sendBox) return;
    const st = getBoxState(sendBox);
    if (!extractEditorText(nativeEditor).trim() && st.manualOverride === 'plain') {
      st.manualOverride = null;
    }
    updateBadge(sendBox);
  }

  function onDocumentKeydown(e) {
    if (!enabled || e.isComposing || e.keyCode === 229) return;
    const mod = e.metaKey || e.ctrlKey;
    const keyLower = String(e.key || '').toLowerCase();
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest(`.${EDITOR_CLASS}`)) return; // Tiptap handleKeyDown 处理

    const nativeEditor = target.closest(NATIVE_EDITOR_SELECTOR);
    if (!nativeEditor) return;
    const sendBox = findSendBox(nativeEditor);
    if (!sendBox) return;
    const st = getBoxState(sendBox);

    // Ctrl/Cmd+Shift+M 切换进入 Tiptap 预览
    if (mod && e.shiftKey && !e.altKey && keyLower === 'm') {
      if (!readCfg().richTextWysiwyg || st.active) return;
      e.preventDefault();
      e.stopPropagation();
      enterTiptap(sendBox);
      return;
    }

    // Ctrl/Cmd+Alt+1/2/3/0（选中文字时应用标题或正文）
    if (mod && e.altKey && !e.shiftKey && (keyLower === '1' || keyLower === '2' || keyLower === '3' || keyLower === '0')) {
      const act = keyLower === '0' ? 'p' : `h${keyLower}`;
      if (applyNativeSelectionShortcut(nativeEditor, sendBox, act)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    // Ctrl/Cmd+B/I/E/Shift+X（选中文字时套格式）
    if (mod && !e.altKey) {
      let shortcutAct = '';
      if (!e.shiftKey && keyLower === 'b') shortcutAct = 'bold';
      else if (!e.shiftKey && keyLower === 'i') shortcutAct = 'italic';
      else if (!e.shiftKey && keyLower === 'e') shortcutAct = 'code';
      else if (e.shiftKey && keyLower === 'x') shortcutAct = 'strike';
      if (shortcutAct && applyNativeSelectionShortcut(nativeEditor, sendBox, shortcutAct)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    // 原生框回车发送 / Ctrl+Shift+Enter 强制富文本直发（含 sendCoordinator 仲裁）
    if (e.key === 'Enter' || e.keyCode === 13) {
      const isForceRich = Boolean(mod && e.shiftKey && !e.altKey);
      if (!isForceRich) {
        const hotkey = readHotkeyDirect(getPageWindow(), doc);
        const isSendTrigger =
          hotkey === 1
            ? Boolean(mod && !e.shiftKey && !e.altKey)
            : Boolean(!mod && !e.shiftKey && !e.altKey);
        if (!isSendTrigger) return;
      }
      if (routeSendTrigger({ trigger: 'enter', sendBox, forceRich: isForceRich })) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
  }

  function onDocumentPaste(e) {
    if (!enabled || isInternalPasteDispatch) return;
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest(`.${EDITOR_CLASS}`)) return; // Tiptap 内部 handlePaste 处理
    const nativeEditor = target.closest(NATIVE_EDITOR_SELECTOR);
    if (!nativeEditor) return;
    const sendBox = findSendBox(nativeEditor);
    if (!sendBox) return;
    const st = getBoxState(sendBox);
    if (st.active) return;

    const cd = e.clipboardData;
    if (!cd) return;
    const items = cd.items || [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file' && /^image\//i.test(items[i].type)) return; // 图片交还原版
    }
    const html = cd.getData('text/html') || '';
    if (html && (/inner-img/i.test(html) || /<img(?:\s|>)/i.test(html))) return;
    const plain = cd.getData('text/plain') || '';
    const conv = html ? clipboardHtmlToMarkdown(html) : null;
    const cfg = readCfg();

    // <ol> 防截断兜底：关闭粘贴转换或处于纯文本覆盖态时，避免企信原生 handlePaste 丢弃列表外段落
    if (!cfg.richTextPasteConvert || st.manualOverride === 'plain') {
      if (conv && conv.hasOrderedList && !conv.hasImage) {
        e.preventDefault();
        e.stopImmediatePropagation();
        writeTextToNativeEditor(nativeEditor, conv.plainText || plain, doc, {
          win,
          setInternalGuard: (v) => { isInternalPasteDispatch = v; }
        });
      }
      win.setTimeout(() => updateBadge(sendBox), 30);
      return;
    }

    let mdToInsert = '';
    if (conv && !conv.hasImage && conv.hasStructured && conv.markdown) {
      mdToInsert = conv.markdown;
    } else if (plain && hasRichMarkdownSyntax(plain)) {
      mdToInsert = plain;
    }
    if (!mdToInsert) {
      win.setTimeout(() => updateBadge(sendBox), 30);
      return;
    }

    const curText = extractEditorText(nativeEditor);
    const safety = inspectSafetyBlock(nativeEditor, sendBox, curText, win, doc, sendCoordinator);
    if (safety.blocked) {
      if (conv && conv.hasOrderedList && !conv.hasImage) {
        e.preventDefault();
        e.stopImmediatePropagation();
        writeTextToNativeEditor(nativeEditor, conv.plainText || plain, doc, {
          win,
          setInternalGuard: (v) => { isInternalPasteDispatch = v; }
        });
      }
      return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();
    const combined = curText.trim() ? `${curText}\n\n${mdToInsert}` : mdToInsert;
    if (cfg.richTextWysiwyg) {
      enterTiptap(sendBox, { seedText: combined, focus: true });
    } else {
      writeTextToNativeEditor(nativeEditor, combined, doc, {
        win,
        setInternalGuard: (v) => { isInternalPasteDispatch = v; }
      });
      updateBadge(sendBox);
    }
  }

  function onDocumentSelectionChange() {
    if (!enabled) return;
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      if (bubbleHost && doc.activeElement === bubbleHost) return;
      if (bubbleContext && bubbleContext.mode === 'native') hideBubble();
      return;
    }
    const range = sel.getRangeAt(0);
    const anchorEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (!anchorEl || typeof anchorEl.closest !== 'function') return;
    if (anchorEl.closest(`.${EDITOR_CLASS}`)) return; // Tiptap onSelectionUpdate 处理
    const nativeEditor = anchorEl.closest(NATIVE_EDITOR_SELECTOR);
    if (!nativeEditor) return;
    const sendBox = findSendBox(nativeEditor);
    if (!sendBox) return;
    const st = getBoxState(sendBox);
    if (st.active || st.manualOverride === 'plain') return;

    const selectedText = String(sel.toString() || '');
    if (!selectedText.trim()) return;
    const safety = inspectSafetyBlock(nativeEditor, sendBox, extractEditorText(nativeEditor), win, doc, sendCoordinator);
    if (safety.blocked) return;

    ensureBubbleMenu();
    applyThemeToUi();
    bubbleContext = {
      mode: 'native',
      sendBox,
      nativeEditor,
      nativeRange: range.cloneRange(),
      nativeText: selectedText
    };
    syncBubbleActiveStates(null);
    closeLinkBox();
    bubbleEl.hidden = false;
    positionBubble(range.getBoundingClientRect());
  }

  function onDocumentClickCapture(e) {
    if (!enabled) return;
    if (sendCoordinator && typeof sendCoordinator.isBypassingSend === 'function' && sendCoordinator.isBypassingSend()) {
      return;
    }
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    if (target.closest('.f-qx-session-list-wrapper, .session-list, [data-chatid], .fs-pin-chip')) {
      win.setTimeout(checkChatChanged, 80);
    }

    if (target === bubbleHost || (bubbleHost && bubbleHost.contains(target))) return;

    const sendBox = findSendBox(target);
    if (!sendBox) return;
    const st = getBoxState(sendBox);
    if (st.badgeHost && (target === st.badgeHost || st.badgeHost.contains(target))) return;

    // 统一拦截 .btn-send 点击（涵盖 Tiptap 模式、原生框手写 Markdown 模式及 @Bot 仲裁）
    if (target.closest('.btn-send')) {
      if (routeSendTrigger({ trigger: 'click', sendBox, forceRich: false })) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }

    if (target.closest(`.${HOST_CLASS}`)) return;
    if (st.active && target.closest(TOOLBAR_CLICK_SELECTOR)) {
      exitTiptap(sendBox, { writeBack: true, plainFallback: true, focusNative: false });
    }
  }

  function syncDom() {
    if (!enabled) return;
    checkChatChanged();
    const nativeEditors = doc.querySelectorAll(NATIVE_EDITOR_SELECTOR);
    const seenBoxes = new Set();
    nativeEditors.forEach((ed) => {
      const box = findSendBox(ed);
      if (!box || seenBoxes.has(box)) return;
      seenBoxes.add(box);
      mountBadgeOnSendBox(box);
    });
    applyThemeToUi();
  }

  function syncSettings(prev) {
    if (!enabled) return;
    const cfg = readCfg();
    if (!cfg.richTextWysiwyg && activeBoxes.size > 0) {
      Array.from(activeBoxes).forEach((box) => {
        exitTiptap(box, { writeBack: true, plainFallback: false, focusNative: false });
      });
    }
    mountedBadges.forEach((entry) => {
      if (entry.sendBox && entry.sendBox.isConnected) {
        updateBadge(entry.sendBox);
      }
    });
    if (prev && prev.richTextEnabled !== cfg.richTextEnabled) {
      setEnabled(cfg.richTextEnabled);
    }
  }

  function bindGlobalListeners() {
    if (listenersBound) return;
    listenersBound = true;
    doc.addEventListener('input', onDocumentInput, true);
    doc.addEventListener('keydown', onDocumentKeydown, true);
    doc.addEventListener('paste', onDocumentPaste, true);
    doc.addEventListener('selectionchange', onDocumentSelectionChange);
    doc.addEventListener('click', onDocumentClickCapture, true);
  }

  function unbindGlobalListeners() {
    if (!listenersBound) return;
    listenersBound = false;
    doc.removeEventListener('input', onDocumentInput, true);
    doc.removeEventListener('keydown', onDocumentKeydown, true);
    doc.removeEventListener('paste', onDocumentPaste, true);
    doc.removeEventListener('selectionchange', onDocumentSelectionChange);
    doc.removeEventListener('click', onDocumentClickCapture, true);
  }

  function setEnabled(nextEnabled) {
    const val = Boolean(nextEnabled);
    if (val === enabled) return;
    enabled = val;
    if (enabled) {
      injectStyle(doc, STYLE_ID, createEditorStyles());
      readThemeState();
      bindGlobalListeners();
      syncDom();
    } else {
      Array.from(activeBoxes).forEach((box) => {
        exitTiptap(box, { writeBack: true, plainFallback: false, focusNative: false });
      });
      hideBubble();
      unmountAllBadges();
      unbindGlobalListeners();
      removeStyle(doc, STYLE_ID);
    }
  }

  function destroy() {
    setEnabled(false);
    if (bubbleHost && bubbleHost.parentNode) {
      bubbleHost.parentNode.removeChild(bubbleHost);
    }
    bubbleHost = null;
    bubbleEl = null;
  }

  return {
    setEnabled,
    syncSettings,
    syncDom,
    syncAppearance: applyThemeToUi,
    destroy
  };
}

export function createController(win, doc, options) {
  return createTiptapComposer(win, doc, options);
}
