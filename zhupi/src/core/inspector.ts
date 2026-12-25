import type {
  Annotation,
  ElementSnapshot,
  FrameworkInfo,
  PageViewportInfo,
  RectBox,
  RegionElementItem,
  RegionTarget,
} from './types';

export const ZHUPI_HOST_ID = 'zhupi-shadow-root-host';

const IMPORTANT_ATTRS = [
  'data-testid',
  'data-test',
  'data-cy',
  'role',
  'aria-label',
  'name',
  'type',
  'placeholder',
  'href',
  'src',
  'alt',
  'title',
] as const;

const IMPORTANT_STYLES = [
  'display',
  'position',
  'fontSize',
  'fontWeight',
  'color',
  'backgroundColor',
  'padding',
  'margin',
  'borderRadius',
  'zIndex',
] as const;

const UTILITY_CLASS_RE =
  /^(?:(?:hover|focus|focus-visible|focus-within|active|disabled|checked|selected|open|sm|md|lg|xl|2xl|dark|group-hover|peer-hover):)*(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|w|h|size|min-|max-|text-|bg-|border|rounded|flex|grid|gap-|space-|items-|justify-|self-|place-|content-|col-|row-|top-|right-|bottom-|left-|inset-|z-|opacity-|shadow|transition|duration-|ease-|delay-|animate-|align-|whitespace-|truncate|cursor-|select-|overflow-|font-|leading-|tracking-|ring|outline|shrink|grow|basis-|order-|object-|aspect-|break-|pointer-events-|translate-|scale-|rotate-|css-|sc-|svelte-)|^(?:relative|absolute|fixed|sticky|static|block|inline|inline-block|inline-flex|inline-grid|table|hidden|visible|invisible|sr-only|antialiased|group|peer|flex|grid|border|rounded|shadow|truncate|underline|italic|uppercase|lowercase|capitalize)$/;

const GENERIC_TAGS = new Set(['td', 'th', 'tr', 'li', 'span', 'div', 'p', 'a', 'svg', 'path']);

const IGNORED_COMPONENT_NAMES = new Set([
  'Anonymous',
  'Provider',
  'Consumer',
  'Context',
  'Fragment',
  'Suspense',
  'ForwardRef',
  'Memo',
  'Slot',
  'Primitive',
  'Transition',
  'KeepAlive',
  'Teleport',
]);

function isMeaningfulComponentName(name?: string): name is string {
  if (!name) return false;
  const trimmed = name.trim();
  if (trimmed.length <= 2) return false;
  if (trimmed.startsWith('_')) return false;
  if (IGNORED_COMPONENT_NAMES.has(trimmed)) return false;
  // Filter minified mangled identifiers like "a1", "$c"
  if (/^[$_a-z][0-9a-zA-Z]?$/.test(trimmed)) return false;
  return true;
}

export function isZhupiElement(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false;
  let cur: Node | null = target;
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

function escapeIdent(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
}

function isUniqueSelector(selector: string, el: Element): boolean {
  try {
    const list = el.ownerDocument.querySelectorAll(selector);
    return list.length === 1 && list[0] === el;
  } catch {
    return false;
  }
}

function getSemanticClasses(el: Element): string[] {
  const raw = typeof el.className === 'string' ? el.className.trim() : '';
  if (!raw) return [];
  return raw
    .split(/\s+/)
    .filter((cls) => cls.length > 0 && cls.length <= 40 && !/[[\]:/!]/.test(cls))
    .filter((cls) => !UTILITY_CLASS_RE.test(cls))
    .slice(0, 3);
}

function getNthOfTypeIndex(el: Element): number {
  let index = 1;
  let sibling = el.previousElementSibling;
  while (sibling) {
    if (sibling.tagName === el.tagName) index++;
    sibling = sibling.previousElementSibling;
  }
  return index;
}

function hasSameTagSibling(el: Element): boolean {
  const parent = el.parentElement;
  if (!parent) return false;
  let count = 0;
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].tagName === el.tagName) {
      count++;
      if (count > 1) return true;
    }
  }
  return false;
}

export function buildUniqueSelector(el: Element): string {
  for (const attr of ['data-testid', 'data-test', 'data-cy']) {
    const val = el.getAttribute(attr);
    if (val) {
      const candidate = `[${attr}="${val.replace(/"/g, '\\"')}"]`;
      if (isUniqueSelector(candidate, el)) return candidate;
    }
  }

  if (el.id && !/^\d+$/.test(el.id) && el.id.length <= 64) {
    const byId = `#${escapeIdent(el.id)}`;
    if (isUniqueSelector(byId, el)) return byId;
  }

  const segments: string[] = [];
  let cur: Element | null = el;
  let depth = 0;
  const originTag = el.tagName.toLowerCase();
  const minDepthForGeneric = GENERIC_TAGS.has(originTag) ? 2 : 0;

  while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'html' && depth < 7) {
    const tag = cur.tagName.toLowerCase();
    if (cur.id && !/^\d+$/.test(cur.id) && cur.id.length <= 64) {
      const byId = `#${escapeIdent(cur.id)}`;
      segments.unshift(byId);
      const joined = segments.join(' > ');
      if (isUniqueSelector(joined, el)) return joined;
      break;
    }

    let part = tag;
    const semClasses = getSemanticClasses(cur);
    if (semClasses.length > 0) {
      part += semClasses.map((c) => `.${escapeIdent(c)}`).join('');
    }
    if (hasSameTagSibling(cur)) {
      part += `:nth-of-type(${getNthOfTypeIndex(cur)})`;
    }

    segments.unshift(part);
    const joined = segments.join(' > ');
    if (depth >= minDepthForGeneric && isUniqueSelector(joined, el)) return joined;

    cur = cur.parentElement;
    depth++;
  }

  return segments.join(' > ') || originTag;
}

export function buildXPath(el: Element): string {
  if (el.id) {
    return `//*[@id="${el.id.replace(/"/g, '\\"')}"]`;
  }
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.nodeType === 1) {
    const tag = cur.tagName.toLowerCase();
    const index = getNthOfTypeIndex(cur);
    parts.unshift(`${tag}[${index}]`);
    cur = cur.parentElement;
  }
  return '/' + parts.join('/');
}

interface FiberLike {
  type?: unknown;
  _debugSource?: { fileName?: string; lineNumber?: number; columnNumber?: number };
  _debugOwner?: FiberLike | null;
  return?: FiberLike | null;
}

function extractReactInfo(el: Element): FrameworkInfo | undefined {
  const record = el as unknown as Record<string, unknown>;
  const fiberKey = Object.keys(record).find(
    (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
  );
  if (!fiberKey) return undefined;

  let fiber = record[fiberKey] as FiberLike | null | undefined;
  const hierarchy: string[] = [];
  let sourceFile: string | undefined;
  let lineNumber: number | undefined;
  let columnNumber: number | undefined;
  let steps = 0;

  while (fiber && steps < 40) {
    if (!sourceFile && fiber._debugSource?.fileName) {
      sourceFile = fiber._debugSource.fileName;
      lineNumber = fiber._debugSource.lineNumber;
      columnNumber = fiber._debugSource.columnNumber;
    }
    const type = fiber.type as
      | { displayName?: string; name?: string; render?: { displayName?: string; name?: string } }
      | string
      | undefined;
    if (type && typeof type !== 'string') {
      const rawName = type.displayName || type.name || type.render?.displayName || type.render?.name;
      if (isMeaningfulComponentName(rawName) && !hierarchy.includes(rawName)) {
        hierarchy.push(rawName);
      }
    }
    fiber = fiber.return;
    steps++;
  }

  if (hierarchy.length === 0 && !sourceFile) return undefined;
  return {
    framework: 'React',
    componentName: hierarchy[0],
    sourceFile,
    lineNumber,
    columnNumber,
    hierarchy: hierarchy.slice(0, 5),
  };
}

function extractVueInfo(el: Element): FrameworkInfo | undefined {
  const record = el as unknown as Record<string, unknown>;
  const v3 = record.__vueParentComponent as
    | {
        type?: { name?: string; __name?: string; __file?: string };
        parent?: unknown;
      }
    | undefined;
  if (v3) {
    const hierarchy: string[] = [];
    let cur: typeof v3 | undefined = v3;
    let sourceFile: string | undefined;
    let steps = 0;
    while (cur && steps < 15) {
      const name = cur.type?.name || cur.type?.__name;
      if (isMeaningfulComponentName(name) && !hierarchy.includes(name)) hierarchy.push(name);
      if (!sourceFile && cur.type?.__file) sourceFile = cur.type.__file;
      cur = cur.parent as typeof v3 | undefined;
      steps++;
    }
    if (hierarchy.length > 0 || sourceFile) {
      return {
        framework: 'Vue',
        componentName: hierarchy[0],
        sourceFile,
        hierarchy: hierarchy.slice(0, 5),
      };
    }
  }

  const v2 = record.__vue__ as
    | { $options?: { name?: string; _componentTag?: string; __file?: string } }
    | undefined;
  if (v2?.$options) {
    const rawName = v2.$options.name || v2.$options._componentTag;
    const name = isMeaningfulComponentName(rawName) ? rawName : undefined;
    const sourceFile = v2.$options.__file;
    if (name || sourceFile) {
      return {
        framework: 'Vue',
        componentName: name,
        sourceFile,
        hierarchy: name ? [name] : undefined,
      };
    }
  }
  return undefined;
}

function extractSvelteInfo(el: Element): FrameworkInfo | undefined {
  let cur: Element | null = el;
  let steps = 0;
  while (cur && steps < 12) {
    const meta = (cur as unknown as Record<string, unknown>).__svelte_meta as
      | { loc?: { file?: string; line?: number; column?: number; char?: number } }
      | undefined;
    if (meta?.loc?.file) {
      const file = meta.loc.file;
      const base = file.split(/[\\/]/).pop()?.replace(/\.svelte$/, '');
      return {
        framework: 'Svelte',
        componentName: base,
        sourceFile: file,
        lineNumber: meta.loc.line !== undefined ? meta.loc.line + 1 : undefined,
        columnNumber: meta.loc.column,
      };
    }
    cur = cur.parentElement;
    steps++;
  }
  return undefined;
}

export function detectFramework(el: Element): FrameworkInfo | undefined {
  return extractSvelteInfo(el) ?? extractReactInfo(el) ?? extractVueInfo(el);
}

export function getTextPreview(el: Element, maxLen = 120): string {
  const raw = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (raw.length > 0) {
    return raw.length > maxLen ? raw.slice(0, maxLen) + '…' : raw;
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const v = el.placeholder || el.value || el.name;
    if (v) return v.slice(0, maxLen);
  }
  if (el instanceof HTMLImageElement && el.alt) {
    return el.alt.slice(0, maxLen);
  }
  return '';
}

function truncateOuterHtml(el: Element, maxLen = 320): string {
  const html = (el.outerHTML ?? '').replace(/\s+/g, ' ').trim();
  return html.length > maxLen ? html.slice(0, maxLen) + '…' : html;
}

export function getDocumentRect(el: Element): RectBox {
  const rect = el.getBoundingClientRect();
  return {
    x: Math.round(rect.left + window.scrollX),
    y: Math.round(rect.top + window.scrollY),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

export function getViewportInfo(): PageViewportInfo {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    scrollX: Math.round(window.scrollX),
    scrollY: Math.round(window.scrollY),
    dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
  };
}

function buildContextHint(el: Element): string | undefined {
  const hints: string[] = [];

  // Table cell column header & row index
  const cell = el.closest('td, th');
  if (cell) {
    const row = cell.closest('tr');
    const table = cell.closest('table');
    if (row && table) {
      const cellIndex = Array.from(row.children).indexOf(cell);
      const headerRow = table.querySelector('thead tr');
      if (headerRow && cellIndex >= 0) {
        const th = headerRow.children[cellIndex];
        const colName = (th?.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (colName) hints.push(`表头「${colName}」`);
      }
      const tbody = row.closest('tbody');
      if (tbody) {
        const rowIndex = Array.from(tbody.children).indexOf(row);
        if (rowIndex >= 0) hints.push(`第 ${rowIndex + 1} 行`);
      }
    }
  }

  // Nearest dialog or landmark heading
  const dialog = el.closest('[role="dialog"], dialog');
  if (dialog) {
    const dh = dialog.querySelector('h1, h2, h3, [role="heading"]');
    const dText = (dh?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (dText) hints.push(`弹窗「${dText}」`);
  } else {
    const main = el.closest('main, section, article') ?? document.querySelector('main') ?? document.body;
    const heading = main?.querySelector('h1, h2');
    const hText = (heading?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (hText && hText !== getTextPreview(el, 40)) {
      hints.push(`页面区块「${hText}」`);
    }
  }

  return hints.length > 0 ? hints.join(' · ') : undefined;
}

export function captureElementSnapshot(el: Element): ElementSnapshot {
  const attributes: Record<string, string> = {};
  for (const attr of IMPORTANT_ATTRS) {
    const val = el.getAttribute(attr);
    if (val && val.trim()) {
      attributes[attr] = val.trim().slice(0, 160);
    }
  }

  const styles: Record<string, string> = {};
  try {
    const cs = window.getComputedStyle(el);
    for (const prop of IMPORTANT_STYLES) {
      const val = cs[prop as keyof CSSStyleDeclaration];
      if (typeof val === 'string' && val && val !== 'none' && val !== 'normal' && val !== 'auto') {
        styles[prop] = val;
      }
    }
  } catch {
    // Ignore environments without computedStyle support
  }

  const classes =
    typeof el.className === 'string'
      ? el.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 8)
      : [];

  return {
    tagName: el.tagName.toLowerCase(),
    selector: buildUniqueSelector(el),
    xpath: buildXPath(el),
    id: el.id || undefined,
    classes,
    textPreview: getTextPreview(el),
    contextHint: buildContextHint(el),
    attributes,
    outerHtmlSnippet: truncateOuterHtml(el),
    styles,
    framework: detectFramework(el),
  };
}

function rectsOverlapRatio(inner: RectBox, container: RectBox): number {
  const x1 = Math.max(inner.x, container.x);
  const y1 = Math.max(inner.y, container.y);
  const x2 = Math.min(inner.x + inner.width, container.x + container.width);
  const y2 = Math.min(inner.y + inner.height, container.y + container.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  const interArea = (x2 - x1) * (y2 - y1);
  const innerArea = Math.max(1, inner.width * inner.height);
  return interArea / innerArea;
}

const REGION_CANDIDATE_SELECTOR =
  'a, button, input, select, textarea, img, svg, h1, h2, h3, h4, h5, h6, p, li, td, th, label, [role="button"], [role="link"], [role="tab"], [data-testid]';

export function collectElementsInRegion(docRect: RectBox, maxItems = 8): RegionTarget {
  const matched: Array<{ el: Element; area: number }> = [];
  const candidates = document.querySelectorAll(REGION_CANDIDATE_SELECTOR);

  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (isZhupiElement(el)) continue;
    const r = getDocumentRect(el);
    if (r.width < 4 || r.height < 4) continue;
    const ratio = rectsOverlapRatio(r, docRect);
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const centerInside =
      cx >= docRect.x &&
      cx <= docRect.x + docRect.width &&
      cy >= docRect.y &&
      cy <= docRect.y + docRect.height;

    if (ratio >= 0.3 || centerInside) {
      matched.push({ el, area: r.width * r.height });
    }
  }

  // Prefer leaf/smaller meaningful elements, avoiding outer wrappers when descendants exist
  const filtered = matched.filter(
    (item) => !matched.some((other) => other.el !== item.el && item.el.contains(other.el))
  );

  const elements: RegionElementItem[] = [];
  const seen = new Set<string>();
  for (const { el } of filtered) {
    const selector = buildUniqueSelector(el);
    if (seen.has(selector)) continue;
    seen.add(selector);
    elements.push({
      tagName: el.tagName.toLowerCase(),
      selector,
      textPreview: getTextPreview(el, 80),
      framework: detectFramework(el),
    });
    if (elements.length >= maxItems) break;
  }

  return {
    rect: docRect,
    elements,
  };
}

export function reanchorAnnotation(annotation: Annotation): RectBox | null {
  if (annotation.kind !== 'element' || !annotation.element?.selector) {
    return null;
  }
  try {
    const el = document.querySelector(annotation.element.selector);
    if (!el || isZhupiElement(el)) return null;
    const rect = getDocumentRect(el);
    if (rect.width === 0 && rect.height === 0) return null;
    return rect;
  } catch {
    return null;
  }
}

export function formatFrameworkBadge(fw?: FrameworkInfo): string {
  if (!fw) return '';
  const name = fw.componentName ? `<${fw.componentName}>` : fw.framework;
  if (fw.sourceFile) {
    const shortFile = fw.sourceFile.split(/[\\/]/).slice(-2).join('/');
    return fw.lineNumber ? `${name} (${shortFile}:${fw.lineNumber})` : `${name} (${shortFile})`;
  }
  return name;
}
