import { findCategory } from './categories';
import { formatFrameworkBadge } from './inspector';
import type { Annotation, Category, ExportDetail } from './types';

export interface ExportOptions {
  detail: ExportDetail;
  groupByCategory: boolean;
  includeResolved?: boolean;
  pageTitle?: string;
  pageUrl?: string;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatAnnotationBlock(
  item: Annotation,
  cat: Category,
  detail: ExportDetail,
  showCategoryInTitle: boolean
): string {
  const lines: string[] = [];
  const kindText = item.kind === 'region' ? '区域框选' : '元素';
  const statusTag = item.status === 'resolved' ? ' [已解决]' : '';
  const catPrefix = showCategoryInTitle ? `[${cat.name}] ` : '';

  lines.push(`### #${item.seq} ${catPrefix}${kindText}${statusTag}`);
  lines.push(`- **批注内容**：${item.note.trim() || '（未填写说明）'}`);

  if (item.kind === 'element' && item.element) {
    const el = item.element;
    lines.push(`- **目标元素**：\`<${el.tagName}>\` · 选择器 \`${el.selector}\``);

    if (el.framework) {
      lines.push(`- **所属组件**：\`${formatFrameworkBadge(el.framework)}\``);
      if (detail === 'detailed' && el.framework.hierarchy && el.framework.hierarchy.length > 1) {
        lines.push(`- **组件层级**：\`${el.framework.hierarchy.join(' > ')}\``);
      }
    }

    if (detail !== 'compact') {
      if (el.contextHint) {
        lines.push(`- **所在上下文**：${el.contextHint}`);
      }
      if (el.textPreview) {
        lines.push(`- **文本内容**：「${el.textPreview}」`);
      }
      lines.push(
        `- **位置与尺寸**：\`x=${item.rect.x}, y=${item.rect.y}, ${item.rect.width}×${item.rect.height}px\``
      );

      const attrEntries = Object.entries(el.attributes);
      if (attrEntries.length > 0) {
        const attrSummary = attrEntries
          .slice(0, detail === 'detailed' ? 8 : 4)
          .map(([k, v]) => `${k}="${v}"`)
          .join(' ');
        lines.push(`- **关键属性**：\`${attrSummary}\``);
      }
    }

    if (detail === 'detailed') {
      lines.push(`- **XPath**：\`${el.xpath}\``);
      const styleEntries = Object.entries(el.styles);
      if (styleEntries.length > 0) {
        const styleSummary = styleEntries.map(([k, v]) => `${k}: ${v}`).join('; ');
        lines.push(`- **计算样式**：\`${styleSummary}\``);
      }
      if (el.outerHtmlSnippet) {
        lines.push(`- **HTML 片段**：`);
        lines.push('```html');
        lines.push(el.outerHtmlSnippet);
        lines.push('```');
      }
    }
  } else if (item.kind === 'region' && item.region) {
    const r = item.region.rect;
    lines.push(`- **框选区域**：\`x=${r.x}, y=${r.y}, ${r.width}×${r.height}px\``);
    if (item.region.elements.length > 0) {
      const limit = detail === 'compact' ? 3 : detail === 'standard' ? 5 : 8;
      lines.push(`- **区域内相关元素**（共命中 ${item.region.elements.length} 个）：`);
      for (const sub of item.region.elements.slice(0, limit)) {
        const textPart = sub.textPreview ? `「${sub.textPreview}」` : '';
        const fwPart = sub.framework ? ` · ${formatFrameworkBadge(sub.framework)}` : '';
        lines.push(`  - \`<${sub.tagName}>\` \`${sub.selector}\`${textPart}${fwPart}`);
      }
    } else {
      lines.push(`- **区域内相关元素**：未命中典型子元素，请结合坐标位置查看页面`);
    }
  }

  return lines.join('\n');
}

export function exportAnnotationsToMarkdown(
  annotations: Annotation[],
  categories: Category[],
  options: ExportOptions
): string {
  const list = options.includeResolved
    ? annotations
    : annotations.filter((a) => a.status !== 'resolved');

  if (list.length === 0) {
    return '';
  }

  const first = list[0];
  const pageTitle = options.pageTitle ?? first.pageTitle ?? '';
  const pageUrl = options.pageUrl ?? first.pageUrl ?? '';
  const vp = first.viewport;

  const out: string[] = [];
  out.push('# 网页批注清单');
  out.push('');
  out.push('请结合以下网页批注定位对应源码，按条排查并完成修改：');
  out.push('');
  out.push(`- **页面标题**：${pageTitle || '未命名页面'}`);
  out.push(`- **页面地址**：${pageUrl}`);
  if (vp) {
    out.push(`- **视口尺寸**：${vp.width}×${vp.height}（DPR ${vp.dpr}）`);
  }
  out.push(`- **批注总数**：${list.length} 条 · 导出时间：${formatTime(Date.now())}`);
  out.push('');

  if (options.groupByCategory) {
    const grouped = new Map<string, Annotation[]>();
    for (const item of list) {
      const arr = grouped.get(item.categoryId) ?? [];
      arr.push(item);
      grouped.set(item.categoryId, arr);
    }

    const orderedCatIds = [
      ...categories.map((c) => c.id),
      ...[...grouped.keys()].filter((id) => !categories.some((c) => c.id === id)),
    ];

    for (const catId of orderedCatIds) {
      const items = grouped.get(catId);
      if (!items || items.length === 0) continue;
      const cat = findCategory(categories, catId);
      out.push(`## 分类：${cat.name}（${items.length}）`);
      out.push('');
      for (const item of items) {
        out.push(formatAnnotationBlock(item, cat, options.detail, false));
        out.push('');
      }
    }
  } else {
    const sorted = [...list].sort((a, b) => a.seq - b.seq);
    for (const item of sorted) {
      const cat = findCategory(categories, item.categoryId);
      out.push(formatAnnotationBlock(item, cat, options.detail, true));
      out.push('');
    }
  }

  return out.join('\n').trim() + '\n';
}
