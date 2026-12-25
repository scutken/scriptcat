/**
 * Portions ported from "纷享销客暗色主题（护眼深色模式）" / Fxiaoke Dark Theme (v1.15.5)
 * License: MIT (https://github.com/fxiaoke-dark-theme)
 *
 * 企信富文本解析器与双引擎协议构造器（纯函数、零 DOM 依赖）：
 * - 支持 Marks 精简气泡（加粗/斜体/删除线/标红/超链接）与 Markdown 文档气泡（代码块/列表/引用/标题/表格）智能路由；
 * - 构造三端（Web / iOS / Android）兼容的 RTC 富文本消息包络（含空 doc 头尾、version V2、防叠字摘要）。
 * - 已移除全局 __fdtQxRichParser 泄露，通过 CommonJS 导出。
 */
module.exports = (function () {
  'use strict';

  const RED_ACCENT_HEX = '#EF4444';
  const EMPTY_DOC_JSON = JSON.stringify({ type: 'doc', content: [] });

  // 三端（Web / iOS / Android）高对比度通用文字强调色板
  const TEXT_COLOR_PALETTE = [
    { id: 'red', label: '告警红', hex: '#EF4444', darkHex: '#F87171' },
    { id: 'orange', label: '纷享橙', hex: '#F97316', darkHex: '#FB923C' },
    { id: 'amber', label: '琥珀黄', hex: '#D97706', darkHex: '#FBBF24' },
    { id: 'green', label: '状态绿', hex: '#10B981', darkHex: '#34D399' },
    { id: 'blue', label: '信息蓝', hex: '#3B82F6', darkHex: '#60A5FA' },
    { id: 'purple', label: '重点紫', hex: '#8B5CF6', darkHex: '#A78BFA' }
  ];
  const TEXT_COLOR_BY_ID = {};
  const TEXT_COLOR_BY_HEX = {};
  TEXT_COLOR_PALETTE.forEach((c) => {
    TEXT_COLOR_BY_ID[c.id] = c;
    TEXT_COLOR_BY_HEX[c.hex.toLowerCase()] = c;
    TEXT_COLOR_BY_HEX[c.darkHex.toLowerCase()] = c;
  });

  // 三端原生支持的字号范围（常规 14px，支持 12px~36px 任意整数自由调整）
  const DEFAULT_FONT_SIZE = 14;
  const MIN_FONT_SIZE = 12;
  const MAX_FONT_SIZE = 36;
  const LEGACY_SIZE_BY_ID = { normal: '', lg: '16px', xl: '19px' };

  function resolveTextColorHex(token) {
    const raw = String(token || '').trim().toLowerCase();
    if (!raw) return '';
    if (TEXT_COLOR_BY_ID[raw]) return TEXT_COLOR_BY_ID[raw].hex;
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
    return '';
  }

  function resolveTextColorId(hexOrId) {
    const raw = String(hexOrId || '').trim().toLowerCase();
    if (!raw) return '';
    if (TEXT_COLOR_BY_ID[raw]) return raw;
    if (TEXT_COLOR_BY_HEX[raw]) return TEXT_COLOR_BY_HEX[raw].id;
    return '';
  }

  function clampFontSizeNumber(val) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return DEFAULT_FONT_SIZE;
    return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, n));
  }

  function resolveTextSizePx(token) {
    if (token === null || token === undefined) return '';
    const raw = String(token).trim().toLowerCase();
    if (!raw || raw === 'normal') return '';
    if (Object.prototype.hasOwnProperty.call(LEGACY_SIZE_BY_ID, raw)) {
      return LEGACY_SIZE_BY_ID[raw];
    }
    const m = raw.match(/^(\d{1,2})(?:px)?$/);
    if (m) {
      const n = Number(m[1]);
      if (n >= MIN_FONT_SIZE && n <= MAX_FONT_SIZE) {
        return n === DEFAULT_FONT_SIZE ? '' : n + 'px';
      }
    }
    return '';
  }

  function resolveTextSizeNumber(token) {
    const px = resolveTextSizePx(token);
    if (!px) return DEFAULT_FONT_SIZE;
    return parseInt(px, 10) || DEFAULT_FONT_SIZE;
  }

  function resolveTextSizeId(pxOrId) {
    return resolveTextSizePx(pxOrId);
  }

  function parseStyleSpecHeader(specStr) {
    const tokens = String(specStr || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let colorHex = '';
    let colorId = '';
    let fontSize = '';
    let sizeId = '';
    for (let i = 0; i < tokens.length; i += 1) {
      const t = tokens[i];
      const sz = resolveTextSizePx(t);
      if (sz) {
        fontSize = sz;
        sizeId = sz;
        continue;
      }
      const hx = resolveTextColorHex(t);
      if (hx) {
        colorHex = hx;
        colorId = resolveTextColorId(t) || resolveTextColorId(hx);
      }
    }
    return { colorHex, colorId, fontSize, sizeId };
  }

  function buildStyleSpecTag(colorIdOrHex, sizeIdOrPx) {
    const cId = resolveTextColorId(colorIdOrHex);
    const cHex = resolveTextColorHex(colorIdOrHex);
    const sPx = resolveTextSizePx(sizeIdOrPx);
    const parts = [];
    if (cId) parts.push(cId);
    else if (cHex) parts.push(cHex);
    if (sPx) parts.push(sPx);
    if (parts.length === 0) return '';
    // 纯红色无字号时保持极简 ==文字== 向后兼容
    if (parts.length === 1 && parts[0] === 'red') return '';
    return '[' + parts.join(',') + ']';
  }

  const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;
  const FENCE_RE = /(?:^|\n)[ \t]*(?:```|~~~)/;
  const INLINE_CODE_RE = /`[^`\n]+`/;
  const HEADING_RE = /(?:^|\n)#{1,6}[ \t]+\S/;
  const QUOTE_RE = /(?:^|\n)>[ \t]*\S/;
  const LIST_LINE_RE = /(?:^|\n)[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/g;
  const TABLE_RE = /(?:^|\n)\|[^\n]*\|[ \t]*\n\|?[ \t]*:?-{3,}:?[ \t]*\|/;

  const STRONG_BOLD_RE = /\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*/;
  const STRONG_STRIKE_RE = /~~[^\s~](?:[^~\n]*[^\s~])?~~/;
  const STRONG_RED_RE = /==[^\s=](?:[^=\n]*[^\s=])?==/;
  const STRONG_LINK_RE = /\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)/;
  const INLINE_ITALIC_RE = /(^|[^*\w])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![*\w])/;

  function sanitizeLinkHref(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    if (SAFE_URL_RE.test(trimmed)) return trimmed;
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(trimmed)) {
      return 'https://' + trimmed;
    }
    return '';
  }

  function stripFormattingToPlain(rawText) {
    let text = String(rawText || '');
    text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1');
    text = text.replace(/~~~[^\n]*\n?([\s\S]*?)~~~/g, '$1');
    text = text.replace(/`([^`\n]+)`/g, '$1');
    text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
    text = text.replace(/==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/g, '$1');
    text = text.replace(/\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g, '$1');
    text = text.replace(/~~([^\s~](?:[^~\n]*[^\s~])?)~~/g, '$1');
    text = text.replace(/(^|[^*\w])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![*\w])/g, '$1$2');
    text = text.replace(/(^|\n)[ \t]*(?:#{1,6}[ \t]+|>[ \t]*|[-*+][ \t]+|\d+\.[ \t]+)/g, '$1');
    return text.replace(/\s+/g, ' ').trim();
  }

  function buildSummaryTitle(rawText) {
    const plain = stripFormattingToPlain(rawText);
    if (!plain) return '富文本';
    let title = plain.length > 14 ? plain.slice(0, 14) + '…' : plain;
    // 后端模板会自动拼成「你发出一条%s消息」，去掉末尾「消息」防叠字
    if (title.endsWith('消息') && title.length > 2) {
      title = title.slice(0, -2);
    }
    return title || '富文本';
  }

  function analyzeRichText(rawText) {
    const text = String(rawText || '').replace(/\r\n?/g, '\n');
    if (!text.trim()) {
      return {
        hasRich: false,
        hasBlockMarkdown: false,
        hasStrongTrigger: false,
        engine: 'none',
        summaryTitle: '富文本'
      };
    }

    const hasFence = FENCE_RE.test(text);
    const hasInlineCode = INLINE_CODE_RE.test(text);
    const hasHeading = HEADING_RE.test(text);
    const hasQuote = QUOTE_RE.test(text);
    const hasTable = TABLE_RE.test(text);
    const listMatches = text.match(LIST_LINE_RE) || [];
    const hasList = listMatches.length >= 1;
    const hasMultiList = listMatches.length >= 2;

    const hasBold = STRONG_BOLD_RE.test(text);
    const hasStrike = STRONG_STRIKE_RE.test(text);
    const hasRed = STRONG_RED_RE.test(text);
    const hasLink = STRONG_LINK_RE.test(text);
    const hasItalic = INLINE_ITALIC_RE.test(text);

    const hasBlockMarkdown = hasFence || hasInlineCode || hasHeading || hasQuote || hasList || hasTable;
    const hasInlineMarks = hasBold || hasStrike || hasRed || hasLink || hasItalic;
    const hasRich = hasBlockMarkdown || hasInlineMarks;

    // 强触发：单行横杠列表或孤立单星号不自动抢发，避免误伤日常日志/算式
    const hasStrongTrigger =
      hasFence ||
      hasInlineCode ||
      hasHeading ||
      hasQuote ||
      hasTable ||
      hasMultiList ||
      hasBold ||
      hasStrike ||
      hasRed ||
      hasLink;

    let engine = 'none';
    if (hasBlockMarkdown) {
      engine = 'markdown';
    } else if (hasInlineMarks) {
      engine = 'marks';
    }

    return {
      hasRich,
      hasBlockMarkdown,
      hasStrongTrigger,
      engine,
      summaryTitle: buildSummaryTitle(text)
    };
  }

  function cloneMarks(marks) {
    if (!Array.isArray(marks) || marks.length === 0) return [];
    return marks.map((m) => (m && typeof m === 'object' ? Object.assign({}, m) : m));
  }

  function appendMark(marks, nextMark) {
    const out = cloneMarks(marks);
    if (nextMark && nextMark.type === 'textStyle') {
      // 合并 color 与 fontSize 到同一个 textStyle mark，避免移动端后一个无 color 的 textStyle 覆盖前一个颜色
      const idx = out.findIndex((m) => m && m.type === 'textStyle');
      if (idx !== -1) {
        const mergedAttrs = Object.assign({}, out[idx].attrs || {}, nextMark.attrs || {});
        const mergedMobile = Object.assign({}, out[idx].attrsForMobile || {}, nextMark.attrsForMobile || {}, mergedAttrs);
        out[idx] = { type: 'textStyle', attrs: mergedAttrs, attrsForMobile: mergedMobile };
        return out;
      }
      const attrs = Object.assign({}, nextMark.attrs || {});
      const attrsForMobile = Object.assign({}, nextMark.attrsForMobile || attrs);
      out.push({ type: 'textStyle', attrs, attrsForMobile });
      return out;
    }
    const exists = out.some((m) => {
      if (!m || m.type !== nextMark.type) return false;
      if (m.type === 'link') {
        return (m.attrs && m.attrs.href) === (nextMark.attrs && nextMark.attrs.href);
      }
      return true;
    });
    if (!exists) out.push(nextMark);
    return out;
  }

  function pushTextNode(nodes, text, marks) {
    if (!text) return;
    const last = nodes.length > 0 ? nodes[nodes.length - 1] : null;
    const marksKey = JSON.stringify(marks || []);
    if (last && last.type === 'text' && JSON.stringify(last.marks || []) === marksKey) {
      last.text += text;
      return;
    }
    const node = { type: 'text', text };
    if (marks && marks.length > 0) {
      node.marks = marks;
    }
    nodes.push(node);
  }

  function findClosingDelim(str, startIdx, delim) {
    let idx = str.indexOf(delim, startIdx);
    while (idx !== -1) {
      if (idx > startIdx && !/\s/.test(str[idx - 1])) {
        return idx;
      }
      idx = str.indexOf(delim, idx + 1);
    }
    return -1;
  }

  function parseInlineToNodes(str, activeMarks, depth) {
    const nodes = [];
    const safeDepth = depth || 0;
    if (!str) return nodes;
    if (safeDepth > 5) {
      pushTextNode(nodes, str, activeMarks);
      return nodes;
    }

    let i = 0;
    const len = str.length;
    let plainBuf = '';
    const flushPlain = () => {
      if (plainBuf) {
        pushTextNode(nodes, plainBuf, activeMarks);
        plainBuf = '';
      }
    };

    while (i < len) {
      const ch = str[i];

      // 1) 超链接 [label](https://...)
      if (ch === '[') {
        const closeBracket = str.indexOf(']', i + 1);
        if (closeBracket > i + 1 && str[closeBracket + 1] === '(') {
          const closeParen = str.indexOf(')', closeBracket + 2);
          if (closeParen > closeBracket + 2) {
            const label = str.slice(i + 1, closeBracket);
            const rawHref = str.slice(closeBracket + 2, closeParen);
            const href = sanitizeLinkHref(rawHref);
            if (href && !/\n/.test(label)) {
              flushPlain();
              const linkMark = {
                type: 'link',
                attrs: { href, target: '_blank' },
                attrsForMobile: { href, target: '_blank' }
              };
              const innerNodes = parseInlineToNodes(label, appendMark(activeMarks, linkMark), safeDepth + 1);
              innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
              i = closeParen + 1;
              continue;
            }
          }
        }
      }

      // 2) 文字强调色/字号 ==text== 或 ==[color,size]text==
      if (ch === '=' && str[i + 1] === '=' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '=') {
        const end = findClosingDelim(str, i + 2, '==');
        if (end > i + 2) {
          const rawInner = str.slice(i + 2, end);
          let specMatch = rawInner.match(/^\[([a-zA-Z0-9#,_ -]+)\](.+)$/);
          let colorHex = '';
          let fontSize = '';
          let inner = rawInner;
          let isLegacyRed = false;
          if (specMatch) {
            const parsedSpec = parseStyleSpecHeader(specMatch[1]);
            if (parsedSpec.colorHex || parsedSpec.fontSize) {
              colorHex = parsedSpec.colorHex;
              fontSize = parsedSpec.fontSize;
              inner = specMatch[2];
            } else {
              specMatch = null;
            }
          }
          if (!specMatch) {
            colorHex = RED_ACCENT_HEX;
            isLegacyRed = true;
          }
          flushPlain();
          let nextMarks = activeMarks;
          if (isLegacyRed) {
            nextMarks = appendMark(nextMarks, { type: 'bold' });
          }
          const tsAttrs = {};
          if (colorHex) tsAttrs.color = colorHex;
          if (fontSize) tsAttrs.fontSize = fontSize;
          if (Object.keys(tsAttrs).length > 0) {
            nextMarks = appendMark(nextMarks, {
              type: 'textStyle',
              attrs: tsAttrs,
              attrsForMobile: Object.assign({}, tsAttrs)
            });
          }
          const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
          innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
          i = end + 2;
          continue;
        }
      }

      // 3) 加粗 **text**
      if (ch === '*' && str[i + 1] === '*' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '*') {
        const end = findClosingDelim(str, i + 2, '**');
        if (end > i + 2) {
          flushPlain();
          const nextMarks = appendMark(activeMarks, { type: 'bold' });
          const inner = str.slice(i + 2, end);
          const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
          innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
          i = end + 2;
          continue;
        }
      }

      // 4) 删除线 ~~text~~
      if (ch === '~' && str[i + 1] === '~' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '~') {
        const end = findClosingDelim(str, i + 2, '~~');
        if (end > i + 2) {
          flushPlain();
          const nextMarks = appendMark(activeMarks, { type: 'strike' });
          const inner = str.slice(i + 2, end);
          const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
          innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
          i = end + 2;
          continue;
        }
      }

      // 5) 斜体 *text*（避开乘号/单词内星号）
      if (
        ch === '*' &&
        str[i + 1] !== '*' &&
        (i === 0 || !/[*\w]/.test(str[i - 1])) &&
        i + 1 < len &&
        !/\s/.test(str[i + 1])
      ) {
        let end = str.indexOf('*', i + 1);
        while (end !== -1) {
          if (
            end > i + 1 &&
            !/\s/.test(str[end - 1]) &&
            str[end + 1] !== '*' &&
            (end + 1 >= len || !/\w/.test(str[end + 1]))
          ) {
            break;
          }
          end = str.indexOf('*', end + 1);
        }
        if (end > i + 1) {
          flushPlain();
          const nextMarks = appendMark(activeMarks, { type: 'italic' });
          const inner = str.slice(i + 1, end);
          const innerNodes = parseInlineToNodes(inner, nextMarks, safeDepth + 1);
          innerNodes.forEach((n) => pushTextNode(nodes, n.text, n.marks || []));
          i = end + 1;
          continue;
        }
      }

      plainBuf += ch;
      i += 1;
    }

    flushPlain();
    return nodes;
  }

  function parseMarksDoc(rawText) {
    const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    const paragraphs = lines.map((line) => {
      if (!line) {
        return { type: 'paragraph', content: [{ type: 'text', text: ' ' }] };
      }
      const nodes = parseInlineToNodes(line, [], 0);
      return {
        type: 'paragraph',
        content: nodes.length > 0 ? nodes : [{ type: 'text', text: line }]
      };
    });
    return {
      type: 'doc',
      content: paragraphs
    };
  }

  // 在 Markdown 引擎下把非代码区域内的 ==[spec]重点== / ==重点== 安全降级为 **重点**，不破坏代码中的 a == b
  function prepareMarkdownText(rawText) {
    const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
    const parts = [];
    const tokenRe = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;
    const styleRe = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/g;
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(normalized)) !== null) {
      if (match.index > lastIdx) {
        const segment = normalized.slice(lastIdx, match.index);
        parts.push(segment.replace(styleRe, '**$1**'));
      }
      parts.push(match[0]);
      lastIdx = match.index + match[0].length;
    }
    if (lastIdx < normalized.length) {
      parts.push(normalized.slice(lastIdx).replace(styleRe, '**$1**'));
    }
    return parts.join('');
  }

  function buildMarkdownDoc(rawText) {
    const mdText = prepareMarkdownText(rawText);
    return {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: mdText,
              supportMarkdown: true
            }
          ]
        }
      ]
    };
  }

  function isMarkdownBlockLine(line) {
    return (
      /^[ \t]*(?:```|~~~)/.test(line) ||
      /^#{1,6}[ \t]+\S/.test(line) ||
      /^[ \t]*>[ \t]*\S/.test(line) ||
      /^[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/.test(line) ||
      /^[ \t]*\|.*\|[ \t]*$/.test(line)
    );
  }

  // 段落级混排构造：允许同一条消息中同时保留 Markdown 块（标题/引用/列表/代码块）与真实多色/字号 Marks 段落
  function buildHybridDoc(rawText) {
    const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
    const styleLineRe = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/;
    if (!styleLineRe.test(normalized)) {
      return buildMarkdownDoc(normalized);
    }

    const lines = normalized.split('\n');
    const paragraphs = [];
    let mdBuffer = [];
    let inFence = false;
    let fenceMarker = '';

    const flushMdBuffer = () => {
      // 去掉首尾纯空行再落为独立 Markdown 段落
      while (mdBuffer.length > 0 && !mdBuffer[0].trim()) mdBuffer.shift();
      while (mdBuffer.length > 0 && !mdBuffer[mdBuffer.length - 1].trim()) mdBuffer.pop();
      if (mdBuffer.length === 0) return;
      const chunk = prepareMarkdownText(mdBuffer.join('\n'));
      paragraphs.push({
        type: 'paragraph',
        content: [{ type: 'text', text: chunk, supportMarkdown: true }]
      });
      mdBuffer = [];
    };

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fenceOpen = line.match(/^[ \t]*(```|~~~)/);
      if (inFence) {
        mdBuffer.push(line);
        if (fenceOpen && fenceOpen[1] === fenceMarker) {
          inFence = false;
          fenceMarker = '';
        }
        continue;
      }
      if (fenceOpen) {
        inFence = true;
        fenceMarker = fenceOpen[1];
        mdBuffer.push(line);
        continue;
      }

      // 彩色/自定义字号标题行（如 "# ==[purple]发布公告=="）：以加粗 + 标题字号 Marks 段落渲染，保留三端真彩色与大字层级
      const hStyled = line.match(/^(#{1,3})[ \t]+(.+)$/);
      if (hStyled && styleLineRe.test(hStyled[2])) {
        flushMdBuffer();
        const level = hStyled[1].length;
        const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
        const cleanedHeading = hStyled[2].replace(/`([^`\n]+)`/g, '$1');
        const nodes = parseInlineToNodes(cleanedHeading, [{ type: 'bold' }], 0).map((n) => {
          const marks = Array.isArray(n.marks) ? n.marks.slice() : [];
          let tsIdx = -1;
          for (let k = 0; k < marks.length; k += 1) {
            if (marks[k] && marks[k].type === 'textStyle') {
              tsIdx = k;
              break;
            }
          }
          if (tsIdx >= 0) {
            const curTs = marks[tsIdx];
            const nextAttrs = Object.assign({}, curTs.attrs || {});
            const nextMob = Object.assign({}, curTs.attrsForMobile || {});
            if (!nextAttrs.fontSize) nextAttrs.fontSize = headingPx;
            if (!nextMob.fontSize) nextMob.fontSize = headingPx;
            marks[tsIdx] = { type: 'textStyle', attrs: nextAttrs, attrsForMobile: nextMob };
          } else {
            marks.push({
              type: 'textStyle',
              attrs: { fontSize: headingPx },
              attrsForMobile: { fontSize: headingPx }
            });
          }
          return { type: 'text', text: n.text, marks };
        });
        paragraphs.push({
          type: 'paragraph',
          content: nodes.length > 0 ? nodes : [{ type: 'text', text: cleanedHeading }]
        });
        continue;
      }

      // 普通段落行若带有颜色/字号标记（且不是块级 Markdown 语法行），单独以 Marks 段落渲染以保留三端真彩色与字号
      if (!isMarkdownBlockLine(line) && styleLineRe.test(line)) {
        flushMdBuffer();
        const cleanedLine = line.replace(/`([^`\n]+)`/g, '$1');
        const nodes = parseInlineToNodes(cleanedLine, [], 0);
        paragraphs.push({
          type: 'paragraph',
          content: nodes.length > 0 ? nodes : [{ type: 'text', text: cleanedLine }]
        });
        continue;
      }

      mdBuffer.push(line);
    }

    flushMdBuffer();
    if (paragraphs.length === 0) {
      return buildMarkdownDoc(normalized);
    }
    return {
      type: 'doc',
      content: paragraphs
    };
  }

  function buildRtcPayload(rawText, forcedEngine) {
    const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
    if (!text) return null;
    const analysis = analyzeRichText(text);
    const engine =
      forcedEngine === 'markdown' || forcedEngine === 'marks'
        ? forcedEngine
        : analysis.engine === 'markdown'
          ? 'markdown'
          : 'marks';

    const doc = engine === 'markdown' ? buildHybridDoc(text) : parseMarksDoc(text);
    return {
      engine,
      payload: {
        mockText: true,
        disableGlobalUrl: true,
        version: 'V2',
        link: '',
        mobileLink: '',
        header: {
          hide: true,
          headerBizTitle: analysis.summaryTitle,
          content: EMPTY_DOC_JSON
        },
        body: {
          hasRichText: true,
          content: JSON.stringify(doc)
        },
        footer: {
          hide: true,
          content: EMPTY_DOC_JSON
        }
      }
    };
  }

  function toggleInlineWrap(selected, prefix, suffix) {
    const pLen = prefix.length;
    const sLen = suffix.length;
    if (selected.length > pLen + sLen && selected.startsWith(prefix) && selected.endsWith(suffix)) {
      return selected.slice(pLen, selected.length - sLen);
    }
    // 保留首尾空白在标记外部，避免生成 "** 文字 **" 导致无法解析
    const leadMatch = selected.match(/^(\s*)/);
    const trailMatch = selected.match(/(\s*)$/);
    const lead = leadMatch ? leadMatch[1] : '';
    const trail = trailMatch ? trailMatch[1] : '';
    const core = selected.slice(lead.length, selected.length - trail.length);
    if (!core) return selected;
    if (core.length > pLen + sLen && core.startsWith(prefix) && core.endsWith(suffix)) {
      return lead + core.slice(pLen, core.length - sLen) + trail;
    }
    return lead + prefix + core + suffix + trail;
  }

  function toggleLinePrefix(selected, linePrefix, stripRe) {
    const lines = selected.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allHave = nonEmpty.length > 0 && nonEmpty.every((l) => stripRe.test(l));
    return lines
      .map((line) => {
        if (!line.trim()) return line;
        return allHave ? line.replace(stripRe, '') : linePrefix + line;
      })
      .join('\n');
  }

  function toggleHeadingPrefix(selected, level) {
    const lines = selected.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const anyHeadingRe = /^[ \t]*#{1,6}[ \t]+/;
    if (!level) {
      return lines.map((line) => (line.trim() ? line.replace(anyHeadingRe, '') : line)).join('\n');
    }
    const targetPrefix = '#'.repeat(level) + ' ';
    const exactRe = new RegExp('^[ \\t]*#{' + level + '}[ \\t]+');
    const allSame = nonEmpty.length > 0 && nonEmpty.every((l) => exactRe.test(l));
    return lines
      .map((line) => {
        if (!line.trim()) return line;
        const stripped = line.replace(anyHeadingRe, '');
        return allSame ? stripped : targetPrefix + stripped;
      })
      .join('\n');
  }

  function formatSelectionText(selectedText, action, extra) {
    const selected = String(selectedText || '');
    if (!selected) return '';
    switch (action) {
      case 'h1':
        return toggleHeadingPrefix(selected, 1);
      case 'h2':
        return toggleHeadingPrefix(selected, 2);
      case 'h3':
        return toggleHeadingPrefix(selected, 3);
      case 'p':
        return toggleHeadingPrefix(selected, 0);
      case 'bold':
        return toggleInlineWrap(selected, '**', '**');
      case 'italic':
        return toggleInlineWrap(selected, '*', '*');
      case 'strike':
        return toggleInlineWrap(selected, '~~', '~~');
      case 'red':
        return toggleInlineWrap(selected, '==', '==');
      case 'color': {
        const cId = resolveTextColorId(extra && extra.color);
        const cHex = resolveTextColorHex(extra && extra.color);
        if (!cId && !cHex) {
          return selected.replace(/^==(?:\[[^\]\n]+\])?([\s\S]+)==$/, '$1');
        }
        const tag = buildStyleSpecTag(cId || cHex, '');
        return toggleInlineWrap(selected, '==' + tag, '==');
      }
      case 'size': {
        const sPx = resolveTextSizePx(extra && extra.size);
        if (!sPx) {
          return selected.replace(/^==(?:\[[^\]\n]+\])?([\s\S]+)==$/, '$1');
        }
        const tag = buildStyleSpecTag('', sPx);
        return toggleInlineWrap(selected, '==' + tag, '==');
      }
      case 'code':
        return toggleInlineWrap(selected, '`', '`');
      case 'codeblock': {
        const trimmed = selected.trim();
        if (/^```[\s\S]*```$/.test(trimmed)) {
          return trimmed.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
        }
        return '```\n' + selected.replace(/^\n+|\n+$/g, '') + '\n```';
      }
      case 'list':
        return toggleLinePrefix(selected, '- ', /^[ \t]*[-*+][ \t]+/);
      case 'quote':
        return toggleLinePrefix(selected, '> ', /^[ \t]*>[ \t]?/);
      case 'link': {
        const href = sanitizeLinkHref(extra && extra.url);
        if (!href) return selected;
        const label = selected.trim();
        return '[' + label + '](' + href + ')';
      }
      default:
        return selected;
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMarksNodeToHtml(node) {
    let html = escapeHtml(node && node.text ? node.text : '');
    const marks = (node && node.marks) || [];
    let colorHex = '';
    let fontSize = '';
    let isBold = false;
    let isItalic = false;
    let isStrike = false;
    let linkHref = '';
    for (let i = 0; i < marks.length; i += 1) {
      const m = marks[i];
      if (!m) continue;
      if (m.type === 'textStyle' && m.attrs) {
        if (m.attrs.color) colorHex = m.attrs.color;
        if (m.attrs.fontSize) fontSize = m.attrs.fontSize;
      } else if (m.type === 'bold') isBold = true;
      else if (m.type === 'italic') isItalic = true;
      else if (m.type === 'strike') isStrike = true;
      else if (m.type === 'link' && m.attrs && m.attrs.href) linkHref = m.attrs.href;
    }
    if (isItalic) html = '<em>' + html + '</em>';
    if (isStrike) html = '<del>' + html + '</del>';
    if (isBold) html = '<strong>' + html + '</strong>';
    if (colorHex || fontSize) {
      const attrs = [];
      const styles = [];
      const cId = resolveTextColorId(colorHex);
      if (cId) {
        attrs.push('data-fdt-color="' + cId + '"');
      } else if (colorHex) {
        attrs.push('data-fdt-color="' + escapeHtml(colorHex) + '"');
        styles.push('color:' + escapeHtml(colorHex));
      }
      const sPx = resolveTextSizePx(fontSize);
      if (sPx) {
        attrs.push('data-fdt-size="' + sPx + '"');
        styles.push('font-size:' + sPx);
        styles.push('line-height:1.42');
      }
      if (styles.length > 0) {
        attrs.push('style="' + styles.join(';') + '"');
      }
      html = '<span ' + attrs.join(' ') + '>' + html + '</span>';
    }
    if (linkHref) {
      html = '<a href="' + escapeHtml(linkHref) + '" target="_blank" rel="noopener noreferrer">' + html + '</a>';
    }
    return html;
  }

  function renderInlineMarkdownToHtml(lineText) {
    const str = String(lineText || '');
    if (!str) return '';
    // 用唯一私有区占位符先把行内代码 `code` 保护起来：
    // 1) 避免反引号内部 ** / == / * / ~~ 被二次解析；
    // 2) 允许外层 **...`code`...**、==...`code`...== 跨行内代码正常成对闭合
    const codeTokens = [];
    let tokenPrefix = '\uE000FDTCD';
    while (str.indexOf(tokenPrefix) !== -1) {
      tokenPrefix += '_';
    }
    const masked = str.replace(/`([^`\n]+)`/g, (_, codeBody) => {
      const idx = codeTokens.length;
      codeTokens.push('<code>' + escapeHtml(codeBody) + '</code>');
      return tokenPrefix + idx + '\uE001';
    });
    const nodes = parseInlineToNodes(masked, [], 0);
    let html = nodes.map((n) => renderMarksNodeToHtml(n)).join('');
    if (codeTokens.length > 0) {
      const restoreRe = new RegExp(tokenPrefix + '(\\d+)\uE001', 'g');
      html = html.replace(restoreRe, (_, idxStr) => codeTokens[Number(idxStr)] || '');
    }
    return html;
  }

  function getIndentWidth(ws) {
    let width = 0;
    const s = String(ws || '');
    for (let i = 0; i < s.length; i += 1) {
      width += s[i] === '\t' ? 4 : 1;
    }
    return width;
  }

  function matchMarkdownListLine(line) {
    const ulMatch = line.match(/^([ \t]*)([-*+])[ \t]+(\S[\s\S]*)$/);
    if (ulMatch) {
      return {
        indent: getIndentWidth(ulMatch[1]),
        ordered: false,
        startNum: 1,
        content: ulMatch[3]
      };
    }
    const olMatch = line.match(/^([ \t]*)(\d+)\.[ \t]+(\S[\s\S]*)$/);
    if (olMatch) {
      const num = parseInt(olMatch[2], 10);
      return {
        indent: getIndentWidth(olMatch[1]),
        ordered: true,
        startNum: Number.isFinite(num) && num > 0 ? num : 1,
        content: olMatch[3]
      };
    }
    return null;
  }

  function renderListTreeToHtml(listNode) {
    const tag = listNode.ordered ? 'ol' : 'ul';
    const startAttr = listNode.ordered && listNode.startNum !== 1 ? ' start="' + listNode.startNum + '"' : '';
    const itemsHtml = listNode.items
      .map((item) => {
        const childrenHtml = item.children.map((childList) => renderListTreeToHtml(childList)).join('');
        return '<li>' + renderInlineMarkdownToHtml(item.text) + childrenHtml + '</li>';
      })
      .join('');
    return '<' + tag + startAttr + '>' + itemsHtml + '</' + tag + '>';
  }

  function parseMarkdownListBlock(lines, startIdx) {
    const first = matchMarkdownListLine(lines[startIdx]);
    if (!first) return null;

    const rootList = {
      ordered: first.ordered,
      startNum: first.startNum,
      indent: first.indent,
      items: [{ text: first.content, children: [] }]
    };
    const stack = [rootList];
    let i = startIdx + 1;

    while (i < lines.length) {
      const m = matchMarkdownListLine(lines[i]);
      if (!m) break;

      // 缩进小于根列表基准时结束当前列表块
      if (m.indent < rootList.indent) break;

      let top = stack[stack.length - 1];
      if (m.indent > top.indent) {
        // 开启嵌套子列表，挂在上一级最后一个 li 下
        const parentItem = top.items[top.items.length - 1];
        if (!parentItem) break;
        const subList = {
          ordered: m.ordered,
          startNum: m.startNum,
          indent: m.indent,
          items: [{ text: m.content, children: [] }]
        };
        parentItem.children.push(subList);
        stack.push(subList);
        i += 1;
        continue;
      }

      // 缩进回退：弹出更深层级
      while (stack.length > 1 && m.indent < stack[stack.length - 1].indent) {
        stack.pop();
      }
      top = stack[stack.length - 1];

      // 回到同级但列表类型变化
      if (top.ordered !== m.ordered) {
        if (stack.length === 1) {
          // 顶层无序 <-> 有序切换，交由外层循环开启独立列表
          break;
        }
        // 子层同缩进切换列表类型：回退到父 li 并挂新子列表
        stack.pop();
        const grandTop = stack[stack.length - 1];
        const hostItem = grandTop.items[grandTop.items.length - 1];
        if (!hostItem) break;
        const siblingSubList = {
          ordered: m.ordered,
          startNum: m.startNum,
          indent: m.indent,
          items: [{ text: m.content, children: [] }]
        };
        hostItem.children.push(siblingSubList);
        stack.push(siblingSubList);
        i += 1;
        continue;
      }

      top.items.push({ text: m.content, children: [] });
      i += 1;
    }

    return { html: renderListTreeToHtml(rootList), nextIdx: i };
  }

  function isStructuralMarkdownLine(line) {
    if (!line) return false;
    if (/^[ \t]*(?:```|~~~)[ \t]*[A-Za-z0-9_+#.-]*[ \t]*$/.test(line)) return true;
    if (/^(#{1,6})[ \t]+(.+)$/.test(line)) return true;
    if (/^[ \t]*>[ \t]?/.test(line)) return true;
    if (matchMarkdownListLine(line)) return true;
    return false;
  }

  function markdownToWysiwygHtml(rawText) {
    const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
    if (!normalized) return '<p><br></p>';
    const lines = normalized.split('\n');
    const blocks = [];
    let prevIsStructural = false;
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // 1) 围栏代码块 ```lang ... ```
      const fenceMatch = line.match(/^[ \t]*(```|~~~)[ \t]*([A-Za-z0-9_+#.-]*)[ \t]*$/);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        const lang = fenceMatch[2] || '';
        const codeLines = [];
        i += 1;
        while (i < lines.length) {
          if (lines[i].trim() === marker) {
            i += 1;
            break;
          }
          codeLines.push(lines[i]);
          i += 1;
        }
        const langAttr = lang ? ' data-lang="' + escapeHtml(lang) + '"' : '';
        const codeText = escapeHtml(codeLines.join('\n'));
        blocks.push('<pre data-fdt-block="code"' + langAttr + '><code>' + (codeText || '<br>') + '</code></pre>');
        prevIsStructural = true;
        continue;
      }

      // 2) 标题 # / ## / ###
      const hMatch = line.match(/^(#{1,6})[ \t]+(.+)$/);
      if (hMatch) {
        const level = Math.min(3, hMatch[1].length);
        blocks.push('<h' + level + '>' + renderInlineMarkdownToHtml(hMatch[2]) + '</h' + level + '>');
        prevIsStructural = true;
        i += 1;
        continue;
      }

      // 3) 引用块 > ...
      if (/^[ \t]*>[ \t]?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^[ \t]*>[ \t]?/.test(lines[i])) {
          qLines.push(renderInlineMarkdownToHtml(lines[i].replace(/^[ \t]*>[ \t]?/, '')));
          i += 1;
        }
        blocks.push('<blockquote>' + (qLines.join('<br>') || '<br>') + '</blockquote>');
        prevIsStructural = true;
        continue;
      }

      // 4) 有序 / 无序列表（含多级嵌套子列表与起始序号保留）
      const parsedList = parseMarkdownListBlock(lines, i);
      if (parsedList) {
        blocks.push(parsedList.html);
        prevIsStructural = true;
        i = parsedList.nextIdx;
        continue;
      }

      // 5) 空行与普通段落（与块级元素相邻的单个空行作为块分隔符吞并，避免生成多余 <p><br></p>）
      if (/^[ \t]*$/.test(line)) {
        let j = i + 1;
        while (j < lines.length && /^[ \t]*$/.test(lines[j])) {
          j += 1;
        }
        const blankCount = j - i;
        const nextIsStructural = j < lines.length && isStructuralMarkdownLine(lines[j]);
        const emitCount = prevIsStructural || nextIsStructural ? Math.max(0, blankCount - 1) : blankCount;
        for (let b = 0; b < emitCount; b += 1) {
          blocks.push('<p><br></p>');
        }
        if (emitCount > 0) prevIsStructural = false;
        i = j;
        continue;
      }

      blocks.push('<p>' + renderInlineMarkdownToHtml(line) + '</p>');
      prevIsStructural = false;
      i += 1;
    }

    return blocks.length > 0 ? blocks.join('') : '<p><br></p>';
  }

  function getAttrSafe(el, name) {
    if (!el) return '';
    if (typeof el.getAttribute === 'function') return el.getAttribute(name) || '';
    if (el.attributes && name in el.attributes) return el.attributes[name] || '';
    return '';
  }

  function extractElementTextStyle(el) {
    if (!el || el.nodeType !== 1) return null;
    let colorHex = '';
    let colorId = '';
    let fontSize = '';
    let sizeId = '';
    let isLegacyRed = false;

    const attrColor = getAttrSafe(el, 'data-fdt-color');
    if (attrColor) {
      colorHex = resolveTextColorHex(attrColor);
      colorId = resolveTextColorId(attrColor);
    } else if (getAttrSafe(el, 'data-fdt-red') === '1') {
      colorHex = RED_ACCENT_HEX;
      colorId = 'red';
      isLegacyRed = true;
    }

    const attrSize = getAttrSafe(el, 'data-fdt-size');
    if (attrSize) {
      fontSize = resolveTextSizePx(attrSize);
      sizeId = fontSize;
    } else {
      const styleStrSz = String(getAttrSafe(el, 'style') || '');
      const sm = styleStrSz.match(/(?:^|;)\s*font-size\s*:\s*(\d{1,2}px)/i);
      if (sm) {
        fontSize = resolveTextSizePx(sm[1]);
        sizeId = fontSize;
      }
    }

    if (!colorHex) {
      const styleStr = String(getAttrSafe(el, 'style') || '');
      const cm = styleStr.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6})/i);
      if (cm) {
        colorHex = cm[1].toUpperCase();
        colorId = resolveTextColorId(colorHex);
      }
    }

    if (!colorHex && !fontSize) return null;
    return { colorHex, colorId, fontSize, sizeId, isLegacyRed };
  }

  function serializeInlineDom(node, ctx, activeMarks) {
    if (!node) return '';
    if (node.nodeType === 3) {
      const txt = String(node.nodeValue || '').replace(/\u200B/g, '');
      if (txt) {
        ctx.plainParts.push(txt);
        pushTextNode(ctx.currentParaNodes, txt, activeMarks);
      }
      return txt;
    }
    if (node.nodeType !== 1) return '';

    const tag = String(node.tagName || '').toLowerCase();
    if (tag === 'br') {
      ctx.plainParts.push('\n');
      return '\n';
    }
    if (tag === 'code') {
      ctx.hasBlockMarkdown = true;
      const codeTxt = extractDomRawText(node).replace(/`/g, "'");
      if (codeTxt) {
        ctx.plainParts.push(codeTxt);
        pushTextNode(ctx.currentParaNodes, codeTxt, activeMarks);
      }
      return codeTxt ? '`' + codeTxt + '`' : '';
    }

    let nextMarks = activeMarks;
    let wrapPrefix = '';
    let wrapSuffix = '';
    const elStyle = extractElementTextStyle(node);

    if (tag === 'a') {
      const href = sanitizeLinkHref(getAttrSafe(node, 'href'));
      if (href) {
        ctx.hasInlineStyle = true;
        nextMarks = appendMark(nextMarks, {
          type: 'link',
          attrs: { href, target: '_blank' },
          attrsForMobile: { href, target: '_blank' }
        });
        wrapPrefix = '[';
        wrapSuffix = '](' + href + ')';
      }
    } else if (elStyle) {
      ctx.hasInlineStyle = true;
      if (elStyle.isLegacyRed) {
        nextMarks = appendMark(nextMarks, { type: 'bold' });
      }
      const tsAttrs = {};
      if (elStyle.colorHex) tsAttrs.color = elStyle.colorHex;
      if (elStyle.fontSize) tsAttrs.fontSize = elStyle.fontSize;
      nextMarks = appendMark(nextMarks, {
        type: 'textStyle',
        attrs: tsAttrs,
        attrsForMobile: Object.assign({}, tsAttrs)
      });
      const specTag = buildStyleSpecTag(elStyle.colorId || elStyle.colorHex, elStyle.sizeId || elStyle.fontSize);
      wrapPrefix = '==' + specTag;
      wrapSuffix = '==';
    } else if (tag === 'strong' || tag === 'b') {
      ctx.hasInlineStyle = true;
      nextMarks = appendMark(nextMarks, { type: 'bold' });
      wrapPrefix = '**';
      wrapSuffix = '**';
    } else if (tag === 'em' || tag === 'i') {
      ctx.hasInlineStyle = true;
      nextMarks = appendMark(nextMarks, { type: 'italic' });
      wrapPrefix = '*';
      wrapSuffix = '*';
    } else if (tag === 'del' || tag === 's' || tag === 'strike') {
      ctx.hasInlineStyle = true;
      nextMarks = appendMark(nextMarks, { type: 'strike' });
      wrapPrefix = '~~';
      wrapSuffix = '~~';
    }

    let innerMd = '';
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      innerMd += serializeInlineDom(children[i], ctx, nextMarks);
    }
    if (!innerMd) return '';
    if (wrapPrefix && wrapSuffix) {
      if (wrapPrefix === '[') {
        return '[' + innerMd + wrapSuffix;
      }
      // 保留首尾空白在标记外部
      const lead = (innerMd.match(/^(\s*)/) || ['', ''])[1];
      const trail = (innerMd.match(/(\s*)$/) || ['', ''])[1];
      const core = innerMd.slice(lead.length, innerMd.length - trail.length);
      if (!core) return innerMd;
      return lead + wrapPrefix + core + wrapSuffix + trail;
    }
    return innerMd;
  }

  function extractDomRawText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return String(node.nodeValue || '').replace(/\u200B/g, '');
    if (node.nodeType === 1 && String(node.tagName || '').toLowerCase() === 'br') return '\n';
    let out = '';
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      out += extractDomRawText(children[i]);
    }
    return out;
  }

  function wysiwygDomToRichModel(rootEl) {
    const ctx = {
      hasBlockMarkdown: false,
      hasInlineStyle: false,
      plainParts: [],
      mdBlocks: [],
      paragraphs: [],
      currentParaNodes: []
    };

    const flushInlinePara = (mdLine) => {
      ctx.mdBlocks.push(mdLine);
      if (ctx.currentParaNodes.length > 0) {
        ctx.paragraphs.push({ type: 'paragraph', content: ctx.currentParaNodes });
      } else {
        ctx.paragraphs.push({ type: 'paragraph', content: [{ type: 'text', text: ' ' }] });
      }
      ctx.currentParaNodes = [];
    };

    const wysiwygBlockTags = new Set(['pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'p', 'div']);
    const hasNestedBlockChild = (el) => {
      const list = (el && el.childNodes) || [];
      for (let i = 0; i < list.length; i += 1) {
        const n = list[i];
        if (n && n.nodeType === 1 && wysiwygBlockTags.has(String(n.tagName || '').toLowerCase())) {
          return true;
        }
      }
      return false;
    };

    const walkBlocks = (container) => {
      if (!container) return;
      const children = container.childNodes || [];
      let inlineBufMd = '';

      const flushLooseInline = () => {
        if (inlineBufMd !== '' || ctx.currentParaNodes.length > 0) {
          flushInlinePara(inlineBufMd.replace(/\n$/, ''));
          inlineBufMd = '';
        }
      };

      const walkElement = (child) => {
        const tag = String(child.tagName || '').toLowerCase();

        if (tag === 'pre') {
          flushLooseInline();
          ctx.hasBlockMarkdown = true;
          const lang = getAttrSafe(child, 'data-lang');
          const rawCode = extractDomRawText(child).replace(/\r\n?/g, '\n').replace(/\n$/, '');
          ctx.plainParts.push(rawCode + '\n');
          ctx.mdBlocks.push('```' + lang + '\n' + rawCode + '\n```');
          return;
        }

        if (/^h[1-6]$/.test(tag)) {
          flushLooseInline();
          const level = Number(tag.slice(1));
          const prefix = '#'.repeat(Math.min(3, Math.max(1, level))) + ' ';
          if (hasNestedBlockChild(child)) {
            let hBuf = '';
            let seenNestedBlock = false;
            const flushHeadingChunk = () => {
              const clean = hBuf.replace(/\n+/g, ' ').trim();
              hBuf = '';
              if (clean) {
                if (seenNestedBlock) {
                  ctx.plainParts.push('\n');
                  flushInlinePara(clean);
                } else {
                  ctx.hasBlockMarkdown = true;
                  ctx.plainParts.push('\n');
                  flushInlinePara(prefix + clean);
                }
              } else {
                ctx.currentParaNodes = [];
              }
            };
            const hc = child.childNodes || [];
            for (let j = 0; j < hc.length; j += 1) {
              const hn = hc[j];
              if (!hn) continue;
              if (hn.nodeType === 1 && wysiwygBlockTags.has(String(hn.tagName || '').toLowerCase())) {
                flushHeadingChunk();
                seenNestedBlock = true;
                walkElement(hn);
              } else {
                hBuf += serializeInlineDom(hn, ctx, []);
              }
            }
            flushHeadingChunk();
            return;
          }
          let hMd = '';
          const hc = child.childNodes || [];
          for (let j = 0; j < hc.length; j += 1) {
            hMd += serializeInlineDom(hc[j], ctx, []);
          }
          const hClean = hMd.replace(/\n+/g, ' ').trim();
          if (!hClean) {
            ctx.currentParaNodes = [];
            return;
          }
          ctx.hasBlockMarkdown = true;
          ctx.plainParts.push('\n');
          flushInlinePara(prefix + hClean);
          return;
        }

        if (tag === 'blockquote') {
          flushLooseInline();
          let qMd = '';
          const qc = child.childNodes || [];
          for (let j = 0; j < qc.length; j += 1) {
            const qn = qc[j];
            if (qn.nodeType === 1 && (qn.tagName.toLowerCase() === 'p' || qn.tagName.toLowerCase() === 'div')) {
              if (qMd && !qMd.endsWith('\n')) qMd += '\n';
              const sub = qn.childNodes || [];
              for (let k = 0; k < sub.length; k += 1) {
                qMd += serializeInlineDom(sub[k], ctx, []);
              }
            } else {
              qMd += serializeInlineDom(qn, ctx, []);
            }
          }
          const cleanQ = qMd.replace(/\n+$/, '');
          if (!cleanQ.trim()) {
            ctx.currentParaNodes = [];
            return;
          }
          ctx.hasBlockMarkdown = true;
          ctx.plainParts.push('\n');
          const quotedLines = cleanQ
            .split('\n')
            .map((l) => '> ' + l)
            .join('\n');
          flushInlinePara(quotedLines);
          return;
        }

        if (tag === 'ul' || tag === 'ol') {
          flushLooseInline();
          ctx.hasBlockMarkdown = true;
          const listLines = [];

          const serializeListElement = (listEl, indentPrefix) => {
            const listTag = String(listEl.tagName || '').toLowerCase();
            const isOrdered = listTag === 'ol';
            const startAttr = parseInt(getAttrSafe(listEl, 'start'), 10);
            let idx = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
            let lastChildIndent = indentPrefix + (isOrdered ? '   ' : '  ');
            const lc = listEl.childNodes || [];

            for (let j = 0; j < lc.length; j += 1) {
              const li = lc[j];
              if (!li || li.nodeType !== 1) continue;
              const liTag = String(li.tagName || '').toLowerCase();

              // 兼容部分浏览器 contenteditable 将嵌套 ul/ol 直接作为列表子元素的情况
              if (liTag === 'ul' || liTag === 'ol') {
                serializeListElement(li, lastChildIndent);
                continue;
              }
              if (liTag !== 'li') continue;

              const nestedLists = [];
              let liMd = '';
              const lic = li.childNodes || [];
              for (let k = 0; k < lic.length; k += 1) {
                const sub = lic[k];
                if (!sub) continue;
                if (sub.nodeType === 1) {
                  const subTag = String(sub.tagName || '').toLowerCase();
                  if (subTag === 'ul' || subTag === 'ol') {
                    nestedLists.push(sub);
                    continue;
                  }
                  if (subTag === 'p' || subTag === 'div') {
                    let pPiece = '';
                    const subChildren = sub.childNodes || [];
                    for (let m = 0; m < subChildren.length; m += 1) {
                      const sc = subChildren[m];
                      if (sc && sc.nodeType === 1) {
                        const scTag = String(sc.tagName || '').toLowerCase();
                        if (scTag === 'ul' || scTag === 'ol') {
                          nestedLists.push(sc);
                          continue;
                        }
                      }
                      pPiece += serializeInlineDom(sc, ctx, []);
                    }
                    const cleanPiece = pPiece.replace(/\n$/, '');
                    if (cleanPiece) {
                      if (liMd && !liMd.endsWith('\n')) liMd += '\n';
                      liMd += cleanPiece;
                    }
                    continue;
                  }
                }
                liMd += serializeInlineDom(sub, ctx, []);
              }

              const cleanLi = liMd.replace(/\n+$/, '').trim();
              const marker = isOrdered ? idx + '. ' : '- ';
              const childIndent = indentPrefix + ' '.repeat(marker.length);
              lastChildIndent = childIndent;

              if (cleanLi) {
                const subLines = cleanLi.split('\n');
                listLines.push(indentPrefix + marker + subLines[0]);
                for (let s = 1; s < subLines.length; s += 1) {
                  listLines.push(childIndent + subLines[s]);
                }
                idx += 1;
                ctx.plainParts.push('\n');
              } else if (nestedLists.length > 0) {
                idx += 1;
              }

              for (let n = 0; n < nestedLists.length; n += 1) {
                serializeListElement(nestedLists[n], childIndent);
              }
            }
          };

          serializeListElement(child, '');
          if (listLines.length > 0) {
            flushInlinePara(listLines.join('\n'));
          }
          return;
        }

        if (tag === 'p' || tag === 'div') {
          flushLooseInline();
          if (hasNestedBlockChild(child)) {
            walkBlocks(child);
            return;
          }
          const pc = child.childNodes || [];
          const onlyBr =
            pc.length === 1 && pc[0].nodeType === 1 && String(pc[0].tagName || '').toLowerCase() === 'br';
          if (onlyBr) {
            ctx.plainParts.push('\n');
            flushInlinePara('');
            return;
          }
          let pMd = '';
          for (let j = 0; j < pc.length; j += 1) {
            pMd += serializeInlineDom(pc[j], ctx, []);
          }
          ctx.plainParts.push('\n');
          flushInlinePara(pMd.replace(/\n$/, ''));
          return;
        }

        if (tag === 'br') {
          flushInlinePara(inlineBufMd.replace(/\n$/, ''));
          inlineBufMd = '';
          ctx.plainParts.push('\n');
          return;
        }

        // 其他内联标签（strong/em/del/span/a/code）
        inlineBufMd += serializeInlineDom(child, ctx, []);
      };

      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (!child) continue;

        if (child.nodeType === 3) {
          const txt = String(child.nodeValue || '').replace(/\u200B/g, '');
          if (txt) {
            ctx.plainParts.push(txt);
            pushTextNode(ctx.currentParaNodes, txt, []);
            inlineBufMd += txt;
          }
          continue;
        }

        if (child.nodeType !== 1) continue;
        walkElement(child);
      }

      flushLooseInline();
    };

    walkBlocks(rootEl);

    const markdownText = ctx.mdBlocks.join('\n').replace(/\n+$/, '').replace(/^\n+/, '');
    const plainText = ctx.plainParts.join('').replace(/\r\n?/g, '\n').trim();
    const fallbackAna = analyzeRichText(markdownText);

    let engine = 'none';
    if (ctx.hasBlockMarkdown || fallbackAna.engine === 'markdown') {
      engine = 'markdown';
    } else if (ctx.hasInlineStyle || fallbackAna.engine === 'marks') {
      engine = 'marks';
    }

    // 去除末尾多余空段落
    while (
      ctx.paragraphs.length > 1 &&
      ctx.paragraphs[ctx.paragraphs.length - 1].content.length === 1 &&
      ctx.paragraphs[ctx.paragraphs.length - 1].content[0].text === ' '
    ) {
      ctx.paragraphs.pop();
    }

    return {
      plainText,
      markdownText,
      hasBlockMarkdown: ctx.hasBlockMarkdown || fallbackAna.hasBlockMarkdown,
      hasInlineStyle: ctx.hasInlineStyle || fallbackAna.engine === 'marks',
      engine,
      summaryTitle: buildSummaryTitle(markdownText || plainText),
      marksDoc: {
        type: 'doc',
        content:
          ctx.paragraphs.length > 0
            ? ctx.paragraphs
            : [{ type: 'paragraph', content: [{ type: 'text', text: plainText || ' ' }] }]
      }
    };
  }

  function buildRtcPayloadFromWysiwygDom(rootEl, forcedEngine) {
    const model = wysiwygDomToRichModel(rootEl);
    if (!model.plainText && !model.markdownText) return null;
    const engine =
      forcedEngine === 'markdown' || forcedEngine === 'marks'
        ? forcedEngine
        : model.engine === 'markdown'
          ? 'markdown'
          : 'marks';

    const doc =
      engine === 'markdown'
        ? buildHybridDoc(model.markdownText || model.plainText)
        : model.hasInlineStyle
          ? model.marksDoc
          : parseMarksDoc(model.markdownText || model.plainText);

    return {
      engine,
      model,
      payload: {
        mockText: true,
        disableGlobalUrl: true,
        version: 'V2',
        link: '',
        mobileLink: '',
        header: {
          hide: true,
          headerBizTitle: model.summaryTitle,
          content: EMPTY_DOC_JSON
        },
        body: {
          hasRichText: true,
          content: JSON.stringify(doc)
        },
        footer: {
          hide: true,
          content: EMPTY_DOC_JSON
        }
      }
    };
  }

  // ---- 剪贴板富文本 HTML -> 完整 Markdown（绕过企信原生 handlePaste 的 <ol> 截断缺陷） ----

  const CLIPBOARD_SKIP_TAGS = new Set([
    'script',
    'style',
    'noscript',
    'template',
    'svg',
    'button',
    'input',
    'select',
    'textarea',
    'iframe',
    'object',
    'embed',
    'canvas',
    'audio',
    'video',
    'meta',
    'link',
    'title',
    'head'
  ]);

  const CLIPBOARD_BLOCK_TAGS = new Set([
    'p',
    'div',
    'section',
    'article',
    'main',
    'header',
    'footer',
    'aside',
    'nav',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'table',
    'hr'
  ]);

  function extractCodeBlockLangFromEl(el) {
    if (!el) return '';
    const dataLang = getAttrSafe(el, 'data-lang') || getAttrSafe(el, 'data-language');
    if (dataLang) return String(dataLang).trim();
    const cls = getAttrSafe(el, 'class') || (typeof el.className === 'string' ? el.className : '');
    const m = String(cls || '').match(/(?:^|\s)(?:language|lang)-([A-Za-z0-9_+#.-]+)/i);
    return m ? m[1] : '';
  }

  function extractClipboardCodeRawText(node) {
    if (!node) return '';
    if (node.nodeType === 3) {
      return String(node.nodeValue || '').replace(/\u200B/g, '');
    }
    if (node.nodeType !== 1) return '';
    const tag = String(node.tagName || '').toLowerCase();
    if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';
    if (tag === 'br') return '\n';
    let out = '';
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i += 1) {
      out += extractClipboardCodeRawText(children[i]);
    }
    return out;
  }

  function findFirstDescendantByTag(el, targetTag) {
    if (!el || !el.childNodes) return null;
    for (let i = 0; i < el.childNodes.length; i += 1) {
      const c = el.childNodes[i];
      if (!c || c.nodeType !== 1) continue;
      if (String(c.tagName || '').toLowerCase() === targetTag) return c;
      const found = findFirstDescendantByTag(c, targetTag);
      if (found) return found;
    }
    return null;
  }

  function collectTableRows(tableEl) {
    const rows = [];
    const walk = (node) => {
      if (!node || !node.childNodes) return;
      for (let i = 0; i < node.childNodes.length; i += 1) {
        const c = node.childNodes[i];
        if (!c || c.nodeType !== 1) continue;
        const tag = String(c.tagName || '').toLowerCase();
        if (tag === 'tr') {
          rows.push(c);
        } else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
          walk(c);
        }
      }
    };
    walk(tableEl);
    return rows;
  }

  function normalizeClipboardInlineText(str) {
    return String(str || '')
      .replace(/\u00A0/g, ' ')
      .replace(/\u200B/g, '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/ {2,}/g, ' ');
  }

  function wrapInlineToken(inner, prefix, suffix) {
    if (!inner) return '';
    const lead = (inner.match(/^(\s*)/) || ['', ''])[1];
    const trail = (inner.match(/(\s*)$/) || ['', ''])[1];
    const core = inner.slice(lead.length, inner.length - trail.length);
    if (!core) return inner;
    return lead + prefix + core + suffix + trail;
  }

  function hasBlockDescendantDirect(el) {
    const children = (el && el.childNodes) || [];
    for (let i = 0; i < children.length; i += 1) {
      const c = children[i];
      if (c && c.nodeType === 1 && CLIPBOARD_BLOCK_TAGS.has(String(c.tagName || '').toLowerCase())) {
        return true;
      }
    }
    return false;
  }

  function hasImageElement(node) {
    if (!node) return false;
    if (node.nodeType === 1) {
      const tag = String(node.tagName || '').toLowerCase();
      if (tag === 'img') return true;
      if (CLIPBOARD_SKIP_TAGS.has(tag)) return false;
    }
    const children = (node && node.childNodes) || [];
    for (let i = 0; i < children.length; i += 1) {
      if (hasImageElement(children[i])) return true;
    }
    return false;
  }

  function clipboardDomToMarkdown(rootEl) {
    const emptyRes = {
      markdown: '',
      plainText: '',
      hasStructured: false,
      hasOrderedList: false,
      hasImage: false
    };
    if (!rootEl) return emptyRes;
    if (hasImageElement(rootEl)) {
      return Object.assign({}, emptyRes, { hasImage: true });
    }

    const state = {
      hasStructured: false,
      hasOrderedList: false
    };

    const serializeInline = (node, plainMode) => {
      if (!node) return '';
      if (node.nodeType === 3) {
        return normalizeClipboardInlineText(node.nodeValue || '');
      }
      if (node.nodeType !== 1) return '';
      const tag = String(node.tagName || '').toLowerCase();
      if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';
      if (tag === 'br') return '\n';

      if (tag === 'code') {
        const raw = extractClipboardCodeRawText(node).replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n');
        if (!raw) return '';
        if (!plainMode) state.hasStructured = true;
        if (plainMode) return raw;
        const cleanCode = raw.replace(/\n+/g, ' ');
        if (cleanCode.indexOf('`') === -1) return '`' + cleanCode + '`';
        const pad = cleanCode.startsWith('`') || cleanCode.endsWith('`') ? ' ' : '';
        return '``' + pad + cleanCode + pad + '``';
      }

      let inner = '';
      const children = node.childNodes || [];
      for (let i = 0; i < children.length; i += 1) {
        inner += serializeInline(children[i], plainMode);
      }

      if (tag === 'a') {
        const href = sanitizeLinkHref(getAttrSafe(node, 'href'));
        const textTrim = inner.trim();
        if (!textTrim) return href || '';
        if (!href || plainMode) return inner;
        if (textTrim === href || textTrim === href.replace(/\/$/, '') || href === textTrim + '/') {
          return inner;
        }
        state.hasStructured = true;
        return '[' + textTrim + '](' + href + ')';
      }

      if (plainMode) return inner;

      if (tag === 'strong' || tag === 'b') {
        if (inner.trim()) state.hasStructured = true;
        return wrapInlineToken(inner, '**', '**');
      }
      if (tag === 'em' || tag === 'i') {
        if (inner.trim()) state.hasStructured = true;
        return wrapInlineToken(inner, '*', '*');
      }
      if (tag === 'del' || tag === 's' || tag === 'strike') {
        if (inner.trim()) state.hasStructured = true;
        return wrapInlineToken(inner, '~~', '~~');
      }
      return inner;
    };

    const serializeInlineList = (nodes, plainMode) => {
      let out = '';
      for (let i = 0; i < nodes.length; i += 1) {
        out += serializeInline(nodes[i], plainMode);
      }
      return out
        .split('\n')
        .map((line) => line.replace(/[ ]{2,}/g, ' ').trim())
        .join('\n')
        .trim();
    };

    const serializeList = (listEl, indentPrefix, plainMode) => {
      const listTag = String(listEl.tagName || '').toLowerCase();
      const isOrdered = listTag === 'ol';
      if (isOrdered) state.hasOrderedList = true;
      const startAttr = parseInt(getAttrSafe(listEl, 'start'), 10);
      let idx = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
      let lastChildIndent = indentPrefix + (isOrdered ? '   ' : '  ');
      const lines = [];
      const children = listEl.childNodes || [];

      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (!child || child.nodeType !== 1) continue;
        const cTag = String(child.tagName || '').toLowerCase();
        if (cTag === 'ul' || cTag === 'ol') {
          const nested = serializeList(child, lastChildIndent, plainMode);
          if (nested.length > 0) lines.push.apply(lines, nested);
          continue;
        }
        if (cTag !== 'li') continue;

        const itemParts = [];
        const inlineBuf = [];
        const nestedBlocks = [];

        const flushItemInline = () => {
          if (inlineBuf.length === 0) return;
          const text = serializeInlineList(inlineBuf, plainMode);
          inlineBuf.length = 0;
          if (text) itemParts.push(text);
        };

        const liChildren = child.childNodes || [];
        for (let j = 0; j < liChildren.length; j += 1) {
          const sub = liChildren[j];
          if (!sub) continue;
          if (sub.nodeType === 1) {
            const subTag = String(sub.tagName || '').toLowerCase();
            if (CLIPBOARD_SKIP_TAGS.has(subTag)) continue;
            if (subTag === 'ul' || subTag === 'ol') {
              flushItemInline();
              nestedBlocks.push({ type: 'list', el: sub });
              continue;
            }
            if (subTag === 'p' || subTag === 'div') {
              flushItemInline();
              if (hasBlockDescendantDirect(sub)) {
                const subLines = convertBlocks(sub, plainMode);
                if (subLines.length > 0) {
                  itemParts.push(subLines.join('\n'));
                }
              } else {
                const pText = serializeInlineList(sub.childNodes || [], plainMode);
                if (pText) itemParts.push(pText);
              }
              continue;
            }
            if (subTag === 'pre' || subTag === 'blockquote') {
              flushItemInline();
              const blk = convertSingleBlock(sub, plainMode);
              if (blk) itemParts.push(blk);
              continue;
            }
          }
          inlineBuf.push(sub);
        }
        flushItemInline();

        const marker = isOrdered ? idx + '. ' : '- ';
        const childIndent = indentPrefix + ' '.repeat(marker.length);
        lastChildIndent = childIndent;

        const bodyText = itemParts.join('\n').trim();
        if (bodyText) {
          if (!plainMode) state.hasStructured = true;
          const bodyLines = bodyText.split('\n');
          lines.push(indentPrefix + marker + bodyLines[0]);
          for (let k = 1; k < bodyLines.length; k += 1) {
            lines.push(childIndent + bodyLines[k]);
          }
          idx += 1;
        } else if (nestedBlocks.length > 0) {
          idx += 1;
        }

        for (let n = 0; n < nestedBlocks.length; n += 1) {
          const subLines = serializeList(nestedBlocks[n].el, childIndent, plainMode);
          if (subLines.length > 0) lines.push.apply(lines, subLines);
        }
      }
      return lines;
    };

    const convertSingleBlock = (el, plainMode) => {
      const tag = String(el.tagName || '').toLowerCase();
      if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';

      if (tag === 'pre') {
        const codeChild = findFirstDescendantByTag(el, 'code');
        const lang = extractCodeBlockLangFromEl(codeChild) || extractCodeBlockLangFromEl(el);
        const rawCode = extractClipboardCodeRawText(codeChild || el)
          .replace(/\r\n?/g, '\n')
          .replace(/^\n+|\n+$/g, '');
        if (!rawCode) return '';
        if (!plainMode) state.hasStructured = true;
        if (plainMode) return rawCode;
        const fence = rawCode.indexOf('```') !== -1 ? '~~~' : '```';
        return fence + lang + '\n' + rawCode + '\n' + fence;
      }

      if (/^h[1-6]$/.test(tag)) {
        const text = serializeInlineList(el.childNodes || [], plainMode).replace(/\n+/g, ' ').trim();
        if (!text) return '';
        if (!plainMode) state.hasStructured = true;
        if (plainMode) return text;
        const level = Number(tag.slice(1));
        return '#'.repeat(Math.min(6, Math.max(1, level))) + ' ' + text;
      }

      if (tag === 'blockquote') {
        const innerBlocks = convertBlocks(el, plainMode);
        if (innerBlocks.length === 0) return '';
        if (!plainMode) state.hasStructured = true;
        const joined = innerBlocks.join('\n');
        if (plainMode) return joined;
        return joined
          .split('\n')
          .map((l) => (l ? '> ' + l : '>'))
          .join('\n');
      }

      if (tag === 'ul' || tag === 'ol') {
        const listLines = serializeList(el, '', plainMode);
        return listLines.join('\n');
      }

      if (tag === 'table') {
        const trs = collectTableRows(el);
        if (trs.length === 0) return '';
        const matrix = [];
        for (let r = 0; r < trs.length; r += 1) {
          const cells = [];
          const trChildren = trs[r].childNodes || [];
          for (let c = 0; c < trChildren.length; c += 1) {
            const cell = trChildren[c];
            if (!cell || cell.nodeType !== 1) continue;
            const cTag = String(cell.tagName || '').toLowerCase();
            if (cTag !== 'th' && cTag !== 'td') continue;
            const val = serializeInlineList(cell.childNodes || [], plainMode)
              .replace(/\n+/g, ' ')
              .replace(/\|/g, '\\|')
              .trim();
            cells.push(val);
          }
          if (cells.length > 0) matrix.push(cells);
        }
        if (matrix.length === 0) return '';
        if (!plainMode) state.hasStructured = true;
        if (plainMode) {
          return matrix.map((row) => row.join(' | ')).join('\n');
        }
        const colCount = Math.max.apply(
          null,
          matrix.map((row) => row.length)
        );
        const padRow = (row) => {
          const out = row.slice();
          while (out.length < colCount) out.push('');
          return '| ' + out.join(' | ') + ' |';
        };
        const sep = '| ' + new Array(colCount).fill('---').join(' | ') + ' |';
        const tableLines = [padRow(matrix[0]), sep];
        for (let r = 1; r < matrix.length; r += 1) {
          tableLines.push(padRow(matrix[r]));
        }
        return tableLines.join('\n');
      }

      if (tag === 'hr') {
        if (!plainMode) state.hasStructured = true;
        return plainMode ? '---' : '---';
      }

      if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') {
        if (hasBlockDescendantDirect(el)) {
          return convertBlocks(el, plainMode).join('\n\n');
        }
        return serializeInlineList(el.childNodes || [], plainMode);
      }

      return serializeInlineList(el.childNodes || [], plainMode);
    };

    const convertBlocks = (container, plainMode) => {
      const blocks = [];
      const inlineBuf = [];
      const flushLoose = () => {
        if (inlineBuf.length === 0) return;
        const txt = serializeInlineList(inlineBuf, plainMode);
        inlineBuf.length = 0;
        if (txt) blocks.push(txt);
      };

      const children = (container && container.childNodes) || [];
      for (let i = 0; i < children.length; i += 1) {
        const c = children[i];
        if (!c) continue;
        if (c.nodeType === 3) {
          if (String(c.nodeValue || '').trim()) {
            inlineBuf.push(c);
          } else if (inlineBuf.length > 0) {
            inlineBuf.push(c);
          }
          continue;
        }
        if (c.nodeType !== 1) continue;
        const tag = String(c.tagName || '').toLowerCase();
        if (CLIPBOARD_SKIP_TAGS.has(tag)) continue;

        if (CLIPBOARD_BLOCK_TAGS.has(tag)) {
          flushLoose();
          if (
            (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') &&
            hasBlockDescendantDirect(c)
          ) {
            const subBlocks = convertBlocks(c, plainMode);
            for (let k = 0; k < subBlocks.length; k += 1) {
              if (subBlocks[k]) blocks.push(subBlocks[k]);
            }
          } else {
            const blk = convertSingleBlock(c, plainMode);
            if (blk) blocks.push(blk);
          }
        } else {
          inlineBuf.push(c);
        }
      }
      flushLoose();
      return blocks;
    };

    const mdBlocks = convertBlocks(rootEl, false);
    const markdown = mdBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    const plainBlocks = convertBlocks(rootEl, true);
    const plainText = plainBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();

    return {
      markdown,
      plainText,
      hasStructured: state.hasStructured,
      hasOrderedList: state.hasOrderedList,
      hasImage: false
    };
  }

  function clipboardHtmlToMarkdown(html, DomParserCtor) {
    const emptyRes = {
      markdown: '',
      plainText: '',
      hasStructured: false,
      hasOrderedList: false,
      hasImage: false
    };
    const rawHtml = String(html || '').trim();
    if (!rawHtml) return emptyRes;
    // 企信内部复制的图文混排（inner-img）或带 <img> 的片段交给企信原生通道处理
    if (/inner-img/i.test(rawHtml) || /<img(?:\s|>)/i.test(rawHtml)) {
      return Object.assign({}, emptyRes, { hasImage: true });
    }
    const ParserClass = DomParserCtor || (typeof DOMParser === 'function' ? DOMParser : null);
    if (!ParserClass) return emptyRes;
    try {
      const parsed = new ParserClass().parseFromString(rawHtml, 'text/html');
      if (!parsed || !parsed.body) return emptyRes;
      return clipboardDomToMarkdown(parsed.body);
    } catch (e) {
      return emptyRes;
    }
  }

  return {
    RED_ACCENT_HEX,
    EMPTY_DOC_JSON,
    DEFAULT_FONT_SIZE,
    MIN_FONT_SIZE,
    MAX_FONT_SIZE,
    TEXT_COLOR_PALETTE,
    clampFontSizeNumber,
    resolveTextColorHex,
    resolveTextColorId,
    resolveTextSizePx,
    resolveTextSizeNumber,
    resolveTextSizeId,
    sanitizeLinkHref,
    stripFormattingToPlain,
    buildSummaryTitle,
    analyzeRichText,
    parseInlineToNodes,
    parseMarksDoc,
    prepareMarkdownText,
    buildMarkdownDoc,
    buildHybridDoc,
    buildRtcPayload,
    formatSelectionText,
    escapeHtml,
    renderInlineMarkdownToHtml,
    markdownToWysiwygHtml,
    wysiwygDomToRichModel,
    buildRtcPayloadFromWysiwygDom,
    clipboardDomToMarkdown,
    clipboardHtmlToMarkdown
  };
})();
