/**
 * 纷享开发者助手 - 企信会话收藏胶囊模块
 * - 对所有聊天会话右键菜单注入「收藏到顶部胶囊 / 取消胶囊收藏」
 * - 收藏按域名 + 企业 ID (fx-ea-*) 隔离存储，原会话列表保留不隐藏（新消息照常自动上浮）
 * - 支持打开已滚出 DOM 的老会话 (FS.QX_MODULE.qxJsApi.openChat)
 * - 保留流内推挤展开全称、正下方预览卡、多行横向滚动、右键改简称/换色点/取消收藏
 * - 跨标签页同步收藏列表与简称/色点 (GM_setValue + GM_addValueChangeListener)
 */
'use strict';

const { injectStyle, removeStyle, clampInt } = require('./settings');

const FAV_STORAGE_KEY = 'fs_dev_qx_favorites_v1';
const PINNED_META_KEY = 'fs_dev_pinned_meta_v1';
const STYLE_ID = 'fs-dev-pinned-style';

const PINNED_COLORS = Object.freeze([
  {
    id: 'teal',
    label: '青黛',
    light: '#2e6f7d',
    dark: '#5ab0c2',
    tintLight: 'rgba(46, 111, 125, 0.07)',
    tintDark: 'rgba(90, 176, 194, 0.11)',
    tintHoverLight: 'rgba(46, 111, 125, 0.12)',
    tintHoverDark: 'rgba(90, 176, 194, 0.18)',
    tintActiveLight: 'rgba(46, 111, 125, 0.16)',
    tintActiveDark: 'rgba(90, 176, 194, 0.23)',
    borderLight: 'rgba(46, 111, 125, 0.20)',
    borderDark: 'rgba(90, 176, 194, 0.24)',
    borderActiveLight: 'rgba(46, 111, 125, 0.48)',
    borderActiveDark: 'rgba(90, 176, 194, 0.52)',
  },
  {
    id: 'terracotta',
    label: '陶土',
    light: '#b85d43',
    dark: '#e0866c',
    tintLight: 'rgba(184, 93, 67, 0.07)',
    tintDark: 'rgba(224, 134, 108, 0.11)',
    tintHoverLight: 'rgba(184, 93, 67, 0.12)',
    tintHoverDark: 'rgba(224, 134, 108, 0.18)',
    tintActiveLight: 'rgba(184, 93, 67, 0.16)',
    tintActiveDark: 'rgba(224, 134, 108, 0.23)',
    borderLight: 'rgba(184, 93, 67, 0.20)',
    borderDark: 'rgba(224, 134, 108, 0.24)',
    borderActiveLight: 'rgba(184, 93, 67, 0.48)',
    borderActiveDark: 'rgba(224, 134, 108, 0.52)',
  },
  {
    id: 'bamboo',
    label: '竹青',
    light: '#5b7a59',
    dark: '#85b082',
    tintLight: 'rgba(91, 122, 89, 0.07)',
    tintDark: 'rgba(133, 176, 130, 0.11)',
    tintHoverLight: 'rgba(91, 122, 89, 0.12)',
    tintHoverDark: 'rgba(133, 176, 130, 0.18)',
    tintActiveLight: 'rgba(91, 122, 89, 0.16)',
    tintActiveDark: 'rgba(133, 176, 130, 0.23)',
    borderLight: 'rgba(91, 122, 89, 0.20)',
    borderDark: 'rgba(133, 176, 130, 0.24)',
    borderActiveLight: 'rgba(91, 122, 89, 0.48)',
    borderActiveDark: 'rgba(133, 176, 130, 0.52)',
  },
  {
    id: 'ochre',
    label: '赭石',
    light: '#8c6d46',
    dark: '#c9a46b',
    tintLight: 'rgba(140, 109, 70, 0.07)',
    tintDark: 'rgba(201, 164, 107, 0.11)',
    tintHoverLight: 'rgba(140, 109, 70, 0.12)',
    tintHoverDark: 'rgba(201, 164, 107, 0.18)',
    tintActiveLight: 'rgba(140, 109, 70, 0.16)',
    tintActiveDark: 'rgba(201, 164, 107, 0.23)',
    borderLight: 'rgba(140, 109, 70, 0.20)',
    borderDark: 'rgba(201, 164, 107, 0.24)',
    borderActiveLight: 'rgba(140, 109, 70, 0.48)',
    borderActiveDark: 'rgba(201, 164, 107, 0.52)',
  },
  {
    id: 'wisteria',
    label: '藤紫',
    light: '#6c5b8e',
    dark: '#a28fd0',
    tintLight: 'rgba(108, 91, 142, 0.07)',
    tintDark: 'rgba(162, 143, 208, 0.11)',
    tintHoverLight: 'rgba(108, 91, 142, 0.12)',
    tintHoverDark: 'rgba(162, 143, 208, 0.18)',
    tintActiveLight: 'rgba(108, 91, 142, 0.16)',
    tintActiveDark: 'rgba(162, 143, 208, 0.23)',
    borderLight: 'rgba(108, 91, 142, 0.20)',
    borderDark: 'rgba(162, 143, 208, 0.24)',
    borderActiveLight: 'rgba(108, 91, 142, 0.48)',
    borderActiveDark: 'rgba(162, 143, 208, 0.52)',
  },
  {
    id: 'crimson',
    label: '绛红',
    light: '#9e5a63',
    dark: '#d48690',
    tintLight: 'rgba(158, 90, 99, 0.07)',
    tintDark: 'rgba(212, 134, 144, 0.11)',
    tintHoverLight: 'rgba(158, 90, 99, 0.12)',
    tintHoverDark: 'rgba(212, 134, 144, 0.18)',
    tintActiveLight: 'rgba(158, 90, 99, 0.16)',
    tintActiveDark: 'rgba(212, 134, 144, 0.23)',
    borderLight: 'rgba(158, 90, 99, 0.20)',
    borderDark: 'rgba(212, 134, 144, 0.24)',
    borderActiveLight: 'rgba(158, 90, 99, 0.48)',
    borderActiveDark: 'rgba(212, 134, 144, 0.52)',
  },
]);

const COLOR_BY_ID = Object.create(null);
for (let i = 0; i < PINNED_COLORS.length; i += 1) {
  COLOR_BY_ID[PINNED_COLORS[i].id] = PINNED_COLORS[i];
}

function pickAutoColor(chatId) {
  const s = String(chatId || '');
  let hash = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % PINNED_COLORS.length;
  return PINNED_COLORS[idx];
}

function resolveColor(colorId, chatId) {
  if (colorId && COLOR_BY_ID[colorId]) return COLOR_BY_ID[colorId];
  return pickAutoColor(chatId);
}

const LEADING_BRACKET_RE = /^(?:【[^】]{1,12}】|\[[^\]]{1,12}\]|（[^）]{1,12}）|\([^)]{1,12}\))\s*/;
const LEADING_YEAR_RE = /^20\d{2}(?:\s*Q[1-4]|年|[-_/.\s]+)\s*/i;
const TRAILING_SUFFIX_RE = /(?:工作讨论群|沟通讨论群|交流讨论群|项目讨论群|研发讨论群|内部讨论群|工作沟通群|项目沟通群|进度沟通群|讨论群|沟通群|交流群|项目群|工作群|内部群|应急群|专项群|项目组|工作组|进度沟通|讨论组|群)$/;
const EDGE_SEP_RE = /^[-_/·:：\s]+|[-_/·:：\s]+$/g;

function stripGroupBoilerplate(rawName) {
  const original = String(rawName || '').trim();
  if (!original) return '';
  let cur = original;

  // Strip up to 2 leading bracket tags
  for (let i = 0; i < 2; i += 1) {
    const next = cur.replace(LEADING_BRACKET_RE, '').replace(EDGE_SEP_RE, '');
    if (next !== cur && next.length >= 2) {
      cur = next;
    } else {
      break;
    }
  }

  // Strip leading year / quarter
  const noYear = cur.replace(LEADING_YEAR_RE, '').replace(EDGE_SEP_RE, '');
  if (noYear !== cur && noYear.length >= 2) {
    cur = noYear;
  }

  // Strip trailing generic group suffix
  const noSuffix = cur.replace(TRAILING_SUFFIX_RE, '').replace(EDGE_SEP_RE, '');
  if (noSuffix !== cur && noSuffix.length >= 2) {
    cur = noSuffix;
  }

  return cur || original;
}

function longestCommonPrefix(strings) {
  if (!strings || strings.length < 2) return '';
  let prefix = strings[0];
  for (let i = 1; i < strings.length; i += 1) {
    const s = strings[i];
    let j = 0;
    const maxLen = Math.min(prefix.length, s.length);
    while (j < maxLen && prefix[j] === s[j]) j += 1;
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

function firstCharOf(str) {
  const chars = Array.from(String(str || ''));
  return chars.length > 0 ? chars[0] : '';
}

function computeDisplayNames(items, metaMap) {
  const map = metaMap && typeof metaMap === 'object' ? metaMap : {};
  const list = Array.isArray(items) ? items : [];
  const results = list.map(function (item) {
    const chatId = String((item && item.chatId) || '');
    const rawName = String((item && item.rawName) || '').trim();
    const meta = map[chatId];
    const alias = meta && typeof meta.alias === 'string' ? meta.alias.trim() : '';
    if (alias) {
      return {
        displayName: alias,
        isCustom: true,
        stripped: stripGroupBoilerplate(rawName),
        resolved: true,
      };
    }
    const stripped = stripGroupBoilerplate(rawName);
    return {
      displayName: stripped,
      isCustom: false,
      stripped,
      resolved: false,
    };
  });

  // Pass 1: delimiter-separated shared first segment (len >= 2)
  const segGroups = new Map();
  const SEG_RE = /^([^-\s_/·:：]{2,})[\s\-_/·:：]+(.+)$/;
  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    if (r.resolved || r.isCustom) continue;
    const m = r.stripped.match(SEG_RE);
    if (!m) continue;
    const seg0 = m[1].trim();
    const rem = m[2].trim();
    if (seg0.length < 2 || !rem) continue;
    if (!segGroups.has(seg0)) segGroups.set(seg0, []);
    segGroups.get(seg0).push({ index: i, seg0, rem });
  }
  segGroups.forEach(function (members, seg0) {
    if (members.length < 2) return;
    const allHaveRem = members.every(function (m) {
      return m.rem.length >= 1;
    });
    if (!allHaveRem) return;
    const lead = firstCharOf(seg0);
    for (let i = 0; i < members.length; i += 1) {
      const m = members[i];
      results[m.index].displayName = `${lead}·${m.rem}`;
      results[m.index].resolved = true;
    }
  });

  // Pass 2: continuous common prefix (len >= 3) among remaining non-custom items
  const prefixGroups = new Map();
  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    if (r.resolved || r.isCustom) continue;
    if (r.stripped.length < 5) continue;
    const key3 = r.stripped.slice(0, 3);
    if (!prefixGroups.has(key3)) prefixGroups.set(key3, []);
    prefixGroups.get(key3).push(i);
  }
  prefixGroups.forEach(function (indices) {
    if (indices.length < 2) return;
    const texts = indices.map(function (idx) {
      return results[idx].stripped;
    });
    const lcp = longestCommonPrefix(texts).replace(EDGE_SEP_RE, '');
    if (lcp.length < 3) return;
    const eligible = indices.filter(function (idx) {
      const rem = results[idx].stripped.slice(lcp.length).replace(EDGE_SEP_RE, '');
      return rem.length >= 2;
    });
    if (eligible.length < 2) return;
    const lead = firstCharOf(lcp);
    for (let i = 0; i < eligible.length; i += 1) {
      const idx = eligible[i];
      const rem = results[idx].stripped.slice(lcp.length).replace(EDGE_SEP_RE, '');
      results[idx].displayName = `${lead}·${rem}`;
      results[idx].resolved = true;
    }
  });

  return results.map(function (r) {
    return {
      displayName: r.displayName,
      isCustom: r.isCustom,
    };
  });
}

function sortPinnedEntries(entries) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  return list
    .map(function (entry, idx) {
      const origIdx = typeof entry.origIndex === 'number' ? entry.origIndex : idx;
      let rank = 2;
      if (entry.hasAtMe) rank = 0;
      else if (Number(entry.unreadCount) > 0) rank = 1;
      return { entry, rank, origIdx };
    })
    .sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.origIdx - b.origIdx;
    })
    .map(function (wrap) {
      return wrap.entry;
    });
}

function reorderFavList(list, fromIdx, insertIdx) {
  if (!Array.isArray(list) || fromIdx < 0 || fromIdx >= list.length) return null;
  const clampedInsert = Math.max(0, Math.min(list.length, Number(insertIdx)));
  if (!Number.isFinite(clampedInsert)) return null;
  if (clampedInsert === fromIdx || clampedInsert === fromIdx + 1) return null;
  const next = list.slice();
  const moved = next.splice(fromIdx, 1)[0];
  const destIdx = clampedInsert > fromIdx ? clampedInsert - 1 : clampedInsert;
  next.splice(destIdx, 0, moved);
  return next;
}

function reorderFavByChatId(list, dragChatId, beforeChatId) {
  if (!Array.isArray(list) || list.length < 2) return null;
  const dragId = String(dragChatId || '').trim();
  if (!dragId) return null;
  const fromIdx = list.findIndex(function (f) {
    return f && String(f.chatId || '').trim() === dragId;
  });
  if (fromIdx < 0) return null;
  const targetId = String(beforeChatId || '').trim();
  let insertIdx = list.length;
  if (targetId) {
    insertIdx = list.findIndex(function (f) {
      return f && String(f.chatId || '').trim() === targetId;
    });
    if (insertIdx < 0) return null;
  }
  return reorderFavList(list, fromIdx, insertIdx);
}

function partitionChipWidths(widths, availW, maxRows, gap) {
  if (!Array.isArray(widths) || widths.length === 0) return [];
  const safeMaxRows = Math.max(1, clampInt(maxRows, 1, 4, 2));
  const safeGap = Number.isFinite(Number(gap)) && Number(gap) >= 0 ? Number(gap) : 5;
  const safeAvail = Math.max(1, Number(availW) || 120);

  if (safeMaxRows === 1) {
    return [widths.map(function (_w, i) { return i; })];
  }

  function packWithLimit(limit) {
    const rows = [];
    let cur = [];
    let curW = 0;
    for (let i = 0; i < widths.length; i += 1) {
      const w = Math.max(1, Number(widths[i]) || 1);
      const nextW = cur.length > 0 ? curW + safeGap + w : w;
      if (cur.length > 0 && nextW > limit) {
        rows.push(cur);
        cur = [i];
        curW = w;
      } else {
        cur.push(i);
        curW = nextW;
      }
    }
    if (cur.length > 0) rows.push(cur);
    return rows;
  }

  const greedy = packWithLimit(safeAvail);
  if (greedy.length <= safeMaxRows) return greedy;

  let maxChipW = 1;
  let totalOneRowW = 0;
  for (let i = 0; i < widths.length; i += 1) {
    const w = Math.max(1, Number(widths[i]) || 1);
    if (w > maxChipW) maxChipW = w;
    totalOneRowW += i > 0 ? safeGap + w : w;
  }

  let lo = Math.max(safeAvail, maxChipW);
  let hi = Math.max(lo, totalOneRowW);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (packWithLimit(mid).length <= safeMaxRows) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return packWithLimit(lo);
}

const AT_ME_RE = /\[有人@我\]|\[@所有人\]|有人@我|@所有人/;

function parseUnreadInfo(li, lastMsg) {
  const noticeEl = li.querySelector('.notice-status');
  const statusAttr = noticeEl ? String(noticeEl.getAttribute('data-notice-status') || '').trim() : '';
  const noticeText = noticeEl ? String(noticeEl.textContent || '').trim() : '';
  let unreadCount = 0;
  let unreadText = '';
  let hasMutedUnread = false;

  if (/^\d+\+?$/.test(noticeText)) {
    const parsed = parseInt(noticeText, 10);
    if (parsed > 0 || noticeText.includes('+')) {
      unreadCount = parsed > 0 ? parsed : 99;
      unreadText = noticeText;
    }
  } else if (statusAttr && statusAttr !== 'none') {
    hasMutedUnread = true;
  }

  const hasAtMe = AT_ME_RE.test(String(lastMsg || '') + ' ' + noticeText);
  return { unreadCount, unreadText, hasMutedUnread, hasAtMe };
}

function extractPinnedEntry(li, origIndex) {
  const nameEl = li.querySelector('.name .j-name') || li.querySelector('.name');
  const rawName = nameEl ? String(nameEl.textContent || '').trim() : '';
  const chatId = String(li.getAttribute('data-chatid') || rawName || '');
  const msgEl = li.querySelector('.last-msg');
  const lastMsg = msgEl ? String(msgEl.textContent || '').trim() : '';
  const timeEl = li.querySelector('.time');
  const time = timeEl ? String(timeEl.textContent || '').trim() : '';
  const isActive = li.classList.contains('state-active');
  const unread = parseUnreadInfo(li, lastMsg);

  return {
    el: li,
    origIndex,
    chatId,
    rawName,
    lastMsg,
    time,
    isActive,
    unreadCount: unread.unreadCount,
    unreadText: unread.unreadText,
    hasMutedUnread: unread.hasMutedUnread,
    hasAtMe: unread.hasAtMe,
  };
}

function buildPinnedStyles() {
  return `
    .f-qx-session-list-wrapper.fs-qixin-has-pinned-bar > .j-session-list {
      top: var(--fs-pinned-dock-h, 0px) !important;
    }
    .fs-qixin-pinned-dock {
      --fs-pin-dock-bg: var(--fs-he-sidebar-bg, var(--he-surface-bg, #faf9f5));
      position: absolute;
      top: 0;
      right: 0;
      left: 0;
      z-index: 3;
      box-sizing: border-box;
      border-bottom: 1px solid var(--he-border, rgba(54, 45, 32, 0.14));
      background: var(--fs-pin-dock-bg);
      color: var(--he-text, #2f281f);
      font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
      user-select: none;
    }
    html[data-he-mode="dark"] .fs-qixin-pinned-dock,
    html[data-fdt-theme="dark"] .fs-qixin-pinned-dock {
      --fs-pin-dock-bg: var(--fs-he-sidebar-bg, var(--he-surface-bg, #1f232a));
      border-bottom-color: var(--he-border, rgba(255, 255, 255, 0.14));
      background: var(--fs-pin-dock-bg);
      color: var(--he-text, #e6ebf2);
    }
    html.fs-dev-hide-qx-filter .f-qx-session-list-header #btn-filter-session,
    html.fs-dev-hide-qx-filter .f-qx-session-list-header .btn-filter-session {
      display: none !important;
    }
    html.fs-dev-hide-qx-filter .f-qx-session-list-header .f-qx-search-wrapper {
      left: 10px !important;
    }
    .fs-qx-scroll-top {
      position: absolute;
      right: 12px;
      bottom: 14px;
      z-index: 4;
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid var(--he-border, rgba(54, 45, 32, 0.16));
      background: var(--he-panel-bg, rgba(255, 255, 255, 0.94));
      color: var(--he-text-secondary, #5c5449);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.10);
      cursor: pointer;
      opacity: 0;
      pointer-events: none;
      transform: translateY(6px) scale(0.92);
      transition: opacity 160ms ease, transform 160ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }
    .fs-qx-scroll-top[data-visible="1"] {
      opacity: 0.92;
      pointer-events: auto;
      transform: translateY(0) scale(1);
    }
    .fs-qx-scroll-top[data-visible="1"]:hover {
      opacity: 1;
      color: var(--he-primary, #2e6f7d);
      border-color: var(--he-primary, #2e6f7d);
      transform: translateY(-1px) scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);
    }
    .fs-qx-scroll-top:focus {
      outline: none;
    }
    .fs-qx-scroll-top:focus-visible {
      outline: 1.5px solid var(--he-primary, #2e6f7d);
      outline-offset: 2px;
    }
    html[data-he-mode="dark"] .fs-qx-scroll-top,
    html[data-fdt-theme="dark"] .fs-qx-scroll-top {
      background: var(--he-panel-bg, rgba(34, 38, 46, 0.94));
      color: var(--he-text-secondary, #b5bfce);
      border-color: var(--he-border, rgba(255, 255, 255, 0.16));
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.42);
    }
    html[data-he-mode="dark"] .fs-qx-scroll-top[data-visible="1"]:hover,
    html[data-fdt-theme="dark"] .fs-qx-scroll-top[data-visible="1"]:hover {
      color: var(--he-primary, #5ab0c2);
      border-color: var(--he-primary, #5ab0c2);
    }
    .fs-fav-menu-group {
      border-top: 1px solid var(--he-border, rgba(54, 45, 32, 0.12));
    }
    html[data-he-mode="dark"] .fs-fav-menu-group,
    html[data-fdt-theme="dark"] .fs-fav-menu-group {
      border-top-color: var(--he-border, rgba(255, 255, 255, 0.12));
    }
    .fs-pin-viewport {
      position: relative;
      display: flex;
      align-items: stretch;
      overflow: hidden;
    }
    .fs-pin-scroll-wrap {
      position: relative;
      flex: 1;
      min-width: 0;
      overflow: hidden;
    }
    .fs-pin-scroll {
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      padding: 2px 8px 5px;
      box-sizing: border-box;
    }
    .fs-pin-scroll::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
    .fs-pin-viewport[data-overflow="1"] .fs-pin-scroll {
      padding: 2px 4px 5px;
    }
    .fs-pin-rows {
      display: flex;
      flex-direction: column;
      gap: 5px;
      width: max-content;
      min-width: 100%;
      box-sizing: border-box;
    }
    .fs-pin-scroll-wrap::before,
    .fs-pin-scroll-wrap::after {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      width: 14px;
      z-index: 2;
      pointer-events: none;
      display: none;
    }
    .fs-pin-scroll-wrap::before {
      left: 0;
      background: linear-gradient(to right, var(--fs-pin-dock-bg, #faf9f5), transparent);
    }
    .fs-pin-scroll-wrap::after {
      right: 0;
      background: linear-gradient(to left, var(--fs-pin-dock-bg, #faf9f5), transparent);
    }
    .fs-pin-viewport[data-can-left="1"] .fs-pin-scroll-wrap::before,
    .fs-pin-viewport[data-can-right="1"] .fs-pin-scroll-wrap::after {
      display: block;
    }
    .fs-pin-row {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 5px;
    }
    .fs-pin-nav {
      appearance: none;
      display: none;
      align-items: center;
      justify-content: center;
      width: 16px;
      flex-shrink: 0;
      margin: 1px 1px 5px 1px;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--he-text-secondary, #5c5449);
      cursor: pointer;
      opacity: 0.82;
      transition: background-color 0.14s ease, color 0.14s ease, opacity 0.14s ease;
    }
    .fs-pin-viewport[data-overflow="1"] .fs-pin-nav {
      display: inline-flex;
    }
    .fs-pin-nav:hover:not(:disabled) {
      opacity: 1;
      color: var(--he-primary, #2e6f7d);
      background: rgba(46, 111, 125, 0.10);
    }
    .fs-pin-nav:disabled {
      opacity: 0.24;
      cursor: default;
      pointer-events: none;
    }
    html[data-he-mode="dark"] .fs-pin-nav,
    html[data-fdt-theme="dark"] .fs-pin-nav {
      color: var(--he-text-secondary, #c0c8d4);
    }
    html[data-he-mode="dark"] .fs-pin-nav:hover:not(:disabled),
    html[data-fdt-theme="dark"] .fs-pin-nav:hover:not(:disabled) {
      color: var(--he-primary, #5ab0c2);
      background: rgba(90, 176, 194, 0.16);
    }
    .fs-pin-chip[hidden] {
      display: none !important;
    }
    .fs-pin-chip {
      appearance: none;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 24px;
      max-width: 132px;
      flex-shrink: 0;
      padding: 0 8px 0 7px;
      border-radius: 999px;
      border: 1px solid var(--chip-border, rgba(46, 111, 125, 0.20));
      background: var(--chip-bg, rgba(46, 111, 125, 0.07));
      color: var(--he-text, #2f281f);
      font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
      font-size: 11.5px;
      line-height: 1;
      cursor: pointer;
      vertical-align: middle;
      min-width: 0;
      transition: width 180ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
    }
    .fs-pin-chip:focus {
      outline: none;
    }
    .fs-pin-chip:focus-visible {
      outline: 1.5px solid var(--he-primary, #2e6f7d);
      outline-offset: 1px;
    }
    html[data-he-mode="dark"] .fs-pin-chip,
    html[data-fdt-theme="dark"] .fs-pin-chip {
      border-color: var(--chip-border-dark, rgba(90, 176, 194, 0.24));
      background: var(--chip-bg-dark, rgba(90, 176, 194, 0.11));
      color: var(--he-text, #e8ecf2);
    }
    .fs-pin-chip:hover,
    .fs-pin-chip.is-expanded {
      background: var(--chip-bg-hover, rgba(46, 111, 125, 0.12));
      border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
    }
    html[data-he-mode="dark"] .fs-pin-chip:hover,
    html[data-fdt-theme="dark"] .fs-pin-chip:hover,
    html[data-he-mode="dark"] .fs-pin-chip.is-expanded,
    html[data-fdt-theme="dark"] .fs-pin-chip.is-expanded {
      background: var(--chip-bg-hover-dark, rgba(90, 176, 194, 0.18));
      border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
    }
    .fs-pin-chip.is-active {
      background: var(--chip-bg-active, rgba(46, 111, 125, 0.16));
      border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
      box-shadow: none;
      font-weight: 600;
    }
    html[data-he-mode="dark"] .fs-pin-chip.is-active,
    html[data-fdt-theme="dark"] .fs-pin-chip.is-active {
      background: var(--chip-bg-active-dark, rgba(90, 176, 194, 0.23));
      border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
      box-shadow: none;
    }
    .fs-pin-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: var(--chip-dot, #2e6f7d);
      transition: transform 0.14s ease;
    }
    .fs-pin-chip.is-active .fs-pin-dot {
      transform: scale(1.12);
    }
    html[data-he-mode="dark"] .fs-pin-dot,
    html[data-fdt-theme="dark"] .fs-pin-dot {
      background: var(--chip-dot-dark, #5ab0c2);
    }
    .fs-pin-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fs-pin-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 15px;
      height: 15px;
      padding: 0 4px;
      border-radius: 999px;
      background: #c94a38;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 600;
      line-height: 15px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
      box-sizing: border-box;
    }
    .fs-pin-badge.is-at {
      background: #d03828;
    }
    .fs-pin-muted-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #c94a38;
      flex-shrink: 0;
    }
    /* 悬浮预览卡 / 右键编辑浮层 */
    .fs-pin-preview,
    .fs-pin-edit-pop {
      position: fixed;
      z-index: 2147483640;
      box-sizing: border-box;
      border-radius: var(--he-radius-sm, 8px);
      border: 1px solid var(--he-border, rgba(54, 45, 32, 0.18));
      background: var(--he-panel-bg, #ffffff);
      color: var(--he-text, #2f281f);
      box-shadow: var(--he-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.16));
      font-family: var(--fs-he-font-body, var(--he-font-body, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif));
    }
    html[data-he-mode="dark"] .fs-pin-preview,
    html[data-he-mode="dark"] .fs-pin-edit-pop,
    html[data-fdt-theme="dark"] .fs-pin-preview,
    html[data-fdt-theme="dark"] .fs-pin-edit-pop {
      border-color: var(--he-border, rgba(255, 255, 255, 0.16));
      background: var(--he-panel-bg, #22262e);
      color: var(--he-text, #e8ecf2);
      box-shadow: var(--he-shadow-md, 0 12px 30px rgba(0, 0, 0, 0.48));
    }
    .fs-pin-preview {
      width: 232px;
      padding: 8px 10px;
      pointer-events: none;
    }
    .fs-pin-pv-title {
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.4;
      margin-bottom: 4px;
      word-break: break-word;
    }
    .fs-pin-pv-msg {
      font-size: 11.5px;
      line-height: 1.42;
      color: var(--he-text-secondary, #665f54);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      margin-bottom: 6px;
      word-break: break-word;
    }
    html[data-he-mode="dark"] .fs-pin-pv-msg,
    html[data-fdt-theme="dark"] .fs-pin-pv-msg {
      color: var(--he-text-secondary, #a2adbc);
    }
    .fs-pin-pv-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 10.5px;
      color: var(--he-text-secondary, #857b6d);
      margin-bottom: 0;
    }
    .fs-pin-pv-status {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fs-pin-pv-hint {
      font-size: 10.5px;
      color: var(--he-primary, #2e6f7d);
      flex-shrink: 0;
      white-space: nowrap;
    }
    html[data-he-mode="dark"] .fs-pin-pv-hint,
    html[data-fdt-theme="dark"] .fs-pin-pv-hint {
      color: var(--he-primary, #5ab0c2);
    }

    .fs-pin-edit-pop {
      width: 244px;
      padding: 10px 12px;
    }
    .fs-pin-ed-title {
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 3px;
    }
    .fs-pin-ed-raw {
      font-size: 10.5px;
      color: var(--he-text-secondary, #7c7366);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      margin-bottom: 7px;
    }
    html[data-he-mode="dark"] .fs-pin-ed-raw,
    html[data-fdt-theme="dark"] .fs-pin-ed-raw {
      color: var(--he-text-secondary, #a2adbc);
    }
    .fs-pin-ed-form {
      display: flex;
      gap: 6px;
      margin-bottom: 9px;
    }
    .fs-pin-ed-input {
      flex: 1;
      min-width: 0;
      height: 26px;
      padding: 0 7px;
      border-radius: 5px;
      border: 1px solid var(--he-border, rgba(54, 45, 32, 0.22));
      background: var(--he-surface-bg, #faf9f5);
      color: var(--he-text, #2f281f);
      font-size: 12px;
      box-sizing: border-box;
      outline: none;
    }
    html[data-he-mode="dark"] .fs-pin-ed-input,
    html[data-fdt-theme="dark"] .fs-pin-ed-input {
      border-color: var(--he-border, rgba(255, 255, 255, 0.2));
      background: var(--he-surface-bg, #1b1f26);
      color: var(--he-text, #e8ecf2);
    }
    .fs-pin-ed-input:focus {
      border-color: var(--he-primary, #2e6f7d);
    }
    .fs-pin-ed-save {
      appearance: none;
      height: 26px;
      padding: 0 10px;
      border: 0;
      border-radius: 5px;
      background: var(--he-primary, #2e6f7d);
      color: var(--he-on-primary, #ffffff);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
    }
    .fs-pin-ed-colors {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }
    .fs-pin-ed-swatches {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .fs-pin-swatch {
      appearance: none;
      width: 14px;
      height: 14px;
      padding: 0;
      border-radius: 50%;
      border: 1.5px solid transparent;
      cursor: pointer;
      box-sizing: border-box;
    }
    .fs-pin-swatch.is-auto {
      background: conic-gradient(#2e6f7d, #b85d43, #5b7a59, #8c6d46, #6c5b8e, #9e5a63, #2e6f7d);
    }
    .fs-pin-swatch.is-selected {
      box-shadow: 0 0 0 2px var(--he-panel-bg, #fff), 0 0 0 3.5px var(--he-text, #2f281f);
    }
    html[data-he-mode="dark"] .fs-pin-swatch.is-selected,
    html[data-fdt-theme="dark"] .fs-pin-swatch.is-selected {
      box-shadow: 0 0 0 2px var(--he-panel-bg, #22262e), 0 0 0 3.5px var(--he-text, #e8ecf2);
    }
    .fs-pin-ed-reset {
      appearance: none;
      border: 0;
      padding: 0 2px;
      background: transparent;
      color: var(--he-text-secondary, #857b6d);
      font-size: 11px;
      cursor: pointer;
    }
    .fs-pin-ed-reset:hover {
      color: var(--he-primary, #2e6f7d);
      text-decoration: underline;
    }
    .fs-pin-ed-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 9px;
      padding-top: 8px;
      border-top: 1px dashed var(--he-border, rgba(54, 45, 32, 0.16));
    }
    html[data-he-mode="dark"] .fs-pin-ed-actions,
    html[data-fdt-theme="dark"] .fs-pin-ed-actions {
      border-top-color: var(--he-border, rgba(255, 255, 255, 0.14));
    }
    .fs-pin-ed-unfav {
      appearance: none;
      border: 0;
      padding: 2px 4px;
      border-radius: 4px;
      background: transparent;
      color: #c94a38;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .fs-pin-ed-unfav:hover {
      background: rgba(201, 74, 56, 0.10);
    }
    html[data-he-mode="dark"] .fs-pin-ed-unfav,
    html[data-fdt-theme="dark"] .fs-pin-ed-unfav {
      color: #e5796a;
    }
    html[data-he-mode="dark"] .fs-pin-ed-unfav:hover,
    html[data-fdt-theme="dark"] .fs-pin-ed-unfav:hover {
      background: rgba(229, 121, 106, 0.14);
    }
    html.fs-pin-dragging,
    html.fs-pin-dragging * {
      cursor: grabbing !important;
      user-select: none !important;
    }
    .fs-pin-chip.is-dragging {
      opacity: 0.34;
      border-style: dashed;
    }
    .fs-pin-drag-ghost {
      position: fixed;
      z-index: 2147483641;
      pointer-events: none;
      transition: none !important;
      max-width: 132px;
      margin: 0;
      transform: scale(1.04);
      background: var(--he-panel-bg, #ffffff);
      border-color: var(--chip-border-active, rgba(46, 111, 125, 0.48));
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
    }
    html[data-he-mode="dark"] .fs-pin-drag-ghost,
    html[data-fdt-theme="dark"] .fs-pin-drag-ghost {
      background: var(--he-panel-bg, #22262e);
      border-color: var(--chip-border-active-dark, rgba(90, 176, 194, 0.52));
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.52);
    }
    .fs-pin-drop-indicator {
      position: fixed;
      z-index: 2147483640;
      width: 2.5px;
      border-radius: 999px;
      pointer-events: none;
      background: var(--he-primary, #2e6f7d);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.78);
    }
    .fs-pin-drop-indicator::before {
      content: '';
      position: absolute;
      top: -2.5px;
      left: 50%;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      transform: translateX(-50%);
      background: var(--he-primary, #2e6f7d);
    }
    html[data-he-mode="dark"] .fs-pin-drop-indicator,
    html[data-fdt-theme="dark"] .fs-pin-drop-indicator {
      background: var(--he-primary, #5ab0c2);
      box-shadow: 0 0 0 1px rgba(20, 24, 30, 0.78);
    }
    html[data-he-mode="dark"] .fs-pin-drop-indicator::before,
    html[data-fdt-theme="dark"] .fs-pin-drop-indicator::before {
      background: var(--he-primary, #5ab0c2);
    }
  `;
}

function normalizeFavList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const chatId = String(item.chatId || '').trim();
    if (!chatId || seen.has(chatId)) continue;
    seen.add(chatId);
    out.push({
      chatId,
      rawName: typeof item.rawName === 'string' ? item.rawName.trim() : '',
      addedAt: Number.isFinite(Number(item.addedAt)) ? Number(item.addedAt) : 0,
    });
  }
  return out;
}

function normalizeAllFavs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i += 1) {
    const k = String(keys[i] || '').trim();
    if (!k) continue;
    const list = normalizeFavList(raw[k]);
    if (list.length > 0) out[k] = list;
  }
  return out;
}

function normalizeMetaMap(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = raw[k];
    if (!v || typeof v !== 'object') continue;
    const alias = typeof v.alias === 'string' ? v.alias.trim().slice(0, 16) : '';
    const color = typeof v.color === 'string' && COLOR_BY_ID[v.color] ? v.color : '';
    if (alias || color) {
      out[k] = {};
      if (alias) out[k].alias = alias;
      if (color) out[k].color = color;
    }
  }
  return out;
}

function createPinnedModule(opts) {
  const win = opts.win;
  const doc = opts.doc;
  const getSettings = opts.getSettings;
  const onToast = typeof opts.onToast === 'function' ? opts.onToast : function () {};

  let allFavs = readAllFavs();
  let metaMap = readMetaMap();
  let pinnedObserver = null;
  let dockResizeObserver = null;
  let pinnedListEl = null;
  let observedDockEl = null;
  let updateTimer = null;
  let expandTimer = null;
  let hoverTimer = null;
  let lastRenderSig = '';
  let lastDockEl = null;
  let lastDockWidth = 0;
  let savedScrollLeft = 0;
  let lastViewportEl = null;
  let lastScrollEl = null;
  let lastLeftNavEl = null;
  let lastRightNavEl = null;
  let lastRowsWrap = null;
  let lastChipNodes = [];
  let lastMaxRows = 2;

  let expandedChipEl = null;
  let expandSyncTimer = null;
  let previewEl = null;
  let editEl = null;
  let docListenersBound = false;
  let pendingCtxTarget = null;
  let menuInjectTimers = [];
  const DRAG_THRESHOLD = 5;
  const AUTO_SCROLL_EDGE = 34;
  const SCROLL_TOP_THRESHOLD = 160;
  let dragState = null;
  let suppressClickUntil = 0;
  let deferredUpdate = false;
  let scrollTopBtnEl = null;
  let boundScrollListEl = null;
  let scrollTopRaf = 0;

  function anyFeatureEnabled(s) {
    return Boolean(s && (s.pinnedCollapseEnabled || s.qxHideFilterBtn || s.qxScrollTopEnabled));
  }

  function syncFilterBtnHide(enabled) {
    if (!doc.documentElement || !doc.documentElement.classList) return;
    doc.documentElement.classList.toggle('fs-dev-hide-qx-filter', Boolean(enabled));
  }

  function createScrollTopIcon() {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 14 14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M7 11.2V3.2M3.6 6.6L7 3.2L10.4 6.6');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.7');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function syncScrollTopVisibility() {
    if (!scrollTopBtnEl) return;
    if (!boundScrollListEl || !boundScrollListEl.isConnected) {
      scrollTopBtnEl.setAttribute('data-visible', '0');
      return;
    }
    const cs = win.getComputedStyle ? win.getComputedStyle(boundScrollListEl) : null;
    const listVisible =
      boundScrollListEl.clientHeight > 0 &&
      (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden'));
    const show = listVisible && (boundScrollListEl.scrollTop || 0) > SCROLL_TOP_THRESHOLD;
    scrollTopBtnEl.setAttribute('data-visible', show ? '1' : '0');
  }

  function onSessionListScroll() {
    if (scrollTopRaf) return;
    if (typeof win.requestAnimationFrame === 'function') {
      scrollTopRaf = win.requestAnimationFrame(function () {
        scrollTopRaf = 0;
        syncScrollTopVisibility();
      });
    } else {
      syncScrollTopVisibility();
    }
  }

  function removeScrollTopControl() {
    if (scrollTopRaf) {
      if (typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(scrollTopRaf);
      }
      scrollTopRaf = 0;
    }
    if (boundScrollListEl) {
      boundScrollListEl.removeEventListener('scroll', onSessionListScroll);
      boundScrollListEl = null;
    }
    if (scrollTopBtnEl) {
      scrollTopBtnEl.remove();
      scrollTopBtnEl = null;
    }
    const stray = doc.querySelectorAll('.fs-qx-scroll-top');
    for (let i = 0; i < stray.length; i += 1) {
      stray[i].remove();
    }
  }

  function syncScrollTopControl(enabled) {
    if (!enabled) {
      removeScrollTopControl();
      return;
    }
    const jList = doc.querySelector('.j-session-list');
    const wrapper = jList && jList.parentElement;
    if (!jList || !wrapper) return;

    if (
      boundScrollListEl !== jList ||
      !scrollTopBtnEl ||
      !scrollTopBtnEl.isConnected ||
      scrollTopBtnEl.parentElement !== wrapper
    ) {
      removeScrollTopControl();
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'fs-qx-scroll-top';
      btn.setAttribute('data-visible', '0');
      btn.setAttribute('title', '返回会话列表顶部');
      btn.setAttribute('aria-label', '返回会话列表顶部');
      btn.appendChild(createScrollTopIcon());
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof jList.scrollTo === 'function') {
          jList.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          jList.scrollTop = 0;
        }
        syncScrollTopVisibility();
      });
      wrapper.appendChild(btn);
      jList.addEventListener('scroll', onSessionListScroll, { passive: true });
      scrollTopBtnEl = btn;
      boundScrollListEl = jList;
    }
    syncScrollTopVisibility();
  }

  function resolveScopeKey() {
    const host = String((win.location && win.location.hostname) || 'default').toLowerCase();
    const rootCls = String((doc.documentElement && doc.documentElement.className) || '');
    const eaMatch = rootCls.match(/\bfx-ea-([A-Za-z0-9_-]+)\b/);
    return eaMatch ? `${host}:${eaMatch[1]}` : host;
  }

  function readAllFavs() {
    try {
      if (typeof GM_getValue === 'function') {
        return normalizeAllFavs(GM_getValue(FAV_STORAGE_KEY, null));
      }
    } catch (e) { /* ignore */ }
    try {
      const raw = win.localStorage.getItem(FAV_STORAGE_KEY);
      return raw ? normalizeAllFavs(JSON.parse(raw)) : {};
    } catch (e) {
      return {};
    }
  }

  function writeAllFavs(nextAll) {
    const clean = normalizeAllFavs(nextAll);
    allFavs = clean;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(FAV_STORAGE_KEY, clean);
        return;
      }
    } catch (e) { /* ignore */ }
    try {
      win.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(clean));
    } catch (e) { /* ignore */ }
  }

  function getScopedFavs() {
    const key = resolveScopeKey();
    return Array.isArray(allFavs[key]) ? allFavs[key].slice() : [];
  }

  function writeScopedFavs(list) {
    const key = resolveScopeKey();
    const next = Object.assign({}, allFavs);
    const cleanList = normalizeFavList(list);
    if (cleanList.length > 0) next[key] = cleanList;
    else delete next[key];
    writeAllFavs(next);
  }

  function isFavorited(chatId) {
    const cid = String(chatId || '').trim();
    if (!cid) return false;
    return getScopedFavs().some(function (f) {
      return f.chatId === cid;
    });
  }

  function toggleFavorite(chatId, rawName) {
    const cid = String(chatId || '').trim();
    if (!cid) return false;
    const list = getScopedFavs();
    const idx = list.findIndex(function (f) {
      return f.chatId === cid;
    });
    let added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
      added = false;
    } else {
      list.push({
        chatId: cid,
        rawName: String(rawName || '').trim(),
        addedAt: Date.now(),
      });
      added = true;
    }
    writeScopedFavs(list);
    lastRenderSig = '';
    update();
    return added;
  }

  function removeFavorite(chatId) {
    const cid = String(chatId || '').trim();
    if (!cid) return;
    const list = getScopedFavs();
    const next = list.filter(function (f) {
      return f.chatId !== cid;
    });
    if (next.length === list.length) return;
    writeScopedFavs(next);
    lastRenderSig = '';
    update();
  }

  function readMetaMap() {
    try {
      if (typeof GM_getValue === 'function') {
        return normalizeMetaMap(GM_getValue(PINNED_META_KEY, null));
      }
    } catch (e) { /* ignore */ }
    try {
      const raw = win.localStorage.getItem(PINNED_META_KEY);
      return raw ? normalizeMetaMap(JSON.parse(raw)) : {};
    } catch (e) {
      return {};
    }
  }

  function writeMetaMap(nextMap) {
    const clean = normalizeMetaMap(nextMap);
    metaMap = clean;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(PINNED_META_KEY, clean);
        return;
      }
    } catch (e) { /* ignore */ }
    try {
      win.localStorage.setItem(PINNED_META_KEY, JSON.stringify(clean));
    } catch (e) { /* ignore */ }
  }

  function getPageWin() {
    try {
      if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
        return unsafeWindow;
      }
    } catch (e) { /* ignore */ }
    return win;
  }

  function findSessionLi(chatId) {
    const cid = String(chatId || '').trim();
    if (!cid) return null;
    const items = doc.querySelectorAll('.j-session-list .user-list > li[data-chatid]');
    for (let i = 0; i < items.length; i += 1) {
      if (String(items[i].getAttribute('data-chatid') || '').trim() === cid) {
        return items[i];
      }
    }
    return null;
  }

  function getCurrentOpenChatId() {
    const activeLi = doc.querySelector('.j-session-list .user-list > li.state-active[data-chatid]');
    if (activeLi) {
      const cid = String(activeLi.getAttribute('data-chatid') || '').trim();
      if (cid) return cid;
    }
    try {
      const pageWin = getPageWin();
      const openChat =
        pageWin &&
        pageWin.FS &&
        pageWin.FS.QX_MODULE &&
        pageWin.FS.QX_MODULE.GLOBAL_STATUS &&
        pageWin.FS.QX_MODULE.GLOBAL_STATUS.openChat;
      if (openChat && openChat.id) {
        return String(openChat.id).trim();
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function cancelPreview() {
    if (hoverTimer) {
      win.clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    if (previewEl) {
      previewEl.remove();
      previewEl = null;
    }
  }

  function collapseChipInFlow(chip) {
    if (!chip) return;
    if (expandedChipEl === chip) expandedChipEl = null;
    if (chip.__fsCollapseTimer) {
      win.clearTimeout(chip.__fsCollapseTimer);
      chip.__fsCollapseTimer = null;
    }
    if (!chip.isConnected) return;
    if (!chip.classList.contains('is-expanded') && !chip.style.width) return;

    const curW = Math.ceil(chip.getBoundingClientRect().width || 0);
    const compactW = chip.__fsCompactW || Math.min(132, curW);
    chip.style.width = `${curW}px`;
    void chip.offsetWidth;
    chip.classList.remove('is-expanded');
    chip.style.width = `${compactW}px`;

    chip.__fsCollapseTimer = win.setTimeout(function () {
      chip.__fsCollapseTimer = null;
      if (!chip.isConnected || chip.classList.contains('is-expanded')) return;
      const labelEl = chip.querySelector('.fs-pin-label');
      if (labelEl && chip.__fsDisplayName !== undefined) {
        labelEl.textContent = chip.__fsDisplayName;
      }
      chip.style.width = '';
      chip.style.maxWidth = '';
      chip.__fsCompactW = null;
      if (lastViewportEl && lastScrollEl) {
        syncScrollIndicators(lastViewportEl, lastScrollEl);
      }
    }, 190);
  }

  function cancelHover() {
    if (expandTimer) {
      win.clearTimeout(expandTimer);
      expandTimer = null;
    }
    if (expandSyncTimer) {
      win.clearTimeout(expandSyncTimer);
      expandSyncTimer = null;
    }
    if (expandedChipEl) {
      collapseChipInFlow(expandedChipEl);
    }
    cancelPreview();
  }

  function closeEdit() {
    if (editEl) {
      editEl.remove();
      editEl = null;
    }
  }

  function collapseChipImmediate(chip) {
    if (!chip) return;
    if (expandedChipEl === chip) expandedChipEl = null;
    if (chip.__fsCollapseTimer) {
      win.clearTimeout(chip.__fsCollapseTimer);
      chip.__fsCollapseTimer = null;
    }
    if (!chip.isConnected) return;
    const hadExpanded = chip.classList.contains('is-expanded') || Boolean(chip.style.width) || Boolean(chip.style.maxWidth);
    chip.classList.remove('is-expanded');
    const labelEl = chip.querySelector('.fs-pin-label');
    if (labelEl && chip.__fsDisplayName !== undefined) {
      labelEl.textContent = chip.__fsDisplayName;
    }
    chip.style.width = '';
    chip.style.maxWidth = '';
    chip.style.transition = '';
    chip.__fsCompactW = null;
    if (hadExpanded) {
      void chip.offsetWidth;
    }
  }

  function stopAutoScroll() {
    if (dragState && dragState.autoScrollRaf) {
      if (typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(dragState.autoScrollRaf);
      } else {
        win.clearTimeout(dragState.autoScrollRaf);
      }
      dragState.autoScrollRaf = 0;
    }
  }

  function cleanupDrag(preserveSuppress) {
    if (!dragState) return;
    stopAutoScroll();
    const state = dragState;
    dragState = null;

    win.removeEventListener('pointermove', onDragPointerMove, true);
    win.removeEventListener('pointerup', onDragPointerUp, true);
    win.removeEventListener('pointercancel', onDragPointerCancel, true);
    win.removeEventListener('blur', onDragWindowBlur);

    if (state.ghostEl) state.ghostEl.remove();
    if (state.indicatorEl) state.indicatorEl.remove();
    if (state.chip && state.chip.classList) {
      state.chip.classList.remove('is-dragging');
    }
    if (doc.documentElement && doc.documentElement.classList) {
      doc.documentElement.classList.remove('fs-pin-dragging');
    }
    if (deferredUpdate && !preserveSuppress) {
      deferredUpdate = false;
      update();
    }
  }

  function cancelDrag() {
    if (!dragState) return;
    if (dragState.active) {
      suppressClickUntil = Date.now() + 300;
    }
    cleanupDrag(false);
  }

  function computeDropTarget(clientX, clientY) {
    if (!dragState || !lastRowsWrap || !lastViewportEl || !lastRowsWrap.isConnected) return null;
    const rowEls = Array.from(lastRowsWrap.querySelectorAll('.fs-pin-row'));
    if (rowEls.length === 0) return null;

    const rowsData = [];
    let flatIdx = 0;
    let liveFromIdx = dragState.fromIdx;

    for (let r = 0; r < rowEls.length; r += 1) {
      const rowEl = rowEls[r];
      const rowRect = rowEl.getBoundingClientRect();
      const chips = Array.from(rowEl.querySelectorAll('.fs-pin-chip'));
      const chipItems = [];
      for (let c = 0; c < chips.length; c += 1) {
        const chipEl = chips[c];
        const cid = String(chipEl.getAttribute('data-chatid') || '').trim();
        if (cid === dragState.chatId) liveFromIdx = flatIdx;
        chipItems.push({
          el: chipEl,
          chatId: cid,
          flatIdx,
          rect: chipEl.getBoundingClientRect(),
        });
        flatIdx += 1;
      }
      if (chipItems.length > 0) {
        rowsData.push({ rowRect, chipItems });
      }
    }
    if (rowsData.length === 0 || flatIdx < 2) return null;

    let bestRowIdx = 0;
    let bestDist = Infinity;
    for (let r = 0; r < rowsData.length; r += 1) {
      const rr = rowsData[r].rowRect;
      let dist = 0;
      if (clientY < rr.top) dist = rr.top - clientY;
      else if (clientY > rr.bottom) dist = clientY - rr.bottom;
      if (dist < bestDist) {
        bestDist = dist;
        bestRowIdx = r;
      }
    }

    const row = rowsData[bestRowIdx];
    const items = row.chipItems;
    let insertIndex = items[items.length - 1].flatIdx + 1;
    let beforeChatId = '';
    if (bestRowIdx + 1 < rowsData.length) {
      beforeChatId = rowsData[bestRowIdx + 1].chipItems[0].chatId;
    }
    let indicatorX = items[items.length - 1].rect.right + 2.5;

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const midX = it.rect.left + it.rect.width / 2;
      if (clientX < midX) {
        insertIndex = it.flatIdx;
        beforeChatId = it.chatId;
        if (i === 0) {
          indicatorX = it.rect.left - 2.5;
        } else {
          indicatorX = (items[i - 1].rect.right + it.rect.left) / 2;
        }
        break;
      }
    }

    const boundEl = lastScrollEl && lastScrollEl.isConnected ? lastScrollEl : lastViewportEl;
    const clampRect = boundEl.getBoundingClientRect();
    const clampedX = Math.max(clampRect.left + 2, Math.min(clampRect.right - 2, indicatorX));
    const indicatorTop = Math.round(row.rowRect.top + 1);
    const indicatorHeight = Math.max(18, Math.round(row.rowRect.height - 2));
    const isNoOp = liveFromIdx >= 0 && (insertIndex === liveFromIdx || insertIndex === liveFromIdx + 1);

    return {
      insertIndex,
      beforeChatId,
      indicatorX: clampedX,
      indicatorTop,
      indicatorHeight,
      isNoOp,
    };
  }

  function applyDropIndicator(target) {
    if (!dragState || !dragState.indicatorEl) return;
    dragState.lastTarget = target || null;
    if (!target || target.isNoOp) {
      dragState.indicatorEl.style.display = 'none';
      return;
    }
    dragState.indicatorEl.style.display = 'block';
    dragState.indicatorEl.style.left = `${(target.indicatorX - 1.25).toFixed(1)}px`;
    dragState.indicatorEl.style.top = `${target.indicatorTop}px`;
    dragState.indicatorEl.style.height = `${target.indicatorHeight}px`;
  }

  function stepDragAutoScroll() {
    if (!dragState || !dragState.active || !dragState.autoScrollSpeed || !lastScrollEl || !lastScrollEl.isConnected) {
      if (dragState) dragState.autoScrollRaf = 0;
      return;
    }
    const maxScroll = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
    const prev = lastScrollEl.scrollLeft || 0;
    const next = Math.max(0, Math.min(maxScroll, prev + dragState.autoScrollSpeed));
    if (next === prev) {
      dragState.autoScrollRaf = 0;
      return;
    }
    lastScrollEl.scrollLeft = next;
    savedScrollLeft = next;
    if (lastViewportEl) {
      syncScrollIndicators(lastViewportEl, lastScrollEl);
    }
    applyDropIndicator(computeDropTarget(dragState.lastClientX, dragState.lastClientY));
    if (typeof win.requestAnimationFrame === 'function') {
      dragState.autoScrollRaf = win.requestAnimationFrame(stepDragAutoScroll);
    } else {
      dragState.autoScrollRaf = win.setTimeout(stepDragAutoScroll, 16);
    }
  }

  function updateDragAutoScroll(clientX, clientY) {
    if (!dragState || !dragState.active || !lastViewportEl || !lastScrollEl || !lastScrollEl.isConnected) {
      stopAutoScroll();
      return;
    }
    const maxScroll = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
    if (maxScroll <= 2) {
      stopAutoScroll();
      return;
    }
    const boundRect = lastScrollEl.getBoundingClientRect();
    let speed = 0;
    if (clientY >= boundRect.top - 24 && clientY <= boundRect.bottom + 24) {
      if (clientX >= boundRect.left - 24 && clientX < boundRect.left + AUTO_SCROLL_EDGE) {
        const ratio = Math.min(1, Math.max(0, (boundRect.left + AUTO_SCROLL_EDGE - clientX) / AUTO_SCROLL_EDGE));
        speed = -(3 + Math.round(ratio * 7));
      } else if (clientX <= boundRect.right + 24 && clientX > boundRect.right - AUTO_SCROLL_EDGE) {
        const ratio = Math.min(1, Math.max(0, (clientX - (boundRect.right - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE));
        speed = 3 + Math.round(ratio * 7);
      }
    }
    dragState.autoScrollSpeed = speed;
    if (speed === 0) {
      stopAutoScroll();
      return;
    }
    if (!dragState.autoScrollRaf) {
      if (typeof win.requestAnimationFrame === 'function') {
        dragState.autoScrollRaf = win.requestAnimationFrame(stepDragAutoScroll);
      } else {
        dragState.autoScrollRaf = win.setTimeout(stepDragAutoScroll, 16);
      }
    }
  }

  function activateDrag(clientX, clientY) {
    if (!dragState || dragState.active) return;
    if (expandTimer) {
      win.clearTimeout(expandTimer);
      expandTimer = null;
    }
    if (hoverTimer) {
      win.clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    if (expandSyncTimer) {
      win.clearTimeout(expandSyncTimer);
      expandSyncTimer = null;
    }
    cancelPreview();
    if (expandedChipEl) collapseChipImmediate(expandedChipEl);
    collapseChipImmediate(dragState.chip);

    if (!dragState.chip.isConnected) {
      cleanupDrag(false);
      return;
    }

    const rect = dragState.chip.getBoundingClientRect();
    const maxOffsetX = Math.max(10, rect.width - 10);
    const maxOffsetY = Math.max(4, rect.height - 4);
    const offsetX = Math.max(10, Math.min(maxOffsetX, clientX - rect.left));
    const offsetY = Math.max(4, Math.min(maxOffsetY, clientY - rect.top));

    const ghost = dragState.chip.cloneNode(true);
    ghost.classList.remove('is-expanded', 'is-dragging');
    ghost.classList.add('fs-pin-drag-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.tabIndex = -1;
    applyChipColorVars(ghost, dragState.entry.colorDef);
    ghost.style.width = `${Math.ceil(rect.width)}px`;
    ghost.style.left = `${Math.round(clientX - offsetX)}px`;
    ghost.style.top = `${Math.round(clientY - offsetY)}px`;
    doc.body.appendChild(ghost);

    const indicator = doc.createElement('div');
    indicator.className = 'fs-pin-drop-indicator';
    indicator.style.display = 'none';
    doc.body.appendChild(indicator);

    dragState.chip.classList.add('is-dragging');
    if (doc.documentElement && doc.documentElement.classList) {
      doc.documentElement.classList.add('fs-pin-dragging');
    }

    dragState.active = true;
    dragState.offsetX = offsetX;
    dragState.offsetY = offsetY;
    dragState.ghostEl = ghost;
    dragState.indicatorEl = indicator;
  }

  function onDragPointerMove(e) {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    dragState.lastClientX = e.clientX;
    dragState.lastClientY = e.clientY;

    if (!dragState.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      activateDrag(e.clientX, e.clientY);
      if (!dragState || !dragState.active) return;
    }

    e.preventDefault();
    if (dragState.ghostEl) {
      dragState.ghostEl.style.left = `${Math.round(e.clientX - dragState.offsetX)}px`;
      dragState.ghostEl.style.top = `${Math.round(e.clientY - dragState.offsetY)}px`;
    }
    applyDropIndicator(computeDropTarget(e.clientX, e.clientY));
    updateDragAutoScroll(e.clientX, e.clientY);
  }

  function onDragPointerUp(e) {
    if (!dragState) return;
    if (!dragState.active) {
      cleanupDrag(false);
      return;
    }
    const dragChatId = dragState.chatId;
    const target = computeDropTarget(e.clientX, e.clientY) || dragState.lastTarget;
    suppressClickUntil = Date.now() + 300;
    cleanupDrag(true);

    if (target && !target.isNoOp) {
      const next = reorderFavByChatId(getScopedFavs(), dragChatId, target.beforeChatId);
      if (next) {
        deferredUpdate = false;
        writeScopedFavs(next);
        lastRenderSig = '';
        update();
        return;
      }
    }
    if (deferredUpdate) {
      deferredUpdate = false;
      update();
    }
  }

  function onDragPointerCancel() {
    cancelDrag();
  }

  function onDragWindowBlur() {
    cancelDrag();
  }

  function startChipPointerDrag(e, chip, entry) {
    if (e.button !== 0 || e.isPrimary === false) return;
    if (editEl || lastChipNodes.length < 2) return;
    if (dragState) cleanupDrag(false);

    if (expandTimer) {
      win.clearTimeout(expandTimer);
      expandTimer = null;
    }
    cancelPreview();

    dragState = {
      chip,
      entry,
      chatId: entry.chatId,
      fromIdx: lastChipNodes.indexOf(chip),
      startX: e.clientX,
      startY: e.clientY,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      offsetX: 0,
      offsetY: 0,
      active: false,
      ghostEl: null,
      indicatorEl: null,
      lastTarget: null,
      autoScrollRaf: 0,
      autoScrollSpeed: 0,
    };

    win.addEventListener('pointermove', onDragPointerMove, true);
    win.addEventListener('pointerup', onDragPointerUp, true);
    win.addEventListener('pointercancel', onDragPointerCancel, true);
    win.addEventListener('blur', onDragWindowBlur);
  }

  function closeFloatingPopovers() {
    cancelDrag();
    cancelHover();
    closeEdit();
  }

  function clampPosition(left, top, elW, elH) {
    const vw = win.innerWidth || 1280;
    const vh = win.innerHeight || 720;
    const safeLeft = Math.max(8, Math.min(vw - elW - 8, left));
    const safeTop = Math.max(8, Math.min(vh - elH - 8, top));
    return { left: Math.round(safeLeft), top: Math.round(safeTop) };
  }

  function applyChipColorVars(el, colorDef) {
    el.style.setProperty('--chip-dot', colorDef.light);
    el.style.setProperty('--chip-dot-dark', colorDef.dark);
    el.style.setProperty('--chip-bg', colorDef.tintLight);
    el.style.setProperty('--chip-bg-dark', colorDef.tintDark);
    el.style.setProperty('--chip-bg-hover', colorDef.tintHoverLight);
    el.style.setProperty('--chip-bg-hover-dark', colorDef.tintHoverDark);
    el.style.setProperty('--chip-bg-active', colorDef.tintActiveLight);
    el.style.setProperty('--chip-bg-active-dark', colorDef.tintActiveDark);
    el.style.setProperty('--chip-border', colorDef.borderLight);
    el.style.setProperty('--chip-border-dark', colorDef.borderDark);
    el.style.setProperty('--chip-border-active', colorDef.borderActiveLight);
    el.style.setProperty('--chip-border-active-dark', colorDef.borderActiveDark);
  }

  function createBadgeNode(entry) {
    if (entry.hasAtMe) {
      const b = doc.createElement('span');
      b.className = 'fs-pin-badge is-at';
      b.textContent = '@';
      return b;
    }
    if (entry.unreadCount > 0) {
      const b = doc.createElement('span');
      b.className = 'fs-pin-badge';
      b.textContent = entry.unreadText || String(entry.unreadCount);
      return b;
    }
    if (entry.hasMutedUnread) {
      const d = doc.createElement('span');
      d.className = 'fs-pin-muted-dot';
      return d;
    }
    return null;
  }

  function expandChipInFlow(chip, entry, mouseX) {
    if (editEl || !chip || !chip.isConnected) return;
    if (expandedChipEl && expandedChipEl !== chip) {
      collapseChipInFlow(expandedChipEl);
    }
    if (chip.__fsCollapseTimer) {
      win.clearTimeout(chip.__fsCollapseTimer);
      chip.__fsCollapseTimer = null;
    }

    const labelEl = chip.querySelector('.fs-pin-label');
    if (!labelEl) return;

    const curRect = chip.getBoundingClientRect();
    const curW = Math.ceil(curRect.width || 0);
    if (!curW) return;
    if (chip.__fsCompactW == null) {
      chip.__fsCompactW = curW;
    }

    chip.style.transition = 'none';
    labelEl.textContent = entry.rawName || entry.displayName;
    chip.style.maxWidth = '250px';
    chip.style.width = 'max-content';
    const natW = Math.ceil(chip.getBoundingClientRect().width || curW);
    const targetW = Math.max(chip.__fsCompactW, Math.min(250, natW));

    if (targetW <= chip.__fsCompactW + 1) {
      labelEl.textContent = chip.__fsDisplayName !== undefined ? chip.__fsDisplayName : entry.displayName;
      chip.style.width = '';
      chip.style.maxWidth = '';
      chip.style.transition = '';
      chip.__fsCompactW = null;
      return;
    }

    chip.style.width = `${curW}px`;
    void chip.offsetWidth;
    chip.style.transition = '';
    chip.classList.add('is-expanded');
    chip.style.width = `${targetW}px`;
    expandedChipEl = chip;

    if (lastViewportEl && lastScrollEl) {
      syncScrollIndicators(lastViewportEl, lastScrollEl);
    }
    if (expandSyncTimer) win.clearTimeout(expandSyncTimer);
    expandSyncTimer = win.setTimeout(function () {
      expandSyncTimer = null;
      if (lastViewportEl && lastScrollEl) {
        syncScrollIndicators(lastViewportEl, lastScrollEl);
      }
    }, 200);

    // 若右侧接近容器边缘，在鼠标仍落在胶囊内的安全范围内轻推横向滚动条
    if (lastScrollEl && lastScrollEl.isConnected) {
      const scrollRect = lastScrollEl.getBoundingClientRect();
      if (curRect.left + targetW > scrollRect.right - 12) {
        const overflowRight = Math.ceil(curRect.left + targetW - (scrollRect.right - 12));
        const maxSafeNudge =
          typeof mouseX === 'number' ? Math.max(0, Math.floor(mouseX - curRect.left - 12)) : 0;
        const nudge = Math.min(overflowRight, maxSafeNudge);
        if (nudge > 2) {
          lastScrollEl.scrollBy({ left: nudge, behavior: 'smooth' });
        }
      }
    }
  }

  function scheduleHoverInteractions(anchorEl, entry, mouseX) {
    cancelHover();
    if (editEl || (dragState && dragState.active)) return;
    if (anchorEl.__fsCollapseTimer) {
      win.clearTimeout(anchorEl.__fsCollapseTimer);
      anchorEl.__fsCollapseTimer = null;
    }

    const labelEl = anchorEl.querySelector('.fs-pin-label');
    const isTruncated = Boolean(labelEl && labelEl.scrollWidth > labelEl.clientWidth + 1);
    const isAbbreviated = Boolean(entry.rawName && entry.rawName !== entry.displayName);

    if (isTruncated || isAbbreviated) {
      expandTimer = win.setTimeout(function () {
        expandTimer = null;
        expandChipInFlow(anchorEl, entry, mouseX);
      }, 90);
    }

    hoverTimer = win.setTimeout(function () {
      hoverTimer = null;
      if (editEl || !anchorEl.isConnected) return;

      const card = doc.createElement('div');
      card.className = 'fs-pin-preview';

      const title = doc.createElement('div');
      title.className = 'fs-pin-pv-title';
      title.textContent = entry.rawName || entry.displayName;
      card.appendChild(title);

      if (entry.lastMsg) {
        const msg = doc.createElement('div');
        msg.className = 'fs-pin-pv-msg';
        msg.textContent = entry.lastMsg;
        card.appendChild(msg);
      }

      const meta = doc.createElement('div');
      meta.className = 'fs-pin-pv-meta';
      const statusParts = [];
      if (entry.isOffDom && !entry.lastMsg) {
        statusParts.push('点击直接打开会话');
      } else {
        if (entry.hasAtMe) statusParts.push('有人@我');
        if (entry.unreadCount > 0) statusParts.push(`未读 ${entry.unreadText || entry.unreadCount}`);
        else if (entry.hasMutedUnread) statusParts.push('有新消息');
        else statusParts.push('无未读');
        if (entry.time) statusParts.push(entry.time);
      }
      const status = doc.createElement('span');
      status.className = 'fs-pin-pv-status';
      status.textContent = statusParts.join(' · ');

      const hint = doc.createElement('span');
      hint.className = 'fs-pin-pv-hint';
      hint.textContent = '右键修改';

      meta.appendChild(status);
      meta.appendChild(hint);
      card.appendChild(meta);

      doc.body.appendChild(card);
      previewEl = card;

      const aRect = anchorEl.getBoundingClientRect();
      const dockRect = lastDockEl && lastDockEl.isConnected ? lastDockEl.getBoundingClientRect() : aRect;
      const cRect = card.getBoundingClientRect();
      const cardW = cRect.width || 232;
      const cardH = cRect.height || 88;
      const vh = win.innerHeight || 720;
      const left = Math.max(dockRect.left + 6, aRect.left);
      let top = aRect.bottom + 6;
      if (top + cardH > vh - 8) {
        top = aRect.top - cardH - 6;
      }
      const pos = clampPosition(left, top, cardW, cardH);
      card.style.left = `${pos.left}px`;
      card.style.top = `${pos.top}px`;
    }, 380);
  }

  function triggerEntryClick(entry) {
    closeFloatingPopovers();
    if (!entry || !entry.chatId) return;
    const li = findSessionLi(entry.chatId);
    if (li && typeof li.click === 'function') {
      li.click();
      return;
    }
    try {
      const pageWin = getPageWin();
      const qxJsApi =
        pageWin && pageWin.FS && pageWin.FS.QX_MODULE && pageWin.FS.QX_MODULE.qxJsApi;
      if (qxJsApi && typeof qxJsApi.openChat === 'function') {
        qxJsApi.openChat(entry.chatId, 'chat');
      } else if (
        pageWin &&
        pageWin.FS &&
        pageWin.FS.MEDIATOR &&
        typeof pageWin.FS.MEDIATOR.trigger === 'function'
      ) {
        pageWin.FS.MEDIATOR.trigger('qx.openChat', entry.chatId, 'chat');
      }
      win.setTimeout(function () {
        lastRenderSig = '';
        update();
      }, 180);
    } catch (e) { /* ignore */ }
  }

  function openEditPopover(anchorEl, entry) {
    if (dragState && dragState.active) return;
    cancelHover();
    closeEdit();

    const currentMeta = metaMap[entry.chatId] || {};
    let selectedColor = currentMeta.color || '';

    const pop = doc.createElement('div');
    pop.className = 'fs-pin-edit-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', '自定义收藏简称与色点');

    const title = doc.createElement('div');
    title.className = 'fs-pin-ed-title';
    title.textContent = '自定义简称与色点';
    pop.appendChild(title);

    const raw = doc.createElement('div');
    raw.className = 'fs-pin-ed-raw';
    raw.textContent = `原名：${entry.rawName}`;
    raw.title = entry.rawName;
    pop.appendChild(raw);

    const form = doc.createElement('div');
    form.className = 'fs-pin-ed-form';

    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'fs-pin-ed-input';
    input.maxLength = 16;
    input.placeholder = '输入 2~4 字简称';
    input.value = currentMeta.alias || '';

    const saveBtn = doc.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'fs-pin-ed-save';
    saveBtn.textContent = '保存';

    form.appendChild(input);
    form.appendChild(saveBtn);
    pop.appendChild(form);

    const colorsRow = doc.createElement('div');
    colorsRow.className = 'fs-pin-ed-colors';

    const swatches = doc.createElement('div');
    swatches.className = 'fs-pin-ed-swatches';
    const swatchBtns = [];

    function syncSwatches() {
      swatchBtns.forEach(function (info) {
        info.btn.classList.toggle('is-selected', info.colorId === selectedColor);
      });
    }

    PINNED_COLORS.forEach(function (c) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'fs-pin-swatch';
      btn.title = c.label;
      btn.style.background = c.light;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        selectedColor = c.id;
        syncSwatches();
      });
      swatches.appendChild(btn);
      swatchBtns.push({ btn, colorId: c.id });
    });

    const autoBtn = doc.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'fs-pin-swatch is-auto';
    autoBtn.title = '自动分配色点';
    autoBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      selectedColor = '';
      syncSwatches();
    });
    swatches.appendChild(autoBtn);
    swatchBtns.push({ btn: autoBtn, colorId: '' });
    syncSwatches();

    const resetBtn = doc.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'fs-pin-ed-reset';
    resetBtn.textContent = '恢复自动';

    const unfavBtn = doc.createElement('button');
    unfavBtn.type = 'button';
    unfavBtn.className = 'fs-pin-ed-unfav';
    unfavBtn.textContent = '取消收藏';

    colorsRow.appendChild(swatches);
    pop.appendChild(colorsRow);

    const actionsRow = doc.createElement('div');
    actionsRow.className = 'fs-pin-ed-actions';
    actionsRow.appendChild(resetBtn);
    actionsRow.appendChild(unfavBtn);
    pop.appendChild(actionsRow);

    function commitSave() {
      const alias = input.value.trim().slice(0, 16);
      const next = Object.assign({}, metaMap);
      if (alias || selectedColor) {
        next[entry.chatId] = {};
        if (alias) next[entry.chatId].alias = alias;
        if (selectedColor) next[entry.chatId].color = selectedColor;
      } else {
        delete next[entry.chatId];
      }
      writeMetaMap(next);
      closeEdit();
      lastRenderSig = '';
      update();
    }

    saveBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      commitSave();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        commitSave();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeEdit();
      }
    });
    resetBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      const next = Object.assign({}, metaMap);
      delete next[entry.chatId];
      writeMetaMap(next);
      closeEdit();
      lastRenderSig = '';
      update();
    });
    unfavBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeEdit();
      removeFavorite(entry.chatId);
      onToast('已取消胶囊收藏');
    });

    doc.body.appendChild(pop);
    editEl = pop;

    const aRect = anchorEl.getBoundingClientRect();
    const pRect = pop.getBoundingClientRect();
    const pos = clampPosition(aRect.left, aRect.bottom + 6, pRect.width || 244, pRect.height || 136);
    pop.style.left = `${pos.left}px`;
    pop.style.top = `${pos.top}px`;
    try {
      input.focus();
      input.select();
    } catch (e) { /* ignore */ }
  }

  function clearMenuInjectTimers() {
    for (let i = 0; i < menuInjectTimers.length; i += 1) {
      const entry = menuInjectTimers[i];
      if (entry.raf && typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(entry.id);
      } else {
        win.clearTimeout(entry.id);
      }
    }
    menuInjectTimers = [];
  }

  function dismissContextMenu(root) {
    const mask = root && root.querySelector ? root.querySelector('.mask') : null;
    if (mask && typeof mask.click === 'function') {
      mask.click();
      return;
    }
    if (root && root.style) {
      root.style.display = 'none';
    }
  }

  function tryInjectContextMenuItem() {
    if (!pendingCtxTarget) return;
    if (Date.now() - pendingCtxTarget.ts > 600) {
      pendingCtxTarget = null;
      return;
    }
    const s = getSettings();
    if (!s.pinnedCollapseEnabled) {
      pendingCtxTarget = null;
      return;
    }

    const root = doc.querySelector('.f-g-right-click-container');
    if (!root) return;
    if (win.getComputedStyle && win.getComputedStyle(root).display === 'none') return;
    const container = root.querySelector('.container');
    if (!container) return;

    const prevGroups = container.querySelectorAll('.fs-fav-menu-group');
    for (let i = 0; i < prevGroups.length; i += 1) {
      prevGroups[i].remove();
    }

    const target = pendingCtxTarget;
    const favNow = isFavorited(target.chatId);

    const ul = doc.createElement('ul');
    ul.className = 'group fs-fav-menu-group';
    const li = doc.createElement('li');
    li.className = 'no-submenu fs-fav-menu-item';
    li.style.webkitAppRegion = 'no-drag';
    li.textContent = favNow ? '取消胶囊收藏' : '收藏到顶部胶囊';

    li.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      pendingCtxTarget = null;
      clearMenuInjectTimers();
      const added = toggleFavorite(target.chatId, target.rawName);
      onToast(added ? '已收藏到顶部胶囊' : '已取消胶囊收藏');
      dismissContextMenu(root);
    });

    ul.appendChild(li);
    container.appendChild(ul);

    const vh = win.innerHeight || 720;
    const rect = container.getBoundingClientRect();
    if (rect.bottom > vh - 8) {
      const curTop = parseFloat(container.style.top || String(rect.top)) || rect.top;
      const nextTop = Math.max(8, Math.round(curTop - (rect.bottom - (vh - 8))));
      container.style.top = `${nextTop}px`;
    }
  }

  function scheduleContextMenuInject() {
    clearMenuInjectTimers();
    if (typeof win.requestAnimationFrame === 'function') {
      const rafId = win.requestAnimationFrame(tryInjectContextMenuItem);
      menuInjectTimers.push({ id: rafId, raf: true });
    }
    menuInjectTimers.push({ id: win.setTimeout(tryInjectContextMenuItem, 30), raf: false });
    menuInjectTimers.push({ id: win.setTimeout(tryInjectContextMenuItem, 100), raf: false });
  }

  function onSessionContextMenu(e) {
    const t = e && e.target;
    if (!t || typeof t.closest !== 'function') return;
    if (t.closest('.fs-qixin-pinned-dock, .fs-pin-edit-pop')) return;
    const li = t.closest('.j-session-list .user-list > li[data-chatid], .j-search-list li[data-chatid]');
    if (!li) return;
    const chatId = String(li.getAttribute('data-chatid') || '').trim();
    if (!chatId) return;
    const nameEl = li.querySelector('.name .j-name') || li.querySelector('.name');
    const rawName = nameEl ? String(nameEl.textContent || '').trim() : '';
    pendingCtxTarget = { chatId, rawName, ts: Date.now() };
    scheduleContextMenuInject();
  }

  function onDocPointerDown(e) {
    const t = e.target;
    if (editEl && !editEl.contains(t)) {
      closeEdit();
    }
  }

  function onDocKeyDown(e) {
    if (e.key === 'Escape') {
      if (dragState) {
        e.preventDefault();
        e.stopPropagation();
        cancelDrag();
        return;
      }
      closeFloatingPopovers();
    }
  }

  function bindDocListeners() {
    if (docListenersBound) return;
    doc.addEventListener('mousedown', onDocPointerDown, true);
    doc.addEventListener('keydown', onDocKeyDown, true);
    doc.addEventListener('contextmenu', onSessionContextMenu, true);
    docListenersBound = true;
  }

  function unbindDocListeners() {
    clearMenuInjectTimers();
    pendingCtxTarget = null;
    if (!docListenersBound) return;
    doc.removeEventListener('mousedown', onDocPointerDown, true);
    doc.removeEventListener('keydown', onDocKeyDown, true);
    doc.removeEventListener('contextmenu', onSessionContextMenu, true);
    docListenersBound = false;
  }

  function syncDockHeightVar(wrapper, dock) {
    if (!wrapper || !dock) return;
    const h = Math.max(0, Math.round(dock.offsetHeight || dock.getBoundingClientRect().height || 0));
    wrapper.style.setProperty('--fs-pinned-dock-h', `${h}px`);
  }

  function disconnectDockResizeObserver() {
    if (dockResizeObserver) {
      dockResizeObserver.disconnect();
      dockResizeObserver = null;
    }
    observedDockEl = null;
  }

  function syncScrollIndicators(viewport, scrollEl) {
    if (!viewport || !scrollEl) return;
    const cw = scrollEl.clientWidth || 0;
    const sw = scrollEl.scrollWidth || 0;
    const maxScroll = Math.max(0, sw - cw);
    const isOverflow = maxScroll > 2;
    const sl = Math.max(0, Math.min(maxScroll, scrollEl.scrollLeft || 0));
    const canLeft = isOverflow && sl > 2;
    const canRight = isOverflow && sl < maxScroll - 2;

    const overflowVal = isOverflow ? '1' : '0';
    const canLeftVal = canLeft ? '1' : '0';
    const canRightVal = canRight ? '1' : '0';

    viewport.setAttribute('data-overflow', overflowVal);
    viewport.setAttribute('data-can-left', canLeftVal);
    viewport.setAttribute('data-can-right', canRightVal);
    if (lastDockEl && lastDockEl.isConnected) {
      lastDockEl.setAttribute('data-overflow', overflowVal);
      lastDockEl.setAttribute('data-can-left', canLeftVal);
      lastDockEl.setAttribute('data-can-right', canRightVal);
    }
    if (lastLeftNavEl) lastLeftNavEl.disabled = !canLeft;
    if (lastRightNavEl) lastRightNavEl.disabled = !canRight;
  }

  function ensureDockResizeObserver(wrapper, dock) {
    if (typeof ResizeObserver !== 'function') return;
    if (observedDockEl === dock && dockResizeObserver) return;
    disconnectDockResizeObserver();
    observedDockEl = dock;
    dockResizeObserver = new ResizeObserver(function () {
      if (!dock.isConnected) return;
      const dockW = Math.round(dock.clientWidth || dock.getBoundingClientRect().width || 0);
      if (
        lastScrollEl &&
        lastRowsWrap &&
        lastChipNodes.length > 0 &&
        dockW > 0 &&
        Math.abs(dockW - lastDockWidth) >= 2
      ) {
        lastDockWidth = dockW;
        if (lastViewportEl) {
          lastViewportEl.setAttribute('data-overflow', '0');
        }
        layoutPinnedRows(lastScrollEl, lastRowsWrap, lastChipNodes, lastMaxRows);
        const maxS = Math.max(0, lastScrollEl.scrollWidth - lastScrollEl.clientWidth);
        lastScrollEl.scrollLeft = Math.min(savedScrollLeft, maxS);
        if (lastViewportEl) {
          syncScrollIndicators(lastViewportEl, lastScrollEl);
          syncScrollIndicators(lastViewportEl, lastScrollEl);
        }
      } else if (lastViewportEl && lastScrollEl) {
        syncScrollIndicators(lastViewportEl, lastScrollEl);
      }
      syncDockHeightVar(wrapper, dock);
    });
    dockResizeObserver.observe(dock);
  }

  function resetScrollRefs() {
    lastViewportEl = null;
    lastScrollEl = null;
    lastLeftNavEl = null;
    lastRightNavEl = null;
    lastRowsWrap = null;
    lastChipNodes = [];
    lastDockWidth = 0;
  }

  function removeControlBar() {
    disconnectDockResizeObserver();
    resetScrollRefs();
    lastDockEl = null;
    const docks = doc.querySelectorAll('.fs-qixin-pinned-dock, .fs-qixin-pinned-bar');
    for (let i = 0; i < docks.length; i += 1) {
      docks[i].remove();
    }
    const wrappers = doc.querySelectorAll('.f-qx-session-list-wrapper.fs-qixin-has-pinned-bar');
    for (let i = 0; i < wrappers.length; i += 1) {
      wrappers[i].classList.remove('fs-qixin-has-pinned-bar');
      wrappers[i].style.removeProperty('--fs-pinned-dock-h');
    }
  }

  function unhideAll() {
    const hiddenItems = doc.querySelectorAll('.fs-qixin-pinned-hidden');
    for (let i = 0; i < hiddenItems.length; i += 1) {
      hiddenItems[i].classList.remove('fs-qixin-pinned-hidden');
    }
  }

  function disconnectListObserver() {
    if (pinnedObserver) {
      pinnedObserver.disconnect();
      pinnedObserver = null;
    }
    pinnedListEl = null;
  }

  function layoutPinnedRows(scrollEl, rowsWrap, chipNodes, maxRows) {
    while (rowsWrap.firstChild) rowsWrap.removeChild(rowsWrap.firstChild);
    if (!chipNodes || chipNodes.length === 0) return;

    const safeMaxRows = Math.max(1, clampInt(maxRows, 1, 4, 2));
    const probeRow = doc.createElement('div');
    probeRow.className = 'fs-pin-row';
    chipNodes.forEach(function (node) {
      probeRow.appendChild(node);
    });
    rowsWrap.appendChild(probeRow);

    const widths = chipNodes.map(function (node) {
      return Math.ceil(node.getBoundingClientRect().width || node.offsetWidth || 64);
    });

    const GAP = 5;
    const availW = Math.max(120, Math.round((scrollEl.clientWidth || 296) - 16));
    // Sequential contiguous partition keeps row order monotonic for drag sorting
    const rowIndices = partitionChipWidths(widths, availW, safeMaxRows, GAP);

    while (rowsWrap.firstChild) rowsWrap.removeChild(rowsWrap.firstChild);
    for (let r = 0; r < rowIndices.length; r += 1) {
      const idxs = rowIndices[r];
      if (!idxs || idxs.length === 0) continue;
      const rowEl = doc.createElement('div');
      rowEl.className = 'fs-pin-row';
      for (let i = 0; i < idxs.length; i += 1) {
        rowEl.appendChild(chipNodes[idxs[i]]);
      }
      rowsWrap.appendChild(rowEl);
    }
  }

  function createNavChevron(dir) {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '12');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', dir < 0 ? 'M7.5 2.5L4 6L7.5 9.5' : 'M4.5 2.5L8 6L4.5 9.5');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function renderDock(entries, maxRows) {
    const sessionList = doc.querySelector('.j-session-list');
    const wrapper = sessionList && sessionList.parentElement;
    if (!sessionList || !wrapper) return;

    cancelHover();

    let dock = wrapper.querySelector('.fs-qixin-pinned-dock');
    if (!dock) {
      removeControlBar();
      dock = doc.createElement('div');
      dock.className = 'fs-qixin-pinned-dock';
      dock.setAttribute('role', 'region');
      dock.setAttribute('aria-label', '收藏会话');
      wrapper.insertBefore(dock, sessionList);
    }
    lastDockEl = dock;
    dock.setAttribute('data-overflow', '0');
    dock.setAttribute('data-can-left', '0');
    dock.setAttribute('data-can-right', '0');
    wrapper.classList.add('fs-qixin-has-pinned-bar');

    while (dock.firstChild) dock.removeChild(dock.firstChild);

    const viewport = doc.createElement('div');
    viewport.className = 'fs-pin-viewport';
    viewport.setAttribute('data-overflow', '0');
    viewport.setAttribute('data-can-left', '0');
    viewport.setAttribute('data-can-right', '0');

    const scrollWrap = doc.createElement('div');
    scrollWrap.className = 'fs-pin-scroll-wrap';

    const scrollEl = doc.createElement('div');
    scrollEl.className = 'fs-pin-scroll';

    const rowsWrap = doc.createElement('div');
    rowsWrap.className = 'fs-pin-rows';
    const chipNodes = [];

    entries.forEach(function (entry) {
      const chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = 'fs-pin-chip' + (entry.isActive ? ' is-active' : '');
      chip.setAttribute('data-chatid', entry.chatId);
      chip.setAttribute('aria-label', entry.rawName || entry.displayName);
      chip.__fsDisplayName = entry.displayName;
      chip.__fsRawName = entry.rawName || entry.displayName;
      chip.__fsCompactW = null;
      chip.__fsCollapseTimer = null;
      applyChipColorVars(chip, entry.colorDef);

      const dot = doc.createElement('span');
      dot.className = 'fs-pin-dot';
      chip.appendChild(dot);

      const label = doc.createElement('span');
      label.className = 'fs-pin-label';
      label.textContent = entry.displayName;
      chip.appendChild(label);

      const badge = createBadgeNode(entry);
      if (badge) chip.appendChild(badge);

      chip.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (Date.now() < suppressClickUntil) return;
        triggerEntryClick(entry);
      });
      chip.addEventListener('pointerdown', function (e) {
        startChipPointerDrag(e, chip, entry);
      });
      chip.addEventListener('dragstart', function (e) {
        e.preventDefault();
      });
      chip.addEventListener('mouseenter', function (e) {
        scheduleHoverInteractions(chip, entry, e.clientX);
      });
      chip.addEventListener('mouseleave', function () {
        cancelHover();
      });
      chip.addEventListener('mousedown', cancelPreview);
      chip.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openEditPopover(chip, entry);
      });
      chip.addEventListener('dblclick', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openEditPopover(chip, entry);
      });

      chipNodes.push(chip);
    });

    const leftNav = doc.createElement('button');
    leftNav.type = 'button';
    leftNav.className = 'fs-pin-nav is-left';
    leftNav.setAttribute('aria-label', '向左滚动收藏会话');
    leftNav.title = '向左滚动';
    leftNav.appendChild(createNavChevron(-1));
    leftNav.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      cancelHover();
      scrollEl.scrollBy({ left: -180, behavior: 'smooth' });
    });

    const rightNav = doc.createElement('button');
    rightNav.type = 'button';
    rightNav.className = 'fs-pin-nav is-right';
    rightNav.setAttribute('aria-label', '向右滚动收藏会话');
    rightNav.title = '向右滚动';
    rightNav.appendChild(createNavChevron(1));
    rightNav.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      cancelHover();
      scrollEl.scrollBy({ left: 180, behavior: 'smooth' });
    });

    scrollEl.addEventListener('scroll', function () {
      savedScrollLeft = scrollEl.scrollLeft || 0;
      cancelPreview();
      syncScrollIndicators(viewport, scrollEl);
      if (dragState && dragState.active) {
        applyDropIndicator(computeDropTarget(dragState.lastClientX, dragState.lastClientY));
      }
    });
    scrollEl.addEventListener(
      'wheel',
      function (e) {
        if (scrollEl.scrollWidth <= scrollEl.clientWidth + 2) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          cancelHover();
          scrollEl.scrollLeft += e.deltaY;
          savedScrollLeft = scrollEl.scrollLeft;
          syncScrollIndicators(viewport, scrollEl);
        }
      },
      { passive: false }
    );

    scrollEl.appendChild(rowsWrap);
    scrollWrap.appendChild(scrollEl);
    viewport.appendChild(leftNav);
    viewport.appendChild(scrollWrap);
    viewport.appendChild(rightNav);
    dock.appendChild(viewport);

    lastViewportEl = viewport;
    lastScrollEl = scrollEl;
    lastLeftNavEl = leftNav;
    lastRightNavEl = rightNav;
    lastRowsWrap = rowsWrap;
    lastChipNodes = chipNodes;
    lastMaxRows = maxRows;
    lastDockWidth = Math.round(dock.clientWidth || dock.getBoundingClientRect().width || 0);

    layoutPinnedRows(scrollEl, rowsWrap, chipNodes, maxRows);
    const maxScroll = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
    scrollEl.scrollLeft = Math.min(savedScrollLeft, maxScroll);
    syncScrollIndicators(viewport, scrollEl);
    // 二次同步：若 data-overflow 从 0 变为 1 切换了两侧箭头与内边距，确保状态一致
    syncScrollIndicators(viewport, scrollEl);

    syncDockHeightVar(wrapper, dock);
    ensureDockResizeObserver(wrapper, dock);
  }

  function update() {
    const s = getSettings();
    const anyOn = anyFeatureEnabled(s);
    syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
    if (anyOn) {
      injectStyle(doc, STYLE_ID, buildPinnedStyles());
    } else {
      removeStyle(doc, STYLE_ID);
    }
    syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

    if (!s.pinnedCollapseEnabled) {
      deferredUpdate = false;
      closeFloatingPopovers();
      unbindDocListeners();
      unhideAll();
      removeControlBar();
      disconnectListObserver();
      lastRenderSig = '';
      return anyOn;
    }

    if (dragState && dragState.active) {
      deferredUpdate = true;
      return true;
    }

    // 始终清理旧版残留隐藏类，确保原生会话列表完整展示
    unhideAll();
    bindDocListeners();

    const list = doc.querySelector('.j-session-list .user-list');
    if (!list) {
      pinnedListEl = null;
      return false;
    }

    const favs = getScopedFavs();
    if (favs.length === 0) {
      closeFloatingPopovers();
      removeControlBar();
      lastRenderSig = '';
      return true;
    }

    const domMap = Object.create(null);
    const children = Array.from(list.children || []);
    for (let i = 0; i < children.length; i += 1) {
      const li = children[i];
      if (!li || !li.getAttribute) continue;
      const cid = String(li.getAttribute('data-chatid') || '').trim();
      if (cid) domMap[cid] = li;
    }

    const activeChatId = getCurrentOpenChatId();
    let namesChanged = false;
    const updatedFavs = favs.map(function (fav) {
      return Object.assign({}, fav);
    });

    const rawEntries = updatedFavs.map(function (fav, idx) {
      const li = domMap[fav.chatId];
      if (li) {
        const entry = extractPinnedEntry(li, idx);
        if (entry.rawName && entry.rawName !== fav.rawName) {
          fav.rawName = entry.rawName;
          namesChanged = true;
        }
        entry.rawName = entry.rawName || fav.rawName || fav.chatId;
        entry.isOffDom = false;
        return entry;
      }
      return {
        el: null,
        origIndex: idx,
        chatId: fav.chatId,
        rawName: fav.rawName || fav.chatId,
        lastMsg: '',
        time: '',
        isActive: Boolean(activeChatId && activeChatId === fav.chatId),
        unreadCount: 0,
        unreadText: '',
        hasMutedUnread: false,
        hasAtMe: false,
        isOffDom: true,
      };
    });

    if (namesChanged) {
      writeScopedFavs(updatedFavs);
    }

    const maxRows = clampInt(s.pinnedMaxRows, 1, 4, 2);
    const displayInfos = computeDisplayNames(rawEntries, metaMap);
    const enriched = rawEntries.map(function (entry, idx) {
      const meta = metaMap[entry.chatId] || {};
      return Object.assign({}, entry, {
        displayName: displayInfos[idx].displayName,
        isCustom: displayInfos[idx].isCustom,
        colorDef: resolveColor(meta.color, entry.chatId),
      });
    });
    // Preserve user's manual favorite capsule order (unread badges show in place)
    const sorted = enriched;

    const sig =
      `${maxRows}|` +
      sorted
        .map(function (e) {
          return `${e.chatId}\t${e.rawName}\t${e.displayName}\t${e.colorDef.id}\t${e.lastMsg}\t${e.time}\t${e.isActive ? 1 : 0}\t${e.unreadText}\t${e.hasMutedUnread ? 1 : 0}\t${e.hasAtMe ? 1 : 0}\t${e.isOffDom ? 1 : 0}`;
        })
        .join('\n');

    const sessionList = doc.querySelector('.j-session-list');
    const wrapper = sessionList && sessionList.parentElement;
    const dockExists = Boolean(wrapper && wrapper.querySelector('.fs-qixin-pinned-dock'));

    if (sig !== lastRenderSig || !dockExists) {
      lastRenderSig = sig;
      renderDock(sorted, maxRows);
    } else if (wrapper && lastDockEl) {
      syncDockHeightVar(wrapper, lastDockEl);
    }

    return true;
  }

  function scheduleUpdate() {
    if (updateTimer) win.clearTimeout(updateTimer);
    updateTimer = win.setTimeout(function () {
      updateTimer = null;
      update();
    }, 120);
  }

  function handleListMutations(records) {
    let meaningful = false;
    for (let i = 0; i < records.length; i += 1) {
      const rec = records[i];
      if (rec.type === 'childList' || rec.type === 'characterData') {
        meaningful = true;
        break;
      }
      if (rec.type === 'attributes') {
        // Skip class flips caused purely by our own hide toggle
        if (rec.attributeName === 'data-notice-status') {
          meaningful = true;
          break;
        }
        if (rec.attributeName === 'class') {
          const t = rec.target;
          if (t && t.tagName === 'LI') {
            meaningful = true;
            break;
          }
        }
      }
    }
    if (meaningful) scheduleUpdate();
  }

  function syncDom() {
    const s = getSettings();
    const anyOn = anyFeatureEnabled(s);
    syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
    if (anyOn) {
      injectStyle(doc, STYLE_ID, buildPinnedStyles());
    } else {
      removeStyle(doc, STYLE_ID);
    }
    syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

    if (!s.pinnedCollapseEnabled) {
      deferredUpdate = false;
      closeFloatingPopovers();
      unbindDocListeners();
      unhideAll();
      removeControlBar();
      disconnectListObserver();
      lastRenderSig = '';
      return anyOn;
    }

    if (dragState && dragState.active) {
      deferredUpdate = true;
      return true;
    }

    const list = doc.querySelector('.j-session-list .user-list');
    if (!list) {
      if (pinnedListEl) disconnectListObserver();
      return false;
    }

    if (list !== pinnedListEl || !pinnedObserver) {
      disconnectListObserver();
      pinnedListEl = list;
      if (typeof MutationObserver === 'function') {
        pinnedObserver = new MutationObserver(handleListMutations);
        pinnedObserver.observe(list, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'data-notice-status'],
          characterData: true,
        });
      }
    }

    return update();
  }

  // Cross-tab sync for favorites and custom aliases/colors
  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(FAV_STORAGE_KEY, function (_name, _oldVal, newVal) {
        allFavs = normalizeAllFavs(newVal);
        lastRenderSig = '';
        update();
      });
      GM_addValueChangeListener(PINNED_META_KEY, function (_name, _oldVal, newVal) {
        metaMap = normalizeMetaMap(newVal);
        lastRenderSig = '';
        update();
      });
    }
  } catch (e) { /* ignore */ }

  function applySettings() {
    const s = getSettings();
    const anyOn = anyFeatureEnabled(s);
    syncFilterBtnHide(Boolean(s.qxHideFilterBtn));
    if (anyOn) {
      injectStyle(doc, STYLE_ID, buildPinnedStyles());
    } else {
      removeStyle(doc, STYLE_ID);
    }
    syncScrollTopControl(Boolean(s.qxScrollTopEnabled));

    if (!s.pinnedCollapseEnabled) {
      deferredUpdate = false;
      closeFloatingPopovers();
      unbindDocListeners();
      unhideAll();
      removeControlBar();
      disconnectListObserver();
      lastRenderSig = '';
      return;
    }
    lastRenderSig = '';
    syncDom();
  }

  function destroy() {
    deferredUpdate = false;
    if (updateTimer) {
      win.clearTimeout(updateTimer);
      updateTimer = null;
    }
    syncFilterBtnHide(false);
    removeScrollTopControl();
    closeFloatingPopovers();
    unbindDocListeners();
    unhideAll();
    removeControlBar();
    disconnectListObserver();
    removeStyle(doc, STYLE_ID);
    lastRenderSig = '';
  }

  return {
    FAV_STORAGE_KEY,
    PINNED_META_KEY,
    syncDom,
    applySettings,
    syncTheme() {
      // CSS 变量自动跟随 data-he-mode / data-fdt-theme 切换
    },
    destroy,
  };
}

module.exports = {
  FAV_STORAGE_KEY,
  PINNED_META_KEY,
  PINNED_COLORS,
  pickAutoColor,
  stripGroupBoilerplate,
  computeDisplayNames,
  sortPinnedEntries,
  reorderFavList,
  reorderFavByChatId,
  partitionChipWidths,
  createPinnedModule,
};
