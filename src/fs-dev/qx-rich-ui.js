/**
 * Portions ported from "纷享销客暗色主题（护眼深色模式）" / Fxiaoke Dark Theme (v1.15.5)
 * License: MIT (https://github.com/fxiaoke-dark-theme)
 *
 * 企信富文本实时预览（WYSIWYG）与源码双向编辑层 + 选区浮动条 + 智能双引擎发送控制器：
 * - 已移除全局 __fdtQxRichUi / __fdtQxRichParser 依赖，改为通过 options.parser 注入；
 * - 支持 richTextEnabled / richTextWysiwyg / richTextPasteConvert / richTextBadge 实时热开关；
 * - 集成共享 sendCoordinator 统一仲裁自动 @Bot 与富文本发送；
 * - 使用 --he-* 主题令牌并响应 data-he-mode（兼容 data-fdt-theme）深浅色实时切换。
 */
module.exports = (function () {
  'use strict';

  const { readThemeState, injectStyle, removeStyle } = require('./settings');

  const BUBBLE_HOST_ID = 'fs-dev-qx-rich-bubble-host';
  const WYSIWYG_STYLE_ID = 'fs-dev-qx-wysiwyg-style';
  const WYSIWYG_CLASS = 'fs-dev-qx-wysiwyg';
  const BADGE_HOST_CLASS = 'fs-dev-qx-rich-badge-host';
  const HIDDEN_ATTR = 'data-fs-dev-wysiwyg-hidden';
  const SEND_EVENT = 'fdt:qx-rich-send';
  const RESULT_EVENT = 'fdt:qx-rich-result';
  const QUERY_EVENT = 'fdt:qx-rich-query';
  const QUERY_RESULT_EVENT = 'fdt:qx-rich-query-result';
  // 内部程序写回原生 ProseMirror 时使用的 paste 守卫，防止被自身 onPaste 拦截弹回所见即所得
  let isInternalPasteDispatch = false;

  const NATIVE_EDITOR_SELECTOR = [
    '.j-tiptap-editor .ProseMirror[contenteditable="true"]',
    '.j-tiptap-editor[contenteditable="true"]',
    '.f-qx-send-wrapper [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
    '.f-qx-send-box [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
    '.send-box [contenteditable="true"]:not(.fs-dev-qx-wysiwyg)',
    '.msg-edit-area[contenteditable="true"]',
    'textarea.j-tiptap-editor',
    '.f-qx-send-wrapper textarea'
  ].join(', ');

  function isElementVisible(el, win) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hidden) return false;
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
      if (cur.querySelector && cur.querySelector('.btn-send')) {
        return cur;
      }
      cur = cur.parentElement;
      depth += 1;
    }
    return null;
  }

  function findNativeEditorInSendBox(sendBox) {
    if (!sendBox || typeof sendBox.querySelector !== 'function') return null;
    return sendBox.querySelector(NATIVE_EDITOR_SELECTOR);
  }

  function findNativeHostElement(sendBox) {
    if (!sendBox) return null;
    const tiptapHost = sendBox.querySelector('.j-tiptap-editor');
    if (tiptapHost) return tiptapHost;
    return findNativeEditorInSendBox(sendBox);
  }

  function findAnyQxEditor(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || typeof el.closest !== 'function') return null;
    const wysiwyg = el.closest('.' + WYSIWYG_CLASS);
    if (wysiwyg) {
      const sendBox = findSendBox(wysiwyg);
      if (!sendBox) return null;
      return { editor: wysiwyg, sendBox, isWysiwyg: true };
    }
    const nativeEd = el.closest(NATIVE_EDITOR_SELECTOR);
    if (!nativeEd) return null;
    const sendBox = findSendBox(nativeEd);
    if (!sendBox) return null;
    return { editor: nativeEd, sendBox, isWysiwyg: false };
  }

  function extractNodeText(node) {
    if (!node) return '';
    if (node.nodeType === 3) {
      return (node.nodeValue || '').replace(/\u200B/g, '');
    }
    if (node.nodeType === 1) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') {
        if (node.classList && node.classList.contains('ProseMirror-trailingBreak')) {
          return '';
        }
        return '\n';
      }
    } else if (node.nodeType !== 11 && !node.childNodes) {
      return '';
    }
    let out = '';
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      out += extractNodeText(children[i]);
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
      const c = children[i];
      if (c.nodeType === 1 && blockTags.has(c.tagName.toLowerCase())) {
        hasBlockChild = true;
        break;
      }
    }

    if (!hasBlockChild) {
      return extractNodeText(container).replace(/\r\n?/g, '\n');
    }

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
          const onlyBr =
            c.childNodes.length === 1 &&
            c.childNodes[0].nodeType === 1 &&
            c.childNodes[0].tagName.toLowerCase() === 'br';
          if (onlyBr) {
            lines.push('');
          } else {
            lines.push(extractContainerLinesText(c).replace(/\n$/, ''));
          }
        } else if (tag === 'br') {
          if (c.classList && c.classList.contains('ProseMirror-trailingBreak')) {
            continue;
          }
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

  function extractRangeText(range, sel) {
    if (range && typeof range.cloneContents === 'function') {
      try {
        const frag = range.cloneContents();
        const extracted = extractContainerLinesText(frag).replace(/\r\n?/g, '\n');
        if (extracted) return extracted;
      } catch (e) {}
    }
    if (sel && typeof sel.toString === 'function') {
      return String(sel.toString() || '').replace(/\r\n?/g, '\n');
    }
    return range ? String(range.toString() || '').replace(/\r\n?/g, '\n') : '';
  }

  // 在内存中精确计算「原编辑器内容中仅替换当前选区后的完整文本」，完全不修改原生 Tiptap DOM，零吞字风险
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

      // 处理块级容器切分边界：若前后分别处于独立块段落且选区本身占满整行，保留块间换行
      const startBlock = closestBlockIn(range.startContainer, editor);
      const endBlock = closestBlockIn(range.endContainer, editor);
      const needLeadingNl =
        beforeText &&
        !beforeText.endsWith('\n') &&
        startBlock &&
        isRangeAtStartOfBlock(range, startBlock, doc);
      const needTrailingNl =
        afterText &&
        !afterText.startsWith('\n') &&
        endBlock &&
        isRangeAtEndOfBlock(range, endBlock, doc);

      return (
        beforeText +
        (needLeadingNl ? '\n' : '') +
        replacement +
        (needTrailingNl ? '\n' : '') +
        afterText
      );
    } catch (e) {
      return extractEditorText(editor);
    }
  }

  function closestBlockIn(node, root) {
    const blocks = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
    while (cur && cur !== root) {
      if (blocks.has(cur.tagName)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function isRangeAtStartOfBlock(range, block, doc) {
    try {
      const r = doc.createRange();
      r.selectNodeContents(block);
      r.setEnd(range.startContainer, range.startOffset);
      return r.toString().replace(/\u200B/g, '').length === 0;
    } catch (e) {
      return false;
    }
  }

  function isRangeAtEndOfBlock(range, block, doc) {
    try {
      const r = doc.createRange();
      r.selectNodeContents(block);
      r.setStart(range.endContainer, range.endOffset);
      return r.toString().replace(/\u200B/g, '').length === 0;
    } catch (e) {
      return false;
    }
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
      if (botBlock && botBlock.blocked) {
        return botBlock;
      }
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
    const atPanel = doc.querySelector('.f-qx-at-panel, .atwho-view');
    if (atPanel && isElementVisible(atPanel, win)) {
      return { blocked: true, reason: 'at-menu', label: '含@·原版' };
    }
    const cleanText = stripCodeForAtCheck(rawText);
    if (/(?:^|[\s，。！？；：、(\[【（])@[\u4e00-\u9fa5A-Za-z_][\u4e00-\u9fa5A-Za-z0-9_.-]{0,28}/.test(cleanText)) {
      return { blocked: true, reason: 'at', label: '含@·原版' };
    }

    return { blocked: false, reason: '', label: '' };
  }

  function isAtMenuVisible(doc, win) {
    const panels = doc.querySelectorAll('.f-qx-at-panel, .atwho-view, .qx-at-trigger-menu');
    for (let i = 0; i < panels.length; i += 1) {
      if (isElementVisible(panels[i], win)) return true;
    }
    return false;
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

  // 安全把纯文本写回企信原生编辑器（ProseMirror 优先走高优先级 paste 通道避免吞字）
  function writeTextToNativeEditor(editor, text, doc) {
    if (!editor) return;
    clearNativeEditor(editor, doc);
    const val = String(text || '');
    if (!val) return;
    if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
      editor.value = val;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    editor.focus();
    try {
      const sel = doc.getSelection && doc.getSelection();
      if (sel) {
        const r = doc.createRange();
        r.selectNodeContents(editor);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      doc.dispatchEvent(new Event('selectionchange'));
    } catch (e) {}
    if (
      editor.classList &&
      editor.classList.contains('ProseMirror') &&
      typeof DataTransfer === 'function' &&
      typeof ClipboardEvent === 'function'
    ) {
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', val);
        const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        isInternalPasteDispatch = true;
        try {
          editor.dispatchEvent(evt);
        } finally {
          isInternalPasteDispatch = false;
        }
        if (evt.defaultPrevented) {
          const written = extractEditorText(editor);
          if (!val.includes('\n') || written.includes('\n') || !written.trim()) {
            return;
          }
          clearNativeEditor(editor, doc);
        }
      } catch (e) {
        isInternalPasteDispatch = false;
      }
    }
    try {
      const lines = val.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]) doc.execCommand('insertText', false, lines[i]);
        if (i < lines.length - 1) {
          if (!doc.execCommand('insertLineBreak', false)) {
            doc.execCommand('insertText', false, '\n');
          }
        }
      }
    } catch (e) {
      editor.textContent = val;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // 在企信原生编辑器当前光标处插入纯文本（仅带 text/plain，不清空已有 @提及/文本，避免触发企信原生 <ol> 截断）
  function insertPlainTextToNativeEditor(editor, text, doc) {
    if (!editor) return;
    const val = String(text || '').replace(/\r\n?/g, '\n');
    if (!val) return;
    if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
      const start = typeof editor.selectionStart === 'number' ? editor.selectionStart : editor.value.length;
      const end = typeof editor.selectionEnd === 'number' ? editor.selectionEnd : editor.value.length;
      editor.value = editor.value.slice(0, start) + val + editor.value.slice(end);
      editor.selectionStart = editor.selectionEnd = start + val.length;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    editor.focus();
    if (
      editor.classList &&
      editor.classList.contains('ProseMirror') &&
      typeof DataTransfer === 'function' &&
      typeof ClipboardEvent === 'function'
    ) {
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', val);
        const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        isInternalPasteDispatch = true;
        try {
          editor.dispatchEvent(evt);
        } finally {
          isInternalPasteDispatch = false;
        }
        if (evt.defaultPrevented) return;
      } catch (e) {
        isInternalPasteDispatch = false;
      }
    }
    try {
      const lines = val.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]) doc.execCommand('insertText', false, lines[i]);
        if (i < lines.length - 1) {
          if (!doc.execCommand('insertLineBreak', false)) {
            doc.execCommand('insertText', false, '\n');
          }
        }
      }
    } catch (e) {}
  }

  function getUnsafePageWindow() {
    try {
      if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow.__messageCache) {
        return unsafeWindow;
      }
    } catch (e) {}
    return null;
  }

  function findQxHelperDirect(pageWin) {
    try {
      const sea = pageWin.seajs;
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
    if (!doc || typeof doc.querySelector !== 'function') return null;
    try {
      const checkedRadio = doc.querySelector('.send-hotkey-wrapper .el-radio__input.is-checked');
      if (checkedRadio) {
        const radioRoot = (checkedRadio.closest && checkedRadio.closest('.el-radio, label')) || checkedRadio.parentElement;
        const labelText = (radioRoot && radioRoot.textContent ? radioRoot.textContent : '').replace(/\s+/g, '');
        if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(labelText)) return 1;
        if (/enter/i.test(labelText)) return 0;
      }
      const activeItem = doc.querySelector('.send-hotkey-wrapper .state-active');
      if (activeItem) {
        const txt = (activeItem.textContent || '').replace(/\s+/g, '');
        if (/(?:ctrl|cmd|command|⌘)\+?enter/i.test(txt)) return 1;
        if (/enter/i.test(txt)) return 0;
      }
    } catch (e) {}
    return null;
  }

  function readHotkeyDirect(pageWin, doc) {
    const helper = findQxHelperDirect(pageWin);
    if (helper) {
      try {
        const v = helper.getHotkey();
        if (v === 0 || v === 1 || v === '0' || v === '1') return Number(v);
      } catch (e) {}
    }
    const domVal = readHotkeyFromDom(doc || (pageWin && pageWin.document));
    if (domVal === 0 || domVal === 1) return domVal;
    try {
      const raw = pageWin.localStorage && pageWin.localStorage.getItem('sendHotkey');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.val === 0 || parsed.val === 1 || parsed.val === '0' || parsed.val === '1')) {
          return Number(parsed.val);
        }
      }
    } catch (e) {}
    return 0;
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
    if (pageWin.__fdtQxRichBridgeApi && typeof pageWin.__fdtQxRichBridgeApi.sendRtc === 'function') {
      return pageWin.__fdtQxRichBridgeApi.sendRtc(payload, hintChatId);
    }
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
      return { ok: false, chatId: '', error: '未精确识别当前会话，已保护取消发送' };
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

  function createBridgeClient(win, doc) {
    let seq = 0;
    const pendingSend = new Map();
    const pendingQuery = new Map();
    let cachedHotkey = readHotkeyDirect(win, doc);

    win.addEventListener(RESULT_EVENT, (evt) => {
      const d = evt && evt.detail;
      if (!d || !d.requestId || !pendingSend.has(d.requestId)) return;
      const item = pendingSend.get(d.requestId);
      pendingSend.delete(d.requestId);
      win.clearTimeout(item.timer);
      item.resolve({ ok: Boolean(d.ok), chatId: d.chatId || '', error: d.error || '' });
    });

    win.addEventListener(QUERY_RESULT_EVENT, (evt) => {
      const d = evt && evt.detail;
      if (!d || !d.requestId || !pendingQuery.has(d.requestId)) return;
      const item = pendingQuery.get(d.requestId);
      pendingQuery.delete(d.requestId);
      win.clearTimeout(item.timer);
      if (d.hotkey === 0 || d.hotkey === 1) cachedHotkey = d.hotkey;
      item.resolve(d);
    });

    function getHotkey() {
      const pageWin = getUnsafePageWindow();
      if (pageWin) {
        cachedHotkey = readHotkeyDirect(pageWin, doc);
        return cachedHotkey;
      }
      if (win.__fdtQxRichBridgeApi && typeof win.__fdtQxRichBridgeApi.getHotkey === 'function') {
        const apiVal = win.__fdtQxRichBridgeApi.getHotkey();
        if (apiVal === 0 || apiVal === 1 || apiVal === '0' || apiVal === '1') {
          cachedHotkey = Number(apiVal);
          return cachedHotkey;
        }
      }
      cachedHotkey = readHotkeyDirect(win, doc);
      return cachedHotkey;
    }

    function getCurrentChatId() {
      const pageWin = getUnsafePageWindow();
      if (pageWin) return readActiveChatIdDirect(pageWin, doc);
      return readActiveChatIdDirect(win, doc);
    }

    function sendRtc(payload, hintChatId) {
      const pageWin = getUnsafePageWindow();
      if (pageWin) {
        return Promise.resolve(sendDirectOnPageWindow(pageWin, doc, payload, hintChatId));
      }
      if (win.__fdtQxRichBridgeApi && typeof win.__fdtQxRichBridgeApi.sendRtc === 'function') {
        return Promise.resolve(win.__fdtQxRichBridgeApi.sendRtc(payload, hintChatId));
      }
      return new Promise((resolve) => {
        seq += 1;
        const requestId = 'fdt_rtc_' + Date.now() + '_' + seq;
        const timer = win.setTimeout(() => {
          pendingSend.delete(requestId);
          resolve({ ok: false, chatId: '', error: '发送通道未响应，请刷新页面后重试' });
        }, 1600);
        pendingSend.set(requestId, { resolve, timer });
        win.dispatchEvent(
          new CustomEvent(SEND_EVENT, {
            detail: { requestId, payload, hintChatId: hintChatId || '' }
          })
        );
      });
    }

    function refreshHotkeyAsync() {
      if (getUnsafePageWindow() || win.__fdtQxRichBridgeApi) {
        getHotkey();
        return;
      }
      seq += 1;
      const requestId = 'fdt_q_' + Date.now() + '_' + seq;
      const timer = win.setTimeout(() => {
        pendingQuery.delete(requestId);
      }, 1000);
      pendingQuery.set(requestId, { resolve: () => {}, timer });
      win.dispatchEvent(new CustomEvent(QUERY_EVENT, { detail: { requestId } }));
    }

    return { getHotkey, getCurrentChatId, sendRtc, refreshHotkeyAsync };
  }

  function createWysiwygStyles() {
    return `
      [${HIDDEN_ATTR}="1"] {
        display: none !important;
      }
      .${WYSIWYG_CLASS} {
        display: block;
        width: 100%;
        min-height: 100%;
        height: auto;
        overflow-y: visible;
        box-sizing: border-box;
        padding: 4px 6px;
        margin: 0;
        outline: none;
        border: none;
        background: transparent;
        color: var(--he-text, #1f2329);
        font-size: 14px;
        line-height: 1.62;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
        white-space: pre-wrap;
        word-break: break-word;
        cursor: text;
        caret-color: var(--he-primary, #2e6f7d);
      }
      .${WYSIWYG_CLASS}[hidden] {
        display: none !important;
      }
      .${WYSIWYG_CLASS}[data-empty="1"]::before {
        content: attr(data-placeholder);
        color: rgba(31, 35, 41, 0.38);
        pointer-events: none;
        display: block;
        height: 0;
      }
      .${WYSIWYG_CLASS} p {
        margin: 0 0 4px 0;
      }
      .${WYSIWYG_CLASS} h1, .${WYSIWYG_CLASS} h2, .${WYSIWYG_CLASS} h3 {
        margin: 6px 0 5px 0;
        font-weight: 700;
        line-height: 1.38;
        color: #111827;
      }
      .${WYSIWYG_CLASS} h1 { font-size: 20px; line-height: 1.36; }
      .${WYSIWYG_CLASS} h2 { font-size: 17px; line-height: 1.42; }
      .${WYSIWYG_CLASS} h3 { font-size: 15.5px; font-weight: 600; line-height: 1.46; }
      .${WYSIWYG_CLASS} strong, .${WYSIWYG_CLASS} b {
        font-weight: 700;
      }
      .${WYSIWYG_CLASS} em, .${WYSIWYG_CLASS} i {
        font-style: italic;
      }
      .${WYSIWYG_CLASS} del, .${WYSIWYG_CLASS} s {
        text-decoration: line-through;
        opacity: 0.7;
      }
      .${WYSIWYG_CLASS} [data-fdt-red="1"],
      .${WYSIWYG_CLASS} [data-fdt-color="red"] {
        color: #ef4444;
      }
      .${WYSIWYG_CLASS} [data-fdt-red="1"] {
        font-weight: 600;
      }
      .${WYSIWYG_CLASS} [data-fdt-color="orange"] { color: #f97316; }
      .${WYSIWYG_CLASS} [data-fdt-color="amber"] { color: #d97706; }
      .${WYSIWYG_CLASS} [data-fdt-color="green"] { color: #10b981; }
      .${WYSIWYG_CLASS} [data-fdt-color="blue"] { color: #3b82f6; }
      .${WYSIWYG_CLASS} [data-fdt-color="purple"] { color: #8b5cf6; }
      .${WYSIWYG_CLASS} [data-fdt-size="lg"] {
        font-size: 16px;
        line-height: 1.5;
      }
      .${WYSIWYG_CLASS} [data-fdt-size="xl"] {
        font-size: 19px;
        line-height: 1.42;
      }
      .${WYSIWYG_CLASS} a {
        color: var(--he-primary, #2e6f7d);
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      .${WYSIWYG_CLASS} code:not(pre code) {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12.5px;
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(15, 23, 42, 0.06);
        border: 1px solid rgba(15, 23, 42, 0.08);
        color: #c2410c;
      }
      .${WYSIWYG_CLASS} pre[data-fdt-block="code"] {
        position: relative;
        margin: 6px 0;
        padding: 8px 10px;
        border-radius: 8px;
        background: rgba(15, 23, 42, 0.045);
        border: 1px solid rgba(15, 23, 42, 0.09);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12.5px;
        line-height: 1.55;
        white-space: pre-wrap;
        overflow-x: auto;
      }
      .${WYSIWYG_CLASS} pre[data-fdt-block="code"] code {
        font-family: inherit;
        font-size: inherit;
        background: transparent;
        border: none;
        padding: 0;
        color: inherit;
      }
      .${WYSIWYG_CLASS} blockquote {
        margin: 5px 0;
        padding: 4px 10px;
        border-left: 3px solid var(--he-primary, #2e6f7d);
        background: var(--he-surface-bg, rgba(15, 23, 42, 0.03));
        border-radius: 0 6px 6px 0;
        color: var(--he-text-secondary, #4b5563);
      }
      .${WYSIWYG_CLASS} ul, .${WYSIWYG_CLASS} ol {
        margin: 4px 0;
        padding-left: 20px;
      }
      .${WYSIWYG_CLASS} ul { list-style-type: disc; }
      .${WYSIWYG_CLASS} ul ul { list-style-type: circle; }
      .${WYSIWYG_CLASS} ul ul ul { list-style-type: square; }
      .${WYSIWYG_CLASS} ol { list-style-type: decimal; }
      .${WYSIWYG_CLASS} li {
        margin: 2px 0;
      }
      .${WYSIWYG_CLASS} li > ul, .${WYSIWYG_CLASS} li > ol {
        margin: 2px 0;
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS},
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} {
        color: var(--he-text, var(--fdt-text-1, #e5e9f0));
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS}[data-empty="1"]::before,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS}[data-empty="1"]::before {
        color: rgba(229, 233, 240, 0.34);
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} h1,
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} h2,
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} h3,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h1,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h2,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} h3 {
        color: var(--he-text, #f3f6fb);
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-red="1"],
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="red"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-red="1"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="red"] { color: #f87171; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="orange"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="orange"] { color: #fb923c; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="amber"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="amber"] { color: #fbbf24; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="green"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="green"] { color: #34d399; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="blue"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="blue"] { color: #60a5fa; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} [data-fdt-color="purple"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} [data-fdt-color="purple"] { color: #a78bfa; }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} a,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} a {
        color: var(--he-primary, var(--fdt-accent, #7cc4d3));
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} code:not(pre code),
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} code:not(pre code) {
        background: rgba(255, 255, 255, 0.09);
        border-color: rgba(255, 255, 255, 0.12);
        color: #fbbf24;
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} pre[data-fdt-block="code"],
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} pre[data-fdt-block="code"] {
        background: rgba(12, 15, 21, 0.72);
        border-color: rgba(255, 255, 255, 0.10);
        color: #e2e8f0;
      }
      html[data-he-mode="dark"] .${WYSIWYG_CLASS} blockquote,
      html[data-fdt-theme="dark"] .${WYSIWYG_CLASS} blockquote {
        background: rgba(255, 255, 255, 0.045);
        color: var(--he-text-secondary, #b8c2cf);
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
      .bubble[data-flip-pop="1"] {
        flex-direction: column-reverse;
      }
      .bubble[hidden] {
        display: none !important;
      }
      .bar, .style-pop, .heading-pop {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 4px 5px;
        border-radius: var(--he-radius-md, 10px);
        background: var(--he-panel-bg, rgba(255, 255, 255, 0.96));
        border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
        box-shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.14));
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: var(--he-text, #231f1a);
        transition: opacity 0.12s ease, transform 0.12s ease;
      }
      .bubble[data-dark="1"] .bar,
      .bubble[data-dark="1"] .style-pop,
      .bubble[data-dark="1"] .heading-pop {
        background: var(--he-panel-bg, rgba(34, 38, 46, 0.96));
        border-color: var(--he-border, rgba(255, 255, 255, 0.14));
        box-shadow: var(--he-shadow-md, 0 10px 28px rgba(0, 0, 0, 0.48));
        color: var(--he-text, #e6ebf2);
      }
      .btn {
        appearance: none;
        border: none;
        background: transparent;
        color: inherit;
        height: 28px;
        min-width: 28px;
        padding: 0 6px;
        border-radius: 7px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 13px;
        font-weight: 600;
        line-height: 1;
        cursor: pointer;
        transition: background-color 0.12s ease, color 0.12s ease;
      }
      .btn:hover {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .bubble[data-dark="1"] .btn:hover {
        background: rgba(255, 255, 255, 0.10);
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .btn.active,
      .btn-heading.active {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .bubble[data-dark="1"] .btn.active,
      .bubble[data-dark="1"] .btn-heading.active {
        background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .btn-color {
        position: relative;
        color: inherit;
        padding: 0 7px;
      }
      .btn-color::after {
        content: "";
        position: absolute;
        left: 7px;
        right: 7px;
        bottom: 4px;
        height: 2.5px;
        border-radius: 2px;
        background: var(--a-color, #ef4444);
      }
      .style-pop, .heading-pop {
        gap: 6px;
        padding: 4px 8px;
      }
      .style-pop[hidden], .heading-pop[hidden] {
        display: none !important;
      }
      .btn-heading {
        min-width: 28px;
        font-size: 12.5px;
        letter-spacing: -0.02em;
      }
      .h-btn {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: inherit;
        height: 24px;
        padding: 0 8px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
        cursor: pointer;
        transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
      }
      .h-btn[data-heading="h1"] { font-size: 13.5px; }
      .h-btn[data-heading="h2"] { font-size: 12.5px; }
      .h-btn[data-heading="h3"] { font-size: 11.5px; }
      .h-btn.h-btn-p { font-weight: 500; opacity: 0.85; }
      .h-btn:hover {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .bubble[data-dark="1"] .h-btn:hover {
        background: rgba(255, 255, 255, 0.10);
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .h-btn.active {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
        border-color: var(--he-primary, #2e6f7d);
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .bubble[data-dark="1"] .h-btn.active {
        background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
        border-color: var(--he-primary, #5ab0c2);
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .swatches {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .swatch {
        appearance: none;
        width: 17px;
        height: 17px;
        border-radius: 50%;
        border: 1.5px solid rgba(15, 23, 42, 0.14);
        background: var(--sw, #ef4444);
        padding: 0;
        cursor: pointer;
        transition: transform 0.12s ease, box-shadow 0.12s ease;
      }
      .swatch:hover {
        transform: scale(1.16);
      }
      .swatch.active {
        box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px var(--sw, #ef4444);
      }
      .bubble[data-dark="1"] .swatch {
        border-color: rgba(255, 255, 255, 0.22);
      }
      .bubble[data-dark="1"] .swatch.active {
        box-shadow: 0 0 0 2px #22262e, 0 0 0 3.5px var(--sw, #ef4444);
      }
      .swatch-clear {
        appearance: none;
        width: 19px;
        height: 19px;
        border-radius: 50%;
        border: 1px dashed rgba(15, 23, 42, 0.28);
        background: transparent;
        color: inherit;
        font-size: 11px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        cursor: pointer;
        opacity: 0.72;
      }
      .bubble[data-dark="1"] .swatch-clear {
        border-color: rgba(255, 255, 255, 0.30);
      }
      .swatch-clear:hover {
        opacity: 1;
        background: rgba(15, 23, 42, 0.06);
      }
      .size-stepper {
        display: inline-flex;
        align-items: center;
        border: 1px solid rgba(15, 23, 42, 0.14);
        border-radius: 7px;
        overflow: hidden;
        height: 24px;
        background: rgba(15, 23, 42, 0.025);
      }
      .bubble[data-dark="1"] .size-stepper {
        border-color: rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.04);
      }
      .step-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: inherit;
        width: 22px;
        height: 24px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        font-weight: 600;
        line-height: 1;
        cursor: pointer;
        padding: 0;
        opacity: 0.8;
      }
      .step-btn:hover {
        opacity: 1;
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .bubble[data-dark="1"] .step-btn:hover {
        background: rgba(255, 255, 255, 0.10);
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .step-btn:disabled {
        opacity: 0.3;
        cursor: not-allowed;
        background: transparent;
      }
      .sz-input {
        width: 30px;
        height: 24px;
        border: none;
        border-left: 1px solid rgba(15, 23, 42, 0.10);
        border-right: 1px solid rgba(15, 23, 42, 0.10);
        background: transparent;
        color: inherit;
        font-size: 12px;
        font-weight: 600;
        text-align: center;
        outline: none;
        padding: 0;
        font-variant-numeric: tabular-nums;
      }
      .bubble[data-dark="1"] .sz-input {
        border-left-color: rgba(255, 255, 255, 0.12);
        border-right-color: rgba(255, 255, 255, 0.12);
      }
      .sz-input:focus {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
      }
      .btn-italic {
        font-style: italic;
        font-family: Georgia, "Times New Roman", serif;
        font-size: 14px;
      }
      .btn-strike {
        text-decoration: line-through;
      }
      .btn-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        letter-spacing: -0.3px;
      }
      .sep {
        width: 1px;
        height: 16px;
        margin: 0 2px;
        background: rgba(15, 23, 42, 0.10);
      }
      .bubble[data-dark="1"] .sep {
        background: rgba(255, 255, 255, 0.12);
      }
      .link-box {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 0 2px;
      }
      .link-box[hidden], .tools[hidden] {
        display: none !important;
      }
      .tools {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }
      .link-input {
        width: 210px;
        height: 26px;
        padding: 0 8px;
        border-radius: 6px;
        border: 1px solid rgba(15, 23, 42, 0.16);
        background: rgba(248, 250, 252, 0.9);
        color: #1f2329;
        font-size: 12px;
        outline: none;
      }
      .link-input:focus {
        border-color: var(--he-primary, #2e6f7d);
      }
      .bubble[data-dark="1"] .link-input {
        border-color: rgba(255, 255, 255, 0.16);
        background: rgba(20, 23, 29, 0.9);
        color: #eef2f7;
      }
      .link-ok {
        height: 26px;
        padding: 0 10px;
        border-radius: 6px;
        border: none;
        background: var(--he-primary, #2e6f7d);
        color: var(--he-on-primary, #ffffff);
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
      .link-cancel:hover {
        opacity: 1;
      }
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
        display: inline-flex;
        align-items: center;
        height: 26px;
        border-radius: 999px;
        border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
        background: var(--he-surface-bg, rgba(250, 249, 245, 0.92));
        color: var(--he-text-secondary, #665f54);
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        white-space: nowrap;
        user-select: none;
        overflow: hidden;
        transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .pill:hover {
        border-color: var(--he-primary, #2e6f7d);
        background: var(--he-panel-bg, #ffffff);
      }
      .pill[data-dark="1"] {
        border-color: var(--he-border, rgba(255, 255, 255, 0.14));
        background: var(--he-surface-bg, rgba(255, 255, 255, 0.06));
        color: var(--he-text-secondary, rgba(230, 235, 242, 0.68));
      }
      .pill[data-dark="1"]:hover {
        border-color: var(--he-primary, #5ab0c2);
        background: var(--he-panel-bg, rgba(255, 255, 255, 0.10));
      }
      .pill[data-state="active"] {
        border-color: var(--he-primary, #2e6f7d);
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.12));
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .pill[data-dark="1"][data-state="active"] {
        border-color: var(--he-primary, #5ab0c2);
        background: var(--he-primary-soft, rgba(90, 176, 194, 0.18));
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .pill[data-state="plain"] {
        border-color: rgba(15, 23, 42, 0.18);
        background: rgba(15, 23, 42, 0.04);
        color: rgba(31, 35, 41, 0.72);
      }
      .pill[data-dark="1"][data-state="plain"] {
        border-color: rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.06);
        color: rgba(230, 235, 242, 0.72);
      }
      .pill[data-state="blocked"] {
        border-style: dashed;
        opacity: 0.72;
      }
      .pill[data-state="error"] {
        border-color: #ef4444;
        background: rgba(239, 68, 68, 0.12);
        color: #ef4444;
      }
      .pill-main,
      .pill-close,
      .pill-restore {
        appearance: none;
        border: none;
        margin: 0;
        height: 100%;
        background: transparent;
        color: inherit;
        font-family: inherit;
        font-size: inherit;
        font-weight: inherit;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .pill-main[hidden],
      .pill-close[hidden],
      .pill-restore[hidden] {
        display: none !important;
      }
      .pill-main {
        gap: 5px;
        padding: 0 10px;
      }
      .pill[data-state="active"] .pill-main {
        padding: 0 8px 0 10px;
      }
      .pill[data-state="plain"] .pill-main {
        padding: 0 8px 0 10px;
        cursor: default;
      }
      .pill[data-state="blocked"] .pill-main,
      .pill[data-state="error"] .pill-main {
        cursor: default;
      }
      .pill[data-state="idle"] .pill-main:hover {
        color: #1f2329;
        background: rgba(15, 23, 42, 0.05);
      }
      .pill[data-dark="1"][data-state="idle"] .pill-main:hover {
        color: #e6ebf2;
        background: rgba(255, 255, 255, 0.07);
      }
      .pill[data-state="active"] .pill-main:hover {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
      }
      .pill-close {
        width: 24px;
        padding: 0;
        border-left: 1px solid var(--he-border, rgba(46, 111, 125, 0.30));
      }
      .pill[data-dark="1"] .pill-close {
        border-left-color: var(--he-border, rgba(90, 176, 194, 0.32));
      }
      .pill-close:hover {
        background: rgba(239, 68, 68, 0.16);
        color: #ef4444;
      }
      .pill[data-dark="1"] .pill-close:hover {
        background: rgba(239, 68, 68, 0.22);
        color: #f87171;
      }
      .pill-restore {
        padding: 0 9px 0 8px;
        font-size: 11px;
        border-left: 1px solid rgba(15, 23, 42, 0.12);
        color: var(--he-ink, var(--he-primary, #2e6f7d));
      }
      .pill[data-dark="1"] .pill-restore {
        border-left-color: rgba(255, 255, 255, 0.12);
        color: var(--he-ink, var(--he-primary, #7ec8d6));
      }
      .pill-restore:hover {
        background: var(--he-primary-soft, rgba(46, 111, 125, 0.14));
      }
      .pill[data-dark="1"] .pill-restore:hover {
        background: var(--he-primary-soft, rgba(90, 176, 194, 0.22));
      }
      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        opacity: 0.45;
        flex-shrink: 0;
      }
      .pill[data-state="active"] .dot {
        opacity: 1;
      }
      .pill[data-state="plain"] .dot {
        display: none;
      }
    `;
  }

  function createController(win, doc, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const parser = opts.parser || null;
    const getSettings = typeof opts.getSettings === 'function' ? opts.getSettings : null;
    const sendCoordinator = opts.sendCoordinator || null;
    if (!win || !doc || !parser) {
      return {
        setEnabled: () => {},
        syncSettings: () => {},
        syncAppearance: () => {},
        syncDom: () => {},
        destroy: () => {}
      };
    }

    function readCfg() {
      const s = getSettings ? getSettings() : null;
      return {
        richTextEnabled: s ? Boolean(s.richTextEnabled) : enabled,
        richTextWysiwyg: s ? Boolean(s.richTextWysiwyg) : true,
        richTextPasteConvert: s ? Boolean(s.richTextPasteConvert) : true,
        richTextBadge: s ? Boolean(s.richTextBadge) : true
      };
    }

    const bridge = createBridgeClient(win, doc);
    let enabled = false;
    let listenersBound = false;
    let isDark = false;
    let accentHex = '#2e6f7d';

    let bubbleHost = null;
    let bubbleEl = null;
    let barEl = null;
    let toolsEl = null;
    let stylePopEl = null;
    let headingPopEl = null;
    let sizeInputEl = null;
    let linkBoxEl = null;
    let linkInputEl = null;
    let currentBubbleSizeNum = parser.DEFAULT_FONT_SIZE || 14;
    let lastAnchorRect = null;
    let savedRange = null;
    let savedSelectedText = '';
    let savedEditor = null;
    let savedSendBox = null;
    let savedIsWysiwyg = false;
    let savedTextareaRange = null;
    let selectionTimer = 0;

    const boxStateMap = new WeakMap();
    const mountedBadges = new Set();
    const activeWysiwygBoxes = new Set();

    function getBoxState(sendBox) {
      let st = boxStateMap.get(sendBox);
      if (!st) {
        st = {
          wysiwygActive: false,
          wysiwygEl: null,
          wysiwygChatId: '',
          armedByToolbar: false,
          manualOverride: null,
          sending: false,
          flashError: '',
          flashTimer: 0,
          badgeHost: null,
          badgePill: null,
          badgeMain: null,
          badgeText: null,
          badgeClose: null,
          badgeRestore: null,
          undoStack: [],
          redoStack: [],
          lastTypingSnapAt: 0,
          lastTypingType: '',
          isApplyingHistory: false
        };
        boxStateMap.set(sendBox, st);
      }
      return st;
    }

    function ensureWysiwygStyleMounted() {
      injectStyle(doc, WYSIWYG_STYLE_ID, createWysiwygStyles());
    }

    function removeWysiwygStyle() {
      removeStyle(doc, WYSIWYG_STYLE_ID);
    }

    function readDarkAndAccent() {
      const theme = readThemeState(doc, win);
      isDark = theme.isDark;
      accentHex = theme.accent || '#2e6f7d';
    }

    function applyThemeToBubble() {
      if (!bubbleEl) return;
      readDarkAndAccent();
      bubbleEl.setAttribute('data-dark', isDark ? '1' : '0');
      bubbleEl.style.setProperty('--b-accent', accentHex || '#2e6f7d');
    }

    function alignBadgeWithSendBtn(host, btnSend) {
      if (!host || !btnSend || !host.isConnected || !btnSend.isConnected) return;
      try {
        const cs = win.getComputedStyle(btnSend);
        if (cs && (cs.position === 'absolute' || cs.position === 'fixed')) {
          host.setAttribute('data-abs', '1');
          const hostParent = host.offsetParent || host.parentElement;
          const btnParent = btnSend.offsetParent || btnSend.parentElement;
          const pRect = hostParent && hostParent.getBoundingClientRect ? hostParent.getBoundingClientRect() : null;
          const bRect = btnSend.getBoundingClientRect();
          if (pRect && pRect.width > 0 && bRect.width > 0) {
            const rightDist = Math.max(0, Math.round(pRect.right - bRect.left + 8));
            host.style.right = rightDist + 'px';
            if (btnParent === hostParent && cs.bottom && cs.bottom !== 'auto') {
              host.style.bottom = cs.bottom;
            } else {
              const bottomDist = Math.max(0, Math.round(pRect.bottom - bRect.bottom));
              host.style.bottom = bottomDist + 'px';
            }
            host.style.top = 'auto';
            host.style.left = 'auto';
          } else {
            host.style.right = '96px';
            host.style.bottom = cs.bottom && cs.bottom !== 'auto' ? cs.bottom : '8px';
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

    function applyThemeToAllBadges() {
      readDarkAndAccent();
      mountedBadges.forEach((entry) => {
        if (!entry.host || !entry.host.isConnected) {
          mountedBadges.delete(entry);
          return;
        }
        if (entry.pill) {
          entry.pill.setAttribute('data-dark', isDark ? '1' : '0');
          entry.pill.style.setProperty('--p-accent', accentHex || '#2e6f7d');
        }
        if (entry.btnSend) {
          alignBadgeWithSendBtn(entry.host, entry.btnSend);
        }
      });
    }

    // ---- 预览编辑层管理 + 独立 Undo/Redo 快照历史栈 ----
    const MAX_HISTORY_STEPS = 80;

    function captureWysiwygSelectionOffsets(wysiwygEl) {
      if (!wysiwygEl) return null;
      const sel = doc.getSelection && doc.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const range = sel.getRangeAt(0);
      if (!wysiwygEl.contains(range.startContainer) || !wysiwygEl.contains(range.endContainer)) return null;
      try {
        const preStart = doc.createRange();
        preStart.selectNodeContents(wysiwygEl);
        preStart.setEnd(range.startContainer, range.startOffset);
        const start = preStart.toString().length;

        const preEnd = doc.createRange();
        preEnd.selectNodeContents(wysiwygEl);
        preEnd.setEnd(range.endContainer, range.endOffset);
        const end = preEnd.toString().length;
        return { start, end };
      } catch (e) {
        return null;
      }
    }

    function restoreWysiwygSelectionOffsets(wysiwygEl, offsets) {
      if (!wysiwygEl) return;
      if (!offsets || typeof offsets.start !== 'number' || typeof offsets.end !== 'number') {
        placeCaretAtEnd(wysiwygEl);
        return;
      }
      try {
        const sel = doc.getSelection && doc.getSelection();
        if (!sel) return;
        const walker = doc.createTreeWalker(wysiwygEl, 4, null);
        let curPos = 0;
        let startNode = null;
        let startOff = 0;
        let endNode = null;
        let endOff = 0;
        let lastTextNode = null;
        let tNode = walker.nextNode();
        while (tNode) {
          const len = (tNode.nodeValue || '').length;
          lastTextNode = tNode;
          if (!startNode && curPos + len >= offsets.start) {
            startNode = tNode;
            startOff = Math.max(0, Math.min(len, offsets.start - curPos));
          }
          if (!endNode && curPos + len >= offsets.end) {
            endNode = tNode;
            endOff = Math.max(0, Math.min(len, offsets.end - curPos));
            break;
          }
          curPos += len;
          tNode = walker.nextNode();
        }
        if (!startNode && lastTextNode) {
          startNode = lastTextNode;
          startOff = (lastTextNode.nodeValue || '').length;
        }
        if (!endNode && startNode) {
          endNode = startNode;
          endOff = startOff;
        }
        if (startNode && endNode) {
          const r = doc.createRange();
          r.setStart(startNode, startOff);
          r.setEnd(endNode, endOff);
          wysiwygEl.focus();
          sel.removeAllRanges();
          sel.addRange(r);
          return;
        }
      } catch (e) {}
      placeCaretAtEnd(wysiwygEl);
    }

    function makeWysiwygSnapshot(wysiwygEl) {
      if (!wysiwygEl) return null;
      return {
        html: wysiwygEl.innerHTML,
        sel: captureWysiwygSelectionOffsets(wysiwygEl)
      };
    }

    function resetWysiwygHistory(st) {
      if (!st) return;
      st.undoStack = [];
      st.redoStack = [];
      st.lastTypingSnapAt = 0;
      st.lastTypingType = '';
      st.isApplyingHistory = false;
    }

    function pushUndoSnapshot(sendBox, snapOverride) {
      if (!sendBox) return;
      const st = getBoxState(sendBox);
      if (st.isApplyingHistory) return;
      const snap = snapOverride || makeWysiwygSnapshot(st.wysiwygEl);
      if (!snap) return;
      const stack = st.undoStack;
      if (stack.length > 0 && stack[stack.length - 1].html === snap.html) {
        stack[stack.length - 1].sel = snap.sel;
        return;
      }
      stack.push(snap);
      if (stack.length > MAX_HISTORY_STEPS) {
        stack.shift();
      }
      st.redoStack = [];
    }

    function applyHistorySnapshot(sendBox, snap) {
      const st = getBoxState(sendBox);
      const wysiwygEl = st.wysiwygEl;
      if (!wysiwygEl || !snap) return;
      st.isApplyingHistory = true;
      try {
        wysiwygEl.innerHTML = snap.html || '<p><br></p>';
        restoreWysiwygSelectionOffsets(wysiwygEl, snap.sel);
        syncWysiwygEmptyFlag(wysiwygEl);
        syncBadgeForSendBox(sendBox);
        const cap = captureCurrentSelection(wysiwygEl, sendBox, true);
        if (cap && bubbleEl && !bubbleEl.hidden) {
          positionBubble(cap.rect);
        } else if (!cap) {
          hideBubble();
        }
      } finally {
        st.isApplyingHistory = false;
        st.lastTypingSnapAt = 0;
        st.lastTypingType = '';
      }
    }

    function performWysiwygUndo(sendBox) {
      if (!sendBox) return false;
      const st = getBoxState(sendBox);
      if (!st.wysiwygActive || !st.wysiwygEl || st.undoStack.length === 0) return false;
      const curSnap = makeWysiwygSnapshot(st.wysiwygEl);
      let prev = st.undoStack.pop();
      while (prev && curSnap && prev.html === curSnap.html && st.undoStack.length > 0) {
        prev = st.undoStack.pop();
      }
      if (!prev || (curSnap && prev.html === curSnap.html)) return false;
      if (curSnap) {
        st.redoStack.push(curSnap);
        if (st.redoStack.length > MAX_HISTORY_STEPS) st.redoStack.shift();
      }
      applyHistorySnapshot(sendBox, prev);
      return true;
    }

    function performWysiwygRedo(sendBox) {
      if (!sendBox) return false;
      const st = getBoxState(sendBox);
      if (!st.wysiwygActive || !st.wysiwygEl || st.redoStack.length === 0) return false;
      const curSnap = makeWysiwygSnapshot(st.wysiwygEl);
      let next = st.redoStack.pop();
      while (next && curSnap && next.html === curSnap.html && st.redoStack.length > 0) {
        next = st.redoStack.pop();
      }
      if (!next || (curSnap && next.html === curSnap.html)) return false;
      if (curSnap) {
        st.undoStack.push(curSnap);
        if (st.undoStack.length > MAX_HISTORY_STEPS) st.undoStack.shift();
      }
      applyHistorySnapshot(sendBox, next);
      return true;
    }

    function syncWysiwygEmptyFlag(wysiwygEl) {
      if (!wysiwygEl) return;
      const text = (wysiwygEl.textContent || '').replace(/\u200B/g, '').trim();
      const hasPre = Boolean(wysiwygEl.querySelector('pre, ul, ol, blockquote, h1, h2, h3'));
      wysiwygEl.setAttribute('data-empty', !text && !hasPre ? '1' : '0');
    }

    function placeCaretAtEnd(el) {
      if (!el) return;
      try {
        el.focus();
        const sel = doc.getSelection && doc.getSelection();
        if (!sel) return;
        const r = doc.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      } catch (e) {}
    }

    function ensureWysiwygElement(sendBox) {
      const st = getBoxState(sendBox);
      if (st.wysiwygEl && st.wysiwygEl.isConnected) return st.wysiwygEl;

      ensureWysiwygStyleMounted();
      const nativeHost = findNativeHostElement(sendBox);
      if (!nativeHost || !nativeHost.parentElement) return null;

      const old = nativeHost.parentElement.querySelector('.' + WYSIWYG_CLASS);
      if (old) old.remove();

      const el = doc.createElement('div');
      el.className = WYSIWYG_CLASS;
      el.setAttribute('contenteditable', 'true');
      el.setAttribute('spellcheck', 'false');
      el.setAttribute('data-placeholder', '实时预览编辑：选字排版，或行首敲 # / - / > / ```');
      el.hidden = true;
      el.innerHTML = '<p><br></p>';
      syncWysiwygEmptyFlag(el);

      nativeHost.parentElement.insertBefore(el, nativeHost.nextSibling);
      st.wysiwygEl = el;
      return el;
    }

    function enterWysiwygMode(sendBox, initialMarkdown, opts) {
      if (!enabled || !readCfg().richTextWysiwyg || !sendBox) return null;
      const st = getBoxState(sendBox);
      const nativeHost = findNativeHostElement(sendBox);
      const nativeEd = findNativeEditorInSendBox(sendBox);
      const wysiwygEl = ensureWysiwygElement(sendBox);
      if (!wysiwygEl || !nativeHost) return null;

      const sourceText =
        typeof initialMarkdown === 'string'
          ? initialMarkdown
          : extractEditorText(nativeEd);

      if (nativeEd && extractEditorText(nativeEd).trim()) {
        clearNativeEditor(nativeEd, doc);
      }

      resetWysiwygHistory(st);
      const nextHtml = parser.markdownToWysiwygHtml(sourceText);
      const undoBase = opts && typeof opts.undoBaseMarkdown === 'string' ? opts.undoBaseMarkdown : null;
      if (undoBase !== null && undoBase !== sourceText) {
        const baseHtml = parser.markdownToWysiwygHtml(undoBase);
        if (baseHtml !== nextHtml) {
          st.undoStack.push({ html: baseHtml, sel: null });
        }
      }

      nativeHost.setAttribute(HIDDEN_ATTR, '1');
      wysiwygEl.hidden = false;
      wysiwygEl.innerHTML = nextHtml;
      syncWysiwygEmptyFlag(wysiwygEl);

      st.wysiwygActive = true;
      st.wysiwygChatId = bridge.getCurrentChatId();
      st.manualOverride = null;
      activeWysiwygBoxes.add(sendBox);

      placeCaretAtEnd(wysiwygEl);
      syncBadgeForSendBox(sendBox);
      return wysiwygEl;
    }

    function exitWysiwygMode(sendBox, syncBackToNative, extraSuffix, opts) {
      if (!sendBox) return;
      const st = getBoxState(sendBox);
      const nativeHost = findNativeHostElement(sendBox);
      const nativeEd = findNativeEditorInSendBox(sendBox);
      let backText = '';

      if (st.wysiwygEl) {
        if (syncBackToNative) {
          const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
          backText = (model.markdownText || model.plainText || '') + (extraSuffix || '');
        }
        st.wysiwygEl.hidden = true;
        st.wysiwygEl.innerHTML = '<p><br></p>';
        syncWysiwygEmptyFlag(st.wysiwygEl);
      }

      if (nativeHost) {
        nativeHost.removeAttribute(HIDDEN_ATTR);
      }

      const targetOverride = opts && opts.manualOverride !== undefined ? opts.manualOverride : null;
      st.wysiwygActive = false;
      st.wysiwygChatId = '';
      st.armedByToolbar = false;
      st.manualOverride = targetOverride;
      resetWysiwygHistory(st);
      activeWysiwygBoxes.delete(sendBox);
      hideBubble();

      if (syncBackToNative && nativeEd) {
        if (backText) {
          writeTextToNativeEditor(nativeEd, backText, doc);
          placeCaretAtEnd(nativeEd);
        } else {
          nativeEd.focus();
        }
      }
      // 防止 clearNativeEditor 同步派发空内容 input 事件将 manualOverride='plain' 误清
      st.manualOverride = targetOverride;
      syncBadgeForSendBox(sendBox);
    }

    function exitAllWysiwygIfChatChanged() {
      const curChatId = bridge.getCurrentChatId();
      if (!curChatId) return;
      activeWysiwygBoxes.forEach((sendBox) => {
        if (!sendBox || !sendBox.isConnected) {
          activeWysiwygBoxes.delete(sendBox);
          return;
        }
        const st = getBoxState(sendBox);
        if (st.wysiwygActive && st.wysiwygChatId && st.wysiwygChatId !== curChatId) {
          // 切到其他群聊时自动清空退出，杜绝草稿串群
          exitWysiwygMode(sendBox, false);
        }
      });
    }

    // ---- 选区浮动格式条（BubbleMenu） ----

    function closestTagInside(node, root, tagSet) {
      let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
      while (cur && cur !== root) {
        if (tagSet.has(cur.tagName)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    function closestAttrInside(node, root, attrName) {
      let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
      while (cur && cur !== root) {
        if (cur.getAttribute && cur.getAttribute(attrName) === '1') return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    function closestWithAnyAttrInside(node, root, attrNames) {
      let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
      while (cur && cur !== root) {
        if (cur.getAttribute) {
          for (let i = 0; i < attrNames.length; i += 1) {
            if (cur.getAttribute(attrNames[i])) return cur;
          }
        }
        cur = cur.parentElement;
      }
      return null;
    }

    function syncBubbleActiveStates() {
      if (!bubbleEl || !toolsEl) return;
      const btns = toolsEl.querySelectorAll('button[data-act]');
      btns.forEach((b) => b.classList.remove('active'));
      const headingBtn = toolsEl.querySelector('button[data-act="heading-toggle"]');
      const colorBtn = toolsEl.querySelector('button[data-act="style-toggle"]');
      let activeHeadingTag = '';
      let activeColorId = '';
      let activeSizeNum = parser.DEFAULT_FONT_SIZE || 14;

      if (savedIsWysiwyg && savedEditor && savedRange) {
        const anchor = savedRange.commonAncestorContainer;
        const activeSet = new Set();
        const headingEl = closestTagInside(anchor, savedEditor, new Set(['H1', 'H2', 'H3']));
        if (headingEl) {
          activeHeadingTag = headingEl.tagName.toLowerCase();
          activeSet.add('heading-toggle');
        }
        if (headingPopEl && !headingPopEl.hidden) activeSet.add('heading-toggle');
        if (closestTagInside(anchor, savedEditor, new Set(['STRONG', 'B']))) activeSet.add('bold');
        if (closestTagInside(anchor, savedEditor, new Set(['EM', 'I']))) activeSet.add('italic');
        if (closestTagInside(anchor, savedEditor, new Set(['DEL', 'S', 'STRIKE']))) activeSet.add('strike');
        const styledSpan = closestWithAnyAttrInside(anchor, savedEditor, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
        if (styledSpan) {
          const cAttr = styledSpan.getAttribute('data-fdt-color');
          if (cAttr) activeColorId = parser.resolveTextColorId(cAttr) || cAttr;
          else if (styledSpan.getAttribute('data-fdt-red') === '1') activeColorId = 'red';
          const sAttr = styledSpan.getAttribute('data-fdt-size') || styledSpan.style.fontSize;
          if (sAttr) activeSizeNum = parser.resolveTextSizeNumber(sAttr);
          if (activeColorId || activeSizeNum !== (parser.DEFAULT_FONT_SIZE || 14)) activeSet.add('style-toggle');
        }
        if (stylePopEl && !stylePopEl.hidden) activeSet.add('style-toggle');
        if (closestTagInside(anchor, savedEditor, new Set(['PRE']))) activeSet.add('codeblock');
        else if (closestTagInside(anchor, savedEditor, new Set(['CODE']))) activeSet.add('code');
        if (closestTagInside(anchor, savedEditor, new Set(['UL']))) activeSet.add('list');
        if (closestTagInside(anchor, savedEditor, new Set(['BLOCKQUOTE']))) activeSet.add('quote');
        if (closestTagInside(anchor, savedEditor, new Set(['A']))) activeSet.add('link');

        btns.forEach((b) => {
          if (activeSet.has(b.getAttribute('data-act'))) {
            b.classList.add('active');
          }
        });
      } else {
        if (stylePopEl && !stylePopEl.hidden && colorBtn) colorBtn.classList.add('active');
        if (headingPopEl && !headingPopEl.hidden && headingBtn) headingBtn.classList.add('active');
      }

      if (headingBtn) {
        headingBtn.textContent = activeHeadingTag ? activeHeadingTag.toUpperCase() : 'H';
      }
      if (headingPopEl) {
        headingPopEl.querySelectorAll('button[data-heading]').forEach((b) => {
          const v = b.getAttribute('data-heading');
          const isMatch = activeHeadingTag ? v === activeHeadingTag : v === 'p';
          b.classList.toggle('active', isMatch);
        });
      }

      currentBubbleSizeNum = activeSizeNum;
      if (colorBtn) {
        const activeHex = parser.resolveTextColorHex(activeColorId) || '#ef4444';
        colorBtn.style.setProperty('--a-color', activeHex);
      }
      if (stylePopEl) {
        stylePopEl.querySelectorAll('button[data-color]').forEach((b) => {
          b.classList.toggle('active', Boolean(activeColorId && b.getAttribute('data-color') === activeColorId));
        });
        const minSz = parser.MIN_FONT_SIZE || 12;
        const maxSz = parser.MAX_FONT_SIZE || 36;
        const decBtn = stylePopEl.querySelector('button[data-step="-1"]');
        const incBtn = stylePopEl.querySelector('button[data-step="1"]');
        if (decBtn) decBtn.disabled = activeSizeNum <= minSz;
        if (incBtn) incBtn.disabled = activeSizeNum >= maxSz;
      }
      if (sizeInputEl && doc.activeElement !== bubbleHost) {
        sizeInputEl.value = String(activeSizeNum);
      } else if (sizeInputEl && bubbleHost && bubbleHost.shadowRoot && bubbleHost.shadowRoot.activeElement !== sizeInputEl) {
        sizeInputEl.value = String(activeSizeNum);
      }
    }

    function ensureBubbleMounted() {
      if (bubbleEl && bubbleHost && bubbleHost.isConnected) return;
      const existing = doc.getElementById(BUBBLE_HOST_ID);
      if (existing) existing.remove();
      bubbleHost = doc.createElement('div');
      bubbleHost.id = BUBBLE_HOST_ID;
      const shadow = bubbleHost.attachShadow({ mode: 'open' });
      const style = doc.createElement('style');
      style.textContent = createBubbleStyles();
      shadow.appendChild(style);

      bubbleEl = doc.createElement('div');
      bubbleEl.className = 'bubble';
      bubbleEl.hidden = true;
      const swatchHtml = (parser.TEXT_COLOR_PALETTE || [])
        .map(
          (c) =>
            '<button type="button" class="swatch" data-color="' +
            c.id +
            '" title="' +
            c.label +
            '" style="--sw:' +
            c.hex +
            '"></button>'
        )
        .join('');

      bubbleEl.innerHTML = `
        <div class="heading-pop" data-role="heading-pop" hidden>
          <button type="button" class="h-btn" data-heading="h1" title="一级大标题 (Ctrl/Cmd+Alt+1)">H1</button>
          <button type="button" class="h-btn" data-heading="h2" title="二级标题 (Ctrl/Cmd+Alt+2)">H2</button>
          <button type="button" class="h-btn" data-heading="h3" title="三级标题 (Ctrl/Cmd+Alt+3)">H3</button>
          <span class="sep"></span>
          <button type="button" class="h-btn h-btn-p" data-heading="p" title="还原正文 (Ctrl/Cmd+Alt+0)">正文</button>
        </div>
        <div class="style-pop" data-role="style-pop" hidden>
          <div class="swatches">
            ${swatchHtml}
            <button type="button" class="swatch-clear" data-color="" title="清除文字颜色">✕</button>
          </div>
          <span class="sep"></span>
          <div class="size-stepper" title="字号 (12~36px，常规 14)">
            <button type="button" class="step-btn" data-step="-1" title="减小字号">−</button>
            <input type="text" inputmode="numeric" maxlength="2" class="sz-input" data-role="size-input" value="14" aria-label="字号" />
            <button type="button" class="step-btn" data-step="1" title="增大字号">+</button>
          </div>
        </div>
        <div class="bar" data-role="bar">
          <div class="tools" data-role="tools">
            <button type="button" class="btn btn-heading" data-act="heading-toggle" title="标题级别 (H1 / H2 / H3)">H</button>
            <span class="sep"></span>
            <button type="button" class="btn" data-act="bold" title="加粗 (Ctrl/Cmd+B)">B</button>
            <button type="button" class="btn btn-italic" data-act="italic" title="斜体 (Ctrl/Cmd+I)">I</button>
            <button type="button" class="btn btn-strike" data-act="strike" title="删除线 (Ctrl/Cmd+Shift+X)">S</button>
            <button type="button" class="btn btn-color" data-act="style-toggle" title="文字颜色与字号">A</button>
            <span class="sep"></span>
            <button type="button" class="btn btn-mono" data-act="code" title="行内代码 (Ctrl/Cmd+E)">&lt;/&gt;</button>
            <button type="button" class="btn btn-mono" data-act="codeblock" title="代码块">{ }</button>
            <button type="button" class="btn" data-act="list" title="无序列表">•</button>
            <button type="button" class="btn" data-act="quote" title="引用块">❝</button>
            <span class="sep"></span>
            <button type="button" class="btn" data-act="link" title="插入超链接">🔗</button>
          </div>
          <div class="link-box" data-role="link-box" hidden>
            <input type="text" class="link-input" data-role="link-input" placeholder="输入 https:// 链接地址" />
            <button type="button" class="link-ok" data-role="link-ok">确定</button>
            <button type="button" class="link-cancel" data-role="link-cancel">取消</button>
          </div>
        </div>
      `;
      shadow.appendChild(bubbleEl);
      (doc.body || doc.documentElement).appendChild(bubbleHost);

      barEl = bubbleEl.querySelector('[data-role="bar"]');
      toolsEl = bubbleEl.querySelector('[data-role="tools"]');
      headingPopEl = bubbleEl.querySelector('[data-role="heading-pop"]');
      stylePopEl = bubbleEl.querySelector('[data-role="style-pop"]');
      sizeInputEl = bubbleEl.querySelector('[data-role="size-input"]');
      linkBoxEl = bubbleEl.querySelector('[data-role="link-box"]');
      linkInputEl = bubbleEl.querySelector('[data-role="link-input"]');

      bubbleEl.addEventListener('mousedown', (e) => {
        if (e.target && e.target.closest && e.target.closest('[data-role="link-input"], [data-role="size-input"]')) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      });

      const commitSizeValue = (rawVal, keepOpen) => {
        const clamped = parser.clampFontSizeNumber(rawVal);
        currentBubbleSizeNum = clamped;
        if (sizeInputEl) sizeInputEl.value = String(clamped);
        applyToolbarAction('size', { size: clamped, keepOpen: Boolean(keepOpen) });
      };

      bubbleEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const headingPick = e.target && e.target.closest ? e.target.closest('button[data-heading]') : null;
        if (headingPick) {
          const hAct = headingPick.getAttribute('data-heading') || 'p';
          applyToolbarAction(hAct, { keepOpen: true });
          return;
        }
        const colorPick = e.target && e.target.closest ? e.target.closest('button[data-color]') : null;
        if (colorPick) {
          applyToolbarAction('color', { color: colorPick.getAttribute('data-color') || '', keepOpen: true });
          return;
        }
        const stepBtn = e.target && e.target.closest ? e.target.closest('button[data-step]') : null;
        if (stepBtn) {
          const delta = Number(stepBtn.getAttribute('data-step') || 0);
          const curNum = parser.clampFontSizeNumber(sizeInputEl ? sizeInputEl.value : currentBubbleSizeNum);
          commitSizeValue(curNum + delta, true);
          return;
        }
        const actBtn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
        if (actBtn) {
          const act = actBtn.getAttribute('data-act');
          if (act === 'heading-toggle') {
            if (headingPopEl) {
              const nextOpen = headingPopEl.hidden;
              if (stylePopEl) stylePopEl.hidden = true;
              headingPopEl.hidden = !nextOpen;
              syncBubbleActiveStates();
              if (lastAnchorRect) positionBubble(lastAnchorRect);
            }
          } else if (act === 'style-toggle') {
            if (stylePopEl) {
              const nextOpen = stylePopEl.hidden;
              if (headingPopEl) headingPopEl.hidden = true;
              stylePopEl.hidden = !nextOpen;
              syncBubbleActiveStates();
              if (lastAnchorRect) positionBubble(lastAnchorRect);
            }
          } else if (act === 'link') {
            if (stylePopEl) stylePopEl.hidden = true;
            if (headingPopEl) headingPopEl.hidden = true;
            openLinkInput();
          } else {
            applyToolbarAction(act);
          }
          return;
        }
        if (e.target && e.target.closest && e.target.closest('[data-role="link-ok"]')) {
          confirmLinkInput();
          return;
        }
        if (e.target && e.target.closest && e.target.closest('[data-role="link-cancel"]')) {
          hideBubble();
        }
      });

      if (sizeInputEl) {
        sizeInputEl.addEventListener('focus', () => {
          try {
            sizeInputEl.select();
          } catch (e) {}
        });
        sizeInputEl.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            commitSizeValue(sizeInputEl.value, true);
            sizeInputEl.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            commitSizeValue(parser.clampFontSizeNumber(sizeInputEl.value) + 1, true);
            try {
              sizeInputEl.focus();
              sizeInputEl.select();
            } catch (err) {}
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            commitSizeValue(parser.clampFontSizeNumber(sizeInputEl.value) - 1, true);
            try {
              sizeInputEl.focus();
              sizeInputEl.select();
            } catch (err) {}
          } else if (e.key === 'Escape') {
            e.preventDefault();
            hideBubble();
            if (savedEditor) savedEditor.focus();
          }
        });
        sizeInputEl.addEventListener('change', () => {
          commitSizeValue(sizeInputEl.value, true);
        });
      }

      linkInputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmLinkInput();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          hideBubble();
          if (savedEditor) savedEditor.focus();
        }
      });

      applyThemeToBubble();
    }

    function hideBubble() {
      if (!bubbleEl) return;
      bubbleEl.hidden = true;
      if (toolsEl) toolsEl.hidden = false;
      if (headingPopEl) headingPopEl.hidden = true;
      if (stylePopEl) stylePopEl.hidden = true;
      if (linkBoxEl) linkBoxEl.hidden = true;
      if (linkInputEl) linkInputEl.value = '';
      savedRange = null;
      savedSelectedText = '';
      savedTextareaRange = null;
    }

    function captureCurrentSelection(editor, sendBox, isWysiwyg) {
      savedEditor = editor;
      savedSendBox = sendBox;
      savedIsWysiwyg = Boolean(isWysiwyg);
      if (editor.tagName && editor.tagName.toLowerCase() === 'textarea') {
        const start = editor.selectionStart || 0;
        const end = editor.selectionEnd || 0;
        if (end <= start) return null;
        savedTextareaRange = { start, end };
        savedRange = null;
        savedSelectedText = editor.value.slice(start, end).replace(/\r\n?/g, '\n');
        return { text: savedSelectedText, rect: editor.getBoundingClientRect() };
      }
      const sel = doc.getSelection && doc.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
      const range = sel.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer)) return null;
      const text = extractRangeText(range, sel);
      if (!text || !text.trim()) return null;
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return null;
      savedRange = range.cloneRange();
      savedSelectedText = text;
      savedTextareaRange = null;
      return { text, rect };
    }

    function positionBubble(rect) {
      if (!bubbleEl || !rect) return;
      lastAnchorRect = {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      };
      applyThemeToBubble();
      syncBubbleActiveStates();
      bubbleEl.hidden = false;
      bubbleEl.removeAttribute('data-flip-pop');

      const vw = win.innerWidth || 1280;
      const vh = win.innerHeight || 800;
      const barH = (barEl && barEl.offsetHeight) || 38;
      const activePop =
        stylePopEl && !stylePopEl.hidden
          ? stylePopEl
          : headingPopEl && !headingPopEl.hidden
            ? headingPopEl
            : null;
      const popOpen = Boolean(activePop);
      const popH = popOpen ? (activePop.offsetHeight || 34) + 6 : 0;
      const totalW = bubbleEl.offsetWidth || 340;

      // 主工具条固定锚定在选区正上方 10px（若撞上输入栏 toolbar 则尝试翻到 toolbar 上方；若上方放不下主条则翻到选区下方），次级色板浮在主条正上方且绝不挤动主条！
      const composerEl =
        savedSendBox && typeof savedSendBox.closest === 'function'
          ? savedSendBox.closest('.f-qx-send-wrapper, .f-qx-window') || savedSendBox
          : savedSendBox;

      let barTop = rect.top - barH - 10;
      const toolbarEl =
        (savedSendBox && savedSendBox.querySelector && savedSendBox.querySelector('.toolbar')) ||
        (composerEl && composerEl.querySelector && composerEl.querySelector('.f-qx-send-wrapper .toolbar, .toolbar'));
      if (toolbarEl && typeof toolbarEl.getBoundingClientRect === 'function') {
        const tRect = toolbarEl.getBoundingClientRect();
        if (tRect && tRect.height > 0 && tRect.width > 0) {
          const barBottom = barTop + barH;
          if (barBottom > tRect.top - 2 && barTop < tRect.bottom + 2) {
            const aboveToolbarTop = tRect.top - barH - 8;
            if (aboveToolbarTop >= 8) {
              barTop = aboveToolbarTop;
            }
          }
        }
      }
      if (barTop < 10) {
        barTop = Math.min(vh - barH - 10, rect.bottom + 10);
      }

      let stackTop = barTop - popH;
      if (popOpen && stackTop < 8) {
        // 顶边实在放不下上方次级气泡时才自动翻到主条下方，主条位置仍保持不动
        bubbleEl.setAttribute('data-flip-pop', '1');
        stackTop = barTop;
      }

      let minLeft = 8;
      let maxRight = vw - 8;
      if (composerEl && typeof composerEl.getBoundingClientRect === 'function') {
        const cRect = composerEl.getBoundingClientRect();
        if (cRect && cRect.width > 0) {
          minLeft = Math.max(8, cRect.left + 8);
          maxRight = Math.min(vw - 8, cRect.right - 8);
        }
      }
      const maxLeft = Math.max(minLeft, maxRight - totalW);
      let left = rect.left + rect.width / 2 - totalW / 2;
      left = Math.max(minLeft, Math.min(maxLeft, left));
      bubbleEl.style.left = Math.round(left) + 'px';
      bubbleEl.style.top = Math.round(Math.max(8, stackTop)) + 'px';
    }

    function unwrapElementPreserveChildren(el) {
      if (!el || !el.parentNode) return;
      const parent = el.parentNode;
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      parent.removeChild(el);
    }

    function selectElementAndRefreshSaved(el, sel) {
      if (!el || !el.isConnected || !sel) return;
      try {
        const r = doc.createRange();
        r.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(r);
        savedRange = r.cloneRange();
        savedSelectedText = extractRangeText(r, sel);
        const rect = r.getBoundingClientRect();
        if (rect && (rect.width > 0 || rect.height > 0)) {
          lastAnchorRect = {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height
          };
        }
      } catch (e) {}
    }

    function collectTargetBlocksForRange(wysiwygEl, range) {
      const blocks = [];
      const addBlock = (el) => {
        if (!el || el === wysiwygEl) return;
        let top = el;
        while (top.parentElement && top.parentElement !== wysiwygEl) {
          top = top.parentElement;
        }
        if (top && top.parentElement === wysiwygEl && blocks.indexOf(top) === -1) {
          blocks.push(top);
        }
      };
      const children = Array.from(wysiwygEl.children || []);
      for (let i = 0; i < children.length; i += 1) {
        const ch = children[i];
        try {
          if (range.intersectsNode(ch)) addBlock(ch);
        } catch (e) {}
      }
      if (blocks.length === 0) {
        const blk = closestBlockIn(range.commonAncestorContainer, wysiwygEl);
        if (blk && blk !== wysiwygEl) addBlock(blk);
      }
      return blocks;
    }

    function applyHeadingInWysiwyg(wysiwygEl, range, sel, level) {
      const targetTag = level >= 1 && level <= 3 ? 'H' + level : 'P';
      let blocks = collectTargetBlocksForRange(wysiwygEl, range);

      if (blocks.length === 0) {
        const p = doc.createElement(targetTag.toLowerCase());
        const text = savedSelectedText || extractRangeText(range, sel);
        if (text) p.textContent = text;
        else p.appendChild(doc.createElement('br'));
        range.deleteContents();
        range.insertNode(p);
        selectElementAndRefreshSaved(p, sel);
        return;
      }

      // 跳过代码块与列表容器（避免破坏代码块/列表结构）
      const convertible = blocks.filter((b) => !/^(PRE|UL|OL)$/.test(b.tagName));
      if (convertible.length === 0) return;

      const allAlreadySame = level > 0 && convertible.every((b) => b.tagName === targetTag);
      const finalTag = allAlreadySame ? 'p' : targetTag.toLowerCase();
      const created = [];

      for (let i = 0; i < convertible.length; i += 1) {
        const oldBlk = convertible[i];
        if (oldBlk.tagName.toLowerCase() === finalTag) {
          created.push(oldBlk);
          continue;
        }
        const nextBlk = doc.createElement(finalTag);
        while (oldBlk.firstChild) {
          nextBlk.appendChild(oldBlk.firstChild);
        }
        if (!nextBlk.firstChild) {
          nextBlk.appendChild(doc.createElement('br'));
        }
        oldBlk.parentNode.replaceChild(nextBlk, oldBlk);
        created.push(nextBlk);
      }

      if (created.length === 1) {
        selectElementAndRefreshSaved(created[0], sel);
      } else if (created.length > 1) {
        try {
          const r = doc.createRange();
          r.setStart(created[0], 0);
          r.setEnd(created[created.length - 1], created[created.length - 1].childNodes.length);
          sel.removeAllRanges();
          sel.addRange(r);
          savedRange = r.cloneRange();
          savedSelectedText = extractRangeText(r, sel);
          const rect = r.getBoundingClientRect();
          if (rect && (rect.width > 0 || rect.height > 0)) {
            lastAnchorRect = {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height
            };
          }
        } catch (e) {}
      }
    }

    function applyWysiwygFormat(action, extra) {
      if (!savedEditor || !savedRange) return;
      const wysiwygEl = savedEditor;
      wysiwygEl.focus();
      const sel = doc.getSelection && doc.getSelection();
      if (!sel) return;
      sel.removeAllRanges();
      sel.addRange(savedRange);

      // 所有浮条/快捷键改动前统一压入 Undo 快照，保障 Cmd/Ctrl+Z 一步步可撤回
      pushUndoSnapshot(savedSendBox);

      const anchor = savedRange.commonAncestorContainer;

      if (action === 'h1' || action === 'h2' || action === 'h3' || action === 'p') {
        const level = action === 'h1' ? 1 : action === 'h2' ? 2 : action === 'h3' ? 3 : 0;
        applyHeadingInWysiwyg(wysiwygEl, savedRange, sel, level);
      } else if (action === 'bold') {
        doc.execCommand('bold', false);
      } else if (action === 'italic') {
        doc.execCommand('italic', false);
      } else if (action === 'strike') {
        doc.execCommand('strikeThrough', false);
      } else if (action === 'red' || action === 'color') {
        const nextColor = action === 'red' ? 'red' : parser.resolveTextColorId(extra && extra.color);
        const existingSpan = closestWithAnyAttrInside(anchor, wysiwygEl, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
        const sameText = existingSpan && savedRange.toString() === existingSpan.textContent;
        if (!nextColor) {
          if (existingSpan) {
            existingSpan.removeAttribute('data-fdt-color');
            existingSpan.removeAttribute('data-fdt-red');
            existingSpan.style.color = '';
            if (!existingSpan.getAttribute('data-fdt-size')) {
              const parent = existingSpan.parentNode;
              const firstChild = existingSpan.firstChild;
              const lastChild = existingSpan.lastChild;
              unwrapElementPreserveChildren(existingSpan);
              if (parent && firstChild && lastChild) {
                try {
                  const r = doc.createRange();
                  r.setStartBefore(firstChild);
                  r.setEndAfter(lastChild);
                  sel.removeAllRanges();
                  sel.addRange(r);
                  savedRange = r.cloneRange();
                } catch (e) {}
              }
            } else {
              selectElementAndRefreshSaved(existingSpan, sel);
            }
          }
        } else if (sameText) {
          existingSpan.removeAttribute('data-fdt-red');
          existingSpan.setAttribute('data-fdt-color', nextColor);
          selectElementAndRefreshSaved(existingSpan, sel);
        } else {
          const text = savedSelectedText || extractRangeText(savedRange, sel);
          if (text) {
            const keepSize = existingSpan ? existingSpan.getAttribute('data-fdt-size') || '' : '';
            const span = doc.createElement('span');
            span.setAttribute('data-fdt-color', nextColor);
            if (keepSize) {
              span.setAttribute('data-fdt-size', keepSize);
              span.style.fontSize = keepSize;
              span.style.lineHeight = '1.42';
            }
            span.textContent = text;
            savedRange.deleteContents();
            savedRange.insertNode(span);
            selectElementAndRefreshSaved(span, sel);
          }
        }
      } else if (action === 'size') {
        const nextSizePx = parser.resolveTextSizePx(extra && extra.size);
        const existingSpan = closestWithAnyAttrInside(anchor, wysiwygEl, ['data-fdt-color', 'data-fdt-red', 'data-fdt-size']);
        const sameText = existingSpan && savedRange.toString() === existingSpan.textContent;
        if (!nextSizePx) {
          if (existingSpan) {
            existingSpan.removeAttribute('data-fdt-size');
            existingSpan.style.fontSize = '';
            existingSpan.style.lineHeight = '';
            if (!existingSpan.getAttribute('data-fdt-color') && existingSpan.getAttribute('data-fdt-red') !== '1') {
              const parent = existingSpan.parentNode;
              const firstChild = existingSpan.firstChild;
              const lastChild = existingSpan.lastChild;
              unwrapElementPreserveChildren(existingSpan);
              if (parent && firstChild && lastChild) {
                try {
                  const r = doc.createRange();
                  r.setStartBefore(firstChild);
                  r.setEndAfter(lastChild);
                  sel.removeAllRanges();
                  sel.addRange(r);
                  savedRange = r.cloneRange();
                } catch (e) {}
              }
            } else {
              selectElementAndRefreshSaved(existingSpan, sel);
            }
          }
        } else if (sameText) {
          existingSpan.setAttribute('data-fdt-size', nextSizePx);
          existingSpan.style.fontSize = nextSizePx;
          existingSpan.style.lineHeight = '1.42';
          selectElementAndRefreshSaved(existingSpan, sel);
        } else {
          const text = savedSelectedText || extractRangeText(savedRange, sel);
          if (text) {
            const keepColor =
              existingSpan
                ? existingSpan.getAttribute('data-fdt-color') || (existingSpan.getAttribute('data-fdt-red') === '1' ? 'red' : '')
                : '';
            const span = doc.createElement('span');
            if (keepColor) span.setAttribute('data-fdt-color', keepColor);
            span.setAttribute('data-fdt-size', nextSizePx);
            span.style.fontSize = nextSizePx;
            span.style.lineHeight = '1.42';
            span.textContent = text;
            savedRange.deleteContents();
            savedRange.insertNode(span);
            selectElementAndRefreshSaved(span, sel);
          }
        }
      } else if (action === 'code') {
        const existingPre = closestTagInside(anchor, wysiwygEl, new Set(['PRE']));
        if (existingPre) return;
        const existingCode = closestTagInside(anchor, wysiwygEl, new Set(['CODE']));
        if (existingCode) {
          unwrapElementPreserveChildren(existingCode);
        } else {
          const text = savedSelectedText || extractRangeText(savedRange, sel);
          if (text) {
            doc.execCommand('insertHTML', false, '<code>' + parser.escapeHtml(text) + '</code>');
          }
        }
      } else if (action === 'codeblock') {
        const existingPre = closestTagInside(anchor, wysiwygEl, new Set(['PRE']));
        if (existingPre) {
          const raw = (existingPre.textContent || '').replace(/\r\n?/g, '\n');
          const p = doc.createElement('p');
          p.textContent = raw;
          existingPre.parentNode.replaceChild(p, existingPre);
        } else {
          const text = (savedSelectedText || extractRangeText(savedRange, sel)).replace(/^\n+|\n+$/g, '');
          const html =
            '<pre data-fdt-block="code"><code>' +
            (parser.escapeHtml(text) || '<br>') +
            '</code></pre><p><br></p>';
          doc.execCommand('insertHTML', false, html);
        }
      } else if (action === 'list') {
        doc.execCommand('insertUnorderedList', false);
      } else if (action === 'quote') {
        const existingQuote = closestTagInside(anchor, wysiwygEl, new Set(['BLOCKQUOTE']));
        if (existingQuote) {
          const p = doc.createElement('p');
          p.innerHTML = existingQuote.innerHTML;
          existingQuote.parentNode.replaceChild(p, existingQuote);
        } else {
          const text = (savedSelectedText || extractRangeText(savedRange, sel)).replace(/^\n+|\n+$/g, '');
          const html = '<blockquote>' + parser.escapeHtml(text).replace(/\n/g, '<br>') + '</blockquote><p><br></p>';
          doc.execCommand('insertHTML', false, html);
        }
      } else if (action === 'link') {
        const href = parser.sanitizeLinkHref(extra && extra.url);
        if (!href) return;
        const existingLink = closestTagInside(anchor, wysiwygEl, new Set(['A']));
        if (existingLink) {
          existingLink.setAttribute('href', href);
        } else {
          const text = (savedSelectedText || extractRangeText(savedRange, sel)).trim();
          doc.execCommand(
            'insertHTML',
            false,
            '<a href="' +
              parser.escapeHtml(href) +
              '" target="_blank" rel="noopener noreferrer">' +
              parser.escapeHtml(text) +
              '</a>'
          );
        }
      }

      syncWysiwygEmptyFlag(wysiwygEl);
      syncBadgeForSendBox(savedSendBox);
    }

    function applyToolbarAction(action, extra) {
      const selectedText = savedSelectedText;
      if (!selectedText || !savedEditor || !savedSendBox) {
        hideBubble();
        return;
      }

      const keepOpen = Boolean(extra && extra.keepOpen);
      if (savedIsWysiwyg) {
        applyWysiwygFormat(action, extra);
        if (keepOpen) {
          syncBubbleActiveStates();
          if (lastAnchorRect) positionBubble(lastAnchorRect);
        } else {
          hideBubble();
        }
        return;
      }

      // 在原生输入框里点击浮条按钮：记录改动前原文作为 Undo 基线，直接算好格式化结果并原地无缝切入实时预览层！
      const isHeadingAct = action === 'h1' || action === 'h2' || action === 'h3' || action === 'p';
      const prevFullMarkdown = extractEditorText(savedEditor);
      let effectiveSelected = selectedText;
      let effectiveRange = savedRange;
      let effectiveTaRange = savedTextareaRange;

      // 标题为块级样式：在原生框里哪怕只拖选了行内局部几个字，也自动扩展到所在整行，避免生成 "前缀# 标题"
      if (isHeadingAct) {
        if (savedEditor.tagName && savedEditor.tagName.toLowerCase() === 'textarea' && savedTextareaRange) {
          const val = savedEditor.value || '';
          const ls = val.lastIndexOf('\n', Math.max(0, savedTextareaRange.start - 1)) + 1;
          const nlAfter = val.indexOf('\n', savedTextareaRange.end);
          const le = nlAfter === -1 ? val.length : nlAfter;
          if (le > ls) {
            effectiveTaRange = { start: ls, end: le };
            effectiveSelected = val.slice(ls, le);
          }
        } else if (savedRange) {
          const sBlk = closestBlockIn(savedRange.startContainer, savedEditor);
          const eBlk = closestBlockIn(savedRange.endContainer, savedEditor);
          if (sBlk && eBlk && sBlk !== savedEditor && eBlk !== savedEditor) {
            try {
              const lr = doc.createRange();
              lr.setStart(sBlk, 0);
              lr.setEnd(eBlk, eBlk.childNodes.length);
              const lineTxt = extractRangeText(lr, doc.getSelection && doc.getSelection());
              if (lineTxt && lineTxt.trim()) {
                effectiveRange = lr;
                effectiveSelected = lineTxt;
              }
            } catch (e) {}
          }
        }
      }

      const formatted = parser.formatSelectionText(effectiveSelected, action, extra);
      if (!formatted || formatted === effectiveSelected) {
        if (!keepOpen) hideBubble();
        return;
      }

      let nextFullMarkdown = '';
      if (savedEditor.tagName && savedEditor.tagName.toLowerCase() === 'textarea' && effectiveTaRange) {
        const val = savedEditor.value || '';
        nextFullMarkdown = val.slice(0, effectiveTaRange.start) + formatted + val.slice(effectiveTaRange.end);
      } else if (effectiveRange) {
        nextFullMarkdown = computeReplacedFullText(savedEditor, effectiveRange, formatted, doc);
      } else {
        nextFullMarkdown = formatted;
      }

      const targetSendBox = savedSendBox;
      if (!readCfg().richTextWysiwyg) {
        writeTextToNativeEditor(savedEditor, nextFullMarkdown, doc);
        const stNative = getBoxState(targetSendBox);
        stNative.armedByToolbar = true;
        stNative.manualOverride = null;
        syncBadgeForSendBox(targetSendBox);
        hideBubble();
        return;
      }
      const targetTextTrim = isHeadingAct
        ? parser.stripFormattingToPlain(effectiveSelected.split('\n')[0] || effectiveSelected)
        : effectiveSelected.trim();
      const wysiwygEl = enterWysiwygMode(targetSendBox, nextFullMarkdown, { undoBaseMarkdown: prevFullMarkdown });
      if (keepOpen && wysiwygEl) {
        const selector = isHeadingAct ? 'h1, h2, h3, p' : 'span[data-fdt-color], span[data-fdt-size]';
        const matchedList = wysiwygEl.querySelectorAll(selector);
        let matchedNode = null;
        for (let i = matchedList.length - 1; i >= 0; i -= 1) {
          if ((matchedList[i].textContent || '').trim() === targetTextTrim) {
            matchedNode = matchedList[i];
            break;
          }
        }
        if (matchedNode) {
          savedEditor = wysiwygEl;
          savedSendBox = targetSendBox;
          savedIsWysiwyg = true;
          const sel = doc.getSelection && doc.getSelection();
          selectElementAndRefreshSaved(matchedNode, sel);
          if (isHeadingAct) {
            if (stylePopEl) stylePopEl.hidden = true;
            if (headingPopEl) headingPopEl.hidden = false;
          } else {
            if (headingPopEl) headingPopEl.hidden = true;
            if (stylePopEl) stylePopEl.hidden = false;
          }
          syncBubbleActiveStates();
          if (lastAnchorRect) positionBubble(lastAnchorRect);
          return;
        }
      }
      hideBubble();
    }

    function openLinkInput() {
      if (!toolsEl || !linkBoxEl || !linkInputEl) return;
      let presetUrl = 'https://';
      if (savedIsWysiwyg && savedRange && savedEditor) {
        const existingLink = closestTagInside(savedRange.commonAncestorContainer, savedEditor, new Set(['A']));
        if (existingLink && existingLink.getAttribute('href')) {
          presetUrl = existingLink.getAttribute('href');
        }
      }
      const trimmed = (savedSelectedText || '').trim();
      if (presetUrl === 'https://' && /^https?:\/\//i.test(trimmed)) {
        presetUrl = trimmed;
      }
      toolsEl.hidden = true;
      linkBoxEl.hidden = false;
      linkInputEl.value = presetUrl;
      win.setTimeout(() => {
        if (!linkInputEl) return;
        linkInputEl.focus();
        if (linkInputEl.value === 'https://') {
          linkInputEl.setSelectionRange(8, 8);
        } else {
          linkInputEl.select();
        }
      }, 0);
    }

    function confirmLinkInput() {
      if (!linkInputEl) return;
      const url = parser.sanitizeLinkHref(linkInputEl.value);
      if (!url) {
        linkInputEl.focus();
        linkInputEl.select();
        return;
      }
      applyToolbarAction('link', { url });
    }

    // ---- Typora 实时输入规则（行首块级 + 行内标记即打即渲染） ----

    function tryApplyTyporaShortcuts(wysiwygEl, sendBox) {
      const sel = doc.getSelection && doc.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (!node || node.nodeType !== 3 || !wysiwygEl.contains(node)) return false;

      // 代码块与行内代码内部禁止触发展开规则
      if (closestTagInside(node, wysiwygEl, new Set(['PRE', 'CODE']))) return false;

      const offset = range.startOffset;
      const before = (node.nodeValue || '').slice(0, offset);
      const after = (node.nodeValue || '').slice(offset);

      // 1) 行首块级规则（仅当当前节点处于段落/顶层开头）
      const block = closestBlockIn(node, wysiwygEl);
      const atBlockStart = !block || isTextNodeAtStartOfBlock(node, block);
      if (atBlockStart && !closestTagInside(node, wysiwygEl, new Set(['UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3']))) {
        // 标题 # / ## / ### + 空格
        const hMatch = before.match(/^(#{1,3})\s$/);
        if (hMatch) {
          pushUndoSnapshot(sendBox);
          const hEl = doc.createElement('h' + hMatch[1].length);
          const rest = after.replace(/^\u200B/, '');
          hEl.textContent = rest;
          if (!rest) hEl.appendChild(doc.createElement('br'));
          replaceCurrentBlock(wysiwygEl, block, node, hEl);
          setCaretInsideStart(hEl);
          return true;
        }
        // 无序列表 - / * / + + 空格
        if (/^[-*+]\s$/.test(before)) {
          pushUndoSnapshot(sendBox);
          const ul = doc.createElement('ul');
          const li = doc.createElement('li');
          const rest = after.replace(/^\u200B/, '');
          if (rest) li.textContent = rest;
          else li.appendChild(doc.createElement('br'));
          ul.appendChild(li);
          replaceCurrentBlock(wysiwygEl, block, node, ul);
          setCaretInsideStart(li);
          return true;
        }
        // 有序列表 1. + 空格
        if (/^1\.\s$/.test(before)) {
          pushUndoSnapshot(sendBox);
          const ol = doc.createElement('ol');
          const li = doc.createElement('li');
          const rest = after.replace(/^\u200B/, '');
          if (rest) li.textContent = rest;
          else li.appendChild(doc.createElement('br'));
          ol.appendChild(li);
          replaceCurrentBlock(wysiwygEl, block, node, ol);
          setCaretInsideStart(li);
          return true;
        }
        // 引用块 > + 空格
        if (/^>\s$/.test(before)) {
          pushUndoSnapshot(sendBox);
          const bq = doc.createElement('blockquote');
          const rest = after.replace(/^\u200B/, '');
          if (rest) bq.textContent = rest;
          else bq.appendChild(doc.createElement('br'));
          replaceCurrentBlock(wysiwygEl, block, node, bq);
          setCaretInsideStart(bq);
          return true;
        }
        // 代码块 ```lang + 空格
        const cbMatch = before.match(/^```([A-Za-z0-9_+#.-]*)\s$/);
        if (cbMatch) {
          pushUndoSnapshot(sendBox);
          const pre = doc.createElement('pre');
          pre.setAttribute('data-fdt-block', 'code');
          if (cbMatch[1]) pre.setAttribute('data-lang', cbMatch[1]);
          const code = doc.createElement('code');
          code.appendChild(doc.createElement('br'));
          pre.appendChild(code);
          const trailingP = doc.createElement('p');
          trailingP.appendChild(doc.createElement('br'));
          replaceCurrentBlock(wysiwygEl, block, node, pre, trailingP);
          setCaretInsideStart(code);
          return true;
        }
      }

      // 2) 行内即时渲染规则（敲完闭合符号立刻变样并跳出标签继续输入普通字）
      const inlineRules = [
        { re: /\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*$/, make: (t) => createTagged('strong', t) },
        {
          re: /==(?:\[([a-zA-Z0-9#,_ -]+)\])?([^\s=](?:[^=\n]*[^\s=])?)==$/,
          make: (t, spec) => {
            const attrs = {};
            if (spec) {
              const tokens = spec.split(',').map((s) => s.trim()).filter(Boolean);
              tokens.forEach((tk) => {
                const sz = parser.resolveTextSizePx(tk);
                if (sz) {
                  attrs['data-fdt-size'] = sz;
                  attrs.style = 'font-size:' + sz + ';line-height:1.42';
                } else {
                  const cid = parser.resolveTextColorId(tk);
                  if (cid) attrs['data-fdt-color'] = cid;
                }
              });
            }
            if (!attrs['data-fdt-color'] && !attrs['data-fdt-size']) {
              attrs['data-fdt-color'] = 'red';
            }
            return createTagged('span', t, attrs);
          },
          hasSpec: true
        },
        { re: /~~([^\s~](?:[^~\n]*[^\s~])?)~~$/, make: (t) => createTagged('del', t) },
        { re: /`([^`\n]+)`$/, make: (t) => createTagged('code', t) },
        { re: /(^|[\s，。！？；：])\*([^\s*](?:[^*\n]*[^\s*])?)\*\s$/, make: (t) => createTagged('em', t), hasLead: true, trailSpace: true }
      ];

      for (let i = 0; i < inlineRules.length; i += 1) {
        const rule = inlineRules[i];
        const m = before.match(rule.re);
        if (!m) continue;
        const lead = rule.hasLead ? m[1] : '';
        const core = rule.hasLead || rule.hasSpec ? m[2] : m[1];
        const spec = rule.hasSpec ? m[1] || '' : '';
        const prefixText = before.slice(0, m.index) + lead;
        const suffixText = (rule.trailSpace ? ' ' : '\u200B') + after;

        const parent = node.parentNode;
        if (!parent) return false;
        pushUndoSnapshot(sendBox);
        const styledEl = rule.make(core, spec);
        const beforeNode = prefixText ? doc.createTextNode(prefixText) : null;
        const afterNode = doc.createTextNode(suffixText);

        if (beforeNode) parent.insertBefore(beforeNode, node);
        parent.insertBefore(styledEl, node);
        parent.insertBefore(afterNode, node);
        parent.removeChild(node);

        const nextRange = doc.createRange();
        nextRange.setStart(afterNode, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        return true;
      }

      return false;
    }

    function createTagged(tag, text, attrs) {
      const el = doc.createElement(tag);
      if (attrs) {
        Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
      }
      el.textContent = text;
      return el;
    }

    function isTextNodeAtStartOfBlock(textNode, block) {
      let cur = textNode;
      while (cur && cur !== block) {
        if (cur.previousSibling) {
          const prevTxt = (cur.previousSibling.textContent || '').replace(/\u200B/g, '');
          if (prevTxt.length > 0) return false;
        }
        cur = cur.parentNode;
      }
      return true;
    }

    function replaceCurrentBlock(wysiwygEl, block, textNode, newEl, extraAfterEl) {
      if (block && block.parentNode === wysiwygEl) {
        wysiwygEl.replaceChild(newEl, block);
        if (extraAfterEl) {
          wysiwygEl.insertBefore(extraAfterEl, newEl.nextSibling);
        }
      } else if (textNode && textNode.parentNode) {
        const p = textNode.parentNode;
        p.replaceChild(newEl, textNode);
        if (extraAfterEl) {
          p.insertBefore(extraAfterEl, newEl.nextSibling);
        }
      }
    }

    function setCaretInsideStart(el) {
      const sel = doc.getSelection && doc.getSelection();
      if (!sel || !el) return;
      const r = doc.createRange();
      r.selectNodeContents(el);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }

    // ---- 发送按钮左侧极简胶囊 ----

    function removeAllBadgesOnly() {
      mountedBadges.forEach((entry) => {
        if (entry.host && entry.host.isConnected) {
          entry.host.remove();
        }
      });
      mountedBadges.clear();
      const leftovers = doc.querySelectorAll('.' + BADGE_HOST_CLASS);
      for (let i = 0; i < leftovers.length; i += 1) {
        leftovers[i].remove();
      }
    }

    function ensureBadgeForSendBox(sendBox) {
      if (!enabled || !readCfg().richTextBadge || !sendBox) return null;
      const st = getBoxState(sendBox);
      if (st.badgeHost && st.badgeHost.isConnected) return st;

      const btnSend = sendBox.querySelector('.btn-send');
      if (!btnSend || !btnSend.parentElement) return null;

      const parent = btnSend.parentElement;
      const oldHost = parent.querySelector('.' + BADGE_HOST_CLASS);
      if (oldHost) oldHost.remove();

      const host = doc.createElement('span');
      host.className = BADGE_HOST_CLASS;
      const shadow = host.attachShadow({ mode: 'open' });
      const style = doc.createElement('style');
      style.textContent = createBadgeStyles();
      shadow.appendChild(style);

      const pill = doc.createElement('div');
      pill.className = 'pill';
      pill.setAttribute('data-state', 'idle');
      pill.innerHTML =
        '<button type="button" class="pill-main" data-role="main">' +
        '<span class="dot"></span><span data-role="label">富文本</span>' +
        '</button>' +
        '<button type="button" class="pill-close" data-role="close" title="取消渲染，按纯文本原样发送" aria-label="取消渲染" hidden>' +
        '<svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">' +
        '<path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>' +
        '</button>' +
        '<button type="button" class="pill-restore" data-role="restore" title="恢复 Markdown / 富文本渲染" hidden>恢复</button>';
      shadow.appendChild(pill);

      const sendWrapper = btnSend.closest('.btn-send-wrapper, .send-btn-wrapper');
      if (sendWrapper && sendWrapper.parentElement && sendBox.contains(sendWrapper.parentElement)) {
        sendWrapper.parentElement.insertBefore(host, sendWrapper);
      } else {
        parent.insertBefore(host, btnSend);
      }

      const mainBtn = pill.querySelector('[data-role="main"]');
      const closeBtn = pill.querySelector('[data-role="close"]');
      const restoreBtn = pill.querySelector('[data-role="restore"]');

      st.badgeHost = host;
      st.badgePill = pill;
      st.badgeMain = mainBtn;
      st.badgeText = pill.querySelector('[data-role="label"]');
      st.badgeClose = closeBtn;
      st.badgeRestore = restoreBtn;

      readDarkAndAccent();
      pill.setAttribute('data-dark', isDark ? '1' : '0');
      pill.style.setProperty('--p-accent', accentHex || '#2e6f7d');
      alignBadgeWithSendBtn(host, btnSend);

      mountedBadges.add({ host, pill, sendBox, btnSend });

      mainBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const curState = pill.getAttribute('data-state');
        if (curState === 'blocked' || curState === 'error' || curState === 'plain') return;
        const nativeEd = findNativeEditorInSendBox(sendBox);
        if (st.wysiwygActive) {
          exitWysiwygMode(sendBox, true);
          return;
        }
        if (!readCfg().richTextWysiwyg) return;
        const rawText = extractEditorText(nativeEd);
        const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
        if (safety.blocked) return;
        enterWysiwygMode(sendBox, rawText);
      });

      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (st.wysiwygActive) {
          exitWysiwygMode(sendBox, true, '', { manualOverride: 'plain' });
          return;
        }
        st.manualOverride = 'plain';
        st.armedByToolbar = false;
        const nativeEd = findNativeEditorInSendBox(sendBox);
        if (nativeEd && typeof nativeEd.focus === 'function') nativeEd.focus();
        syncBadgeForSendBox(sendBox);
      });

      restoreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nativeEd = findNativeEditorInSendBox(sendBox);
        const rawText = extractEditorText(nativeEd);
        const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
        if (safety.blocked) return;
        st.manualOverride = 'rich';
        if (nativeEd && typeof nativeEd.focus === 'function') nativeEd.focus();
        syncBadgeForSendBox(sendBox);
      });

      return st;
    }

    function evaluateSendMode(sendBox) {
      const st = getBoxState(sendBox);
      const nativeEd = findNativeEditorInSendBox(sendBox);

      if (st.wysiwygActive && st.wysiwygEl) {
        const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
        const safety = inspectSafetyBlock(null, sendBox, model.plainText, win, doc, sendCoordinator);
        if (safety.blocked) {
          return {
            willSendRich: false,
            isWysiwyg: true,
            engine: 'none',
            model,
            safety,
            state: 'blocked',
            label: safety.label,
            title:
              safety.reason === 'auto-at-bot'
                ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
                : '检测到 @提及、引用回复或附件，将自动回退原版发送'
          };
        }
        const hasFormat = model.engine !== 'none';
        const modeTag = model.engine === 'markdown' ? '预览 · MD' : '预览';
        return {
          willSendRich: hasFormat,
          isWysiwyg: true,
          engine: model.engine,
          model,
          safety,
          state: 'active',
          label: modeTag,
          title:
            model.engine === 'markdown'
              ? '当前为预览模式（将按 Markdown 气泡发出；点左侧切源码，点右侧 × 改按纯文本原样发出）'
              : '当前为预览模式（行内样式走精简气泡支持彩色文字；点左侧切源码，点右侧 × 改按纯文本原样发出）'
        };
      }

      const rawText = extractEditorText(nativeEd);
      const analysis = parser.analyzeRichText(rawText);
      const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);

      if (!rawText || !rawText.trim()) {
        st.armedByToolbar = false;
        if (st.manualOverride === 'plain') st.manualOverride = null;
        return {
          willSendRich: false,
          isWysiwyg: false,
          engine: 'none',
          analysis,
          safety,
          state: safety.reason === 'auto-at-bot' ? 'blocked' : 'idle',
          label: safety.reason === 'auto-at-bot' ? safety.label : '富文本',
          title:
            safety.reason === 'auto-at-bot'
              ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
              : readCfg().richTextWysiwyg
                ? '点击进入富文本预览模式（Ctrl/Cmd+Shift+M），或选中文字弹出格式条'
                : '预览模式已关闭（当前为源码模式，选中文字仍可使用格式条并自动渲染发送）'
        };
      }

      const autoWantsRich = st.armedByToolbar || analysis.hasStrongTrigger;
      const wantsRich = st.manualOverride === 'rich' || (st.manualOverride !== 'plain' && autoWantsRich);

      if (wantsRich && safety.blocked) {
        return {
          willSendRich: false,
          isWysiwyg: false,
          engine: 'none',
          analysis,
          safety,
          state: 'blocked',
          label: safety.label,
          title:
            safety.reason === 'auto-at-bot'
              ? '当前群已开启自动 @Bot（@Bot 优先），发送时将回退原版并附加 @Bot'
              : '检测到 @提及、引用回复或图片/附件，已自动走原版发送'
        };
      }

      if (wantsRich) {
        const engine = analysis.engine === 'markdown' ? 'markdown' : 'marks';
        return {
          willSendRich: true,
          isWysiwyg: false,
          engine,
          analysis,
          safety,
          state: 'active',
          label: engine === 'markdown' ? '源码 · MD' : '源码',
          title: '当前为源码模式（发送时自动渲染；点左侧切预览，点右侧 × 改按纯文本原样发出）'
        };
      }

      if (st.manualOverride === 'plain' && analysis.hasStrongTrigger) {
        if (safety.blocked) {
          return {
            willSendRich: false,
            isWysiwyg: false,
            engine: 'none',
            analysis,
            safety,
            state: 'blocked',
            label: safety.label,
            title: '检测到 @提及、引用回复或图片/附件，已自动走原版发送'
          };
        }
        return {
          willSendRich: false,
          isWysiwyg: false,
          engine: 'none',
          analysis,
          safety,
          state: 'plain',
          label: '纯文本',
          restoreLabel: analysis.engine === 'markdown' ? '恢复MD' : '恢复',
          title: '已取消渲染，将按原始纯文本发出（点右侧可恢复渲染；发完本条后自动复位）'
        };
      }

      return {
        willSendRich: false,
        isWysiwyg: false,
        engine: 'none',
        analysis,
        safety,
        state: 'idle',
        label: '富文本',
        title: '点击进入富文本预览模式（Ctrl/Cmd+Shift+M），或选中文字弹出格式条'
      };
    }

    function syncBadgeForSendBox(sendBox) {
      if (!enabled || !sendBox) return;
      if (!readCfg().richTextBadge) {
        const cur = getBoxState(sendBox);
        if (cur.badgeHost && cur.badgeHost.isConnected) cur.badgeHost.remove();
        cur.badgeHost = null;
        cur.badgePill = null;
        return;
      }
      const st = ensureBadgeForSendBox(sendBox);
      if (!st || !st.badgePill || !st.badgeText) return;

      const btnSend = sendBox.querySelector('.btn-send');
      if (btnSend && st.badgeHost) alignBadgeWithSendBtn(st.badgeHost, btnSend);

      if (st.flashError) {
        st.badgePill.setAttribute('data-state', 'error');
        st.badgeText.textContent = st.flashError;
        if (st.badgeMain) st.badgeMain.title = st.flashError;
        if (st.badgeClose) st.badgeClose.hidden = true;
        if (st.badgeRestore) st.badgeRestore.hidden = true;
        return;
      }

      const decision = evaluateSendMode(sendBox);
      st.badgePill.setAttribute('data-state', decision.state);
      st.badgeText.textContent = decision.label;
      if (st.badgeMain) st.badgeMain.title = decision.title;
      if (st.badgeClose) st.badgeClose.hidden = decision.state !== 'active';
      if (st.badgeRestore) {
        const showRestore = decision.state === 'plain';
        st.badgeRestore.hidden = !showRestore;
        if (showRestore) {
          st.badgeRestore.textContent = decision.restoreLabel || '恢复';
        }
      }
    }

    function flashBadgeError(sendBox, msg) {
      const st = getBoxState(sendBox);
      if (st.flashTimer) win.clearTimeout(st.flashTimer);
      st.flashError = msg || '发送失败';
      syncBadgeForSendBox(sendBox);
      st.flashTimer = win.setTimeout(() => {
        st.flashError = '';
        st.flashTimer = 0;
        syncBadgeForSendBox(sendBox);
      }, 2400);
    }

    function fallbackSendViaNative(sendBox, plainText) {
      const nativeEd = findNativeEditorInSendBox(sendBox);
      const btnSend = sendBox.querySelector('.btn-send');
      exitWysiwygMode(sendBox, false);
      if (!nativeEd || !plainText) return;
      writeTextToNativeEditor(nativeEd, plainText, doc);
      win.setTimeout(() => {
        if (btnSend) btnSend.click();
      }, 25);
    }

    async function performRichSend(sendBox, forceRich) {
      const st = getBoxState(sendBox);
      if (st.sending) return false;
      const nativeEd = findNativeEditorInSendBox(sendBox);

      if (st.wysiwygActive && st.wysiwygEl) {
        const model = parser.wysiwygDomToRichModel(st.wysiwygEl);
        if (!model.plainText && !model.markdownText) return false;

        const safety = inspectSafetyBlock(null, sendBox, model.plainText, win, doc, sendCoordinator);
        if (safety.blocked) {
          fallbackSendViaNative(sendBox, model.plainText);
          return true;
        }

        // 若所见即所得里完全没有任何格式且非强制富文本，直接走原版纯文本发（保留普通摘要）
        if (!forceRich && model.engine === 'none') {
          fallbackSendViaNative(sendBox, model.plainText);
          return true;
        }

        const built = parser.buildRtcPayloadFromWysiwygDom(st.wysiwygEl);
        if (!built || !built.payload) return false;

        st.sending = true;
        hideBubble();
        try {
          const res = await bridge.sendRtc(built.payload, st.wysiwygChatId || '');
          if (res && res.ok) {
            // 发送成功后干净清空并回到原版待机态（按需切入，下次普通聊天零打扰）
            exitWysiwygMode(sendBox, false);
            if (nativeEd) nativeEd.focus();
            return true;
          }
          flashBadgeError(sendBox, (res && res.error) || '富文本发送失败');
          return false;
        } finally {
          st.sending = false;
        }
      }

      if (!nativeEd) return false;
      const rawText = extractEditorText(nativeEd);
      if (!rawText || !rawText.trim()) return false;

      const safety = inspectSafetyBlock(nativeEd, sendBox, rawText, win, doc, sendCoordinator);
      if (safety.blocked) {
        syncBadgeForSendBox(sendBox);
        return false;
      }

      const decision = evaluateSendMode(sendBox);
      if (!forceRich && !decision.willSendRich) return false;

      const built = parser.buildRtcPayload(rawText, decision.engine === 'markdown' ? 'markdown' : undefined);
      if (!built || !built.payload) return false;

      st.sending = true;
      hideBubble();
      try {
        const res = await bridge.sendRtc(built.payload, '');
        if (res && res.ok) {
          clearNativeEditor(nativeEd, doc);
          st.armedByToolbar = false;
          st.manualOverride = null;
          syncBadgeForSendBox(sendBox);
          return true;
        }
        flashBadgeError(sendBox, (res && res.error) || '富文本发送失败');
        return false;
      } finally {
        st.sending = false;
      }
    }

    // ---- 全局事件监听 ----

    function scheduleSelectionCheck() {
      if (!enabled) return;
      if (selectionTimer) win.clearTimeout(selectionTimer);
      selectionTimer = win.setTimeout(() => {
        selectionTimer = 0;
        if (!enabled) return;
        if (
          bubbleEl &&
          !bubbleEl.hidden &&
          ((linkBoxEl && !linkBoxEl.hidden) ||
            (stylePopEl && !stylePopEl.hidden) ||
            (headingPopEl && !headingPopEl.hidden))
        ) {
          if (doc.activeElement === bubbleHost) return;
        }
        if (bubbleEl && !bubbleEl.hidden && linkBoxEl && !linkBoxEl.hidden) {
          return;
        }
        const active = doc.activeElement;
        const found = findAnyQxEditor(active);
        if (!found) {
          hideBubble();
          return;
        }
        ensureBadgeForSendBox(found.sendBox);
        const cap = captureCurrentSelection(found.editor, found.sendBox, found.isWysiwyg);
        if (!cap) {
          hideBubble();
          return;
        }
        ensureBubbleMounted();
        positionBubble(cap.rect);
      }, 40);
    }

    function onSelectionChange() {
      scheduleSelectionCheck();
    }

    function onMouseUp(e) {
      if (!enabled) return;
      if (bubbleHost && e.target === bubbleHost) return;
      scheduleSelectionCheck();
    }

    function onFocusIn(e) {
      if (!enabled) return;
      exitAllWysiwygIfChatChanged();
      const found = findAnyQxEditor(e.target);
      if (found) {
        bridge.refreshHotkeyAsync();
        syncBadgeForSendBox(found.sendBox);
      }
    }

    function onBeforeInput(e) {
      if (!enabled) return;
      const found = findAnyQxEditor(e.target);
      if (!found || !found.isWysiwyg) return;
      const st = getBoxState(found.sendBox);
      if (st.isApplyingHistory) return;

      const inputType = String(e.inputType || '');
      if (inputType === 'historyUndo') {
        e.preventDefault();
        performWysiwygUndo(found.sendBox);
        return;
      }
      if (inputType === 'historyRedo') {
        e.preventDefault();
        performWysiwygRedo(found.sendBox);
        return;
      }
      if (inputType.indexOf('format') === 0 || inputType === 'insertCompositionText') {
        return;
      }

      const now = Date.now();
      const group =
        inputType.indexOf('delete') === 0
          ? 'delete'
          : inputType === 'insertParagraph' || inputType === 'insertLineBreak'
            ? 'break'
            : 'insert';
      if (group === 'break' || group !== st.lastTypingType || now - st.lastTypingSnapAt > 450) {
        pushUndoSnapshot(found.sendBox);
        st.lastTypingSnapAt = now;
        st.lastTypingType = group;
      }
    }

    function isHeadingEmpty(hEl) {
      if (!hEl) return false;
      const txt = (hEl.textContent || '').replace(/\u200B/g, '').trim();
      if (txt) return false;
      if (hEl.querySelector && hEl.querySelector('img, svg, hr, video, audio, iframe')) return false;
      return true;
    }

    function isWysiwygCompletelyEmpty(wysiwygEl) {
      if (!wysiwygEl) return false;
      const txt = (wysiwygEl.textContent || '').replace(/\u200B/g, '').trim();
      if (txt) return false;
      if (wysiwygEl.querySelector && wysiwygEl.querySelector('img, svg, hr, video, audio, iframe, pre, table')) return false;
      return true;
    }

    function normalizeEmptyHeadings(wysiwygEl, sendBox) {
      if (!wysiwygEl || typeof wysiwygEl.querySelectorAll !== 'function') return false;
      const headings = wysiwygEl.querySelectorAll('h1, h2, h3');
      if (!headings || headings.length === 0) return false;
      const sel = doc.getSelection && doc.getSelection();
      let changed = false;
      for (let i = 0; i < headings.length; i += 1) {
        const h = headings[i];
        if (!isHeadingEmpty(h) || !h.parentNode) continue;
        const hadCaret = Boolean(
          sel &&
            sel.rangeCount > 0 &&
            (sel.getRangeAt(0).startContainer === h || (h.contains && h.contains(sel.getRangeAt(0).startContainer)))
        );
        const p = doc.createElement('p');
        p.appendChild(doc.createElement('br'));
        h.parentNode.replaceChild(p, h);
        if (hadCaret) {
          setCaretInsideStart(p);
        }
        changed = true;
      }
      if (changed) {
        syncWysiwygEmptyFlag(wysiwygEl);
        if (sendBox) syncBadgeForSendBox(sendBox);
      }
      return changed;
    }

    function unwrapNestedBlocksInWysiwyg(wysiwygEl) {
      if (!wysiwygEl || typeof wysiwygEl.querySelectorAll !== 'function') return;
      const invalid = wysiwygEl.querySelectorAll(
        'h1 > pre, h1 > ul, h1 > ol, h1 > blockquote, h1 > p, h1 > div, ' +
          'h2 > pre, h2 > ul, h2 > ol, h2 > blockquote, h2 > p, h2 > div, ' +
          'h3 > pre, h3 > ul, h3 > ol, h3 > blockquote, h3 > p, h3 > div, ' +
          'p > pre, p > ul, p > ol, p > blockquote, p > h1, p > h2, p > h3'
      );
      for (let i = invalid.length - 1; i >= 0; i -= 1) {
        const child = invalid[i];
        const parent = child.parentElement;
        if (!parent || parent === wysiwygEl || !parent.parentNode) continue;
        const grand = parent.parentNode;
        grand.insertBefore(child, parent.nextSibling);
        const parentTxt = (parent.textContent || '').replace(/\u200B/g, '').trim();
        const hasNonBrChild =
          parent.children &&
          Array.from(parent.children).some((el) => el && String(el.tagName || '').toLowerCase() !== 'br');
        if (!parentTxt && !hasNonBrChild) {
          grand.removeChild(parent);
        }
      }
    }

    function onInput(e) {
      if (!enabled) return;
      const found = findAnyQxEditor(e.target);
      if (!found) return;
      if (found.isWysiwyg) {
        let appliedShortcut = false;
        if (!e.isComposing) {
          appliedShortcut = tryApplyTyporaShortcuts(found.editor, found.sendBox);
          if (!appliedShortcut) {
            const inputType = String(e.inputType || '');
            if (!inputType || inputType.indexOf('delete') === 0 || inputType === 'insertFromCut') {
              normalizeEmptyHeadings(found.editor, found.sendBox);
            }
          }
        }
        syncWysiwygEmptyFlag(found.editor);
      }
      syncBadgeForSendBox(found.sendBox);
    }

    function onPaste(e) {
      if (!enabled) return;
      if (isInternalPasteDispatch) return;
      const found = findAnyQxEditor(e.target);
      if (!found) return;

      const cd = e.clipboardData;
      const hasImageItem =
        cd &&
        cd.items &&
        Array.from(cd.items).some((it) => it && it.type && it.type.indexOf('image/') === 0);

      // 1) 在所见即所得框内粘贴
      if (found.isWysiwyg) {
        if (hasImageItem) {
          // 粘贴图片时无缝退回原生框，并将图片剪贴板接力给企信原生上传逻辑
          const imgFiles = Array.from(cd.items)
            .filter((it) => it && it.type && it.type.indexOf('image/') === 0)
            .map((it) => it.getAsFile())
            .filter(Boolean);
          e.preventDefault();
          e.stopImmediatePropagation();
          exitWysiwygMode(found.sendBox, true);
          const nativeEd = findNativeEditorInSendBox(found.sendBox);
          if (nativeEd && imgFiles.length > 0 && typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
            win.setTimeout(() => {
              try {
                const dt = new DataTransfer();
                imgFiles.forEach((f) => dt.items.add(f));
                nativeEd.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
              } catch (err) {}
            }, 30);
          }
          return;
        }

        if (!readCfg().richTextPasteConvert) {
          const plain = cd ? cd.getData('text/plain') || '' : '';
          if (plain) {
            e.preventDefault();
            e.stopImmediatePropagation();
            pushUndoSnapshot(found.sendBox);
            const lines = plain.replace(/\r\n?/g, '\n').split('\n');
            for (let i = 0; i < lines.length; i += 1) {
              if (lines[i]) doc.execCommand('insertText', false, lines[i]);
              if (i < lines.length - 1) {
                if (!doc.execCommand('insertLineBreak', false)) {
                  doc.execCommand('insertText', false, '\n');
                }
              }
            }
          }
          syncWysiwygEmptyFlag(found.editor);
          syncBadgeForSendBox(found.sendBox);
          return;
        }

        const plain = cd ? cd.getData('text/plain') || '' : '';
        const html = cd ? cd.getData('text/html') || '' : '';
        if (!plain && !html) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        pushUndoSnapshot(found.sendBox);

        const sel = doc.getSelection && doc.getSelection();
        const inCodeBlock =
          sel && sel.rangeCount > 0 && Boolean(closestTagInside(sel.getRangeAt(0).startContainer, found.editor, new Set(['PRE'])));

        if (inCodeBlock) {
          if (plain) doc.execCommand('insertText', false, plain.replace(/\r\n?/g, '\n'));
        } else {
          const ana = parser.analyzeRichText(plain);
          let richMarkdownToInsert = '';
          let fallbackPlain = plain;
          if (ana.hasRich) {
            richMarkdownToInsert = plain;
          } else if (html && typeof parser.clipboardHtmlToMarkdown === 'function') {
            const htmlRes = parser.clipboardHtmlToMarkdown(html, win && win.DOMParser);
            if (htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
              richMarkdownToInsert = htmlRes.markdown;
            } else if (!fallbackPlain && htmlRes && htmlRes.plainText) {
              fallbackPlain = htmlRes.plainText;
            }
          }

          if (richMarkdownToInsert) {
            const htmlToInsert = parser.markdownToWysiwygHtml(richMarkdownToInsert);
            if (isWysiwygCompletelyEmpty(found.editor)) {
              found.editor.innerHTML = htmlToInsert;
              placeCaretAtEnd(found.editor);
            } else {
              if (sel && sel.rangeCount > 0) {
                const curHeading = closestTagInside(sel.getRangeAt(0).startContainer, found.editor, new Set(['H1', 'H2', 'H3']));
                if (curHeading && isHeadingEmpty(curHeading) && curHeading.parentNode) {
                  const p = doc.createElement('p');
                  p.appendChild(doc.createElement('br'));
                  curHeading.parentNode.replaceChild(p, curHeading);
                  setCaretInsideStart(p);
                }
              }
              doc.execCommand('insertHTML', false, htmlToInsert);
              unwrapNestedBlocksInWysiwyg(found.editor);
            }
          } else if (fallbackPlain) {
            const lines = fallbackPlain.replace(/\r\n?/g, '\n').split('\n');
            for (let i = 0; i < lines.length; i += 1) {
              if (lines[i]) doc.execCommand('insertText', false, lines[i]);
              if (i < lines.length - 1) {
                if (!doc.execCommand('insertLineBreak', false)) doc.execCommand('insertText', false, '\n');
              }
            }
          }
        }
        syncWysiwygEmptyFlag(found.editor);
        syncBadgeForSendBox(found.sendBox);
        return;
      }

      // 2) 在原生框内粘贴：优先识别纯 Markdown，其次识别结构化富文本 HTML（同步绕过企信原生 <ol> 截断列表外文字的缺陷）
      if (!readCfg().richTextPasteConvert) {
        win.setTimeout(() => {
          syncBadgeForSendBox(found.sendBox);
        }, 30);
        return;
      }
      const pasteState = getBoxState(found.sendBox);
      if (!hasImageItem && cd) {
        const plain = cd.getData('text/plain') || '';
        const html = cd.getData('text/html') || '';
        const ana = parser.analyzeRichText(plain);
        const htmlRes =
          !ana.hasStrongTrigger && html && typeof parser.clipboardHtmlToMarkdown === 'function'
            ? parser.clipboardHtmlToMarkdown(html, win && win.DOMParser)
            : null;

        if (!readCfg().richTextWysiwyg) {
          if (pasteState.manualOverride !== 'plain' && htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
            const htmlAna = parser.analyzeRichText(htmlRes.markdown);
            if (htmlAna.hasStrongTrigger || htmlRes.hasOrderedList) {
              e.preventDefault();
              e.stopImmediatePropagation();
              insertPlainTextToNativeEditor(found.editor, htmlRes.markdown, doc);
            }
          }
          win.setTimeout(() => {
            syncBadgeForSendBox(found.sendBox);
          }, 30);
          return;
        }

        if (pasteState.manualOverride !== 'plain') {
          let richSource = '';
          if (ana.hasStrongTrigger) {
            richSource = plain;
          } else if (htmlRes && htmlRes.hasStructured && htmlRes.markdown) {
            const htmlAna = parser.analyzeRichText(htmlRes.markdown);
            if (htmlAna.hasStrongTrigger || htmlRes.hasOrderedList) {
              richSource = htmlRes.markdown;
            }
          }

          if (richSource) {
            const curText = extractEditorText(found.editor);
            const merged = curText ? curText + '\n' + richSource : richSource;
            const safety = inspectSafetyBlock(found.editor, found.sendBox, merged, win, doc, sendCoordinator);
            if (!safety.blocked) {
              e.preventDefault();
              e.stopImmediatePropagation();
              enterWysiwygMode(found.sendBox, merged, { undoBaseMarkdown: curText });
              return;
            }
            // 安全守卫阻断（如含 @提及 / 引用 / 附件）时，若剪贴板含 <ol>，同样拦截防止企信原生丢弃列表外内容
            if (htmlRes && htmlRes.hasOrderedList && !htmlRes.hasImage) {
              e.preventDefault();
              e.stopImmediatePropagation();
              insertPlainTextToNativeEditor(found.editor, htmlRes.plainText || htmlRes.markdown || plain, doc);
              win.setTimeout(() => {
                syncBadgeForSendBox(found.sendBox);
              }, 30);
              return;
            }
          }
        } else if (htmlRes && htmlRes.hasOrderedList && !htmlRes.hasImage) {
          // 用户主动点 × 处于纯文本态时，遇到含 <ol> 的富文本粘贴也要拦截企信原生截断，保留全部段落与编号纯文本
          e.preventDefault();
          e.stopImmediatePropagation();
          insertPlainTextToNativeEditor(found.editor, htmlRes.plainText || plain, doc);
          win.setTimeout(() => {
            syncBadgeForSendBox(found.sendBox);
          }, 30);
          return;
        }
      }

      win.setTimeout(() => {
        syncBadgeForSendBox(found.sendBox);
      }, 30);
    }

    function handleWysiwygSpecialKeys(e, wysiwygEl, sendBox) {
      const sel = doc.getSelection && doc.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      const anchor = range ? range.startContainer : null;
      const preEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['PRE'])) : null;
      const codeEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['CODE'])) : null;
      const quoteEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['BLOCKQUOTE'])) : null;
      const liEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['LI'])) : null;
      const hEl = anchor ? closestTagInside(anchor, wysiwygEl, new Set(['H1', 'H2', 'H3'])) : null;

      // 在普通正文敲 @（非代码块/行内代码内，且处于行首或空白后）自动无损退回原生框唤起企信 @ 选人
      if (e.key === '@' && !preEl && !codeEl) {
        const prevChar =
          anchor && anchor.nodeType === 3 && range && range.startOffset > 0
            ? (anchor.nodeValue || '')[range.startOffset - 1]
            : '';
        if (!prevChar || /[\s，。！？；：]/.test(prevChar)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          exitWysiwygMode(sendBox, true, '@');
          return true;
        }
      }

      // 代码块内：Tab 缩进两空格；Enter 插入换行（末尾空行再按 Enter 跳出代码块）
      if (preEl && e.key === 'Tab') {
        e.preventDefault();
        doc.execCommand('insertText', false, '  ');
        return true;
      }

      if (e.key === 'Enter' || e.keyCode === 13) {
        const mod = e.metaKey || e.ctrlKey;

        // 0) Typora 经典快捷：普通段落行首输入 ``` 或 ```lang 后直接按回车，立即展开为圆角代码块（不误发）
        if (!preEl && !mod && !e.altKey && anchor && anchor.nodeType === 3 && range && range.collapsed) {
          const lineBefore = (anchor.nodeValue || '').slice(0, range.startOffset).trim();
          const fenceEnter = lineBefore.match(/^```([A-Za-z0-9_+#.-]*)$/);
          if (fenceEnter) {
            const blk = closestBlockIn(anchor, wysiwygEl);
            e.preventDefault();
            e.stopImmediatePropagation();
            pushUndoSnapshot(sendBox);
            const pre = doc.createElement('pre');
            pre.setAttribute('data-fdt-block', 'code');
            if (fenceEnter[1]) pre.setAttribute('data-lang', fenceEnter[1]);
            const code = doc.createElement('code');
            code.appendChild(doc.createElement('br'));
            pre.appendChild(code);
            const trailingP = doc.createElement('p');
            trailingP.appendChild(doc.createElement('br'));
            replaceCurrentBlock(wysiwygEl, blk, anchor, pre, trailingP);
            setCaretInsideStart(code);
            syncWysiwygEmptyFlag(wysiwygEl);
            syncBadgeForSendBox(sendBox);
            return true;
          }
        }

        // 1) 代码块内按纯 Enter 换行；若在代码块末尾空行再按 Enter 则跳出到下方新段落
        if (preEl && !mod) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const codeTarget = preEl.querySelector('code') || preEl;
          const rawCode = (codeTarget.textContent || '').replace(/\u200B/g, '');
          if (range && range.collapsed && /\n$/.test(rawCode) && isRangeAtEndOfBlock(range, preEl, doc)) {
            codeTarget.textContent = rawCode.replace(/\n$/, '');
            let nextP = preEl.nextElementSibling;
            if (!nextP || nextP.tagName !== 'P') {
              nextP = doc.createElement('p');
              nextP.appendChild(doc.createElement('br'));
              preEl.parentNode.insertBefore(nextP, preEl.nextSibling);
            }
            setCaretInsideStart(nextP);
          } else {
            doc.execCommand('insertText', false, '\n');
          }
          syncWysiwygEmptyFlag(wysiwygEl);
          return true;
        }

        // 2) 列表内按纯 Enter（且 Shift/Ctrl/Meta 未按下）：空列表项退出列表，非空项续接下一项
        if (liEl && !mod && !e.shiftKey && !e.altKey) {
          const liTxt = (liEl.textContent || '').replace(/\u200B/g, '').trim();
          if (!liTxt) {
            e.preventDefault();
            e.stopImmediatePropagation();
            pushUndoSnapshot(sendBox);
            const listParent = liEl.parentElement;
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            liEl.remove();
            if (listParent) {
              if (listParent.children.length === 0) {
                listParent.parentNode.replaceChild(p, listParent);
              } else {
                listParent.parentNode.insertBefore(p, listParent.nextSibling);
              }
              setCaretInsideStart(p);
            }
            return true;
          }
          // 列表项有字且按纯 Enter：交由浏览器原生续接下一列表项，不提前误发
          return true;
        }

        // 3) 标题内按纯 Enter（无 mod/alt/shift）：空标题还原为 <p>；非空标题拆分/新建下方 <p> 并移入光标，避免触发发送
        if (hEl && !mod && !e.altKey && !e.shiftKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
          pushUndoSnapshot(sendBox);
          if (isHeadingEmpty(hEl)) {
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            if (hEl.parentNode) hEl.parentNode.replaceChild(p, hEl);
            setCaretInsideStart(p);
          } else {
            const p = doc.createElement('p');
            if (range && hEl.contains(range.endContainer)) {
              if (!range.collapsed && typeof range.deleteContents === 'function') {
                range.deleteContents();
              }
              const afterRange = doc.createRange();
              afterRange.setStart(range.endContainer, range.endOffset);
              afterRange.setEnd(hEl, hEl.childNodes.length);
              const frag = afterRange.extractContents();
              const fragText = (frag.textContent || '').replace(/\u200B/g, '');
              if (fragText.length > 0) {
                p.appendChild(frag);
              } else {
                p.appendChild(doc.createElement('br'));
              }
            } else {
              p.appendChild(doc.createElement('br'));
            }
            if (!(hEl.textContent || '').replace(/\u200B/g, '').trim()) {
              hEl.innerHTML = '<br>';
            }
            if (hEl.parentNode) {
              hEl.parentNode.insertBefore(p, hEl.nextSibling);
            }
            setCaretInsideStart(p);
          }
          syncWysiwygEmptyFlag(wysiwygEl);
          syncBadgeForSendBox(sendBox);
          return true;
        }

        // 4) 引用块内按纯 Enter（无 mod/alt/shift）：空引用或末尾空行退出回 <p>，否则块内换行，避免触发发送
        if (quoteEl && !mod && !e.altKey && !e.shiftKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
          pushUndoSnapshot(sendBox);
          const qTxt = (quoteEl.textContent || '').replace(/\u200B/g, '').trim();
          if (!qTxt) {
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            if (quoteEl.parentNode) quoteEl.parentNode.replaceChild(p, quoteEl);
            setCaretInsideStart(p);
            syncWysiwygEmptyFlag(wysiwygEl);
            syncBadgeForSendBox(sendBox);
            return true;
          }

          let exitQuote = false;
          let emptyInnerBlock = null;
          if (range && range.collapsed) {
            let cur = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
            while (cur && cur !== quoteEl) {
              if (cur.parentElement === quoteEl && (cur.tagName === 'P' || cur.tagName === 'DIV')) {
                if (!(cur.textContent || '').replace(/\u200B/g, '').trim()) {
                  emptyInnerBlock = cur;
                  exitQuote = true;
                }
                break;
              }
              cur = cur.parentElement;
            }
            if (!exitQuote && quoteEl.contains(range.endContainer) && quoteEl.contains(range.startContainer)) {
              const afterRange = doc.createRange();
              afterRange.setStart(range.endContainer, range.endOffset);
              afterRange.setEnd(quoteEl, quoteEl.childNodes.length);
              const afterText = extractNodeText(afterRange.cloneContents()).replace(/\n/g, '').trim();
              if (!afterText) {
                const beforeRange = doc.createRange();
                beforeRange.setStart(quoteEl, 0);
                beforeRange.setEnd(range.startContainer, range.startOffset);
                const beforeRaw = extractNodeText(beforeRange.cloneContents());
                if (/\n$/.test(beforeRaw)) {
                  exitQuote = true;
                }
              }
            }
          }

          if (exitQuote) {
            if (emptyInnerBlock && emptyInnerBlock.parentNode === quoteEl) {
              emptyInnerBlock.remove();
            } else {
              while (quoteEl.lastChild) {
                const last = quoteEl.lastChild;
                if (last.nodeType === 1 && last.tagName === 'BR') {
                  last.remove();
                  continue;
                }
                if (last.nodeType === 3) {
                  const stripped = (last.nodeValue || '').replace(/\u200B/g, '');
                  if (!stripped || /^\n+$/.test(stripped)) {
                    last.remove();
                    continue;
                  }
                  if (/\n+$/.test(last.nodeValue || '')) {
                    last.nodeValue = last.nodeValue.replace(/\n+$/, '');
                  }
                }
                break;
              }
            }
            if (!(quoteEl.textContent || '').replace(/\u200B/g, '').trim()) {
              quoteEl.innerHTML = '<br>';
            }
            const p = doc.createElement('p');
            p.appendChild(doc.createElement('br'));
            if (quoteEl.parentNode) quoteEl.parentNode.insertBefore(p, quoteEl.nextSibling);
            setCaretInsideStart(p);
          } else if (range && quoteEl.contains(range.startContainer)) {
            if (!range.collapsed && typeof range.deleteContents === 'function') {
              range.deleteContents();
            }
            const br = doc.createElement('br');
            range.insertNode(br);
            let hasVisibleAfter = false;
            try {
              const afterBr = doc.createRange();
              afterBr.setStartAfter(br);
              afterBr.setEnd(quoteEl, quoteEl.childNodes.length);
              const afterText = extractNodeText(afterBr.cloneContents()).replace(/\u200B/g, '');
              hasVisibleAfter = afterText.length > 0;
            } catch (err) {}
            const nextR = doc.createRange();
            if (!hasVisibleAfter) {
              const zwsp = doc.createTextNode('\u200B');
              if (br.parentNode) {
                br.parentNode.insertBefore(zwsp, br.nextSibling);
                nextR.setStart(zwsp, 1);
                nextR.collapse(true);
              } else {
                nextR.setStartAfter(br);
                nextR.collapse(true);
              }
            } else {
              nextR.setStartAfter(br);
              nextR.collapse(true);
            }
            if (sel) {
              sel.removeAllRanges();
              sel.addRange(nextR);
            }
          }
          syncWysiwygEmptyFlag(wysiwygEl);
          syncBadgeForSendBox(sendBox);
          return true;
        }
      }

      // 空标题按 Backspace / Delete 还原为普通段落
      if ((e.key === 'Backspace' || e.key === 'Delete') && hEl && isHeadingEmpty(hEl)) {
        e.preventDefault();
        pushUndoSnapshot(sendBox);
        const p = doc.createElement('p');
        p.appendChild(doc.createElement('br'));
        if (hEl.parentNode) hEl.parentNode.replaceChild(p, hEl);
        setCaretInsideStart(p);
        syncWysiwygEmptyFlag(wysiwygEl);
        syncBadgeForSendBox(sendBox);
        return true;
      }

      // 空引用块 / 空代码块行首按 Backspace 还原为普通段落
      if (e.key === 'Backspace' && (quoteEl || preEl) && range && range.collapsed) {
        const box = preEl || quoteEl;
        const txt = (box.textContent || '').replace(/\u200B/g, '').trim();
        if (!txt) {
          e.preventDefault();
          pushUndoSnapshot(sendBox);
          const p = doc.createElement('p');
          p.appendChild(doc.createElement('br'));
          box.parentNode.replaceChild(p, box);
          setCaretInsideStart(p);
          syncWysiwygEmptyFlag(wysiwygEl);
          syncBadgeForSendBox(sendBox);
          return true;
        }
      }

      return false;
    }

    function onKeyDown(e) {
      if (!enabled) return;
      if (e.isComposing || e.keyCode === 229) return;
      const mod = e.metaKey || e.ctrlKey;
      const keyLower = String(e.key || '').toLowerCase();

      // 优先接管预览态下的 Undo / Redo（含焦点停留在选区浮条但未在编辑链接框时）
      if (mod && !e.altKey && (keyLower === 'z' || (!e.metaKey && !e.shiftKey && keyLower === 'y'))) {
        const directFound = findAnyQxEditor(e.target);
        const targetSendBox =
          directFound && directFound.isWysiwyg
            ? directFound.sendBox
            : bubbleHost &&
                (e.target === bubbleHost || doc.activeElement === bubbleHost) &&
                (!linkBoxEl || linkBoxEl.hidden) &&
                savedSendBox &&
                getBoxState(savedSendBox).wysiwygActive
              ? savedSendBox
              : null;
        if (targetSendBox) {
          const isRedo = keyLower === 'y' || e.shiftKey;
          const handled = isRedo ? performWysiwygRedo(targetSendBox) : performWysiwygUndo(targetSendBox);
          if (handled) {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
        }
      }

      const found = findAnyQxEditor(e.target);
      if (!found) return;

      const { editor, sendBox, isWysiwyg } = found;

      // Ctrl/Cmd + Shift + M：一键切换预览模式 / 源码模式
      if (mod && e.shiftKey && !e.altKey && keyLower === 'm') {
        if (!readCfg().richTextWysiwyg && !isWysiwyg) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isWysiwyg) {
          exitWysiwygMode(sendBox, true);
        } else {
          const rawText = extractEditorText(editor);
          const safety = inspectSafetyBlock(editor, sendBox, rawText, win, doc, sendCoordinator);
          if (!safety.blocked) enterWysiwygMode(sendBox, rawText);
        }
        return;
      }

      // Ctrl/Cmd + Alt + 1 / 2 / 3 / 0：设置一级/二级/三级大标题或还原正文（折叠光标同样生效）
      if (mod && e.altKey && !e.shiftKey && (keyLower === '1' || keyLower === '2' || keyLower === '3' || keyLower === '0')) {
        const headingAct = keyLower === '0' ? 'p' : 'h' + keyLower;
        const cap = captureCurrentSelection(editor, sendBox, isWysiwyg);
        if (cap) {
          e.preventDefault();
          e.stopPropagation();
          applyToolbarAction(headingAct);
          return;
        }
        if (isWysiwyg) {
          const sel = doc.getSelection && doc.getSelection();
          if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).startContainer)) {
            e.preventDefault();
            e.stopPropagation();
            savedEditor = editor;
            savedSendBox = sendBox;
            savedIsWysiwyg = true;
            savedRange = sel.getRangeAt(0).cloneRange();
            savedSelectedText = '';
            applyWysiwygFormat(headingAct);
            return;
          }
        }
      }

      // 选区快捷键（仅选区非空时生效）
      if (mod && !e.altKey) {
        let shortcutAct = '';
        if (!e.shiftKey && keyLower === 'b') shortcutAct = 'bold';
        else if (!e.shiftKey && keyLower === 'i') shortcutAct = 'italic';
        else if (!e.shiftKey && keyLower === 'e') shortcutAct = 'code';
        else if (e.shiftKey && keyLower === 'x') shortcutAct = 'strike';

        if (shortcutAct) {
          const cap = captureCurrentSelection(editor, sendBox, isWysiwyg);
          if (cap) {
            e.preventDefault();
            e.stopPropagation();
            applyToolbarAction(shortcutAct);
            return;
          }
        }
      }

      if (e.key === 'Escape') {
        hideBubble();
        return;
      }

      // 所见即所得框内的专属按键处理（代码块换行、列表续项、@无缝退回）
      if (isWysiwyg && handleWysiwygSpecialKeys(e, editor, sendBox)) {
        return;
      }

      // 发送快捷键拦截（统一交由 sendCoordinator 仲裁富文本与自动 @Bot，零竞态）
      if (e.key === 'Enter' || e.keyCode === 13) {
        if (!isWysiwyg && isAtMenuVisible(doc, win)) return;

        // Ctrl/Cmd + Shift + Enter 强制富文本发送
        const isForceRich = Boolean(mod && e.shiftKey && !e.altKey);
        if (!isForceRich) {
          const hotkey = bridge.getHotkey();
          const isSendTrigger =
            hotkey === 1
              ? Boolean(e.ctrlKey && !e.shiftKey && !e.altKey)
              : Boolean(!e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey);
          if (!isSendTrigger) return;
        }

        const decision = evaluateSendMode(sendBox);
        if (sendCoordinator && typeof sendCoordinator.coordinateSend === 'function') {
          const currentText = isWysiwyg
            ? (decision.model ? decision.model.markdownText || decision.model.plainText || '' : extractEditorText(editor))
            : extractEditorText(editor);
          const nativeEd = findNativeEditorInSendBox(sendBox);
          const btnSend = sendBox.querySelector('.btn-send');
          const coord = sendCoordinator.coordinateSend({
            trigger: 'enter',
            isWysiwyg,
            willSendRich: Boolean(decision.willSendRich),
            forceRich: isForceRich,
            text: currentText,
            nativeEd,
            btnSend,
            exitWysiwyg: (suffix) => exitWysiwygMode(sendBox, true, suffix)
          });
          if (coord.mode === 'rich') {
            e.preventDefault();
            e.stopImmediatePropagation();
            performRichSend(sendBox, isForceRich);
            return;
          }
          if (coord.preventDefault) {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          if (decision.state === 'plain') {
            win.setTimeout(() => syncBadgeForSendBox(sendBox), 80);
          }
          return;
        }

        if (isForceRich || isWysiwyg || decision.willSendRich) {
          e.preventDefault();
          e.stopImmediatePropagation();
          performRichSend(sendBox, isForceRich);
          return;
        }
        if (decision.state === 'plain') {
          win.setTimeout(() => syncBadgeForSendBox(sendBox), 80);
        }
      }
    }

    function onClickCapture(e) {
      if (!enabled) return;
      if (sendCoordinator && typeof sendCoordinator.isBypassingSend === 'function' && sendCoordinator.isBypassingSend()) {
        return;
      }
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;

      // 切换左侧会话列表时，异步检查是否已切群并防串草稿
      if (target.closest('.f-qx-session-list-wrapper, .session-list, [data-chatid]')) {
        win.setTimeout(exitAllWysiwygIfChatChanged, 80);
      }

      // 点空白处收起浮条
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideBubble = Boolean(
        bubbleHost && (target === bubbleHost || bubbleHost.contains(target) || path.includes(bubbleHost))
      );
      if (bubbleHost && !insideBubble) {
        const insideEditor = Boolean(findAnyQxEditor(target));
        if (!insideEditor) hideBubble();
      }

      // 点击企信输入栏工具按钮（表情 / 图片 / 文件 / @）时，若处于预览模式则自动无损交还原版框
      const toolbarBtn = target.closest('.f-qx-send-wrapper .toolbar [class*="item-"], .f-qx-send-wrapper .toolbar li, .f-qx-send-wrapper .toolbar button');
      if (toolbarBtn) {
        const sb = findSendBox(toolbarBtn);
        if (sb && getBoxState(sb).wysiwygActive) {
          exitWysiwygMode(sb, true);
        }
        return;
      }

      // 点击企信原生「发送」按钮时按统一协调器接管（排除右侧切快捷键下拉箭头）
      if (target.closest('.switch-send-hotkey, .send-hotkey-wrapper')) return;
      const btnSend = target.closest('.btn-send');
      if (!btnSend) return;
      const sendBox = findSendBox(btnSend);
      if (!sendBox) return;
      const st = getBoxState(sendBox);
      const decision = evaluateSendMode(sendBox);

      if (sendCoordinator && typeof sendCoordinator.coordinateSend === 'function') {
        const nativeEd = findNativeEditorInSendBox(sendBox);
        const currentText = st.wysiwygActive && decision.model
          ? decision.model.markdownText || decision.model.plainText || ''
          : extractEditorText(nativeEd);
        const coord = sendCoordinator.coordinateSend({
          trigger: 'click',
          isWysiwyg: Boolean(st.wysiwygActive),
          willSendRich: Boolean(decision.willSendRich),
          forceRich: false,
          text: currentText,
          nativeEd,
          btnSend,
          exitWysiwyg: (suffix) => exitWysiwygMode(sendBox, true, suffix)
        });
        if (coord.mode === 'rich') {
          e.preventDefault();
          e.stopImmediatePropagation();
          performRichSend(sendBox, false);
          return;
        }
        if (coord.preventDefault) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }

      if (st.wysiwygActive) {
        e.preventDefault();
        e.stopImmediatePropagation();
        performRichSend(sendBox, false);
        return;
      }

      if (!decision.willSendRich) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      performRichSend(sendBox, false);
    }

    function onScrollOrResize() {
      if (!enabled) return;
      if (bubbleEl && !bubbleEl.hidden && (!linkBoxEl || linkBoxEl.hidden)) {
        hideBubble();
      }
    }

    function mountExistingSendBoxes() {
      if (!enabled) return;
      exitAllWysiwygIfChatChanged();
      const sendBtns = doc.querySelectorAll('.btn-send');
      for (let i = 0; i < sendBtns.length; i += 1) {
        const sendBox = findSendBox(sendBtns[i]);
        if (sendBox) {
          syncBadgeForSendBox(sendBox);
        }
      }
    }

    function bindListeners() {
      if (listenersBound) return;
      listenersBound = true;
      doc.addEventListener('selectionchange', onSelectionChange, true);
      doc.addEventListener('mouseup', onMouseUp, true);
      doc.addEventListener('focusin', onFocusIn, true);
      doc.addEventListener('beforeinput', onBeforeInput, true);
      doc.addEventListener('input', onInput, true);
      doc.addEventListener('paste', onPaste, true);
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('click', onClickCapture, true);
      win.addEventListener('scroll', onScrollOrResize, true);
      win.addEventListener('resize', onScrollOrResize);
    }

    function unbindListeners() {
      if (!listenersBound) return;
      listenersBound = false;
      doc.removeEventListener('selectionchange', onSelectionChange, true);
      doc.removeEventListener('mouseup', onMouseUp, true);
      doc.removeEventListener('focusin', onFocusIn, true);
      doc.removeEventListener('beforeinput', onBeforeInput, true);
      doc.removeEventListener('input', onInput, true);
      doc.removeEventListener('paste', onPaste, true);
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('click', onClickCapture, true);
      win.removeEventListener('scroll', onScrollOrResize, true);
      win.removeEventListener('resize', onScrollOrResize);
    }

    function removeAllBadgesAndWysiwyg() {
      activeWysiwygBoxes.forEach((sendBox) => {
        exitWysiwygMode(sendBox, true);
      });
      activeWysiwygBoxes.clear();

      mountedBadges.forEach((entry) => {
        if (entry.host && entry.host.isConnected) {
          entry.host.remove();
        }
      });
      mountedBadges.clear();

      const leftovers = doc.querySelectorAll('.' + BADGE_HOST_CLASS + ', .' + WYSIWYG_CLASS);
      for (let i = 0; i < leftovers.length; i += 1) {
        leftovers[i].remove();
      }
      const hiddenHosts = doc.querySelectorAll('[' + HIDDEN_ATTR + '="1"]');
      for (let i = 0; i < hiddenHosts.length; i += 1) {
        hiddenHosts[i].removeAttribute(HIDDEN_ATTR);
      }
      removeWysiwygStyle();
    }

    function setEnabled(nextEnabled) {
      const flag = Boolean(nextEnabled);
      if (flag === enabled) {
        if (flag) {
          mountExistingSendBoxes();
          syncAppearance();
        }
        return;
      }
      enabled = flag;
      if (enabled) {
        bindListeners();
        bridge.refreshHotkeyAsync();
        mountExistingSendBoxes();
        syncAppearance();
      } else {
        hideBubble();
        removeAllBadgesAndWysiwyg();
        if (bubbleHost && bubbleHost.isConnected) {
          bubbleHost.remove();
          bubbleHost = null;
          bubbleEl = null;
        }
        unbindListeners();
      }
    }

    function syncAppearance() {
      applyThemeToBubble();
      applyThemeToAllBadges();
      if (enabled) {
        mountExistingSendBoxes();
      }
    }

    function syncSettings() {
      if (!enabled) return;
      const cfg = readCfg();
      if (!cfg.richTextWysiwyg) {
        activeWysiwygBoxes.forEach((sendBox) => {
          exitWysiwygMode(sendBox, true);
        });
        activeWysiwygBoxes.clear();
      }
      if (!cfg.richTextBadge) {
        removeAllBadgesOnly();
      } else {
        mountExistingSendBoxes();
      }
      syncAppearance();
    }

    function destroy() {
      setEnabled(false);
    }

    return {
      setEnabled,
      syncSettings,
      syncAppearance,
      syncDom: mountExistingSendBoxes,
      destroy
    };
  }

  return {
    createController,
    extractContainerLinesText,
    extractEditorText,
    extractRangeText,
    stripCodeForAtCheck
  };
})();
