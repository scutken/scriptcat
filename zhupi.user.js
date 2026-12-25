// ==UserScript==
// @name         朱批 · 网页批注
// @namespace    local.zhupi.annotator
// @version      1.1.3
// @description  纯本地网页视觉批注工具：菜单或 Alt+Shift+A 开启，按住 Alt 点选元素或框选区域，分类记录并导出结构化中文 Markdown 给 AI 编程助手。
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          网页批注
// @tag          效率工具
// @tag          AI编程
// @tag          开发者工具
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        window.onurlchange
// ==/UserScript==

(function() {
  "use strict";
  async function fallbackCopyText(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  function createUserscriptBridge() {
    return {
      mode: "userscript",
      canCaptureScreenshot: false,
      async copyText(text) {
        try {
          if (typeof GM_setClipboard === "function") {
            GM_setClipboard(text, "text");
            return true;
          }
        } catch {
        }
        return fallbackCopyText(text);
      }
    };
  }
  const DEFAULT_CATEGORIES = [
    { id: "bug", name: "缺陷", color: "#B83B3B", builtin: true },
    { id: "style", name: "样式", color: "#3A5F80", builtin: true },
    { id: "feature", name: "需求", color: "#357255", builtin: true },
    { id: "polish", name: "优化", color: "#A66E28", builtin: true },
    { id: "question", name: "疑问", color: "#6C4B7B", builtin: true }
  ];
  const PALETTE_SWATCHES = [
    "#B83B3B",
    // 朱砂
    "#3A5F80",
    // 靛蓝
    "#357255",
    // 松绿
    "#A66E28",
    // 赭石
    "#6C4B7B",
    // 紫檀
    "#4C6B73",
    // 黛青
    "#7A5238",
    // 檀褐
    "#9E3E52",
    // 胭脂
    "#5B7A4A",
    // 竹青
    "#52504B"
    // 墨灰
  ];
  const CURRENT_SETTINGS_VERSION = 2;
  const DEFAULT_SETTINGS = {
    settingsVersion: CURRENT_SETTINGS_VERSION,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    defaultCategoryId: "bug",
    exportDetail: "standard",
    groupByCategory: true,
    // 批注复制到剪贴板交付给 AI 后，页面上的旧标点通常已完成本轮使命，默认开启自动清除避免干扰后续标注
    clearAfterCopy: true,
    theme: "light",
    showLauncher: false
  };
  function findCategory(categories, id) {
    return categories.find((c) => c.id === id) ?? categories[0] ?? DEFAULT_CATEGORIES[0];
  }
  function createCategoryId(name, existing) {
    const base = name.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-").replace(/^-+|-+$/g, "") || "cat";
    let candidate = `custom-${base}`;
    let idx = 2;
    const used = new Set(existing.map((c) => c.id));
    while (used.has(candidate)) {
      candidate = `custom-${base}-${idx++}`;
    }
    return candidate;
  }
  const SETTINGS_KEY = "zhupi:settings:v1";
  function getPageStorageKey(urlLike = window.location.href) {
    try {
      const u = new URL(urlLike);
      return `zhupi:page:v1:${u.origin}${u.pathname}`;
    } catch {
      return `zhupi:page:v1:${urlLike}`;
    }
  }
  function createUserscriptStorageAdapter() {
    const hasGM = typeof GM_getValue === "function" && typeof GM_setValue === "function";
    return {
      async get(key) {
        try {
          const raw = hasGM ? GM_getValue(key) : window.localStorage.getItem(key);
          if (!raw) return null;
          return JSON.parse(raw);
        } catch {
          return null;
        }
      },
      async set(key, value) {
        try {
          const raw = JSON.stringify(value);
          if (hasGM) {
            GM_setValue(key, raw);
          } else {
            window.localStorage.setItem(key, raw);
          }
        } catch {
        }
      }
    };
  }
  async function loadSettings(adapter) {
    const saved = await adapter.get(SETTINGS_KEY);
    if (!saved) {
      return {
        ...DEFAULT_SETTINGS,
        categories: DEFAULT_SETTINGS.categories.map((c) => ({ ...c }))
      };
    }
    const categories = Array.isArray(saved.categories) && saved.categories.length > 0 ? saved.categories : DEFAULT_SETTINGS.categories.map((c) => ({ ...c }));
    const merged = {
      ...DEFAULT_SETTINGS,
      ...saved,
      categories
    };
    if ((saved.settingsVersion ?? 1) < CURRENT_SETTINGS_VERSION) {
      const migrated = {
        ...merged,
        clearAfterCopy: true,
        settingsVersion: CURRENT_SETTINGS_VERSION
      };
      await saveSettings(adapter, migrated);
      return migrated;
    }
    return merged;
  }
  async function saveSettings(adapter, settings) {
    await adapter.set(SETTINGS_KEY, settings);
  }
  async function loadPageAnnotations(adapter, pageKey = getPageStorageKey()) {
    const saved = await adapter.get(pageKey);
    return Array.isArray(saved) ? saved : [];
  }
  async function savePageAnnotations(adapter, annotations, pageKey = getPageStorageKey()) {
    await adapter.set(pageKey, annotations);
  }
  const ZHUPI_HOST_ID = "zhupi-shadow-root-host";
  const IMPORTANT_ATTRS = [
    "data-testid",
    "data-test",
    "data-cy",
    "role",
    "aria-label",
    "name",
    "type",
    "placeholder",
    "href",
    "src",
    "alt",
    "title"
  ];
  const IMPORTANT_STYLES = [
    "display",
    "position",
    "fontSize",
    "fontWeight",
    "color",
    "backgroundColor",
    "padding",
    "margin",
    "borderRadius",
    "zIndex"
  ];
  const UTILITY_CLASS_RE = /^(?:(?:hover|focus|focus-visible|focus-within|active|disabled|checked|selected|open|sm|md|lg|xl|2xl|dark|group-hover|peer-hover):)*(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|w|h|size|min-|max-|text-|bg-|border|rounded|flex|grid|gap-|space-|items-|justify-|self-|place-|content-|col-|row-|top-|right-|bottom-|left-|inset-|z-|opacity-|shadow|transition|duration-|ease-|delay-|animate-|align-|whitespace-|truncate|cursor-|select-|overflow-|font-|leading-|tracking-|ring|outline|shrink|grow|basis-|order-|object-|aspect-|break-|pointer-events-|translate-|scale-|rotate-|css-|sc-|svelte-)|^(?:relative|absolute|fixed|sticky|static|block|inline|inline-block|inline-flex|inline-grid|table|hidden|visible|invisible|sr-only|antialiased|group|peer|flex|grid|border|rounded|shadow|truncate|underline|italic|uppercase|lowercase|capitalize)$/;
  const GENERIC_TAGS = /* @__PURE__ */ new Set(["td", "th", "tr", "li", "span", "div", "p", "a", "svg", "path"]);
  const IGNORED_COMPONENT_NAMES = /* @__PURE__ */ new Set([
    "Anonymous",
    "Provider",
    "Consumer",
    "Context",
    "Fragment",
    "Suspense",
    "ForwardRef",
    "Memo",
    "Slot",
    "Primitive",
    "Transition",
    "KeepAlive",
    "Teleport"
  ]);
  function isMeaningfulComponentName(name) {
    if (!name) return false;
    const trimmed = name.trim();
    if (trimmed.length <= 2) return false;
    if (trimmed.startsWith("_")) return false;
    if (IGNORED_COMPONENT_NAMES.has(trimmed)) return false;
    if (/^[$_a-z][0-9a-zA-Z]?$/.test(trimmed)) return false;
    return true;
  }
  function isZhupiElement(target) {
    if (!(target instanceof Node)) return false;
    let cur = target;
    while (cur) {
      if (cur instanceof Element && cur.id === ZHUPI_HOST_ID) {
        return true;
      }
      if (cur instanceof ShadowRoot) {
        if (cur.host.id === ZHUPI_HOST_ID) return true;
        cur = cur.host;
        continue;
      }
      cur = cur.parentNode;
    }
    return false;
  }
  function escapeIdent(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
  }
  function isUniqueSelector(selector, el2) {
    try {
      const list = el2.ownerDocument.querySelectorAll(selector);
      return list.length === 1 && list[0] === el2;
    } catch {
      return false;
    }
  }
  function getSemanticClasses(el2) {
    const raw = typeof el2.className === "string" ? el2.className.trim() : "";
    if (!raw) return [];
    return raw.split(/\s+/).filter((cls) => cls.length > 0 && cls.length <= 40 && !/[[\]:/!]/.test(cls)).filter((cls) => !UTILITY_CLASS_RE.test(cls)).slice(0, 3);
  }
  function getNthOfTypeIndex(el2) {
    let index = 1;
    let sibling = el2.previousElementSibling;
    while (sibling) {
      if (sibling.tagName === el2.tagName) index++;
      sibling = sibling.previousElementSibling;
    }
    return index;
  }
  function hasSameTagSibling(el2) {
    const parent = el2.parentElement;
    if (!parent) return false;
    let count = 0;
    for (let i = 0; i < parent.children.length; i++) {
      if (parent.children[i].tagName === el2.tagName) {
        count++;
        if (count > 1) return true;
      }
    }
    return false;
  }
  function buildUniqueSelector(el2) {
    for (const attr of ["data-testid", "data-test", "data-cy"]) {
      const val = el2.getAttribute(attr);
      if (val) {
        const candidate = `[${attr}="${val.replace(/"/g, '\\"')}"]`;
        if (isUniqueSelector(candidate, el2)) return candidate;
      }
    }
    if (el2.id && !/^\d+$/.test(el2.id) && el2.id.length <= 64) {
      const byId = `#${escapeIdent(el2.id)}`;
      if (isUniqueSelector(byId, el2)) return byId;
    }
    const segments = [];
    let cur = el2;
    let depth = 0;
    const originTag = el2.tagName.toLowerCase();
    const minDepthForGeneric = GENERIC_TAGS.has(originTag) ? 2 : 0;
    while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== "html" && depth < 7) {
      const tag = cur.tagName.toLowerCase();
      if (cur.id && !/^\d+$/.test(cur.id) && cur.id.length <= 64) {
        const byId = `#${escapeIdent(cur.id)}`;
        segments.unshift(byId);
        const joined2 = segments.join(" > ");
        if (isUniqueSelector(joined2, el2)) return joined2;
        break;
      }
      let part = tag;
      const semClasses = getSemanticClasses(cur);
      if (semClasses.length > 0) {
        part += semClasses.map((c) => `.${escapeIdent(c)}`).join("");
      }
      if (hasSameTagSibling(cur)) {
        part += `:nth-of-type(${getNthOfTypeIndex(cur)})`;
      }
      segments.unshift(part);
      const joined = segments.join(" > ");
      if (depth >= minDepthForGeneric && isUniqueSelector(joined, el2)) return joined;
      cur = cur.parentElement;
      depth++;
    }
    return segments.join(" > ") || originTag;
  }
  function buildXPath(el2) {
    if (el2.id) {
      return `//*[@id="${el2.id.replace(/"/g, '\\"')}"]`;
    }
    const parts = [];
    let cur = el2;
    while (cur && cur.nodeType === 1) {
      const tag = cur.tagName.toLowerCase();
      const index = getNthOfTypeIndex(cur);
      parts.unshift(`${tag}[${index}]`);
      cur = cur.parentElement;
    }
    return "/" + parts.join("/");
  }
  function extractReactInfo(el2) {
    const record = el2;
    const fiberKey = Object.keys(record).find(
      (k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")
    );
    if (!fiberKey) return void 0;
    let fiber = record[fiberKey];
    const hierarchy = [];
    let sourceFile;
    let lineNumber;
    let columnNumber;
    let steps = 0;
    while (fiber && steps < 40) {
      if (!sourceFile && fiber._debugSource?.fileName) {
        sourceFile = fiber._debugSource.fileName;
        lineNumber = fiber._debugSource.lineNumber;
        columnNumber = fiber._debugSource.columnNumber;
      }
      const type = fiber.type;
      if (type && typeof type !== "string") {
        const rawName = type.displayName || type.name || type.render?.displayName || type.render?.name;
        if (isMeaningfulComponentName(rawName) && !hierarchy.includes(rawName)) {
          hierarchy.push(rawName);
        }
      }
      fiber = fiber.return;
      steps++;
    }
    if (hierarchy.length === 0 && !sourceFile) return void 0;
    return {
      framework: "React",
      componentName: hierarchy[0],
      sourceFile,
      lineNumber,
      columnNumber,
      hierarchy: hierarchy.slice(0, 5)
    };
  }
  function extractVueInfo(el2) {
    const record = el2;
    const v3 = record.__vueParentComponent;
    if (v3) {
      const hierarchy = [];
      let cur = v3;
      let sourceFile;
      let steps = 0;
      while (cur && steps < 15) {
        const name = cur.type?.name || cur.type?.__name;
        if (isMeaningfulComponentName(name) && !hierarchy.includes(name)) hierarchy.push(name);
        if (!sourceFile && cur.type?.__file) sourceFile = cur.type.__file;
        cur = cur.parent;
        steps++;
      }
      if (hierarchy.length > 0 || sourceFile) {
        return {
          framework: "Vue",
          componentName: hierarchy[0],
          sourceFile,
          hierarchy: hierarchy.slice(0, 5)
        };
      }
    }
    const v2 = record.__vue__;
    if (v2?.$options) {
      const rawName = v2.$options.name || v2.$options._componentTag;
      const name = isMeaningfulComponentName(rawName) ? rawName : void 0;
      const sourceFile = v2.$options.__file;
      if (name || sourceFile) {
        return {
          framework: "Vue",
          componentName: name,
          sourceFile,
          hierarchy: name ? [name] : void 0
        };
      }
    }
    return void 0;
  }
  function extractSvelteInfo(el2) {
    let cur = el2;
    let steps = 0;
    while (cur && steps < 12) {
      const meta = cur.__svelte_meta;
      if (meta?.loc?.file) {
        const file = meta.loc.file;
        const base = file.split(/[\\/]/).pop()?.replace(/\.svelte$/, "");
        return {
          framework: "Svelte",
          componentName: base,
          sourceFile: file,
          lineNumber: meta.loc.line !== void 0 ? meta.loc.line + 1 : void 0,
          columnNumber: meta.loc.column
        };
      }
      cur = cur.parentElement;
      steps++;
    }
    return void 0;
  }
  function detectFramework(el2) {
    return extractSvelteInfo(el2) ?? extractReactInfo(el2) ?? extractVueInfo(el2);
  }
  function getTextPreview(el2, maxLen = 120) {
    const raw = (el2.textContent ?? "").replace(/\s+/g, " ").trim();
    if (raw.length > 0) {
      return raw.length > maxLen ? raw.slice(0, maxLen) + "…" : raw;
    }
    if (el2 instanceof HTMLInputElement || el2 instanceof HTMLTextAreaElement) {
      const v = el2.placeholder || el2.value || el2.name;
      if (v) return v.slice(0, maxLen);
    }
    if (el2 instanceof HTMLImageElement && el2.alt) {
      return el2.alt.slice(0, maxLen);
    }
    return "";
  }
  function truncateOuterHtml(el2, maxLen = 320) {
    const html = (el2.outerHTML ?? "").replace(/\s+/g, " ").trim();
    return html.length > maxLen ? html.slice(0, maxLen) + "…" : html;
  }
  function getDocumentRect(el2) {
    const rect = el2.getBoundingClientRect();
    return {
      x: Math.round(rect.left + window.scrollX),
      y: Math.round(rect.top + window.scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    };
  }
  function getViewportInfo() {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollX: Math.round(window.scrollX),
      scrollY: Math.round(window.scrollY),
      dpr: Number((window.devicePixelRatio || 1).toFixed(2))
    };
  }
  function buildContextHint(el2) {
    const hints = [];
    const cell = el2.closest("td, th");
    if (cell) {
      const row = cell.closest("tr");
      const table = cell.closest("table");
      if (row && table) {
        const cellIndex = Array.from(row.children).indexOf(cell);
        const headerRow = table.querySelector("thead tr");
        if (headerRow && cellIndex >= 0) {
          const th = headerRow.children[cellIndex];
          const colName = (th?.textContent ?? "").replace(/\s+/g, " ").trim();
          if (colName) hints.push(`表头「${colName}」`);
        }
        const tbody = row.closest("tbody");
        if (tbody) {
          const rowIndex = Array.from(tbody.children).indexOf(row);
          if (rowIndex >= 0) hints.push(`第 ${rowIndex + 1} 行`);
        }
      }
    }
    const dialog = el2.closest('[role="dialog"], dialog');
    if (dialog) {
      const dh = dialog.querySelector('h1, h2, h3, [role="heading"]');
      const dText = (dh?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (dText) hints.push(`弹窗「${dText}」`);
    } else {
      const main = el2.closest("main, section, article") ?? document.querySelector("main") ?? document.body;
      const heading = main?.querySelector("h1, h2");
      const hText = (heading?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (hText && hText !== getTextPreview(el2, 40)) {
        hints.push(`页面区块「${hText}」`);
      }
    }
    return hints.length > 0 ? hints.join(" · ") : void 0;
  }
  function captureElementSnapshot(el2) {
    const attributes = {};
    for (const attr of IMPORTANT_ATTRS) {
      const val = el2.getAttribute(attr);
      if (val && val.trim()) {
        attributes[attr] = val.trim().slice(0, 160);
      }
    }
    const styles = {};
    try {
      const cs = window.getComputedStyle(el2);
      for (const prop of IMPORTANT_STYLES) {
        const val = cs[prop];
        if (typeof val === "string" && val && val !== "none" && val !== "normal" && val !== "auto") {
          styles[prop] = val;
        }
      }
    } catch {
    }
    const classes = typeof el2.className === "string" ? el2.className.trim().split(/\s+/).filter(Boolean).slice(0, 8) : [];
    return {
      tagName: el2.tagName.toLowerCase(),
      selector: buildUniqueSelector(el2),
      xpath: buildXPath(el2),
      id: el2.id || void 0,
      classes,
      textPreview: getTextPreview(el2),
      contextHint: buildContextHint(el2),
      attributes,
      outerHtmlSnippet: truncateOuterHtml(el2),
      styles,
      framework: detectFramework(el2)
    };
  }
  function rectsOverlapRatio(inner, container) {
    const x1 = Math.max(inner.x, container.x);
    const y1 = Math.max(inner.y, container.y);
    const x2 = Math.min(inner.x + inner.width, container.x + container.width);
    const y2 = Math.min(inner.y + inner.height, container.y + container.height);
    if (x2 <= x1 || y2 <= y1) return 0;
    const interArea = (x2 - x1) * (y2 - y1);
    const innerArea = Math.max(1, inner.width * inner.height);
    return interArea / innerArea;
  }
  const REGION_CANDIDATE_SELECTOR = 'a, button, input, select, textarea, img, svg, h1, h2, h3, h4, h5, h6, p, li, td, th, label, [role="button"], [role="link"], [role="tab"], [data-testid]';
  function collectElementsInRegion(docRect, maxItems = 8) {
    const matched = [];
    const candidates = document.querySelectorAll(REGION_CANDIDATE_SELECTOR);
    for (let i = 0; i < candidates.length; i++) {
      const el2 = candidates[i];
      if (isZhupiElement(el2)) continue;
      const r = getDocumentRect(el2);
      if (r.width < 4 || r.height < 4) continue;
      const ratio = rectsOverlapRatio(r, docRect);
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const centerInside = cx >= docRect.x && cx <= docRect.x + docRect.width && cy >= docRect.y && cy <= docRect.y + docRect.height;
      if (ratio >= 0.3 || centerInside) {
        matched.push({ el: el2, area: r.width * r.height });
      }
    }
    const filtered = matched.filter(
      (item) => !matched.some((other) => other.el !== item.el && item.el.contains(other.el))
    );
    const elements = [];
    const seen = /* @__PURE__ */ new Set();
    for (const { el: el2 } of filtered) {
      const selector = buildUniqueSelector(el2);
      if (seen.has(selector)) continue;
      seen.add(selector);
      elements.push({
        tagName: el2.tagName.toLowerCase(),
        selector,
        textPreview: getTextPreview(el2, 80),
        framework: detectFramework(el2)
      });
      if (elements.length >= maxItems) break;
    }
    return {
      rect: docRect,
      elements
    };
  }
  function reanchorAnnotation(annotation) {
    if (annotation.kind !== "element" || !annotation.element?.selector) {
      return null;
    }
    try {
      const el2 = document.querySelector(annotation.element.selector);
      if (!el2 || isZhupiElement(el2)) return null;
      const rect = getDocumentRect(el2);
      if (rect.width === 0 && rect.height === 0) return null;
      return rect;
    } catch {
      return null;
    }
  }
  function formatFrameworkBadge(fw) {
    if (!fw) return "";
    const name = fw.componentName ? `<${fw.componentName}>` : fw.framework;
    if (fw.sourceFile) {
      const shortFile = fw.sourceFile.split(/[\\/]/).slice(-2).join("/");
      return fw.lineNumber ? `${name} (${shortFile}:${fw.lineNumber})` : `${name} (${shortFile})`;
    }
    return name;
  }
  function formatTime(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function formatAnnotationBlock(item, cat, detail, showCategoryInTitle) {
    const lines = [];
    const kindText = item.kind === "region" ? "区域框选" : "元素";
    const statusTag = item.status === "resolved" ? " [已解决]" : "";
    const catPrefix = showCategoryInTitle ? `[${cat.name}] ` : "";
    lines.push(`### #${item.seq} ${catPrefix}${kindText}${statusTag}`);
    lines.push(`- **批注内容**：${item.note.trim() || "（未填写说明）"}`);
    if (item.kind === "element" && item.element) {
      const el2 = item.element;
      lines.push(`- **目标元素**：\`<${el2.tagName}>\` · 选择器 \`${el2.selector}\``);
      if (el2.framework) {
        lines.push(`- **所属组件**：\`${formatFrameworkBadge(el2.framework)}\``);
        if (detail === "detailed" && el2.framework.hierarchy && el2.framework.hierarchy.length > 1) {
          lines.push(`- **组件层级**：\`${el2.framework.hierarchy.join(" > ")}\``);
        }
      }
      if (detail !== "compact") {
        if (el2.contextHint) {
          lines.push(`- **所在上下文**：${el2.contextHint}`);
        }
        if (el2.textPreview) {
          lines.push(`- **文本内容**：「${el2.textPreview}」`);
        }
        lines.push(
          `- **位置与尺寸**：\`x=${item.rect.x}, y=${item.rect.y}, ${item.rect.width}×${item.rect.height}px\``
        );
        const attrEntries = Object.entries(el2.attributes);
        if (attrEntries.length > 0) {
          const attrSummary = attrEntries.slice(0, detail === "detailed" ? 8 : 4).map(([k, v]) => `${k}="${v}"`).join(" ");
          lines.push(`- **关键属性**：\`${attrSummary}\``);
        }
      }
      if (detail === "detailed") {
        lines.push(`- **XPath**：\`${el2.xpath}\``);
        const styleEntries = Object.entries(el2.styles);
        if (styleEntries.length > 0) {
          const styleSummary = styleEntries.map(([k, v]) => `${k}: ${v}`).join("; ");
          lines.push(`- **计算样式**：\`${styleSummary}\``);
        }
        if (el2.outerHtmlSnippet) {
          lines.push(`- **HTML 片段**：`);
          lines.push("```html");
          lines.push(el2.outerHtmlSnippet);
          lines.push("```");
        }
      }
    } else if (item.kind === "region" && item.region) {
      const r = item.region.rect;
      lines.push(`- **框选区域**：\`x=${r.x}, y=${r.y}, ${r.width}×${r.height}px\``);
      if (item.region.elements.length > 0) {
        const limit = detail === "compact" ? 3 : detail === "standard" ? 5 : 8;
        lines.push(`- **区域内相关元素**（共命中 ${item.region.elements.length} 个）：`);
        for (const sub of item.region.elements.slice(0, limit)) {
          const textPart = sub.textPreview ? `「${sub.textPreview}」` : "";
          const fwPart = sub.framework ? ` · ${formatFrameworkBadge(sub.framework)}` : "";
          lines.push(`  - \`<${sub.tagName}>\` \`${sub.selector}\`${textPart}${fwPart}`);
        }
      } else {
        lines.push(`- **区域内相关元素**：未命中典型子元素，请结合坐标位置查看页面`);
      }
    }
    return lines.join("\n");
  }
  function exportAnnotationsToMarkdown(annotations, categories, options) {
    const list = options.includeResolved ? annotations : annotations.filter((a) => a.status !== "resolved");
    if (list.length === 0) {
      return "";
    }
    const first = list[0];
    const pageTitle = options.pageTitle ?? first.pageTitle ?? "";
    const pageUrl = options.pageUrl ?? first.pageUrl ?? "";
    const vp = first.viewport;
    const out = [];
    out.push("# 网页批注清单");
    out.push("");
    out.push("请结合以下网页批注定位对应源码，按条排查并完成修改：");
    out.push("");
    out.push(`- **页面标题**：${pageTitle || "未命名页面"}`);
    out.push(`- **页面地址**：${pageUrl}`);
    if (vp) {
      out.push(`- **视口尺寸**：${vp.width}×${vp.height}（DPR ${vp.dpr}）`);
    }
    out.push(`- **批注总数**：${list.length} 条 · 导出时间：${formatTime(Date.now())}`);
    out.push("");
    if (options.groupByCategory) {
      const grouped = /* @__PURE__ */ new Map();
      for (const item of list) {
        const arr = grouped.get(item.categoryId) ?? [];
        arr.push(item);
        grouped.set(item.categoryId, arr);
      }
      const orderedCatIds = [
        ...categories.map((c) => c.id),
        ...[...grouped.keys()].filter((id) => !categories.some((c) => c.id === id))
      ];
      for (const catId of orderedCatIds) {
        const items = grouped.get(catId);
        if (!items || items.length === 0) continue;
        const cat = findCategory(categories, catId);
        out.push(`## 分类：${cat.name}（${items.length}）`);
        out.push("");
        for (const item of items) {
          out.push(formatAnnotationBlock(item, cat, options.detail, false));
          out.push("");
        }
      }
    } else {
      const sorted = [...list].sort((a, b) => a.seq - b.seq);
      for (const item of sorted) {
        const cat = findCategory(categories, item.categoryId);
        out.push(formatAnnotationBlock(item, cat, options.detail, true));
        out.push("");
      }
    }
    return out.join("\n").trim() + "\n";
  }
  function createZhupiStore(storage, bridge) {
    const state = {
      active: false,
      pickLocked: false,
      altPressed: false,
      drawerOpen: false,
      drawerTab: "list",
      hideMarkers: false,
      settings: {
        ...DEFAULT_SETTINGS,
        categories: DEFAULT_SETTINGS.categories.map((c) => ({ ...c }))
      },
      annotations: [],
      currentPageKey: getPageStorageKey(),
      filterCategoryId: "all",
      filterStatus: "all",
      hover: null,
      dragRect: null,
      draft: null,
      editingId: null,
      highlightId: null,
      scrollX: Math.round(window.scrollX),
      scrollY: Math.round(window.scrollY),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      toast: null
    };
    let hoverStack = [];
    let toastTimer = null;
    let highlightTimer = null;
    let initPromise = null;
    const listeners = /* @__PURE__ */ new Set();
    function emit(...areas) {
      const set = new Set(areas.length > 0 ? areas : ["all"]);
      for (const fn of listeners) fn(set);
    }
    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
    function isPicking() {
      return state.active && (state.altPressed || state.pickLocked) && !state.draft && !state.editingId;
    }
    function openCount() {
      return state.annotations.filter((a) => a.status !== "resolved").length;
    }
    function filteredAnnotations() {
      return state.annotations.filter((a) => {
        if (state.filterCategoryId !== "all" && a.categoryId !== state.filterCategoryId) return false;
        if (state.filterStatus === "open" && a.status === "resolved") return false;
        if (state.filterStatus === "resolved" && a.status !== "resolved") return false;
        return true;
      });
    }
    function editingAnnotation() {
      return state.editingId ? state.annotations.find((a) => a.id === state.editingId) ?? null : null;
    }
    function syncBadge() {
      bridge.updateBadge?.(openCount(), state.active);
    }
    function notify(text, tone = "info") {
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      state.toast = { id: Date.now(), text, tone };
      emit("toast");
      toastTimer = window.setTimeout(() => {
        state.toast = null;
        toastTimer = null;
        emit("toast");
      }, 2400);
    }
    function reanchorAll() {
      let changed = false;
      state.annotations = state.annotations.map((item) => {
        if (item.kind !== "element") return item;
        const fresh = reanchorAnnotation(item);
        if (fresh && (fresh.x !== item.rect.x || fresh.y !== item.rect.y || fresh.width !== item.rect.width || fresh.height !== item.rect.height)) {
          changed = true;
          return { ...item, rect: fresh };
        }
        return item;
      });
      if (changed) emit("overlay");
    }
    function persistAnnotations() {
      const plain = JSON.parse(JSON.stringify(state.annotations));
      void savePageAnnotations(storage, plain, state.currentPageKey);
      syncBadge();
    }
    function persistSettings() {
      const plain = JSON.parse(JSON.stringify(state.settings));
      void saveSettings(storage, plain);
    }
    function init() {
      if (!initPromise) {
        initPromise = (async () => {
          state.settings = await loadSettings(storage);
          state.currentPageKey = getPageStorageKey();
          state.annotations = await loadPageAnnotations(storage, state.currentPageKey);
          reanchorAll();
          syncBadge();
          emit("all");
        })();
      }
      return initPromise;
    }
    async function checkPageChanged() {
      const nextKey = getPageStorageKey();
      if (nextKey === state.currentPageKey) return;
      state.currentPageKey = nextKey;
      state.draft = null;
      state.editingId = null;
      state.hover = null;
      state.dragRect = null;
      state.annotations = await loadPageAnnotations(storage, state.currentPageKey);
      reanchorAll();
      syncBadge();
      emit("all");
    }
    function syncViewport() {
      state.scrollX = Math.round(window.scrollX);
      state.scrollY = Math.round(window.scrollY);
      state.viewportWidth = window.innerWidth;
      state.viewportHeight = window.innerHeight;
      emit("overlay");
    }
    async function setActive(next) {
      await init();
      state.active = next;
      if (!next) {
        state.altPressed = false;
        state.pickLocked = false;
        state.hover = null;
        hoverStack = [];
        state.dragRect = null;
        state.draft = null;
        state.editingId = null;
        state.drawerOpen = false;
      } else {
        await checkPageChanged();
        state.scrollX = Math.round(window.scrollX);
        state.scrollY = Math.round(window.scrollY);
        state.viewportWidth = window.innerWidth;
        state.viewportHeight = window.innerHeight;
        reanchorAll();
      }
      syncBadge();
      emit("all");
    }
    async function toggleActive() {
      await setActive(!state.active);
    }
    function setAltPressed(pressed) {
      if (state.altPressed === pressed) return;
      state.altPressed = pressed;
      if (!pressed && !state.pickLocked) {
        state.hover = null;
        hoverStack = [];
      }
      emit("overlay", "toolbar");
    }
    function togglePickLock() {
      state.pickLocked = !state.pickLocked;
      if (!state.pickLocked && !state.altPressed) {
        state.hover = null;
        hoverStack = [];
        state.dragRect = null;
      }
      emit("overlay", "toolbar");
    }
    function updateHoverElement(el2, resetStack = true) {
      if (!el2) {
        if (state.hover !== null) {
          state.hover = null;
          if (resetStack) hoverStack = [];
          emit("overlay");
        }
        return;
      }
      if (resetStack) hoverStack = [];
      const rect = getDocumentRect(el2);
      if (rect.width === 0 && rect.height === 0) {
        state.hover = null;
        emit("overlay");
        return;
      }
      const fw = detectFramework(el2);
      const idPart = el2.id ? `#${el2.id}` : "";
      const clsPart = typeof el2.className === "string" && el2.className.trim() ? "." + el2.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
      state.hover = {
        el: el2,
        rect,
        tag: el2.tagName.toLowerCase(),
        selector: `${el2.tagName.toLowerCase()}${idPart || clsPart}`,
        frameworkText: formatFrameworkBadge(fw)
      };
      emit("overlay");
    }
    function stepHoverParent() {
      if (!state.hover?.el) return;
      const parent = state.hover.el.parentElement;
      if (!parent || parent.tagName.toLowerCase() === "html") return;
      hoverStack.push(state.hover.el);
      updateHoverElement(parent, false);
    }
    function stepHoverChild() {
      const prev = hoverStack.pop();
      if (!prev) return;
      updateHoverElement(prev, false);
    }
    function setDragRect(rect) {
      state.dragRect = rect;
      emit("overlay");
    }
    function startElementDraft(el2, anchorClient) {
      const rect = getDocumentRect(el2);
      const snapshot = captureElementSnapshot(el2);
      state.hover = null;
      hoverStack = [];
      state.dragRect = null;
      state.editingId = null;
      state.draft = {
        kind: "element",
        rect,
        anchorClient,
        element: snapshot
      };
      emit("overlay", "popover");
    }
    function startRegionDraft(docRect, anchorClient) {
      const region = collectElementsInRegion(docRect);
      state.hover = null;
      hoverStack = [];
      state.dragRect = null;
      state.editingId = null;
      state.draft = {
        kind: "region",
        rect: docRect,
        anchorClient,
        region
      };
      emit("overlay", "popover");
    }
    function cancelPopover() {
      state.draft = null;
      state.editingId = null;
      emit("overlay", "popover");
    }
    function saveDraft(categoryId, note) {
      if (!state.draft) return;
      const nextSeq = state.annotations.reduce((m, a) => Math.max(m, a.seq), 0) + 1;
      const now = Date.now();
      const item = {
        id: `zp-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        seq: nextSeq,
        kind: state.draft.kind,
        categoryId,
        note: note.trim(),
        status: "open",
        createdAt: now,
        updatedAt: now,
        pageUrl: window.location.href,
        pageTitle: document.title,
        viewport: getViewportInfo(),
        rect: state.draft.rect,
        element: state.draft.element,
        region: state.draft.region
      };
      state.annotations = [...state.annotations, item];
      state.settings = { ...state.settings, defaultCategoryId: categoryId };
      state.draft = null;
      persistAnnotations();
      persistSettings();
      emit("overlay", "toolbar", "popover", "drawer", "launcher");
      const cat = findCategory(state.settings.categories, categoryId);
      notify(`已记录 #${item.seq} [${cat.name}]`, "ok");
    }
    function openEdit(id) {
      state.draft = null;
      state.editingId = id;
      emit("overlay", "popover");
    }
    function updateAnnotation(id, categoryId, note) {
      state.annotations = state.annotations.map(
        (a) => a.id === id ? { ...a, categoryId, note: note.trim(), updatedAt: Date.now() } : a
      );
      state.editingId = null;
      persistAnnotations();
      emit("overlay", "toolbar", "popover", "drawer");
      notify("批注已更新", "ok");
    }
    function toggleResolved(id) {
      state.annotations = state.annotations.map(
        (a) => a.id === id ? { ...a, status: a.status === "resolved" ? "open" : "resolved", updatedAt: Date.now() } : a
      );
      persistAnnotations();
      emit("overlay", "toolbar", "drawer", "launcher");
    }
    function deleteAnnotation(id) {
      state.annotations = state.annotations.filter((a) => a.id !== id);
      if (state.editingId === id) state.editingId = null;
      persistAnnotations();
      emit("overlay", "toolbar", "popover", "drawer", "launcher");
      notify("已删除批注", "info");
    }
    function clearAnnotations(onlyResolved = false) {
      state.annotations = onlyResolved ? state.annotations.filter((a) => a.status !== "resolved") : [];
      state.editingId = null;
      persistAnnotations();
      emit("overlay", "toolbar", "popover", "drawer", "launcher");
      notify(onlyResolved ? "已清除已解决批注" : "已清空当前页批注", "info");
    }
    function focusAnnotation(id) {
      const item = state.annotations.find((a) => a.id === id);
      if (!item) return;
      const fresh = reanchorAnnotation(item);
      const rect = fresh ?? item.rect;
      if (fresh) {
        state.annotations = state.annotations.map((a) => a.id === id ? { ...a, rect: fresh } : a);
      }
      const targetTop = Math.max(0, rect.y - Math.round(window.innerHeight * 0.35));
      const targetLeft = Math.max(0, rect.x - Math.round(window.innerWidth * 0.35));
      window.scrollTo({ top: targetTop, left: targetLeft, behavior: "smooth" });
      if (highlightTimer !== null) window.clearTimeout(highlightTimer);
      state.highlightId = id;
      emit("overlay");
      highlightTimer = window.setTimeout(() => {
        state.highlightId = null;
        highlightTimer = null;
        emit("overlay");
      }, 1800);
    }
    function setDrawer(open, tab) {
      state.drawerOpen = open;
      if (tab) state.drawerTab = tab;
      emit("toolbar", "drawer");
    }
    function setFilterCategory(catId) {
      state.filterCategoryId = catId;
      emit("overlay", "drawer");
    }
    function setFilterStatus(status) {
      state.filterStatus = status;
      emit("overlay", "drawer");
    }
    function toggleHideMarkers() {
      state.hideMarkers = !state.hideMarkers;
      emit("overlay", "toolbar");
    }
    async function copyMarkdown(onlyFiltered = false) {
      const source = onlyFiltered ? filteredAnnotations() : state.annotations;
      const md = exportAnnotationsToMarkdown(source, state.settings.categories, {
        detail: state.settings.exportDetail,
        groupByCategory: state.settings.groupByCategory,
        includeResolved: true,
        pageTitle: document.title,
        pageUrl: window.location.href
      });
      if (!md) {
        notify("当前没有可导出的批注", "err");
        return false;
      }
      const ok = await bridge.copyText(md);
      if (!ok) {
        notify("复制失败，请尝试下载 Markdown 文件", "err");
        return false;
      }
      const copiedCount = source.length;
      if (state.settings.clearAfterCopy) {
        if (onlyFiltered) {
          const copiedIds = new Set(source.map((item) => item.id));
          state.annotations = state.annotations.filter((item) => !copiedIds.has(item.id));
          if (state.editingId && copiedIds.has(state.editingId)) {
            state.editingId = null;
          }
          if (state.highlightId && copiedIds.has(state.highlightId)) {
            state.highlightId = null;
            if (highlightTimer !== null) {
              window.clearTimeout(highlightTimer);
              highlightTimer = null;
            }
          }
        } else {
          state.annotations = [];
          state.editingId = null;
          state.highlightId = null;
          state.draft = null;
          if (highlightTimer !== null) {
            window.clearTimeout(highlightTimer);
            highlightTimer = null;
          }
        }
        persistAnnotations();
        emit("overlay", "toolbar", "popover", "drawer", "launcher");
        notify(`已复制 ${copiedCount} 条批注并清除`, "ok");
        return true;
      }
      notify(`已复制 ${copiedCount} 条批注（Markdown）`, "ok");
      return true;
    }
    async function copyMarkdownAndClose(onlyFiltered = false) {
      const ok = await copyMarkdown(onlyFiltered);
      if (ok) {
        await setActive(false);
      }
      return ok;
    }
    function downloadMarkdown(onlyFiltered = false) {
      const source = onlyFiltered ? filteredAnnotations() : state.annotations;
      const md = exportAnnotationsToMarkdown(source, state.settings.categories, {
        detail: state.settings.exportDetail,
        groupByCategory: state.settings.groupByCategory,
        includeResolved: true,
        pageTitle: document.title,
        pageUrl: window.location.href
      });
      if (!md) {
        notify("当前没有可导出的批注", "err");
        return;
      }
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const slug = (document.title || "page").replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 32);
      const a = document.createElement("a");
      a.href = url;
      a.download = `zhupi-${slug}-${Date.now().toString().slice(-6)}.md`;
      a.click();
      URL.revokeObjectURL(url);
      notify("已下载 Markdown 文件", "ok");
    }
    async function captureScreenshot() {
      if (!bridge.canCaptureScreenshot || !bridge.captureScreenshot) {
        notify("脚本版受浏览器安全策略限制，截图请使用扩展版", "info");
        return;
      }
      const prevDrawer = state.drawerOpen;
      state.drawerOpen = false;
      emit("drawer");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const dataUrl = await bridge.captureScreenshot();
      state.drawerOpen = prevDrawer;
      emit("drawer");
      if (!dataUrl) {
        notify("截图失败，请刷新当前页后重试", "err");
        return;
      }
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          notify("已复制带批注截图到剪贴板", "ok");
          return;
        }
      } catch {
      }
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `zhupi-screenshot-${Date.now().toString().slice(-6)}.png`;
      a.click();
      notify("已下载带批注截图（PNG）", "ok");
    }
    function addCategory(name, color) {
      const trimmed = name.trim();
      if (!trimmed) {
        notify("请输入分类名称", "err");
        return false;
      }
      if (state.settings.categories.some((c) => c.name === trimmed)) {
        notify("已存在同名分类", "err");
        return false;
      }
      const cat = {
        id: createCategoryId(trimmed, state.settings.categories),
        name: trimmed,
        color
      };
      state.settings = { ...state.settings, categories: [...state.settings.categories, cat] };
      persistSettings();
      emit("drawer", "popover");
      notify(`已添加分类「${trimmed}」`, "ok");
      return true;
    }
    function removeCategory(id) {
      if (state.settings.categories.length <= 1) {
        notify("至少保留一个分类", "err");
        return;
      }
      const remaining = state.settings.categories.filter((c) => c.id !== id);
      const fallbackId = remaining[0].id;
      state.settings = {
        ...state.settings,
        categories: remaining,
        defaultCategoryId: state.settings.defaultCategoryId === id ? fallbackId : state.settings.defaultCategoryId
      };
      if (state.filterCategoryId === id) state.filterCategoryId = "all";
      state.annotations = state.annotations.map(
        (a) => a.categoryId === id ? { ...a, categoryId: fallbackId } : a
      );
      persistSettings();
      persistAnnotations();
      emit("overlay", "drawer", "popover");
      notify("已删除分类", "info");
    }
    function updateExportDetail(detail) {
      state.settings = { ...state.settings, exportDetail: detail };
      persistSettings();
      emit("drawer");
    }
    function toggleGroupByCategory() {
      state.settings = { ...state.settings, groupByCategory: !state.settings.groupByCategory };
      persistSettings();
      emit("drawer");
    }
    function toggleClearAfterCopy() {
      state.settings = { ...state.settings, clearAfterCopy: !state.settings.clearAfterCopy };
      persistSettings();
      emit("drawer");
    }
    function toggleShowLauncher() {
      state.settings = { ...state.settings, showLauncher: !state.settings.showLauncher };
      persistSettings();
      emit("launcher", "drawer");
      notify(state.settings.showLauncher ? "已开启右下角入口印章" : "已隐藏右下角入口印章", "info");
    }
    function setTheme(theme) {
      state.settings = { ...state.settings, theme };
      persistSettings();
      emit("all");
    }
    return {
      state,
      bridge,
      subscribe,
      isPicking,
      openCount,
      filteredAnnotations,
      editingAnnotation,
      init,
      setActive,
      toggleActive,
      setAltPressed,
      togglePickLock,
      updateHoverElement,
      stepHoverParent,
      stepHoverChild,
      setDragRect,
      startElementDraft,
      startRegionDraft,
      cancelPopover,
      saveDraft,
      openEdit,
      updateAnnotation,
      toggleResolved,
      deleteAnnotation,
      clearAnnotations,
      focusAnnotation,
      setDrawer,
      setFilterCategory,
      setFilterStatus,
      toggleHideMarkers,
      copyMarkdown,
      copyMarkdownAndClose,
      downloadMarkdown,
      captureScreenshot,
      addCategory,
      removeCategory,
      updateExportDetail,
      toggleGroupByCategory,
      toggleClearAfterCopy,
      toggleShowLauncher,
      setTheme,
      syncViewport,
      reanchorAll,
      checkPageChanged,
      notify
    };
  }
  function applyInlineStyle(node, styleText) {
    for (const decl of styleText.split(";")) {
      const colonIdx = decl.indexOf(":");
      if (colonIdx <= 0) continue;
      const prop = decl.slice(0, colonIdx).trim();
      const rawVal = decl.slice(colonIdx + 1).trim();
      if (!prop || !rawVal) continue;
      const important = rawVal.endsWith("!important");
      const val = important ? rawVal.slice(0, -"!important".length).trim() : rawVal;
      node.style.setProperty(prop, val, important ? "important" : "");
    }
  }
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === void 0 || value === false) continue;
        if (value === true) {
          node.setAttribute(key, "");
        } else if (key === "className") {
          node.className = value;
        } else if (key === "style") {
          applyInlineStyle(node, value);
        } else {
          node.setAttribute(key, value);
        }
      }
    }
    for (const child of children) {
      if (child === null || child === void 0 || child === false) continue;
      node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }
  function svgIcon(innerSvg, size = 15) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.85");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = innerSvg;
    return svg;
  }
  const ICON_EYE = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
  const ICON_EYE_OFF = '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-6.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';
  const ICON_GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>';
  const ICON_CLOSE = '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>';
  function renderZhupiApp(container, store, options) {
    const root = el("div", { className: "zp-root", "data-theme": store.state.settings.theme });
    const launcherLayer = el("div");
    const overlayLayer = el("div");
    const toolbarLayer = el("div");
    const popoverLayer = el("div");
    const drawerLayer = el("div");
    const toastLayer = el("div");
    root.append(launcherLayer, overlayLayer, toolbarLayer, popoverLayer, drawerLayer, toastLayer);
    container.appendChild(root);
    let hoveredPin = null;
    let toolbarPos = null;
    let popoverKey = "";
    let newCatName = "";
    let newCatColor = PALETTE_SWATCHES[5];
    let dragAnchor = null;
    let suppressNextClick = false;
    let suppressClickTimer = null;
    let altUsedForPick = false;
    let scrollRaf = null;
    function toViewport(docX, docY) {
      return {
        left: docX - store.state.scrollX,
        top: docY - store.state.scrollY
      };
    }
    function getPinAnchor(item) {
      if (item.kind === "region") {
        return { x: item.rect.x, y: item.rect.y };
      }
      const wideOrCell = item.rect.width > 120 || item.element?.tagName === "td" || item.element?.tagName === "th" || item.element?.tagName === "tr";
      if (wideOrCell) {
        return { x: item.rect.x + 14, y: item.rect.y + 12 };
      }
      return { x: item.rect.x + item.rect.width, y: item.rect.y };
    }
    function renderLauncher() {
      launcherLayer.replaceChildren();
      if (store.state.active || !store.state.settings.showLauncher) return;
      const count = store.openCount();
      const btn = el(
        "button",
        { type: "button", className: "zp-launcher", title: "点击开启朱批网页批注（Alt+Shift+A）" },
        el("span", { className: "zp-seal" }, "批"),
        el("span", { className: "zp-launcher-label" }, count > 0 ? `朱批 (${count})` : "朱批")
      );
      btn.addEventListener("click", () => void store.setActive(true));
      launcherLayer.appendChild(btn);
    }
    function renderOverlay() {
      overlayLayer.replaceChildren();
      const s = store.state;
      if (!s.active) return;
      const picking = store.isPicking();
      if (picking) {
        overlayLayer.appendChild(el("div", { className: "zp-pick-veil", "aria-hidden": "true" }));
      }
      if (s.hover && !s.dragRect && picking) {
        const pos = toViewport(s.hover.rect.x, s.hover.rect.y);
        overlayLayer.appendChild(
          el("div", {
            className: "zp-hover-box",
            style: `left:${pos.left}px;top:${pos.top}px;width:${s.hover.rect.width}px;height:${s.hover.rect.height}px;`
          })
        );
        const above = pos.top > 34;
        const tipTop = above ? Math.max(6, pos.top - 28) : Math.min(s.viewportHeight - 32, pos.top + s.hover.rect.height + 6);
        const tipLeft = Math.max(8, Math.min(s.viewportWidth - 368, pos.left));
        overlayLayer.appendChild(
          el(
            "div",
            { className: "zp-hover-tip", style: `left:${tipLeft}px;top:${tipTop}px;` },
            el("code", {}, s.hover.selector),
            el("span", { className: "zp-dim" }, `${s.hover.rect.width}×${s.hover.rect.height}`),
            s.hover.frameworkText ? el("span", {}, s.hover.frameworkText) : null
          )
        );
      }
      if (s.dragRect) {
        const pos = toViewport(s.dragRect.x, s.dragRect.y);
        overlayLayer.appendChild(
          el(
            "div",
            {
              className: "zp-drag-box",
              style: `left:${pos.left}px;top:${pos.top}px;width:${s.dragRect.width}px;height:${s.dragRect.height}px;`
            },
            el("span", { className: "zp-drag-size" }, `${s.dragRect.width} × ${s.dragRect.height}`)
          )
        );
      }
      if (!s.hideMarkers) {
        for (const item of store.filteredAnnotations()) {
          const cat = findCategory(s.settings.categories, item.categoryId);
          const boxPos = toViewport(item.rect.x, item.rect.y);
          if (item.kind === "region") {
            overlayLayer.appendChild(
              el("div", {
                className: `zp-region-frame${item.status === "resolved" ? " is-resolved" : ""}${s.highlightId === item.id ? " is-highlight" : ""}`,
                style: `left:${boxPos.left}px;top:${boxPos.top}px;width:${item.rect.width}px;height:${item.rect.height}px;--zp-cat-color:${cat.color};`
              })
            );
          } else if (hoveredPin?.id === item.id || s.highlightId === item.id || s.editingId === item.id) {
            overlayLayer.appendChild(
              el("div", {
                className: "zp-pin-hover-outline",
                style: `left:${boxPos.left}px;top:${boxPos.top}px;width:${item.rect.width}px;height:${item.rect.height}px;--zp-cat-color:${cat.color};`
              })
            );
          }
          const anchor = getPinAnchor(item);
          const pinPos = toViewport(anchor.x, anchor.y);
          const pin = el(
            "button",
            {
              type: "button",
              className: `zp-pin${item.status === "resolved" ? " is-resolved" : ""}${s.highlightId === item.id ? " is-highlight" : ""}`,
              style: `left:${pinPos.left}px;top:${pinPos.top}px;--zp-cat-color:${cat.color};`,
              title: `#${item.seq} [${cat.name}] ${item.note}`
            },
            el("span", {}, String(item.seq)),
            item.status === "resolved" ? el("span", {}, "✓") : null
          );
          pin.addEventListener("mouseenter", () => {
            hoveredPin = item;
            renderOverlay();
          });
          pin.addEventListener("mouseleave", () => {
            if (hoveredPin?.id === item.id) {
              hoveredPin = null;
              renderOverlay();
            }
          });
          pin.addEventListener("click", (e) => {
            e.stopPropagation();
            hoveredPin = null;
            store.openEdit(item.id);
          });
          overlayLayer.appendChild(pin);
        }
      }
      if (hoveredPin && !s.annotations.some((a) => a.id === hoveredPin.id)) {
        hoveredPin = null;
      }
      if (hoveredPin && !s.draft && !s.editingId) {
        const cat = findCategory(s.settings.categories, hoveredPin.categoryId);
        const anchor = getPinAnchor(hoveredPin);
        const pos = toViewport(anchor.x, anchor.y);
        const left = Math.max(10, Math.min(s.viewportWidth - 274, pos.left + 14));
        const top = Math.max(10, Math.min(s.viewportHeight - 104, pos.top - 10));
        overlayLayer.appendChild(
          el(
            "div",
            { className: "zp-pin-preview", style: `left:${left}px;top:${top}px;` },
            el(
              "div",
              { className: "zp-pin-preview-head" },
              el("span", { className: "zp-cat-swatch", style: `--zp-cat-color:${cat.color};` }),
              el("span", {}, `#${hoveredPin.seq} · ${cat.name}`),
              el("span", {}, `· ${hoveredPin.kind === "region" ? "框选" : "元素"}`)
            ),
            el("div", { className: "zp-pin-preview-text" }, hoveredPin.note || "（无说明）")
          )
        );
      }
    }
    function renderToolbar() {
      toolbarLayer.replaceChildren();
      const s = store.state;
      if (!s.active) return;
      const barStyle = toolbarPos ? `left:${toolbarPos.x}px;top:${toolbarPos.y}px;` : "left:50%;bottom:18px;transform:translateX(-50%);";
      const bar = el("div", {
        className: "zp-toolbar",
        style: barStyle,
        role: "toolbar",
        "aria-label": "朱批工具栏"
      });
      const handle = el(
        "div",
        { className: "zp-drag-handle", title: "按住拖动工具栏" },
        el("span", { className: "zp-seal" }, "批"),
        el("span", { className: "zp-brand-name" }, "朱批")
      );
      handle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = bar.getBoundingClientRect();
        toolbarPos = { x: rect.left, y: rect.top };
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        const onMove = (ev) => {
          const w = bar.offsetWidth;
          const h = bar.offsetHeight;
          toolbarPos = {
            x: Math.max(8, Math.min(window.innerWidth - w - 8, ev.clientX - offsetX)),
            y: Math.max(8, Math.min(window.innerHeight - h - 8, ev.clientY - offsetY))
          };
          bar.style.left = `${toolbarPos.x}px`;
          bar.style.top = `${toolbarPos.y}px`;
          bar.style.bottom = "";
          bar.style.transform = "";
        };
        const onUp = () => {
          window.removeEventListener("mousemove", onMove, true);
          window.removeEventListener("mouseup", onUp, true);
        };
        window.addEventListener("mousemove", onMove, true);
        window.addEventListener("mouseup", onUp, true);
      });
      const statusText = s.altPressed ? "拾取中 · 点选或框选" : s.pickLocked ? "已锁定拾取" : "按住 Alt 选元素 / 框选";
      const pickBtn = el(
        "button",
        {
          type: "button",
          className: `zp-pill-btn${store.isPicking() ? " is-active" : ""}`,
          title: "默认按住 Alt 键点选元素或拖拽框选；点击可切换免按 Alt 锁定模式"
        },
        el("span", { className: "zp-dot" }),
        el("span", {}, statusText)
      );
      pickBtn.addEventListener("click", () => store.togglePickLock());
      const listBtn = el(
        "button",
        {
          type: "button",
          className: `zp-pill-btn${s.drawerOpen && s.drawerTab === "list" ? " is-active" : ""}`
        },
        el("span", {}, "批注"),
        s.annotations.length > 0 ? el("span", { className: "zp-badge" }, `${store.openCount()}/${s.annotations.length}`) : null
      );
      listBtn.addEventListener("click", () => {
        if (s.drawerOpen && s.drawerTab === "list") {
          store.setDrawer(false);
        } else {
          store.setDrawer(true, "list");
        }
      });
      const copyBtn = el(
        "button",
        {
          type: "button",
          className: "zp-pill-btn",
          disabled: s.annotations.length === 0,
          title: "复制结构化中文 Markdown 给 AI 编程助手"
        },
        "复制"
      );
      copyBtn.addEventListener("click", () => void store.copyMarkdown(false));
      const copyCloseBtn = el(
        "button",
        {
          type: "button",
          className: "zp-pill-btn is-primary",
          disabled: s.annotations.length === 0,
          title: "复制结构化中文 Markdown 并关闭朱批模式"
        },
        "复制并关闭"
      );
      copyCloseBtn.addEventListener("click", () => void store.copyMarkdownAndClose(false));
      bar.append(handle, el("span", { className: "zp-sep" }), pickBtn, listBtn, copyBtn, copyCloseBtn);
      if (store.bridge.canCaptureScreenshot) {
        const shotBtn = el(
          "button",
          { type: "button", className: "zp-pill-btn", title: "截取当前带批注标点的页面画面" },
          "截图"
        );
        shotBtn.addEventListener("click", () => void store.captureScreenshot());
        bar.appendChild(shotBtn);
      }
      const eyeBtn = el(
        "button",
        {
          type: "button",
          className: `zp-icon-btn${s.hideMarkers ? " is-active" : ""}`,
          title: s.hideMarkers ? "显示页面标点" : "暂时隐藏页面标点"
        },
        svgIcon(s.hideMarkers ? ICON_EYE_OFF : ICON_EYE)
      );
      eyeBtn.addEventListener("click", () => store.toggleHideMarkers());
      const gearBtn = el(
        "button",
        {
          type: "button",
          className: `zp-icon-btn${s.drawerOpen && s.drawerTab === "settings" ? " is-active" : ""}`,
          title: "分类与导出设置"
        },
        svgIcon(ICON_GEAR)
      );
      gearBtn.addEventListener("click", () => {
        if (s.drawerOpen && s.drawerTab === "settings") {
          store.setDrawer(false);
        } else {
          store.setDrawer(true, "settings");
        }
      });
      const closeBtn = el(
        "button",
        { type: "button", className: "zp-icon-btn", title: "关闭朱批模式（Esc）" },
        svgIcon(ICON_CLOSE)
      );
      closeBtn.addEventListener("click", () => void store.setActive(false));
      bar.append(el("span", { className: "zp-sep" }), eyeBtn, gearBtn, closeBtn);
      toolbarLayer.appendChild(bar);
    }
    function renderPopover() {
      const s = store.state;
      const editing = store.editingAnnotation();
      const draft = s.draft;
      if (!s.active || !draft && !editing) {
        popoverKey = "";
        popoverLayer.replaceChildren();
        return;
      }
      const nextKey = editing ? `edit:${editing.id}:${s.settings.categories.map((c) => c.id).join(",")}` : `draft:${draft.kind}:${draft.rect.x},${draft.rect.y}:${s.settings.categories.map((c) => c.id).join(",")}`;
      if (nextKey === popoverKey && popoverLayer.firstElementChild) {
        return;
      }
      popoverKey = nextKey;
      popoverLayer.replaceChildren();
      let selectedCatId = editing ? editing.categoryId : s.settings.defaultCategoryId;
      if (!s.settings.categories.some((c) => c.id === selectedCatId)) {
        selectedCatId = s.settings.categories[0].id;
      }
      let cx = Math.round(s.viewportWidth / 2 - 188);
      let cy = Math.round(s.viewportHeight / 2 - 120);
      if (draft) {
        cx = draft.anchorClient.x + 14;
        cy = draft.anchorClient.y + 14;
      } else if (editing) {
        cx = editing.rect.x + editing.rect.width - s.scrollX + 14;
        cy = editing.rect.y - s.scrollY + 14;
      }
      const left = Math.max(12, Math.min(s.viewportWidth - 392, cx));
      const top = Math.max(12, Math.min(s.viewportHeight - 280, cy));
      let title = "";
      let sub = "";
      if (editing) {
        if (editing.kind === "region" && editing.region) {
          title = `编辑 #${editing.seq} · 区域框选`;
          sub = `${editing.rect.width}×${editing.rect.height}px · 命中 ${editing.region.elements.length} 个元素`;
        } else {
          const fw = formatFrameworkBadge(editing.element?.framework);
          title = `编辑 #${editing.seq} · <${editing.element?.tagName ?? "el"}>`;
          sub = fw ? `${fw} · ${editing.element?.selector ?? ""}` : editing.element?.selector ?? "";
        }
      } else if (draft) {
        if (draft.kind === "region" && draft.region) {
          title = "新增区域批注";
          sub = `${draft.rect.width}×${draft.rect.height}px · 命中 ${draft.region.elements.length} 个元素`;
        } else {
          const fw = formatFrameworkBadge(draft.element?.framework);
          title = `新增元素批注 · <${draft.element?.tagName ?? "el"}>`;
          sub = fw ? `${fw} · ${draft.element?.selector ?? ""}` : draft.element?.selector ?? "";
        }
      }
      const popover = el("div", {
        className: "zp-popover",
        style: `left:${left}px;top:${top}px;`,
        role: "dialog",
        tabindex: "-1",
        "aria-label": title
      });
      const closeBtn = el(
        "button",
        { type: "button", className: "zp-icon-btn", title: "关闭（Esc）" },
        svgIcon(ICON_CLOSE, 14)
      );
      closeBtn.addEventListener("click", () => store.cancelPopover());
      const head = el(
        "div",
        { className: "zp-popover-head" },
        el(
          "div",
          { className: "zp-target-meta" },
          el("div", { className: "zp-target-title" }, title),
          el("div", { className: "zp-target-sub", title: sub }, sub)
        ),
        closeBtn
      );
      const catRow = el("div", { className: "zp-cat-row", role: "radiogroup", "aria-label": "批注分类" });
      const chipMap = /* @__PURE__ */ new Map();
      const selectCat = (catId) => {
        selectedCatId = catId;
        for (const [id, btn] of chipMap) {
          btn.classList.toggle("is-selected", id === catId);
        }
      };
      s.settings.categories.forEach((cat, idx) => {
        const chip = el(
          "button",
          {
            type: "button",
            className: `zp-cat-chip${selectedCatId === cat.id ? " is-selected" : ""}`,
            style: `--zp-cat-color:${cat.color};`,
            title: idx < 9 ? `快捷键 Alt+${idx + 1}` : cat.name
          },
          el("span", { className: "zp-cat-swatch", style: `--zp-cat-color:${cat.color};` }),
          el("span", {}, cat.name)
        );
        chip.addEventListener("click", () => selectCat(cat.id));
        chipMap.set(cat.id, chip);
        catRow.appendChild(chip);
      });
      const textarea = el("textarea", {
        className: "zp-textarea",
        placeholder: "写下这里的问题、要改成的效果或补充说明…"
      });
      textarea.value = editing ? editing.note : "";
      const handleSave = () => {
        if (!textarea.value.trim()) {
          store.notify("请填写批注内容", "err");
          textarea.focus();
          return;
        }
        if (editing) {
          store.updateAnnotation(editing.id, selectedCatId, textarea.value);
        } else {
          store.saveDraft(selectedCatId, textarea.value);
        }
      };
      popover.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          handleSave();
          return;
        }
        if (e.altKey && e.key >= "1" && e.key <= "9") {
          const cat = s.settings.categories[Number(e.key) - 1];
          if (cat) {
            e.preventDefault();
            e.stopPropagation();
            selectCat(cat.id);
          }
        }
      });
      const btnGroup = el("div", { className: "zp-btn-group" });
      if (editing) {
        const delBtn = el("button", { type: "button", className: "zp-link-btn is-danger" }, "删除");
        delBtn.addEventListener("click", () => store.deleteAnnotation(editing.id));
        btnGroup.appendChild(delBtn);
      }
      const cancelBtn = el("button", { type: "button", className: "zp-pill-btn" }, "取消");
      cancelBtn.addEventListener("click", () => store.cancelPopover());
      const saveBtn = el("button", { type: "button", className: "zp-pill-btn is-primary" }, "保存");
      saveBtn.addEventListener("click", handleSave);
      btnGroup.append(cancelBtn, saveBtn);
      const foot = el(
        "div",
        { className: "zp-popover-foot" },
        el("span", { className: "zp-hint" }, "Ctrl+Enter 保存 · Alt+1~5 切分类"),
        btnGroup
      );
      const body = el("div", { className: "zp-popover-body" }, catRow, textarea, foot);
      popover.append(head, body);
      popoverLayer.appendChild(popover);
      queueMicrotask(() => textarea.focus());
    }
    function renderDrawer() {
      drawerLayer.replaceChildren();
      const s = store.state;
      if (!s.active || !s.drawerOpen) return;
      const drawer = el("aside", { className: "zp-drawer", "aria-label": "朱批面板" });
      const listTab = el(
        "button",
        { type: "button", className: `zp-tab-btn${s.drawerTab === "list" ? " is-active" : ""}` },
        `批注列表（${s.annotations.length}）`
      );
      listTab.addEventListener("click", () => store.setDrawer(true, "list"));
      const settingsTab = el(
        "button",
        { type: "button", className: `zp-tab-btn${s.drawerTab === "settings" ? " is-active" : ""}` },
        "分类与设置"
      );
      settingsTab.addEventListener("click", () => store.setDrawer(true, "settings"));
      const closeBtn = el(
        "button",
        { type: "button", className: "zp-icon-btn", title: "收起面板" },
        svgIcon(ICON_CLOSE, 14)
      );
      closeBtn.addEventListener("click", () => store.setDrawer(false));
      drawer.appendChild(
        el(
          "div",
          { className: "zp-drawer-head" },
          el("div", { className: "zp-drawer-tabs" }, listTab, settingsTab),
          closeBtn
        )
      );
      if (s.drawerTab === "list") {
        const catRow = el("div", { className: "zp-cat-row" });
        const allChip = el(
          "button",
          {
            type: "button",
            className: `zp-cat-chip${s.filterCategoryId === "all" ? " is-selected" : ""}`,
            style: "--zp-cat-color: var(--zp-accent);"
          },
          "全部"
        );
        allChip.addEventListener("click", () => store.setFilterCategory("all"));
        catRow.appendChild(allChip);
        for (const cat of s.settings.categories) {
          const count = s.annotations.filter((a) => a.categoryId === cat.id).length;
          const chip = el(
            "button",
            {
              type: "button",
              className: `zp-cat-chip${s.filterCategoryId === cat.id ? " is-selected" : ""}`,
              style: `--zp-cat-color:${cat.color};`
            },
            el("span", { className: "zp-cat-swatch", style: `--zp-cat-color:${cat.color};` }),
            el("span", {}, count > 0 ? `${cat.name} ${count}` : cat.name)
          );
          chip.addEventListener("click", () => store.setFilterCategory(cat.id));
          catRow.appendChild(chip);
        }
        const seg = el("div", { className: "zp-seg" });
        const statuses = [
          { value: "all", label: "全部" },
          { value: "open", label: "待处理" },
          { value: "resolved", label: "已解决" }
        ];
        for (const st of statuses) {
          const b = el(
            "button",
            { type: "button", className: s.filterStatus === st.value ? "is-active" : "" },
            st.label
          );
          b.addEventListener("click", () => store.setFilterStatus(st.value));
          seg.appendChild(b);
        }
        const statusRow = el("div", { className: "zp-status-row" }, seg);
        if (s.annotations.length > 0) {
          const clearBtn = el("button", { type: "button", className: "zp-link-btn is-danger" }, "清空本页");
          clearBtn.addEventListener("click", () => store.clearAnnotations(false));
          statusRow.appendChild(clearBtn);
        }
        drawer.appendChild(el("div", { className: "zp-drawer-filters" }, catRow, statusRow));
        const body = el("div", { className: "zp-drawer-body" });
        const list = store.filteredAnnotations();
        if (list.length === 0) {
          const sub = el("div", { className: "zp-empty-sub" });
          sub.innerHTML = "按住 <strong>Alt</strong> 单击选择元素，或按住 <strong>Alt</strong> 拖拽框选区域。<br/>悬停时可用 <strong>↑ / ↓</strong> 微调父子元素层级。";
          body.appendChild(
            el(
              "div",
              { className: "zp-empty" },
              el("span", { className: "zp-seal" }, "批"),
              el("div", { className: "zp-empty-title" }, s.annotations.length === 0 ? "尚无批注" : "当前筛选下没有批注"),
              sub
            )
          );
        } else {
          for (const item of list) {
            const cat = findCategory(s.settings.categories, item.categoryId);
            const card = el("article", {
              className: `zp-card${item.status === "resolved" ? " is-resolved" : ""}`
            });
            const headLeft = el(
              "div",
              { className: "zp-card-left" },
              el("span", { className: "zp-seq-tag", style: `--zp-cat-color:${cat.color};` }, `#${item.seq}`),
              el("span", { className: "zp-cat-label", style: `--zp-cat-color:${cat.color};` }, cat.name),
              el("span", { className: "zp-kind-tag" }, `· ${item.kind === "region" ? "框选" : `<${item.element?.tagName ?? "el"}>`}`)
            );
            card.appendChild(
              el("div", { className: "zp-card-head" }, headLeft, item.status === "resolved" ? el("span", { className: "zp-kind-tag" }, "已解决") : null)
            );
            card.appendChild(el("div", { className: "zp-card-note" }, item.note || "（无说明）"));
            if (item.kind === "element" && item.element) {
              const fw = formatFrameworkBadge(item.element.framework);
              const selText = fw ? `${fw} · ${item.element.selector}` : item.element.selector;
              card.appendChild(el("div", { className: "zp-card-selector", title: item.element.selector }, selText));
            } else if (item.kind === "region" && item.region) {
              card.appendChild(
                el(
                  "div",
                  { className: "zp-card-selector" },
                  `区域 ${item.rect.width}×${item.rect.height}px · 命中 ${item.region.elements.length} 个元素`
                )
              );
            }
            const focusBtn = el("button", { type: "button", className: "zp-link-btn" }, "定位");
            focusBtn.addEventListener("click", () => store.focusAnnotation(item.id));
            const editBtn = el("button", { type: "button", className: "zp-link-btn" }, "编辑");
            editBtn.addEventListener("click", () => store.openEdit(item.id));
            const resolveBtn = el("button", { type: "button", className: "zp-link-btn" }, item.status === "resolved" ? "重开" : "解决");
            resolveBtn.addEventListener("click", () => store.toggleResolved(item.id));
            const delBtn = el("button", { type: "button", className: "zp-link-btn is-danger" }, "删除");
            delBtn.addEventListener("click", () => store.deleteAnnotation(item.id));
            card.appendChild(el("div", { className: "zp-card-actions" }, focusBtn, editBtn, resolveBtn, delBtn));
            body.appendChild(card);
          }
        }
        drawer.appendChild(body);
        const detailSeg = el("div", { className: "zp-seg" });
        const details = [
          { value: "compact", label: "精简" },
          { value: "standard", label: "标准" },
          { value: "detailed", label: "详尽" }
        ];
        for (const opt of details) {
          const b = el(
            "button",
            { type: "button", className: s.settings.exportDetail === opt.value ? "is-active" : "" },
            opt.label
          );
          b.addEventListener("click", () => store.updateExportDetail(opt.value));
          detailSeg.appendChild(b);
        }
        const dlBtn = el(
          "button",
          { type: "button", className: "zp-pill-btn", disabled: list.length === 0 },
          "下载 .md"
        );
        dlBtn.addEventListener("click", () => store.downloadMarkdown(true));
        const copyFilteredBtn = el(
          "button",
          {
            type: "button",
            className: "zp-pill-btn is-primary",
            style: "flex:1;justify-content:center;",
            disabled: list.length === 0
          },
          `复制当前筛选（${list.length}）`
        );
        copyFilteredBtn.addEventListener("click", () => void store.copyMarkdown(true));
        drawer.appendChild(
          el(
            "div",
            { className: "zp-drawer-foot" },
            el("div", { className: "zp-foot-row" }, el("span", { className: "zp-hint" }, "导出档位"), detailSeg),
            el("div", { className: "zp-foot-row" }, dlBtn, copyFilteredBtn)
          )
        );
      } else {
        const body = el("div", { className: "zp-drawer-body" });
        const catSection = el("section", { className: "zp-setting-group" }, el("div", { className: "zp-setting-title" }, "批注分类管理"));
        for (const cat of s.settings.categories) {
          const left = el(
            "div",
            { style: "display:flex;align-items:center;gap:8px;" },
            el("span", {
              className: "zp-cat-swatch",
              style: `--zp-cat-color:${cat.color};width:12px;height:12px;border-radius:3px;`
            }),
            el("span", {}, cat.name)
          );
          const row = el("div", { className: "zp-cat-manage-item" }, left);
          if (s.settings.categories.length > 1) {
            const rmBtn = el("button", { type: "button", className: "zp-link-btn is-danger" }, "移除");
            rmBtn.addEventListener("click", () => store.removeCategory(cat.id));
            row.appendChild(rmBtn);
          }
          catSection.appendChild(row);
        }
        const nameInput = el("input", {
          type: "text",
          className: "zp-input",
          maxlength: "12",
          placeholder: "新增分类名（如：文案、交互、性能）"
        });
        nameInput.value = newCatName;
        nameInput.addEventListener("input", () => {
          newCatName = nameInput.value;
        });
        const submitNewCat = () => {
          if (store.addCategory(newCatName, newCatColor)) {
            newCatName = "";
          }
        };
        nameInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") submitNewCat();
        });
        const swatches = el("div", { className: "zp-swatches" });
        for (const hex of PALETTE_SWATCHES) {
          const sw = el("button", {
            type: "button",
            className: `zp-swatch-btn${newCatColor === hex ? " is-selected" : ""}`,
            style: `background:${hex};`,
            title: hex
          });
          sw.addEventListener("click", () => {
            newCatColor = hex;
            renderDrawer();
          });
          swatches.appendChild(sw);
        }
        const addBtn = el("button", { type: "button", className: "zp-pill-btn" }, "添加分类");
        addBtn.addEventListener("click", submitNewCat);
        catSection.appendChild(el("div", { className: "zp-cat-add-form" }, nameInput, swatches, addBtn));
        body.appendChild(catSection);
        const prefSection = el("section", { className: "zp-setting-group" }, el("div", { className: "zp-setting-title" }, "外观与导出偏好"));
        const lightBtn = el("button", { type: "button", className: s.settings.theme === "light" ? "is-active" : "" }, "宣纸浅色");
        lightBtn.addEventListener("click", () => store.setTheme("light"));
        const darkBtn = el("button", { type: "button", className: s.settings.theme === "dark" ? "is-active" : "" }, "松墨深色");
        darkBtn.addEventListener("click", () => store.setTheme("dark"));
        prefSection.appendChild(
          el("div", { className: "zp-foot-row" }, el("span", {}, "界面色调"), el("div", { className: "zp-seg" }, lightBtn, darkBtn))
        );
        const groupCb = el("input", { type: "checkbox" });
        groupCb.checked = s.settings.groupByCategory;
        groupCb.addEventListener("change", () => store.toggleGroupByCategory());
        prefSection.appendChild(el("label", { className: "zp-toggle-row" }, el("span", {}, "导出 Markdown 按分类分组"), groupCb));
        const clearCb = el("input", { type: "checkbox" });
        clearCb.checked = s.settings.clearAfterCopy;
        clearCb.addEventListener("change", () => store.toggleClearAfterCopy());
        prefSection.appendChild(
          el("label", { className: "zp-toggle-row" }, el("span", {}, "复制 Markdown 后自动清除已复制批注"), clearCb)
        );
        {
          const launcherCb = el("input", { type: "checkbox" });
          launcherCb.checked = s.settings.showLauncher;
          launcherCb.addEventListener("change", () => store.toggleShowLauncher());
          prefSection.appendChild(
            el("label", { className: "zp-toggle-row" }, el("span", {}, "未开启时显示右下角「批」印章"), launcherCb)
          );
        }
        body.appendChild(prefSection);
        const helpText = el("div", { className: "zp-hint", style: "line-height:1.8;" });
        helpText.innerHTML = "• <strong>Alt + Shift + A</strong> / ScriptCat 菜单：开启或关闭<br/>• <strong>Alt + 单击</strong>：选中单个 DOM 元素并批注<br/>• <strong>Alt + 拖拽</strong>：拉框选择页面区域并批注<br/>• <strong>Alt + ↑ / ↓</strong>：微调父/子元素层级<br/>• <strong>Alt + 1~5</strong>：弹窗中快速切换分类<br/>• <strong>Ctrl + Enter</strong>：保存当前批注<br/>• <strong>Esc</strong>：逐层关闭弹窗 / 退出朱批模式";
        body.appendChild(
          el("section", { className: "zp-setting-group" }, el("div", { className: "zp-setting-title" }, "快捷操作说明"), helpText)
        );
        drawer.appendChild(body);
      }
      drawerLayer.appendChild(drawer);
    }
    function renderToast() {
      toastLayer.replaceChildren();
      const t = store.state.toast;
      if (!t) return;
      toastLayer.appendChild(
        el(
          "div",
          {
            className: `zp-toast${t.tone === "ok" ? " is-ok" : t.tone === "err" ? " is-err" : ""}`,
            role: "status"
          },
          t.text
        )
      );
    }
    function render(areas) {
      root.setAttribute("data-theme", store.state.settings.theme);
      const all = areas.has("all");
      if (all || areas.has("launcher")) renderLauncher();
      if (all || areas.has("overlay")) renderOverlay();
      if (all || areas.has("toolbar")) renderToolbar();
      if (all || areas.has("popover")) renderPopover();
      if (all || areas.has("drawer")) renderDrawer();
      if (all || areas.has("toast")) renderToast();
    }
    const unsub = store.subscribe(render);
    function pickElementAt(clientX, clientY) {
      const stack = document.elementsFromPoint(clientX, clientY);
      for (const node of stack) {
        if (isZhupiElement(node)) continue;
        if (node.tagName.toLowerCase() === "html") continue;
        return node;
      }
      return null;
    }
    function scheduleSuppressClick() {
      suppressNextClick = true;
      if (suppressClickTimer !== null) window.clearTimeout(suppressClickTimer);
      suppressClickTimer = window.setTimeout(() => {
        suppressNextClick = false;
        suppressClickTimer = null;
      }, 180);
    }
    const onKeyDown = (e) => {
      if (!store.state.active) return;
      if (e.key === "Alt") {
        if (!store.state.altPressed) {
          altUsedForPick = false;
          store.setAltPressed(true);
        }
        return;
      }
      if (e.key === "Escape") {
        if (store.state.draft || store.state.editingId) {
          e.preventDefault();
          e.stopPropagation();
          store.cancelPopover();
          return;
        }
        if (dragAnchor) {
          e.preventDefault();
          e.stopPropagation();
          dragAnchor = null;
          store.setDragRect(null);
          return;
        }
        if (store.state.drawerOpen) {
          e.preventDefault();
          e.stopPropagation();
          store.setDrawer(false);
          return;
        }
        if (store.state.pickLocked) {
          e.preventDefault();
          e.stopPropagation();
          store.togglePickLock();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        void store.setActive(false);
        return;
      }
      if (store.isPicking() && store.state.hover && !dragAnchor) {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          e.stopPropagation();
          altUsedForPick = true;
          store.stepHoverParent();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          e.stopPropagation();
          altUsedForPick = true;
          store.stepHoverChild();
        }
      }
    };
    const onKeyUp = (e) => {
      if (!store.state.active) return;
      if (e.key === "Alt") {
        if (altUsedForPick) e.preventDefault();
        altUsedForPick = false;
        store.setAltPressed(false);
      }
    };
    const onMouseMove = (e) => {
      if (!store.state.active) return;
      if (e.altKey !== store.state.altPressed) {
        store.setAltPressed(e.altKey);
      }
      if (dragAnchor) {
        const curPageX = e.clientX + window.scrollX;
        const curPageY = e.clientY + window.scrollY;
        const dx = Math.abs(e.clientX - dragAnchor.clientX);
        const dy = Math.abs(e.clientY - dragAnchor.clientY);
        if (dx >= 6 || dy >= 6) {
          altUsedForPick = true;
          store.setDragRect({
            x: Math.round(Math.min(dragAnchor.pageX, curPageX)),
            y: Math.round(Math.min(dragAnchor.pageY, curPageY)),
            width: Math.round(Math.abs(curPageX - dragAnchor.pageX)),
            height: Math.round(Math.abs(curPageY - dragAnchor.pageY))
          });
        }
        return;
      }
      if (!store.isPicking()) return;
      if (isZhupiElement(e.target)) {
        store.updateHoverElement(null);
        return;
      }
      const target = pickElementAt(e.clientX, e.clientY);
      if (target && target !== store.state.hover?.el) {
        store.updateHoverElement(target, true);
      }
    };
    const onMouseDown = (e) => {
      if (!store.state.active || !store.isPicking()) return;
      if (e.button !== 0 || isZhupiElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      altUsedForPick = true;
      dragAnchor = {
        clientX: e.clientX,
        clientY: e.clientY,
        pageX: e.clientX + window.scrollX,
        pageY: e.clientY + window.scrollY,
        startEl: store.state.hover?.el ?? pickElementAt(e.clientX, e.clientY)
      };
    };
    const onMouseUp = (e) => {
      if (!dragAnchor) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const anchor = dragAnchor;
      dragAnchor = null;
      scheduleSuppressClick();
      const dx = Math.abs(e.clientX - anchor.clientX);
      const dy = Math.abs(e.clientY - anchor.clientY);
      if (dx >= 6 || dy >= 6) {
        const curPageX = e.clientX + window.scrollX;
        const curPageY = e.clientY + window.scrollY;
        store.startRegionDraft(
          {
            x: Math.round(Math.min(anchor.pageX, curPageX)),
            y: Math.round(Math.min(anchor.pageY, curPageY)),
            width: Math.max(8, Math.round(Math.abs(curPageX - anchor.pageX))),
            height: Math.max(8, Math.round(Math.abs(curPageY - anchor.pageY)))
          },
          { x: e.clientX, y: e.clientY }
        );
        return;
      }
      store.setDragRect(null);
      const pickedEl = anchor.startEl ?? pickElementAt(e.clientX, e.clientY);
      if (pickedEl) {
        store.startElementDraft(pickedEl, { x: e.clientX, y: e.clientY });
      }
    };
    const onClickCapture = (e) => {
      if (!store.state.active || isZhupiElement(e.target)) return;
      if (suppressNextClick || store.isPicking()) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };
    const onWindowBlur = () => {
      store.setAltPressed(false);
      dragAnchor = null;
      store.setDragRect(null);
    };
    const onScroll = () => {
      if (!store.state.active || scrollRaf !== null) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = null;
        store.syncViewport();
      });
    };
    const onResize = () => {
      if (!store.state.active) return;
      store.syncViewport();
      store.reanchorAll();
    };
    const onRouteChange = () => {
      if (store.state.active) void store.checkPageChanged();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("click", onClickCapture, true);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("popstate", onRouteChange);
    window.addEventListener("hashchange", onRouteChange);
    window.addEventListener("urlchange", onRouteChange);
    const hrefPollTimer = window.setInterval(onRouteChange, 1500);
    void store.init();
    render(/* @__PURE__ */ new Set(["all"]));
    return () => {
      unsub();
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("popstate", onRouteChange);
      window.removeEventListener("hashchange", onRouteChange);
      window.removeEventListener("urlchange", onRouteChange);
      window.clearInterval(hrefPollTimer);
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
      if (suppressClickTimer !== null) window.clearTimeout(suppressClickTimer);
      root.remove();
    };
  }
  const cssText = ':host {\n  all: initial;\n  position: fixed;\n  inset: 0;\n  z-index: 2147483646;\n  pointer-events: none;\n  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif;\n  font-size: 13px;\n  line-height: 1.5;\n  -webkit-font-smoothing: antialiased;\n}\n\n.zp-root {\n  --zp-bg: #faf8f4;\n  --zp-bg-soft: #f1ede6;\n  --zp-bg-hover: #e9e4db;\n  --zp-text: #1f1e1c;\n  --zp-text-muted: #6e6860;\n  --zp-border: rgba(31, 30, 28, 0.13);\n  --zp-border-strong: rgba(31, 30, 28, 0.24);\n  --zp-accent: #b83b3b;\n  --zp-accent-soft: rgba(184, 59, 59, 0.11);\n  --zp-shadow: 0 10px 30px rgba(24, 21, 18, 0.14), 0 2px 6px rgba(24, 21, 18, 0.08);\n  --zp-shadow-sm: 0 4px 14px rgba(24, 21, 18, 0.12);\n  --zp-serif: "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif;\n  --zp-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;\n  color: var(--zp-text);\n}\n\n.zp-root[data-theme="dark"] {\n  --zp-bg: #1c1b19;\n  --zp-bg-soft: #262421;\n  --zp-bg-hover: #302d29;\n  --zp-text: #ece6dc;\n  --zp-text-muted: #9d9589;\n  --zp-border: rgba(236, 230, 220, 0.14);\n  --zp-border-strong: rgba(236, 230, 220, 0.26);\n  --zp-accent: #cf5252;\n  --zp-accent-soft: rgba(207, 82, 82, 0.18);\n  --zp-shadow: 0 12px 34px rgba(0, 0, 0, 0.48), 0 2px 8px rgba(0, 0, 0, 0.32);\n  --zp-shadow-sm: 0 4px 16px rgba(0, 0, 0, 0.38);\n}\n\n.zp-root *,\n.zp-root *::before,\n.zp-root *::after {\n  box-sizing: border-box;\n}\n\n.zp-root button,\n.zp-root input,\n.zp-root textarea,\n.zp-root select {\n  font-family: inherit;\n  font-size: inherit;\n  color: inherit;\n}\n\n/* Picking cursor backdrop */\n.zp-pick-veil {\n  position: fixed;\n  inset: 0;\n  pointer-events: none;\n  cursor: crosshair;\n  z-index: 1;\n}\n\n/* Hover highlight */\n.zp-hover-box {\n  position: fixed;\n  pointer-events: none;\n  border: 1.5px solid var(--zp-accent);\n  background: rgba(184, 59, 59, 0.08);\n  border-radius: 3px;\n  z-index: 2;\n  transition: left 40ms linear, top 40ms linear, width 40ms linear, height 40ms linear;\n}\n\n.zp-hover-tip {\n  position: fixed;\n  pointer-events: none;\n  z-index: 3;\n  max-width: 360px;\n  padding: 3px 8px;\n  border-radius: 4px;\n  background: #1f1e1c;\n  color: #faf8f4;\n  font-size: 11px;\n  line-height: 1.4;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.zp-hover-tip code {\n  font-family: var(--zp-mono);\n  font-size: 11px;\n  color: #f3c6b6;\n}\n\n.zp-hover-tip .zp-dim {\n  color: #b7afa4;\n}\n\n/* Drag selection rectangle */\n.zp-drag-box {\n  position: fixed;\n  pointer-events: none;\n  border: 1.5px dashed var(--zp-accent);\n  background: rgba(184, 59, 59, 0.1);\n  border-radius: 3px;\n  z-index: 4;\n}\n\n.zp-drag-size {\n  position: absolute;\n  right: 4px;\n  bottom: 4px;\n  padding: 1px 6px;\n  border-radius: 3px;\n  background: #1f1e1c;\n  color: #faf8f4;\n  font-family: var(--zp-mono);\n  font-size: 11px;\n}\n\n/* Saved markers & region overlays */\n.zp-region-frame {\n  position: fixed;\n  pointer-events: none;\n  border: 1.5px dashed var(--zp-cat-color, var(--zp-accent));\n  background: color-mix(in srgb, var(--zp-cat-color, var(--zp-accent)) 9%, transparent);\n  border-radius: 4px;\n  z-index: 5;\n  transition: opacity 150ms ease;\n}\n\n.zp-region-frame.is-resolved {\n  opacity: 0.42;\n}\n\n.zp-region-frame.is-highlight {\n  animation: zp-pulse 0.55s ease 3;\n}\n\n.zp-pin {\n  position: fixed;\n  pointer-events: auto;\n  z-index: 6;\n  min-width: 24px;\n  height: 24px;\n  padding: 0 6px;\n  border: 1.5px solid #faf8f4;\n  border-radius: 5px;\n  background: var(--zp-cat-color, var(--zp-accent));\n  color: #fff;\n  font-family: var(--zp-serif);\n  font-size: 12px;\n  font-weight: 700;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  cursor: pointer;\n  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.24);\n  transform: translate(-50%, -50%);\n  transition: transform 120ms ease, opacity 150ms ease;\n}\n\n.zp-pin:hover {\n  transform: translate(-50%, -50%) scale(1.1);\n  z-index: 9;\n}\n\n.zp-pin.is-resolved {\n  opacity: 0.52;\n}\n\n.zp-pin.is-highlight {\n  animation: zp-pulse 0.55s ease 3;\n  z-index: 10;\n}\n\n.zp-pin-hover-outline {\n  position: fixed;\n  pointer-events: none;\n  border: 1.5px solid var(--zp-cat-color, var(--zp-accent));\n  background: color-mix(in srgb, var(--zp-cat-color, var(--zp-accent)) 10%, transparent);\n  border-radius: 3px;\n  z-index: 4;\n}\n\n.zp-pin-preview {\n  position: fixed;\n  pointer-events: none;\n  z-index: 11;\n  max-width: 260px;\n  padding: 6px 9px;\n  border-radius: 6px;\n  background: var(--zp-bg);\n  border: 1px solid var(--zp-border-strong);\n  box-shadow: var(--zp-shadow-sm);\n  color: var(--zp-text);\n  font-size: 12px;\n}\n\n.zp-pin-preview-head {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  margin-bottom: 2px;\n  font-size: 11px;\n  color: var(--zp-text-muted);\n}\n\n.zp-pin-preview-text {\n  word-break: break-word;\n  display: -webkit-box;\n  -webkit-line-clamp: 3;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n}\n\n@keyframes zp-pulse {\n  0%, 100% {\n    box-shadow: 0 0 0 0 rgba(184, 59, 59, 0.55);\n  }\n  50% {\n    box-shadow: 0 0 0 9px rgba(184, 59, 59, 0);\n  }\n}\n\n/* Seal mark */\n.zp-seal {\n  width: 26px;\n  height: 26px;\n  border-radius: 5px;\n  background: var(--zp-accent);\n  color: #faf8f4;\n  font-family: var(--zp-serif);\n  font-size: 14px;\n  font-weight: 700;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex-shrink: 0;\n  letter-spacing: 0;\n  user-select: none;\n  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);\n}\n\n/* Userscript corner launcher */\n.zp-launcher {\n  position: fixed;\n  right: 18px;\n  bottom: 18px;\n  pointer-events: auto;\n  z-index: 20;\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  padding: 5px 10px 5px 6px;\n  border-radius: 8px;\n  background: var(--zp-bg);\n  border: 1px solid var(--zp-border-strong);\n  box-shadow: var(--zp-shadow-sm);\n  cursor: pointer;\n  opacity: 0.72;\n  transition: opacity 160ms ease, transform 160ms ease;\n}\n\n.zp-launcher:hover {\n  opacity: 1;\n  transform: translateY(-1px);\n}\n\n.zp-launcher-label {\n  font-size: 12px;\n  font-weight: 500;\n  color: var(--zp-text);\n}\n\n/* Floating toolbar */\n.zp-toolbar {\n  position: fixed;\n  pointer-events: auto;\n  z-index: 30;\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 6px 8px;\n  border-radius: 10px;\n  background: var(--zp-bg);\n  border: 1px solid var(--zp-border-strong);\n  box-shadow: var(--zp-shadow);\n  user-select: none;\n}\n\n.zp-drag-handle {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  cursor: grab;\n  padding-right: 4px;\n}\n\n.zp-drag-handle:active {\n  cursor: grabbing;\n}\n\n.zp-brand-name {\n  font-family: var(--zp-serif);\n  font-size: 14px;\n  font-weight: 700;\n  letter-spacing: 0.06em;\n}\n\n.zp-sep {\n  width: 1px;\n  height: 18px;\n  background: var(--zp-border);\n  margin: 0 2px;\n}\n\n.zp-pill-btn {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  height: 28px;\n  padding: 0 10px;\n  border-radius: 6px;\n  border: 1px solid var(--zp-border);\n  background: var(--zp-bg-soft);\n  color: var(--zp-text);\n  font-size: 12px;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;\n}\n\n.zp-pill-btn:hover {\n  background: var(--zp-bg-hover);\n  border-color: var(--zp-border-strong);\n}\n\n.zp-pill-btn.is-active {\n  background: var(--zp-accent-soft);\n  border-color: var(--zp-accent);\n  color: var(--zp-accent);\n}\n\n.zp-pill-btn.is-primary {\n  background: var(--zp-accent);\n  border-color: var(--zp-accent);\n  color: #faf8f4;\n}\n\n.zp-pill-btn.is-primary:hover {\n  filter: brightness(1.06);\n}\n\n.zp-pill-btn:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n\n.zp-icon-btn {\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  border-radius: 6px;\n  border: 1px solid transparent;\n  background: transparent;\n  color: var(--zp-text-muted);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  cursor: pointer;\n  transition: background 120ms ease, color 120ms ease;\n}\n\n.zp-icon-btn:hover {\n  background: var(--zp-bg-soft);\n  color: var(--zp-text);\n}\n\n.zp-icon-btn.is-active {\n  background: var(--zp-accent-soft);\n  color: var(--zp-accent);\n}\n\n.zp-badge {\n  min-width: 18px;\n  height: 18px;\n  padding: 0 5px;\n  border-radius: 99px;\n  background: var(--zp-accent);\n  color: #faf8f4;\n  font-size: 11px;\n  font-weight: 600;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.zp-dot {\n  width: 7px;\n  height: 7px;\n  border-radius: 99px;\n  background: currentColor;\n  flex-shrink: 0;\n}\n\n/* Note Popover */\n.zp-popover {\n  position: fixed;\n  pointer-events: auto;\n  z-index: 40;\n  width: 376px;\n  max-width: calc(100vw - 24px);\n  border-radius: 10px;\n  background: var(--zp-bg);\n  border: 1px solid var(--zp-border-strong);\n  box-shadow: var(--zp-shadow);\n  overflow: hidden;\n}\n\n.zp-popover-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 10px 12px 8px;\n  border-bottom: 1px solid var(--zp-border);\n  background: var(--zp-bg-soft);\n}\n\n.zp-target-meta {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.zp-target-title {\n  font-size: 12px;\n  font-weight: 600;\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.zp-target-sub {\n  font-family: var(--zp-mono);\n  font-size: 11px;\n  color: var(--zp-text-muted);\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.zp-popover-body {\n  padding: 10px 12px 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.zp-cat-row {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 5px;\n}\n\n.zp-cat-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  padding: 3px 8px;\n  border-radius: 5px;\n  border: 1px solid var(--zp-border);\n  background: var(--zp-bg-soft);\n  color: var(--zp-text);\n  font-size: 12px;\n  cursor: pointer;\n  transition: all 120ms ease;\n}\n\n.zp-cat-chip:hover {\n  border-color: var(--zp-border-strong);\n}\n\n.zp-cat-chip.is-selected {\n  border-color: var(--zp-cat-color);\n  background: color-mix(in srgb, var(--zp-cat-color) 14%, var(--zp-bg));\n  color: var(--zp-cat-color);\n  font-weight: 600;\n}\n\n.zp-cat-swatch {\n  width: 8px;\n  height: 8px;\n  border-radius: 2px;\n  background: var(--zp-cat-color);\n  flex-shrink: 0;\n}\n\n.zp-textarea {\n  width: 100%;\n  min-height: 82px;\n  resize: vertical;\n  padding: 8px 10px;\n  border-radius: 6px;\n  border: 1px solid var(--zp-border-strong);\n  background: var(--zp-bg);\n  color: var(--zp-text);\n  font-size: 13px;\n  line-height: 1.5;\n  outline: none;\n}\n\n.zp-textarea:focus {\n  border-color: var(--zp-accent);\n  box-shadow: 0 0 0 2px var(--zp-accent-soft);\n}\n\n.zp-popover-foot {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.zp-hint {\n  font-size: 11px;\n  color: var(--zp-text-muted);\n}\n\n.zp-btn-group {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n}\n\n/* Side Drawer */\n.zp-drawer {\n  position: fixed;\n  top: 14px;\n  right: 14px;\n  bottom: 14px;\n  width: 372px;\n  max-width: calc(100vw - 28px);\n  pointer-events: auto;\n  z-index: 35;\n  display: flex;\n  flex-direction: column;\n  border-radius: 12px;\n  background: var(--zp-bg);\n  border: 1px solid var(--zp-border-strong);\n  box-shadow: var(--zp-shadow);\n  overflow: hidden;\n}\n\n.zp-drawer-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  padding: 12px 14px;\n  border-bottom: 1px solid var(--zp-border);\n  background: var(--zp-bg-soft);\n}\n\n.zp-drawer-tabs {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n}\n\n.zp-tab-btn {\n  padding: 4px 10px;\n  border-radius: 6px;\n  border: 1px solid transparent;\n  background: transparent;\n  color: var(--zp-text-muted);\n  font-size: 12.5px;\n  font-weight: 500;\n  cursor: pointer;\n}\n\n.zp-tab-btn.is-active {\n  background: var(--zp-bg);\n  border-color: var(--zp-border);\n  color: var(--zp-text);\n  font-weight: 600;\n}\n\n.zp-drawer-filters {\n  padding: 10px 14px;\n  border-bottom: 1px solid var(--zp-border);\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.zp-status-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.zp-seg {\n  display: inline-flex;\n  padding: 2px;\n  border-radius: 6px;\n  background: var(--zp-bg-soft);\n  border: 1px solid var(--zp-border);\n}\n\n.zp-seg button {\n  padding: 2px 9px;\n  border: none;\n  border-radius: 4px;\n  background: transparent;\n  color: var(--zp-text-muted);\n  font-size: 11.5px;\n  cursor: pointer;\n}\n\n.zp-seg button.is-active {\n  background: var(--zp-bg);\n  color: var(--zp-text);\n  font-weight: 600;\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);\n}\n\n.zp-drawer-body {\n  flex: 1;\n  overflow-y: auto;\n  padding: 12px 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.zp-empty {\n  margin: auto 0;\n  text-align: center;\n  padding: 28px 16px;\n  color: var(--zp-text-muted);\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 8px;\n}\n\n.zp-empty-title {\n  font-family: var(--zp-serif);\n  font-size: 15px;\n  color: var(--zp-text);\n}\n\n.zp-empty-sub {\n  font-size: 12px;\n  line-height: 1.6;\n}\n\n.zp-card {\n  border-radius: 8px;\n  border: 1px solid var(--zp-border);\n  background: var(--zp-bg);\n  padding: 10px 11px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  transition: border-color 120ms ease;\n}\n\n.zp-card:hover {\n  border-color: var(--zp-border-strong);\n}\n\n.zp-card.is-resolved {\n  opacity: 0.62;\n}\n\n.zp-card-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n}\n\n.zp-card-left {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n}\n\n.zp-seq-tag {\n  min-width: 20px;\n  height: 20px;\n  padding: 0 5px;\n  border-radius: 4px;\n  background: var(--zp-cat-color);\n  color: #fff;\n  font-family: var(--zp-serif);\n  font-size: 11px;\n  font-weight: 700;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.zp-cat-label {\n  font-size: 11.5px;\n  font-weight: 600;\n  color: var(--zp-cat-color);\n}\n\n.zp-kind-tag {\n  font-size: 11px;\n  color: var(--zp-text-muted);\n}\n\n.zp-card-note {\n  font-size: 13px;\n  color: var(--zp-text);\n  white-space: pre-wrap;\n  word-break: break-word;\n}\n\n.zp-card-selector {\n  font-family: var(--zp-mono);\n  font-size: 11px;\n  color: var(--zp-text-muted);\n  background: var(--zp-bg-soft);\n  padding: 3px 7px;\n  border-radius: 4px;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.zp-card-actions {\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 4px;\n  padding-top: 2px;\n}\n\n.zp-link-btn {\n  padding: 2px 7px;\n  border-radius: 4px;\n  border: none;\n  background: transparent;\n  color: var(--zp-text-muted);\n  font-size: 11.5px;\n  cursor: pointer;\n}\n\n.zp-link-btn:hover {\n  background: var(--zp-bg-soft);\n  color: var(--zp-text);\n}\n\n.zp-link-btn.is-danger:hover {\n  color: var(--zp-accent);\n  background: var(--zp-accent-soft);\n}\n\n.zp-drawer-foot {\n  padding: 10px 14px 12px;\n  border-top: 1px solid var(--zp-border);\n  background: var(--zp-bg-soft);\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.zp-foot-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n/* Settings section */\n.zp-setting-group {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding-bottom: 12px;\n  border-bottom: 1px solid var(--zp-border);\n}\n\n.zp-setting-group:last-child {\n  border-bottom: none;\n}\n\n.zp-setting-title {\n  font-size: 12px;\n  font-weight: 600;\n  color: var(--zp-text-muted);\n  letter-spacing: 0.04em;\n}\n\n.zp-cat-manage-item {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 6px 8px;\n  border-radius: 6px;\n  background: var(--zp-bg-soft);\n}\n\n.zp-cat-add-form {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 8px;\n  border-radius: 6px;\n  border: 1px dashed var(--zp-border-strong);\n}\n\n.zp-input {\n  width: 100%;\n  height: 30px;\n  padding: 0 9px;\n  border-radius: 5px;\n  border: 1px solid var(--zp-border-strong);\n  background: var(--zp-bg);\n  color: var(--zp-text);\n  outline: none;\n}\n\n.zp-input:focus {\n  border-color: var(--zp-accent);\n}\n\n.zp-swatches {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 6px;\n}\n\n.zp-swatch-btn {\n  width: 20px;\n  height: 20px;\n  border-radius: 4px;\n  border: 2px solid transparent;\n  cursor: pointer;\n  padding: 0;\n}\n\n.zp-swatch-btn.is-selected {\n  border-color: var(--zp-text);\n  transform: scale(1.1);\n}\n\n.zp-toggle-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px;\n  font-size: 12.5px;\n  cursor: pointer;\n}\n\n/* Toast */\n.zp-toast {\n  position: fixed;\n  top: 18px;\n  left: 50%;\n  transform: translateX(-50%);\n  pointer-events: none;\n  z-index: 50;\n  padding: 7px 14px;\n  border-radius: 7px;\n  background: #1f1e1c;\n  color: #faf8f4;\n  font-size: 12.5px;\n  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);\n  border-left: 3px solid var(--zp-accent);\n}\n\n.zp-toast.is-ok {\n  border-left-color: #3d8b63;\n}\n\n.zp-toast.is-err {\n  border-left-color: #cf5252;\n}\n';
  function findStyleNonce() {
    const candidates = document.querySelectorAll(
      'style[nonce], link[rel="stylesheet"][nonce]'
    );
    for (const node of candidates) {
      const idlNonce = node.nonce;
      const nonce = idlNonce || node.getAttribute("nonce");
      if (nonce) return nonce;
    }
    return null;
  }
  function attachShadowStyles(shadow, css) {
    if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in shadow) {
      try {
        const sheet = new CSSStyleSheet();
        if (typeof sheet.replaceSync === "function") {
          sheet.replaceSync(css);
          shadow.adoptedStyleSheets = [sheet];
          return;
        }
      } catch {
      }
    }
    const styleEl = document.createElement("style");
    const nonce = findStyleNonce();
    if (nonce) {
      styleEl.setAttribute("nonce", nonce);
      styleEl.nonce = nonce;
    }
    styleEl.textContent = css;
    shadow.appendChild(styleEl);
  }
  function mountZhupi(options) {
    const existing = document.getElementById(ZHUPI_HOST_ID);
    if (existing) existing.remove();
    const host = document.createElement("div");
    host.id = ZHUPI_HOST_ID;
    host.setAttribute("data-zhupi-root", "true");
    const shadow = host.attachShadow({ mode: "open" });
    attachShadowStyles(shadow, cssText);
    const container = document.createElement("div");
    shadow.appendChild(container);
    (document.documentElement || document.body).appendChild(host);
    const store = createZhupiStore(options.storage, options.bridge);
    const cleanup = renderZhupiApp(container, store);
    return {
      store,
      destroy() {
        cleanup();
        host.remove();
      }
    };
  }
  function bootstrapUserscript() {
    if (window.top !== window.self) return;
    if (window.__ZHUPI_US_INSTANCE__) return;
    const instance = mountZhupi({
      storage: createUserscriptStorageAdapter(),
      bridge: createUserscriptBridge()
    });
    window.__ZHUPI_US_INSTANCE__ = instance;
    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("开启 / 关闭朱批模式", () => {
        void instance.store.toggleActive();
      });
      GM_registerMenuCommand("显示 / 隐藏右下角「批」印章", () => {
        instance.store.toggleShowLauncher();
      });
    }
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.altKey && e.shiftKey && e.key.toLowerCase() === "a") {
          e.preventDefault();
          void instance.store.toggleActive();
        }
      },
      true
    );
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrapUserscript, { once: true });
  } else {
    bootstrapUserscript();
  }
})();
