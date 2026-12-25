import {
  DEFAULT_FONT_SIZE,
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
  clampFontSizeNumber
} from './qx-rich-font-size.mjs';

export { DEFAULT_FONT_SIZE, MIN_FONT_SIZE, MAX_FONT_SIZE, clampFontSizeNumber };

export const RED_ACCENT_HEX = '#EF4444';
export const EMPTY_DOC_JSON = JSON.stringify({ type: 'doc', content: [] });

// 三端（Web / iOS / Android）高对比度通用文字强调色板
export const TEXT_COLOR_PALETTE = [
  { id: 'red', label: '告警红', hex: '#EF4444', darkHex: '#F87171' },
  { id: 'orange', label: '纷享橙', hex: '#F97316', darkHex: '#FB923C' },
  { id: 'amber', label: '琥珀黄', hex: '#D97706', darkHex: '#FBBF24' },
  { id: 'green', label: '状态绿', hex: '#10B981', darkHex: '#34D399' },
  { id: 'blue', label: '信息蓝', hex: '#3B82F6', darkHex: '#60A5FA' },
  { id: 'purple', label: '重点紫', hex: '#8B5CF6', darkHex: '#A78BFA' }
];

const TEXT_COLOR_BY_ID = Object.create(null);
const TEXT_COLOR_BY_HEX = Object.create(null);
for (const c of TEXT_COLOR_PALETTE) {
  TEXT_COLOR_BY_ID[c.id] = c;
  TEXT_COLOR_BY_HEX[c.hex.toLowerCase()] = c;
  TEXT_COLOR_BY_HEX[c.darkHex.toLowerCase()] = c;
}

const LEGACY_SIZE_BY_ID = { normal: '', lg: '16px', xl: '19px' };
const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;

const FENCE_RE = /(?:^|\n)[ \t]*(?:```|~~~)/;
const INLINE_CODE_RE = /`[^`\n]+`/;
const HEADING_RE = /(?:^|\n)#{1,6}[ \t]+\S/;
const QUOTE_RE = /(?:^|\n)>[ \t]*\S/;
const LIST_LINE_RE = /(?:^|\n)[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/g;
const TABLE_RE = /(?:^|\n)\|[^\n]*\|[ \t]*\n\|?[ \t]*:?-{3,}:?[ \t]*\|/;
const STRONG_BOLD_RE = /\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*/;
const STRONG_STRIKE_RE = /~~[^\s~](?:[^~\n]*[^\s~])?~~/;
const STRONG_STYLE_RE = /==(?:\[[^\]\n]+\])?[^\s=](?:[^=\n]*[^\s=])?==/;
const STRONG_LINK_RE = /\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)/;

export function resolveTextColorHex(token) {
  const raw = String(token || '').trim().toLowerCase();
  if (!raw) return '';
  if (TEXT_COLOR_BY_ID[raw]) return TEXT_COLOR_BY_ID[raw].hex;
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
  const rgbMatch = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/);
  if (rgbMatch) {
    const hex = [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `#${hex}`;
  }
  return '';
}

export function resolveTextColorId(hexOrId) {
  const raw = String(hexOrId || '').trim().toLowerCase();
  if (!raw) return '';
  if (TEXT_COLOR_BY_ID[raw]) return raw;
  if (TEXT_COLOR_BY_HEX[raw]) return TEXT_COLOR_BY_HEX[raw].id;
  return '';
}

export function resolveTextSizePx(token) {
  if (token === null || token === undefined) return '';
  const raw = String(token).trim().toLowerCase();
  if (!raw || raw === 'normal') return '';
  if (Object.prototype.hasOwnProperty.call(LEGACY_SIZE_BY_ID, raw)) {
    return LEGACY_SIZE_BY_ID[raw];
  }
  const m = raw.match(/^(\d{1,2}(?:\.\d+)?)(?:px)?$/);
  if (m) {
    const n = Math.round(Number(m[1]));
    if (n >= MIN_FONT_SIZE && n <= MAX_FONT_SIZE) {
      return n === DEFAULT_FONT_SIZE ? '' : `${n}px`;
    }
  }
  return '';
}

export function resolveTextSizeNumber(token) {
  const px = resolveTextSizePx(token);
  if (!px) return DEFAULT_FONT_SIZE;
  return parseInt(px, 10) || DEFAULT_FONT_SIZE;
}

export function sanitizeLinkHref(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (SAFE_URL_RE.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseStyleSpecHeader(specStr) {
  const tokens = String(specStr || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  let colorHex = '';
  let fontSize = '';
  for (const t of tokens) {
    const sz = resolveTextSizePx(t);
    if (sz) {
      fontSize = sz;
      continue;
    }
    const hx = resolveTextColorHex(t);
    if (hx) {
      colorHex = hx;
    }
  }
  return { colorHex, fontSize };
}

function buildStyleSpecTag(colorHex, fontSizePx) {
  const cId = resolveTextColorId(colorHex);
  const cHex = resolveTextColorHex(colorHex);
  const sPx = resolveTextSizePx(fontSizePx);
  const parts = [];
  if (cId) parts.push(cId);
  else if (cHex) parts.push(cHex);
  if (sPx) parts.push(sPx);
  if (parts.length === 0) return '';
  return `[${parts.join(',')}]`;
}

export function hasRichMarkdownSyntax(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return false;
  const listMatches = text.match(LIST_LINE_RE) || [];
  return (
    FENCE_RE.test(text) ||
    INLINE_CODE_RE.test(text) ||
    HEADING_RE.test(text) ||
    QUOTE_RE.test(text) ||
    TABLE_RE.test(text) ||
    listMatches.length >= 2 ||
    STRONG_BOLD_RE.test(text) ||
    STRONG_STRIKE_RE.test(text) ||
    STRONG_STYLE_RE.test(text) ||
    STRONG_LINK_RE.test(text)
  );
}

// ---------- Tiptap JSON -> RTC V2 Serializer ----------

function extractNormalizedTextStyle(marks) {
  if (!Array.isArray(marks)) return null;
  let color = '';
  let fontSize = '';
  for (const m of marks) {
    if (!m || m.type !== 'textStyle' || !m.attrs) continue;
    const c = resolveTextColorHex(m.attrs.color);
    const sz = resolveTextSizePx(m.attrs.fontSize);
    if (c) color = c;
    if (sz) fontSize = sz;
  }
  if (!color && !fontSize) return null;
  const out = {};
  if (color) out.color = color;
  if (fontSize) out.fontSize = fontSize;
  return out;
}

function convertMarksToRtc(marks, options = {}) {
  const { forceBold = false, defaultFontSize = '' } = options;
  const out = [];
  const seenSimple = new Set();
  let linkHref = '';
  const tsAttrs = {};

  if (forceBold) {
    seenSimple.add('bold');
    out.push({ type: 'bold' });
  }

  if (Array.isArray(marks)) {
    for (const m of marks) {
      if (!m || !m.type) continue;
      if (m.type === 'bold' || m.type === 'italic' || m.type === 'strike') {
        if (!seenSimple.has(m.type)) {
          seenSimple.add(m.type);
          out.push({ type: m.type });
        }
      } else if (m.type === 'link') {
        const href = sanitizeLinkHref(m.attrs && m.attrs.href);
        if (href) linkHref = href;
      } else if (m.type === 'textStyle' && m.attrs) {
        const c = resolveTextColorHex(m.attrs.color);
        const sz = resolveTextSizePx(m.attrs.fontSize);
        if (c) tsAttrs.color = c;
        if (sz) tsAttrs.fontSize = sz;
      }
    }
  }

  if (defaultFontSize && !tsAttrs.fontSize) {
    tsAttrs.fontSize = defaultFontSize;
  }

  if (linkHref) {
    out.push({
      type: 'link',
      attrs: { href: linkHref, target: '_blank' },
      attrsForMobile: { href: linkHref, target: '_blank' }
    });
  }

  if (Object.keys(tsAttrs).length > 0) {
    out.push({
      type: 'textStyle',
      attrs: tsAttrs,
      attrsForMobile: { ...tsAttrs }
    });
  }

  return out;
}

function pushMergedRtcTextNode(nodes, text, marks) {
  if (!text) return;
  const marksKey = JSON.stringify(marks || []);
  const last = nodes.length > 0 ? nodes[nodes.length - 1] : null;
  if (last && last.type === 'text' && JSON.stringify(last.marks || []) === marksKey) {
    last.text += text;
    return;
  }
  const node = { type: 'text', text };
  if (marks && marks.length > 0) node.marks = marks;
  nodes.push(node);
}

// 将单个 Tiptap 块节点的 inline 内容转换为一个或多个 RTC V2 Marks 段落（遇 hardBreak 自动拆段）
function convertInlineBlockToRtcParagraphs(blockNode, options = {}) {
  const paragraphs = [];
  let currentNodes = [];

  const flushParagraph = () => {
    paragraphs.push({
      type: 'paragraph',
      content: currentNodes.length > 0 ? currentNodes : [{ type: 'text', text: ' ' }]
    });
    currentNodes = [];
  };

  const content = Array.isArray(blockNode && blockNode.content) ? blockNode.content : [];
  for (const child of content) {
    if (!child) continue;
    if (child.type === 'hardBreak') {
      flushParagraph();
      continue;
    }
    if (child.type === 'text' && typeof child.text === 'string') {
      const rtcMarks = convertMarksToRtc(child.marks, options);
      const parts = child.text.replace(/\r\n?/g, '\n').split('\n');
      for (let i = 0; i < parts.length; i += 1) {
        if (parts[i]) pushMergedRtcTextNode(currentNodes, parts[i], rtcMarks);
        if (i < parts.length - 1) flushParagraph();
      }
    }
  }

  flushParagraph();
  return paragraphs;
}

function nodeHasTextStyle(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'text' && extractNormalizedTextStyle(node.marks)) return true;
  if (Array.isArray(node.content)) {
    return node.content.some((c) => nodeHasTextStyle(c));
  }
  return false;
}

function nodeHasInlineCode(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'text' && Array.isArray(node.marks)) {
    if (node.marks.some((m) => m && m.type === 'code')) return true;
  }
  if (Array.isArray(node.content)) {
    return node.content.some((c) => nodeHasInlineCode(c));
  }
  return false;
}

export function analyzeTiptapDoc(docJson) {
  let hasMarkdownNodes = false;
  let hasStyledText = false;
  let hasBasicMarks = false;
  const plainParts = [];

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (
      node.type === 'codeBlock' ||
      node.type === 'bulletList' ||
      node.type === 'orderedList' ||
      node.type === 'blockquote' ||
      node.type === 'heading'
    ) {
      hasMarkdownNodes = true;
    }
    if (node.type === 'hardBreak') {
      plainParts.push('\n');
    }
    if (node.type === 'text') {
      if (typeof node.text === 'string') plainParts.push(node.text);
      if (Array.isArray(node.marks)) {
        for (const m of node.marks) {
          if (!m || !m.type) continue;
          if (m.type === 'code') hasMarkdownNodes = true;
          else if (m.type === 'textStyle') {
            if (extractNormalizedTextStyle([m])) hasStyledText = true;
          } else if (m.type === 'bold' || m.type === 'italic' || m.type === 'strike' || m.type === 'link') {
            hasBasicMarks = true;
          }
        }
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
        if (child && (child.type === 'paragraph' || child.type === 'heading' || child.type === 'codeBlock')) {
          plainParts.push('\n');
        }
      }
    }
  };

  walk(docJson);
  const plainSample = plainParts.join('');
  if (TABLE_RE.test(plainSample)) {
    hasMarkdownNodes = true;
  }
  return {
    hasMarkdownNodes,
    hasStyledText,
    hasBasicMarks,
    hasRich: hasMarkdownNodes || hasStyledText || hasBasicMarks,
    suggestedEngine: hasMarkdownNodes ? 'markdown' : 'marks'
  };
}

// ---------- Tiptap JSON -> Plain Text & Markdown ----------

function wrapInlineToken(inner, prefix, suffix) {
  if (!inner) return '';
  const lead = (inner.match(/^(\s*)/) || ['', ''])[1];
  const trail = (inner.match(/(\s*)$/) || ['', ''])[1];
  const core = inner.slice(lead.length, inner.length - trail.length);
  if (!core) return inner;
  return `${lead}${prefix}${core}${suffix}${trail}`;
}

function serializeInlineNodeToMarkdown(node, { includeStyleTags = true, plain = false } = {}) {
  if (!node) return '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type !== 'text' || typeof node.text !== 'string') return '';

  const text = node.text;
  if (plain || !Array.isArray(node.marks) || node.marks.length === 0) {
    return text;
  }

  let hasCode = false;
  let hasBold = false;
  let hasItalic = false;
  let hasStrike = false;
  let linkHref = '';
  const ts = extractNormalizedTextStyle(node.marks);

  for (const m of node.marks) {
    if (!m || !m.type) continue;
    if (m.type === 'code') hasCode = true;
    else if (m.type === 'bold') hasBold = true;
    else if (m.type === 'italic') hasItalic = true;
    else if (m.type === 'strike') hasStrike = true;
    else if (m.type === 'link') {
      const href = sanitizeLinkHref(m.attrs && m.attrs.href);
      if (href) linkHref = href;
    }
  }

  let out = text;
  if (hasCode) {
    if (out.includes('`')) {
      const pad = out.startsWith('`') || out.endsWith('`') ? ' ' : '';
      out = `\`\`${pad}${out}${pad}\`\``;
    } else {
      out = `\`${out}\``;
    }
    if (linkHref) out = `[${out}](${linkHref})`;
    return out;
  }

  if (hasBold) out = wrapInlineToken(out, '**', '**');
  if (hasItalic) out = wrapInlineToken(out, '*', '*');
  if (hasStrike) out = wrapInlineToken(out, '~~', '~~');

  if (ts && includeStyleTags) {
    const tag = buildStyleSpecTag(ts.color, ts.fontSize);
    if (tag) {
      out = wrapInlineToken(out, `==${tag}`, '==');
    }
  }

  if (linkHref) {
    const lead = (out.match(/^(\s*)/) || ['', ''])[1];
    const trail = (out.match(/(\s*)$/) || ['', ''])[1];
    const core = out.slice(lead.length, out.length - trail.length);
    if (core) out = `${lead}[${core}](${linkHref})${trail}`;
  }

  return out;
}

function serializeInlineChildren(children, opts) {
  if (!Array.isArray(children) || children.length === 0) return '';
  return children.map((c) => serializeInlineNodeToMarkdown(c, opts)).join('');
}

function serializeListNode(listNode, indentPrefix, opts) {
  const isOrdered = listNode.type === 'orderedList';
  const start = Number(listNode.attrs && listNode.attrs.start);
  let index = Number.isFinite(start) && start > 0 ? Math.floor(start) : 1;
  const lines = [];
  const items = Array.isArray(listNode.content) ? listNode.content : [];

  for (const item of items) {
    if (!item || item.type !== 'listItem') continue;
    const marker = opts.plain ? '' : isOrdered ? `${index}. ` : '- ';
    const childIndent = opts.plain ? indentPrefix : indentPrefix + ' '.repeat(marker.length);
    const subBlocks = Array.isArray(item.content) ? item.content : [];
    let firstWritten = false;

    for (const sub of subBlocks) {
      if (!sub) continue;
      if (sub.type === 'bulletList' || sub.type === 'orderedList') {
        const nested = serializeListNode(sub, childIndent, opts);
        lines.push(...nested);
        continue;
      }
      const rendered = serializeBlockNodeToMarkdown(sub, opts);
      if (rendered === null) continue;
      const subLines = rendered.split('\n');
      for (let i = 0; i < subLines.length; i += 1) {
        if (!firstWritten) {
          lines.push(indentPrefix + marker + subLines[i]);
          firstWritten = true;
        } else {
          lines.push(childIndent + subLines[i]);
        }
      }
    }

    if (!firstWritten && !opts.plain) {
      lines.push(indentPrefix + marker.trimEnd());
    }
    index += 1;
  }

  return lines;
}

function serializeBlockNodeToMarkdown(node, opts) {
  if (!node || typeof node !== 'object') return null;

  if (node.type === 'paragraph') {
    return serializeInlineChildren(node.content, opts);
  }

  if (node.type === 'heading') {
    const level = Math.max(1, Math.min(6, Number(node.attrs && node.attrs.level) || 1));
    const inner = serializeInlineChildren(node.content, opts).replace(/\n+/g, ' ').trim();
    if (!inner) return '';
    return opts.plain ? inner : `${'#'.repeat(level)} ${inner}`;
  }

  if (node.type === 'codeBlock') {
    const lang = String((node.attrs && node.attrs.language) || '').trim();
    const rawCode = Array.isArray(node.content)
      ? node.content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join('')
      : '';
    if (opts.plain) return rawCode;
    const fence = rawCode.includes('```') ? '~~~' : '```';
    return `${fence}${lang}\n${rawCode}\n${fence}`;
  }

  if (node.type === 'blockquote') {
    const innerBlocks = Array.isArray(node.content) ? node.content : [];
    const rendered = innerBlocks
      .map((b) => serializeBlockNodeToMarkdown(b, opts))
      .filter((s) => s !== null)
      .join('\n\n');
    if (!rendered) return '';
    if (opts.plain) return rendered;
    return rendered
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
  }

  if (node.type === 'bulletList' || node.type === 'orderedList') {
    return serializeListNode(node, '', opts).join('\n');
  }

  return null;
}

export function tiptapJsonToMarkdown(docJson, options = {}) {
  const opts = {
    includeStyleTags: options.includeStyleTags !== false,
    plain: false
  };
  const compactBlocks = Boolean(options.compactBlocks);
  const blocks = Array.isArray(docJson && docJson.content) ? docJson.content : [];
  const entries = [];
  for (const block of blocks) {
    const rendered = serializeBlockNodeToMarkdown(block, opts);
    if (rendered !== null) {
      entries.push({
        type: (block && block.type) || '',
        text: rendered
      });
    }
  }
  if (!compactBlocks) {
    return entries.map((e) => e.text).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const isListType = (t) => t === 'bulletList' || t === 'orderedList';
  const filtered = entries.filter((e, idx) => {
    if (e.text.trim() !== '') return true;
    const prev = idx > 0 ? entries[idx - 1] : null;
    const next = idx + 1 < entries.length ? entries[idx + 1] : null;
    if ((prev && isListType(prev.type)) || (next && isListType(next.type))) {
      return false;
    }
    return true;
  });
  while (filtered.length > 0 && filtered[0].text.trim() === '') filtered.shift();
  while (filtered.length > 0 && filtered[filtered.length - 1].text.trim() === '') filtered.pop();
  return filtered.map((e) => e.text).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function tiptapJsonToPlainText(docJson) {
  const opts = { includeStyleTags: false, plain: true };
  const blocks = Array.isArray(docJson && docJson.content) ? docJson.content : [];
  const parts = [];
  for (const block of blocks) {
    const rendered = serializeBlockNodeToMarkdown(block, opts);
    if (rendered !== null) parts.push(rendered);
  }
  return parts.join('\n').replace(/\r\n?/g, '\n').trim();
}

export function buildSummaryTitle(rawText) {
  const plain = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!plain) return '富文本';
  let title = plain.length > 14 ? `${plain.slice(0, 14)}…` : plain;
  // 后端模板会自动拼成「你发出一条%s消息」，去掉末尾「消息」防叠字
  if (title.endsWith('消息') && title.length > 2) {
    title = title.slice(0, -2);
  }
  return title || '富文本';
}

// ---------- Build Exact Fxiaoke RTC V2 Envelope ----------

function buildPureMarksRtcDoc(docJson) {
  const blocks = Array.isArray(docJson && docJson.content) ? docJson.content : [];
  const paragraphs = [];

  for (const block of blocks) {
    if (!block) continue;
    if (block.type === 'paragraph') {
      paragraphs.push(...convertInlineBlockToRtcParagraphs(block));
    } else if (block.type === 'heading') {
      const level = Math.max(1, Math.min(3, Number(block.attrs && block.attrs.level) || 1));
      const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
      paragraphs.push(
        ...convertInlineBlockToRtcParagraphs(block, {
          forceBold: true,
          defaultFontSize: headingPx
        })
      );
    } else {
      const text = serializeBlockNodeToMarkdown(block, { includeStyleTags: false, plain: true }) || '';
      const lines = text.split('\n');
      for (const line of lines) {
        paragraphs.push({
          type: 'paragraph',
          content: [{ type: 'text', text: line || ' ' }]
        });
      }
    }
  }

  // 去除末尾多余空段
  while (
    paragraphs.length > 1 &&
    paragraphs[paragraphs.length - 1].content.length === 1 &&
    paragraphs[paragraphs.length - 1].content[0].text === ' '
  ) {
    paragraphs.pop();
  }

  return {
    type: 'doc',
    content: paragraphs.length > 0 ? paragraphs : [{ type: 'paragraph', content: [{ type: 'text', text: ' ' }] }]
  };
}

const TABLE_ROW_RE = /^[ \t]*\|.*\|[ \t]*$/;
const TABLE_SEP_RE = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/;

function joinMarkdownChunks(chunks) {
  let out = '';
  for (let i = 0; i < chunks.length; i += 1) {
    const cur = chunks[i];
    if (!out) {
      out = cur;
      continue;
    }
    const prevLastLine = out.slice(out.lastIndexOf('\n') + 1);
    const nlIdx = cur.indexOf('\n');
    const curFirstLine = nlIdx === -1 ? cur : cur.slice(0, nlIdx);
    const sep = TABLE_ROW_RE.test(prevLastLine) && TABLE_ROW_RE.test(curFirstLine) ? '\n' : '\n\n';
    out += sep + cur;
  }
  return out.replace(/\n{3,}/g, '\n\n');
}

function buildHybridRtcDoc(docJson, { stripStylesToMd = false } = {}) {
  const blocks = Array.isArray(docJson && docJson.content) ? docJson.content : [];
  const rtcParagraphs = [];
  let mdBuffer = [];

  const flushMdBuffer = () => {
    while (mdBuffer.length > 0 && !mdBuffer[0].trim()) mdBuffer.shift();
    while (mdBuffer.length > 0 && !mdBuffer[mdBuffer.length - 1].trim()) mdBuffer.pop();
    if (mdBuffer.length === 0) return;
    const chunk = joinMarkdownChunks(mdBuffer);
    rtcParagraphs.push({
      type: 'paragraph',
      content: [{ type: 'text', text: chunk, supportMarkdown: true }]
    });
    mdBuffer = [];
  };

  for (const block of blocks) {
    if (!block) continue;

    // 彩色/自定义字号标题 -> Marks 段落（加粗 + 标题字号 + 三端真彩色）
    if (!stripStylesToMd && block.type === 'heading' && nodeHasTextStyle(block)) {
      flushMdBuffer();
      const level = Math.max(1, Math.min(3, Number(block.attrs && block.attrs.level) || 1));
      const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
      rtcParagraphs.push(
        ...convertInlineBlockToRtcParagraphs(block, {
          forceBold: true,
          defaultFontSize: headingPx
        })
      );
      continue;
    }

    // 彩色/自定义字号普通段落 -> Marks 段落（保留三端真彩色与字号）
    if (!stripStylesToMd && block.type === 'paragraph' && nodeHasTextStyle(block)) {
      flushMdBuffer();
      rtcParagraphs.push(...convertInlineBlockToRtcParagraphs(block));
      continue;
    }

    // 其余块（codeBlock / bulletList / orderedList / blockquote / 纯 heading / 普通 paragraph）-> Markdown 块
    const md = serializeBlockNodeToMarkdown(block, { includeStyleTags: false, plain: false });
    if (md !== null) {
      mdBuffer.push(md);
    }
  }

  flushMdBuffer();

  if (rtcParagraphs.length === 0) {
    const fallbackMd = tiptapJsonToMarkdown(docJson, { includeStyleTags: false });
    return {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: fallbackMd || ' ', supportMarkdown: true }]
        }
      ]
    };
  }

  return { type: 'doc', content: rtcParagraphs };
}

export function buildRtcPayloadFromTiptapJson(docJson, forcedEngine) {
  if (!docJson || typeof docJson !== 'object') return null;
  const plainText = tiptapJsonToPlainText(docJson);
  if (!plainText) return null;

  const analysis = analyzeTiptapDoc(docJson);
  const engine =
    forcedEngine === 'markdown' || forcedEngine === 'marks'
      ? forcedEngine
      : analysis.suggestedEngine;

  const rtcDoc =
    engine === 'markdown'
      ? buildHybridRtcDoc(docJson)
      : buildPureMarksRtcDoc(docJson);

  const summaryTitle = buildSummaryTitle(plainText);
  return {
    engine,
    summaryTitle,
    isHybrid:
      engine === 'markdown' &&
      rtcDoc.content.some(
        (p) =>
          Array.isArray(p.content) &&
          p.content.some((c) => Array.isArray(c.marks) && c.marks.some((m) => m.type === 'textStyle'))
      ),
    payload: {
      mockText: true,
      disableGlobalUrl: true,
      version: 'V2',
      link: '',
      mobileLink: '',
      header: {
        hide: true,
        headerBizTitle: summaryTitle,
        content: EMPTY_DOC_JSON
      },
      body: {
        hasRichText: true,
        content: JSON.stringify(rtcDoc)
      },
      footer: {
        hide: true,
        content: EMPTY_DOC_JSON
      }
    }
  };
}

// ---------- Markdown -> Tiptap HTML (Round-Trip & Paste) ----------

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

export function renderInlineMarkdownToHtml(rawStr, depth = 0) {
  const str = String(rawStr || '');
  if (!str) return '';
  if (depth > 5) return escapeHtml(str);

  let out = '';
  let i = 0;
  const len = str.length;

  while (i < len) {
    const ch = str[i];

    // 1) 行内代码 `code` 或 ``code``
    if (ch === '`') {
      const doubleTick = str[i + 1] === '`';
      const delim = doubleTick ? '``' : '`';
      const end = str.indexOf(delim, i + delim.length);
      if (end > i + delim.length) {
        let codeText = str.slice(i + delim.length, end);
        if (doubleTick && codeText.startsWith(' ') && codeText.endsWith(' ') && codeText.length >= 2) {
          codeText = codeText.slice(1, -1);
        }
        out += `<code>${escapeHtml(codeText)}</code>`;
        i = end + delim.length;
        continue;
      }
    }

    // 2) 超链接 [label](url)
    if (ch === '[') {
      const closeBracket = str.indexOf(']', i + 1);
      if (closeBracket > i + 1 && str[closeBracket + 1] === '(') {
        const closeParen = str.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = str.slice(i + 1, closeBracket);
          const href = sanitizeLinkHref(str.slice(closeBracket + 2, closeParen));
          if (href && !/\n/.test(label)) {
            out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${renderInlineMarkdownToHtml(label, depth + 1)}</a>`;
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 3) 强调色/字号 ==text== 或 ==[color,16px]text==
    if (ch === '=' && str[i + 1] === '=' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '=') {
      const end = findClosingDelim(str, i + 2, '==');
      if (end > i + 2) {
        const rawInner = str.slice(i + 2, end);
        const specMatch = rawInner.match(/^\[([a-zA-Z0-9#,_ -]+)\](.+)$/);
        let colorHex = '';
        let fontSize = '';
        let inner = rawInner;
        let legacyRedBold = false;
        if (specMatch) {
          const parsed = parseStyleSpecHeader(specMatch[1]);
          if (parsed.colorHex || parsed.fontSize) {
            colorHex = parsed.colorHex;
            fontSize = parsed.fontSize;
            inner = specMatch[2];
          } else {
            colorHex = RED_ACCENT_HEX;
            legacyRedBold = true;
          }
        } else {
          colorHex = RED_ACCENT_HEX;
          legacyRedBold = true;
        }
        const styles = [];
        if (colorHex) styles.push(`color: ${colorHex}`);
        if (fontSize) styles.push(`font-size: ${fontSize}`);
        const renderedInner = renderInlineMarkdownToHtml(inner, depth + 1);
        const wrapped = legacyRedBold ? `<strong>${renderedInner}</strong>` : renderedInner;
        out += styles.length > 0 ? `<span style="${styles.join('; ')}">${wrapped}</span>` : wrapped;
        i = end + 2;
        continue;
      }
    }

    // 4) 加粗 **text**
    if (ch === '*' && str[i + 1] === '*' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '*') {
      const end = findClosingDelim(str, i + 2, '**');
      if (end > i + 2) {
        out += `<strong>${renderInlineMarkdownToHtml(str.slice(i + 2, end), depth + 1)}</strong>`;
        i = end + 2;
        continue;
      }
    }

    // 5) 删除线 ~~text~~
    if (ch === '~' && str[i + 1] === '~' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '~') {
      const end = findClosingDelim(str, i + 2, '~~');
      if (end > i + 2) {
        out += `<s>${renderInlineMarkdownToHtml(str.slice(i + 2, end), depth + 1)}</s>`;
        i = end + 2;
        continue;
      }
    }

    // 6) 斜体 *text*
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
        out += `<em>${renderInlineMarkdownToHtml(str.slice(i + 1, end), depth + 1)}</em>`;
        i = end + 1;
        continue;
      }
    }

    out += escapeHtml(ch);
    i += 1;
  }

  return out;
}

function getIndentWidth(line) {
  let w = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === ' ') w += 1;
    else if (line[i] === '\t') w += 2;
    else break;
  }
  return w;
}

function matchListLine(line) {
  const ul = line.match(/^([ \t]*)[-*+][ \t]+(.*)$/);
  if (ul) return { type: 'ul', indent: getIndentWidth(ul[1]), content: ul[2], start: 1 };
  const ol = line.match(/^([ \t]*)(\d+)\.[ \t]+(.*)$/);
  if (ol) return { type: 'ol', indent: getIndentWidth(ol[1]), content: ol[3], start: Number(ol[2]) || 1 };
  return null;
}

function renderListLinesToHtml(lines, startIdx) {
  const first = matchListLine(lines[startIdx]);
  const listType = first.type;
  const baseIndent = first.indent;
  const startAttr = listType === 'ol' && first.start !== 1 ? ` start="${first.start}"` : '';
  const items = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      break;
    }
    const m = matchListLine(line);
    if (!m || m.indent < baseIndent || (m.indent === baseIndent && m.type !== listType)) {
      break;
    }
    if (m.indent > baseIndent) {
      // 孤立缩进行，并入上一个 li
      if (items.length > 0) {
        const nested = renderListLinesToHtml(lines, i);
        items[items.length - 1].nested.push(nested.html);
        i = nested.nextIdx;
        continue;
      }
      break;
    }

    const item = { content: m.content, nested: [] };
    i += 1;

    while (i < lines.length) {
      const next = lines[i];
      if (!next.trim()) break;
      const nm = matchListLine(next);
      if (nm && nm.indent > baseIndent) {
        const nested = renderListLinesToHtml(lines, i);
        item.nested.push(nested.html);
        i = nested.nextIdx;
        continue;
      }
      if (nm && nm.indent <= baseIndent) break;
      const nextIndent = getIndentWidth(next);
      if (nextIndent > baseIndent) {
        item.content += `\n${next.trim()}`;
        i += 1;
        continue;
      }
      break;
    }

    items.push(item);
  }

  const body = items
    .map((it) => {
      const pLines = it.content
        .split('\n')
        .map((l) => renderInlineMarkdownToHtml(l))
        .join('<br>');
      return `<li><p>${pLines}</p>${it.nested.join('')}</li>`;
    })
    .join('');

  return {
    html: `<${listType}${startAttr}>${body}</${listType}>`,
    nextIdx: i
  };
}

export function markdownToTiptapHtml(rawMd) {
  const normalized = String(rawMd || '').replace(/\r\n?/g, '\n');
  if (!normalized) return '<p></p>';
  const lines = normalized.split('\n');
  const htmlParts = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1) 代码块 ``` / ~~~
    const fenceMatch = line.match(/^[ \t]*(```|~~~)([A-Za-z0-9_+#.-]*)[ \t]*$/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const lang = fenceMatch[2] || '';
      const codeLines = [];
      i += 1;
      while (i < lines.length) {
        if (new RegExp(`^[ \\t]*${marker}[ \\t]*$`).test(lines[i])) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      htmlParts.push(`<pre><code${cls}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // 2) 空行跳过（避免块间产生过多空白段落）
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 3) 标题 # ~ ######（Tiptap 启用 1~3 级，4~6 降级为 h3）
    const headingMatch = line.match(/^(#{1,6})[ \t]+(.+)$/);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length);
      htmlParts.push(`<h${level}>${renderInlineMarkdownToHtml(headingMatch[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // 4) 引用块 >
    if (/^[ \t]*>(?:[ \t]|$)/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^[ \t]*>(?:[ \t]|$)/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^[ \t]*>[ \t]?/, ''));
        i += 1;
      }
      const inner = markdownToTiptapHtml(quoteLines.join('\n'));
      htmlParts.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // 5) 列表 - / * / + / 1.
    if (matchListLine(line)) {
      const rendered = renderListLinesToHtml(lines, i);
      htmlParts.push(rendered.html);
      i = rendered.nextIdx;
      continue;
    }

    // 5.5) GFM Markdown 表格：整表收敛到同一段落并以 <br> 分隔，确保 Tiptap 序列化时行间保留单换行
    if (
      TABLE_ROW_RE.test(line) &&
      i + 1 < lines.length &&
      TABLE_SEP_RE.test(lines[i + 1])
    ) {
      const tableLines = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && TABLE_ROW_RE.test(lines[i])) {
        tableLines.push(lines[i]);
        i += 1;
      }
      htmlParts.push(`<p>${tableLines.map((l) => escapeHtml(l)).join('<br>')}</p>`);
      continue;
    }

    // 6) 普通段落
    const pHtml = renderInlineMarkdownToHtml(line);
    htmlParts.push(`<p>${pHtml}</p>`);
    i += 1;
  }

  return htmlParts.length > 0 ? htmlParts.join('') : '<p></p>';
}

// ---------- Clipboard Rich HTML -> Markdown ----------

const CLIPBOARD_SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'template', 'svg', 'button', 'input',
  'select', 'textarea', 'iframe', 'object', 'embed', 'canvas', 'audio',
  'video', 'meta', 'link', 'title', 'head'
]);

const CLIPBOARD_BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'nav',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre',
  'table', 'hr'
]);

function getAttrSafe(el, name) {
  if (!el || typeof el.getAttribute !== 'function') return '';
  return el.getAttribute(name) || '';
}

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
  if (node.nodeType === 3) return String(node.nodeValue || '').replace(/\u200B/g, '');
  if (node.nodeType !== 1) return '';
  const tag = String(node.tagName || '').toLowerCase();
  if (CLIPBOARD_SKIP_TAGS.has(tag)) return '';
  if (tag === 'br') return '\n';
  let out = '';
  for (const child of node.childNodes || []) {
    out += extractClipboardCodeRawText(child);
  }
  return out;
}

function findFirstDescendantByTag(el, targetTag) {
  if (!el || !el.childNodes) return null;
  for (const c of el.childNodes) {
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
    for (const c of node.childNodes) {
      if (!c || c.nodeType !== 1) continue;
      const tag = String(c.tagName || '').toLowerCase();
      if (tag === 'tr') rows.push(c);
      else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') walk(c);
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

function hasBlockDescendantDirect(el) {
  for (const c of (el && el.childNodes) || []) {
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
  for (const c of (node && node.childNodes) || []) {
    if (hasImageElement(c)) return true;
  }
  return false;
}

export function clipboardDomToMarkdown(rootEl) {
  const emptyRes = { markdown: '', plainText: '', hasStructured: false, hasOrderedList: false, hasImage: false };
  if (!rootEl) return emptyRes;
  if (hasImageElement(rootEl)) return { ...emptyRes, hasImage: true };

  const state = { hasStructured: false, hasOrderedList: false };

  const serializeInline = (node, plainMode) => {
    if (!node) return '';
    if (node.nodeType === 3) return normalizeClipboardInlineText(node.nodeValue || '');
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
      if (!cleanCode.includes('`')) return `\`${cleanCode}\``;
      const pad = cleanCode.startsWith('`') || cleanCode.endsWith('`') ? ' ' : '';
      return `\`\`${pad}${cleanCode}${pad}\`\``;
    }

    let inner = '';
    for (const c of node.childNodes || []) {
      inner += serializeInline(c, plainMode);
    }

    if (tag === 'a') {
      const href = sanitizeLinkHref(getAttrSafe(node, 'href'));
      const textTrim = inner.trim();
      if (!textTrim) return href || '';
      if (!href || plainMode) return inner;
      if (textTrim === href || textTrim === href.replace(/\/$/, '') || href === `${textTrim}/`) return inner;
      state.hasStructured = true;
      return `[${textTrim}](${href})`;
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

  const serializeInlineList = (nodes, plainMode) =>
    Array.from(nodes || [])
      .map((n) => serializeInline(n, plainMode))
      .join('')
      .split('\n')
      .map((line) => line.replace(/[ ]{2,}/g, ' ').trim())
      .join('\n')
      .trim();

  const serializeList = (listEl, indentPrefix, plainMode) => {
    const isOrdered = String(listEl.tagName || '').toLowerCase() === 'ol';
    if (isOrdered) state.hasOrderedList = true;
    const startAttr = parseInt(getAttrSafe(listEl, 'start'), 10);
    let idx = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
    let lastChildIndent = indentPrefix + (isOrdered ? '   ' : '  ');
    const lines = [];

    for (const child of listEl.childNodes || []) {
      if (!child || child.nodeType !== 1) continue;
      const cTag = String(child.tagName || '').toLowerCase();
      if (cTag === 'ul' || cTag === 'ol') {
        lines.push(...serializeList(child, lastChildIndent, plainMode));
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

      for (const sub of child.childNodes || []) {
        if (!sub) continue;
        if (sub.nodeType === 1) {
          const subTag = String(sub.tagName || '').toLowerCase();
          if (CLIPBOARD_SKIP_TAGS.has(subTag)) continue;
          if (subTag === 'ul' || subTag === 'ol') {
            flushItemInline();
            nestedBlocks.push(sub);
            continue;
          }
          if (subTag === 'p' || subTag === 'div') {
            flushItemInline();
            if (hasBlockDescendantDirect(sub)) {
              const subLines = convertBlocks(sub, plainMode);
              if (subLines.length > 0) itemParts.push(subLines.join('\n'));
            } else {
              const pText = serializeInlineList(sub.childNodes, plainMode);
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

      const marker = isOrdered ? `${idx}. ` : '- ';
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

      for (const nb of nestedBlocks) {
        lines.push(...serializeList(nb, childIndent, plainMode));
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
      const fence = rawCode.includes('```') ? '~~~' : '```';
      return `${fence}${lang}\n${rawCode}\n${fence}`;
    }

    if (/^h[1-6]$/.test(tag)) {
      const text = serializeInlineList(el.childNodes, plainMode).replace(/\n+/g, ' ').trim();
      if (!text) return '';
      if (!plainMode) state.hasStructured = true;
      if (plainMode) return text;
      return `${'#'.repeat(Math.min(6, Math.max(1, Number(tag.slice(1)))))} ${text}`;
    }

    if (tag === 'blockquote') {
      const innerBlocks = convertBlocks(el, plainMode);
      if (innerBlocks.length === 0) return '';
      if (!plainMode) state.hasStructured = true;
      const joined = innerBlocks.join('\n');
      if (plainMode) return joined;
      return joined.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
    }

    if (tag === 'ul' || tag === 'ol') {
      return serializeList(el, '', plainMode).join('\n');
    }

    if (tag === 'table') {
      const trs = collectTableRows(el);
      const matrix = [];
      for (const tr of trs) {
        const cells = [];
        for (const cell of tr.childNodes || []) {
          if (!cell || cell.nodeType !== 1) continue;
          const cTag = String(cell.tagName || '').toLowerCase();
          if (cTag !== 'th' && cTag !== 'td') continue;
          cells.push(
            serializeInlineList(cell.childNodes, plainMode)
              .replace(/\n+/g, ' ')
              .replace(/\|/g, '\\|')
              .trim()
          );
        }
        if (cells.length > 0) matrix.push(cells);
      }
      if (matrix.length === 0) return '';
      if (!plainMode) state.hasStructured = true;
      if (plainMode) return matrix.map((r) => r.join(' | ')).join('\n');
      const colCount = Math.max(...matrix.map((r) => r.length));
      const pad = (row) => `| ${row.concat(new Array(colCount - row.length).fill('')).join(' | ')} |`;
      const sep = `| ${new Array(colCount).fill('---').join(' | ')} |`;
      return [pad(matrix[0]), sep, ...matrix.slice(1).map(pad)].join('\n');
    }

    if (tag === 'hr') {
      if (!plainMode) state.hasStructured = true;
      return '---';
    }

    if (hasBlockDescendantDirect(el)) {
      return convertBlocks(el, plainMode).join('\n\n');
    }
    return serializeInlineList(el.childNodes, plainMode);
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

    for (const c of (container && container.childNodes) || []) {
      if (!c) continue;
      if (c.nodeType === 3) {
        if (String(c.nodeValue || '').trim() || inlineBuf.length > 0) inlineBuf.push(c);
        continue;
      }
      if (c.nodeType !== 1) continue;
      const tag = String(c.tagName || '').toLowerCase();
      if (CLIPBOARD_SKIP_TAGS.has(tag)) continue;

      if (CLIPBOARD_BLOCK_TAGS.has(tag)) {
        flushLoose();
        if (
          (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' ||
           tag === 'header' || tag === 'footer' || tag === 'aside' || tag === 'nav') &&
          hasBlockDescendantDirect(c)
        ) {
          for (const sb of convertBlocks(c, plainMode)) {
            if (sb) blocks.push(sb);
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

  const markdown = convertBlocks(rootEl, false).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  const plainText = convertBlocks(rootEl, true).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return { markdown, plainText, hasStructured: state.hasStructured, hasOrderedList: state.hasOrderedList, hasImage: false };
}

export function clipboardHtmlToMarkdown(html, DomParserCtor) {
  const emptyRes = { markdown: '', plainText: '', hasStructured: false, hasOrderedList: false, hasImage: false };
  const rawHtml = String(html || '').trim();
  if (!rawHtml) return emptyRes;
  if (/inner-img/i.test(rawHtml) || /<img(?:\s|>)/i.test(rawHtml)) {
    return { ...emptyRes, hasImage: true };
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

// ---------- Raw Markdown Analyzer, Source-Mode RTC Builder & Selection Formatter ----------

const INLINE_ITALIC_RE = /(?:^|[^*\w])\*[^\s*](?:[^*\n]*[^\s*])?\*(?!\*|\w)/;
const STYLE_TAG_RE = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/g;
const RAW_BLOCK_LINE_RE = /^(?:[ \t]*(?:```|~~~)|#{1,6}[ \t]+\S|[ \t]*>[ \t]*\S|[ \t]*(?:[-*+]|\d+\.)[ \t]+\S|[ \t]*\|.*\|[ \t]*$)/;

function parseRawInlineToRtcNodes(rawLine, baseMarks = [], depth = 0) {
  const str = String(rawLine || '');
  const nodes = [];
  if (!str) return nodes;
  if (depth > 5) {
    pushMergedRtcTextNode(nodes, str, baseMarks);
    return nodes;
  }
  const hasMark = (type) => baseMarks.some((m) => m && m.type === type);
  const mergeTextStyleMark = (marks, patch) => {
    const next = marks.slice();
    const idx = next.findIndex((m) => m && m.type === 'textStyle');
    if (idx >= 0) {
      const merged = { ...(next[idx].attrs || {}), ...patch };
      next[idx] = { type: 'textStyle', attrs: merged, attrsForMobile: { ...merged } };
    } else {
      next.push({ type: 'textStyle', attrs: { ...patch }, attrsForMobile: { ...patch } });
    }
    return next;
  };
  let i = 0;
  const len = str.length;
  while (i < len) {
    const ch = str[i];
    if (ch === '[') {
      const closeBracket = str.indexOf(']', i + 1);
      if (closeBracket > i + 1 && str[closeBracket + 1] === '(') {
        const closeParen = str.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = str.slice(i + 1, closeBracket);
          const href = sanitizeLinkHref(str.slice(closeBracket + 2, closeParen));
          if (href && !/\n/.test(label)) {
            const linkMarks = baseMarks.slice();
            if (!hasMark('link')) {
              linkMarks.push({
                type: 'link',
                attrs: { href, target: '_blank' },
                attrsForMobile: { href, target: '_blank' }
              });
            }
            for (const n of parseRawInlineToRtcNodes(label, linkMarks, depth + 1)) {
              pushMergedRtcTextNode(nodes, n.text, n.marks || []);
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
    }
    if (ch === '=' && str[i + 1] === '=' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '=') {
      const end = findClosingDelim(str, i + 2, '==');
      if (end > i + 2) {
        const rawInner = str.slice(i + 2, end);
        const specMatch = rawInner.match(/^\[([a-zA-Z0-9#,_ -]+)\](.+)$/);
        let patch = { color: RED_ACCENT_HEX };
        let inner = rawInner;
        let nextMarks = baseMarks.slice();
        if (specMatch) {
          const parsed = parseStyleSpecHeader(specMatch[1]);
          if (parsed.colorHex || parsed.fontSize) {
            patch = {};
            if (parsed.colorHex) patch.color = parsed.colorHex;
            if (parsed.fontSize) patch.fontSize = parsed.fontSize;
            inner = specMatch[2];
          } else if (!hasMark('bold')) {
            nextMarks.push({ type: 'bold' });
          }
        } else if (!hasMark('bold')) {
          nextMarks.push({ type: 'bold' });
        }
        nextMarks = mergeTextStyleMark(nextMarks, patch);
        for (const n of parseRawInlineToRtcNodes(inner, nextMarks, depth + 1)) {
          pushMergedRtcTextNode(nodes, n.text, n.marks || []);
        }
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' && str[i + 1] === '*' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '*') {
      const end = findClosingDelim(str, i + 2, '**');
      if (end > i + 2) {
        const nextMarks = hasMark('bold') ? baseMarks.slice() : baseMarks.concat({ type: 'bold' });
        for (const n of parseRawInlineToRtcNodes(str.slice(i + 2, end), nextMarks, depth + 1)) {
          pushMergedRtcTextNode(nodes, n.text, n.marks || []);
        }
        i = end + 2;
        continue;
      }
    }
    if (ch === '~' && str[i + 1] === '~' && i + 2 < len && !/\s/.test(str[i + 2]) && str[i + 2] !== '~') {
      const end = findClosingDelim(str, i + 2, '~~');
      if (end > i + 2) {
        const nextMarks = hasMark('strike') ? baseMarks.slice() : baseMarks.concat({ type: 'strike' });
        for (const n of parseRawInlineToRtcNodes(str.slice(i + 2, end), nextMarks, depth + 1)) {
          pushMergedRtcTextNode(nodes, n.text, n.marks || []);
        }
        i = end + 2;
        continue;
      }
    }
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
        const nextMarks = hasMark('italic') ? baseMarks.slice() : baseMarks.concat({ type: 'italic' });
        for (const n of parseRawInlineToRtcNodes(str.slice(i + 1, end), nextMarks, depth + 1)) {
          pushMergedRtcTextNode(nodes, n.text, n.marks || []);
        }
        i = end + 1;
        continue;
      }
    }
    pushMergedRtcTextNode(nodes, ch, baseMarks);
    i += 1;
  }
  return nodes;
}

function stripStyleTagsForMarkdown(rawText) {
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n');
  const tokenRe = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;
  const parts = [];
  let lastIdx = 0;
  let match;
  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match.index > lastIdx) {
      parts.push(normalized.slice(lastIdx, match.index).replace(STYLE_TAG_RE, '**$1**'));
    }
    parts.push(match[0]);
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < normalized.length) {
    parts.push(normalized.slice(lastIdx).replace(STYLE_TAG_RE, '**$1**'));
  }
  return parts.join('');
}

export function analyzeRawMarkdown(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) {
    return {
      hasRich: false,
      hasStrongTrigger: false,
      hasBlockMarkdown: false,
      hasStyleTag: false,
      suggestedEngine: 'marks',
      summaryTitle: '富文本'
    };
  }
  const hasFence = FENCE_RE.test(text);
  const hasInlineCode = INLINE_CODE_RE.test(text);
  const hasHeading = HEADING_RE.test(text);
  const hasQuote = QUOTE_RE.test(text);
  const hasTable = TABLE_RE.test(text);
  const listMatches = text.match(LIST_LINE_RE) || [];
  const hasList = listMatches.length >= 2 || /(?:^|\n)[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/.test(text);
  const hasBlockMarkdown = hasFence || hasInlineCode || hasHeading || hasQuote || hasTable || hasList;
  const hasStyleTag = /==(?:\[[^\]\n]+\])?[^\s=](?:[^=\n]*[^\s=])?==/.test(text);
  const hasStrongTrigger = hasRichMarkdownSyntax(text);
  const hasRich = hasStrongTrigger || INLINE_ITALIC_RE.test(text) || hasList;
  return {
    hasRich,
    hasStrongTrigger,
    hasBlockMarkdown,
    hasStyleTag,
    suggestedEngine: hasBlockMarkdown ? 'markdown' : 'marks',
    summaryTitle: buildSummaryTitle(text.replace(STYLE_TAG_RE, '$1'))
  };
}

export function buildRtcPayloadFromRawMarkdown(rawText, forcedEngine) {
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return null;
  const analysis = analyzeRawMarkdown(normalized);
  const engine =
    forcedEngine === 'markdown' || forcedEngine === 'marks'
      ? forcedEngine
      : analysis.suggestedEngine;

  let rtcDoc;
  if (engine === 'marks') {
    const lines = normalized.split('\n');
    const paragraphs = lines.map((line) => {
      if (!line.trim()) {
        return { type: 'paragraph', content: [{ type: 'text', text: ' ' }] };
      }
      const hMatch = line.match(/^(#{1,3})[ \t]+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
        const baseMarks = [
          { type: 'bold' },
          { type: 'textStyle', attrs: { fontSize: headingPx }, attrsForMobile: { fontSize: headingPx } }
        ];
        const nodes = parseRawInlineToRtcNodes(hMatch[2].replace(/`([^`\n]+)`/g, '$1'), baseMarks, 0);
        return { type: 'paragraph', content: nodes.length > 0 ? nodes : [{ type: 'text', text: hMatch[2] }] };
      }
      const nodes = parseRawInlineToRtcNodes(line.replace(/`([^`\n]+)`/g, '$1'), [], 0);
      return { type: 'paragraph', content: nodes.length > 0 ? nodes : [{ type: 'text', text: line }] };
    });
    rtcDoc = { type: 'doc', content: paragraphs };
  } else {
    const styleLineRe = /==(?:\[[^\]\n]+\])?([^\s=](?:[^=\n]*[^\s=])?)==/;
    if (!styleLineRe.test(normalized)) {
      rtcDoc = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: normalized, supportMarkdown: true }] }]
      };
    } else {
      const lines = normalized.split('\n');
      const paragraphs = [];
      let mdBuffer = [];
      let inFence = false;
      let fenceMarker = '';
      const flushMd = () => {
        while (mdBuffer.length > 0 && !mdBuffer[0].trim()) mdBuffer.shift();
        while (mdBuffer.length > 0 && !mdBuffer[mdBuffer.length - 1].trim()) mdBuffer.pop();
        if (mdBuffer.length === 0) return;
        paragraphs.push({
          type: 'paragraph',
          content: [{ type: 'text', text: stripStyleTagsForMarkdown(mdBuffer.join('\n')), supportMarkdown: true }]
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
        const hStyled = line.match(/^(#{1,3})[ \t]+(.+)$/);
        if (hStyled && styleLineRe.test(hStyled[2])) {
          flushMd();
          const level = hStyled[1].length;
          const headingPx = level === 1 ? '20px' : level === 2 ? '17px' : '15px';
          const baseMarks = [
            { type: 'bold' },
            { type: 'textStyle', attrs: { fontSize: headingPx }, attrsForMobile: { fontSize: headingPx } }
          ];
          const nodes = parseRawInlineToRtcNodes(hStyled[2].replace(/`([^`\n]+)`/g, '$1'), baseMarks, 0);
          paragraphs.push({ type: 'paragraph', content: nodes.length > 0 ? nodes : [{ type: 'text', text: hStyled[2] }] });
          continue;
        }
        if (!RAW_BLOCK_LINE_RE.test(line) && styleLineRe.test(line)) {
          flushMd();
          const nodes = parseRawInlineToRtcNodes(line.replace(/`([^`\n]+)`/g, '$1'), [], 0);
          paragraphs.push({ type: 'paragraph', content: nodes.length > 0 ? nodes : [{ type: 'text', text: line }] });
          continue;
        }
        mdBuffer.push(line);
      }
      flushMd();
      rtcDoc = {
        type: 'doc',
        content:
          paragraphs.length > 0
            ? paragraphs
            : [{ type: 'paragraph', content: [{ type: 'text', text: stripStyleTagsForMarkdown(normalized), supportMarkdown: true }] }]
      };
    }
  }

  return {
    engine,
    summaryTitle: analysis.summaryTitle,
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
        content: JSON.stringify(rtcDoc)
      },
      footer: {
        hide: true,
        content: EMPTY_DOC_JSON
      }
    }
  };
}

export function formatSelectionMarkdown(selected, action, arg) {
  const raw = String(selected || '');
  switch (action) {
    case 'h1': return `# ${raw.replace(/^#{1,6}[ \t]+/, '')}`;
    case 'h2': return `## ${raw.replace(/^#{1,6}[ \t]+/, '')}`;
    case 'h3': return `### ${raw.replace(/^#{1,6}[ \t]+/, '')}`;
    case 'p': return raw.replace(/^#{1,6}[ \t]+/, '');
    case 'bold': return wrapInlineToken(raw, '**', '**');
    case 'italic': return wrapInlineToken(raw, '*', '*');
    case 'strike': return wrapInlineToken(raw, '~~', '~~');
    case 'code': return wrapInlineToken(raw, '`', '`');
    case 'color': return wrapInlineToken(raw, `==[${resolveTextColorHex(arg) || RED_ACCENT_HEX}]`, '==');
    case 'size': {
      const px = resolveTextSizePx(arg);
      return px ? wrapInlineToken(raw, `==[${px}]`, '==') : raw;
    }
    case 'link': {
      const href = sanitizeLinkHref(arg);
      return href ? `[${raw}](${href})` : raw;
    }
    case 'clear':
      return raw
        .replace(/^#{1,6}[ \t]+/gm, '')
        .replace(/==(?:\[[^\]\n]+\])?([^=\n]+)==/g, '$1')
        .replace(/\*\*([^*\n]+)\*\*/g, '$1')
        .replace(/~~([^~\n]+)~~/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1');
    default:
      return raw;
  }
}
