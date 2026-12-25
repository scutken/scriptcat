/* eslint-env browser */
/* global __heRequire, __FS_HESHE_CSS__, GM_getValue, GM_setValue, GM_addValueChangeListener, GM_registerMenuCommand, GM_addStyle */

// ----------------------------------------------------------------------------
// 0. 依赖模块与常量定义（由 build-heshe-theme.mjs 打包注入）
// ----------------------------------------------------------------------------
const {
  parseColor,
  mixColorsOklab,
  withAlpha,
  readableOn,
  ensureContrast,
  compositeOver,
} = __heRequire('color');
const {
  STATIC_PALETTES,
  SOLAR_TERM_THEMES,
  SOLAR_PALETTES_BY_SEASON,
  FESTIVAL_PALETTES,
  EASTER_PALETTES,
} = __heRequire('presets');
const { createThemeManager } = __heRequire('manager');
const { bindAtmosphere } = __heRequire('atmosphere');

const BOOT_SNAPSHOT_KEY = 'fs-heshe-theme-boot';
const PREFS_CACHE_KEY = 'fs-heshe-prefs-cache';
const TOPBAR_HOST_ID = 'fs-heshe-topbar-host';
const ATMOSPHERE_CANVAS_ID = 'fs-heshe-atmosphere';
const FALLBACK_STYLE_ID = 'fs-heshe-theme-style';
const FONT_STYLE_ID = 'fs-heshe-font-style';

const GM_KEYS = Object.freeze({
  mode: 'fs-heshe-mode',
  texture: 'fs-heshe-texture',
  palette: 'fs-heshe-palette',
  motion: 'fs-heshe-motion',
  prefs: 'fs-heshe-prefs',
});

const DEFAULT_PREFS = Object.freeze({
  enabled: true,
  bubbleStyle: 'heshe',      // 'heshe' | 'native'
  stickerFog: true,          // 仅暗色模式生效
  mediaDim: false,           // 仅暗色模式生效
  bodyFont: 'lxgw-wenkai',   // 'lxgw-wenkai' | 'noto-sans' | 'noto-serif' | 'native' | 'custom'
  monoFont: 'maple-mono',    // 'maple-mono' | 'jetbrains-mono' | 'cascadia' | 'native' | 'custom'
  customBodyFont: '',
  customMonoFont: '',
  hideQixinTitle: true,      // 隐藏左侧「企信」标题栏（36px）
  showTopbarTrigger: true,
});

const VALID_MODES = ['light', 'dark', 'auto'];
const VALID_TEXTURES = ['paper', 'porcelain', 'seal'];
const VALID_MOTIONS = ['off', 'subtle', 'ambient'];
const VALID_BUBBLE_STYLES = ['heshe', 'native'];
const VALID_BODY_FONTS = ['lxgw-wenkai', 'noto-sans', 'noto-serif', 'native', 'custom'];
const VALID_MONO_FONTS = ['maple-mono', 'jetbrains-mono', 'cascadia', 'native', 'custom'];

const BODY_ALIAS_FAMILIES = [
  'Microsoft YaHei',
  'PingFang SC',
  'Hiragino Sans GB',
  'Hiragino Sans GB W3',
  'Noto Sans SC',
  'Helvetica Neue',
  'Arial',
  'Tahoma',
];

const PAPER_GRAIN_LIGHT =
  'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\' opacity=\'0.032\'/%3E%3C/svg%3E")';
const PAPER_GRAIN_DARK =
  'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\' opacity=\'0.026\'/%3E%3C/svg%3E")';

const MANAGED_ATTRS = [
  'data-fs-heshe',
  'data-fs-heshe-bubble',
  'data-fs-heshe-sticker-fog',
  'data-fs-heshe-media-dim',
  'data-fs-heshe-font',
  'data-fs-heshe-body-font',
  'data-fs-heshe-mono-font',
  'data-fs-heshe-hide-qx-title',
  'data-he-mode',
  'data-he-color-mode',
  'data-he-texture',
  'data-he-tone',
  'data-he-motion',
  'data-he-palette',
  'data-he-palette-setting',
  'data-he-theme',
  'data-he-theme-setting',
  'data-he-deep-dark',
  'data-he-preview',
];

const isTopWindow = (() => {
  try {
    return window === window.top;
  } catch {
    return false;
  }
})();

// ----------------------------------------------------------------------------
// 1. 通用工具函数
// ----------------------------------------------------------------------------
function readJsonStorage(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeJsonStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式或存储受限环境静默忽略
  }
}

function normalizePrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: src.enabled === undefined ? DEFAULT_PREFS.enabled : Boolean(src.enabled),
    bubbleStyle: VALID_BUBBLE_STYLES.includes(src.bubbleStyle)
      ? src.bubbleStyle
      : DEFAULT_PREFS.bubbleStyle,
    stickerFog: src.stickerFog === undefined ? DEFAULT_PREFS.stickerFog : Boolean(src.stickerFog),
    mediaDim: src.mediaDim === undefined ? DEFAULT_PREFS.mediaDim : Boolean(src.mediaDim),
    bodyFont: VALID_BODY_FONTS.includes(src.bodyFont) ? src.bodyFont : DEFAULT_PREFS.bodyFont,
    monoFont: VALID_MONO_FONTS.includes(src.monoFont) ? src.monoFont : DEFAULT_PREFS.monoFont,
    customBodyFont:
      typeof src.customBodyFont === 'string'
        ? src.customBodyFont.trim().slice(0, 80)
        : DEFAULT_PREFS.customBodyFont,
    customMonoFont:
      typeof src.customMonoFont === 'string'
        ? src.customMonoFont.trim().slice(0, 80)
        : DEFAULT_PREFS.customMonoFont,
    hideQixinTitle:
      src.hideQixinTitle === undefined
        ? DEFAULT_PREFS.hideQixinTitle
        : Boolean(src.hideQixinTitle),
    showTopbarTrigger:
      src.showTopbarTrigger === undefined
        ? DEFAULT_PREFS.showTopbarTrigger
        : Boolean(src.showTopbarTrigger),
  };
}

function sanitizeCssFontName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/["'\\;{}\r\n<>]/g, '').trim();
}

function buildFontFaceRule(family, src, { weight = '100 900', style = 'normal', sizeAdjust = '' } = {}) {
  const adjustDecl = sizeAdjust ? ` size-adjust: ${sizeAdjust};` : '';
  return `@font-face { font-family: "${family}"; src: ${src}; font-weight: ${weight}; font-style: ${style};${adjustDecl} font-display: swap; }`;
}

function resolveFontConfig(prefs) {
  if (!prefs || !prefs.enabled) {
    return { bodyActive: false, monoActive: false, bodyStack: '', monoStack: '', css: '' };
  }

  const rules = [];
  let bodyActive = false;
  let bodyStack = '';
  let monoActive = false;
  let monoStack = '';

  if (prefs.bodyFont === 'lxgw-wenkai') {
    bodyActive = true;
    // 方案 A：普通版霞鹜文楷 Regular 偏细，将正文 400~500 映射到 Medium，省略 600~900 让粗体在 Medium 上合成以保持层级
    const faces = [
      {
        weight: '100 350',
        src: 'local("LXGW WenKai"), local("LXGWWenKai-Regular"), local("霞鹜文楷")',
      },
      {
        weight: '400 500',
        src: 'local("LXGW WenKai Medium"), local("LXGWWenKai-Medium"), local("霞鹜文楷 Medium")',
      },
    ];
    for (const family of ['FSHeSheBody', ...BODY_ALIAS_FAMILIES]) {
      for (const face of faces) {
        rules.push(buildFontFaceRule(family, face.src, { weight: face.weight, sizeAdjust: '105%' }));
      }
    }
    bodyStack = '"FSHeSheBody", "LXGW WenKai", "霞鹜文楷", "PingFang SC", "Microsoft YaHei", sans-serif';
  } else if (prefs.bodyFont === 'noto-sans') {
    bodyActive = true;
    const src = 'local("Noto Sans SC"), local("Source Han Sans SC")';
    for (const family of BODY_ALIAS_FAMILIES) {
      if (family.toLowerCase() === 'noto sans sc') continue;
      rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
    }
    bodyStack = '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
  } else if (prefs.bodyFont === 'noto-serif') {
    bodyActive = true;
    const src = 'local("Noto Serif SC"), local("Source Han Serif SC")';
    for (const family of BODY_ALIAS_FAMILIES) {
      rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
    }
    bodyStack = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif';
  } else if (prefs.bodyFont === 'custom') {
    const clean = sanitizeCssFontName(prefs.customBodyFont);
    if (clean) {
      bodyActive = true;
      const src = `local("${clean}")`;
      const lower = clean.toLowerCase();
      rules.push(buildFontFaceRule('FSHeSheBody', src, { weight: '100 900' }));
      for (const family of BODY_ALIAS_FAMILIES) {
        if (family.toLowerCase() === lower) continue;
        rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
      }
      bodyStack = `"FSHeSheBody", "${clean}", "PingFang SC", "Microsoft YaHei", sans-serif`;
    }
  }

  if (prefs.monoFont === 'maple-mono') {
    monoActive = true;
    const faces = [
      { weight: '300', style: 'normal', src: 'local("Maple Mono NF CN Light"), local("MapleMono-NF-CN-Light")' },
      { weight: '400', style: 'normal', src: 'local("Maple Mono NF CN Regular"), local("MapleMono-NF-CN-Regular"), local("Maple Mono NF CN")' },
      { weight: '400', style: 'italic', src: 'local("Maple Mono NF CN Italic"), local("MapleMono-NF-CN-Italic")' },
      { weight: '500', style: 'normal', src: 'local("Maple Mono NF CN Medium"), local("MapleMono-NF-CN-Medium")' },
      { weight: '600', style: 'normal', src: 'local("Maple Mono NF CN SemiBold"), local("MapleMono-NF-CN-SemiBold")' },
      { weight: '700 900', style: 'normal', src: 'local("Maple Mono NF CN Bold"), local("MapleMono-NF-CN-Bold")' },
      { weight: '700 900', style: 'italic', src: 'local("Maple Mono NF CN Bold Italic"), local("MapleMono-NF-CN-BoldItalic")' },
    ];
    for (const face of faces) {
      rules.push(buildFontFaceRule('FSHeSheMono', face.src, { weight: face.weight, style: face.style }));
    }
    monoStack = '"FSHeSheMono", "Maple Mono NF CN", "Maple Mono Normal NF CN", "JetBrains Mono", Consolas, monospace';
  } else if (prefs.monoFont === 'jetbrains-mono') {
    monoActive = true;
    const faces = [
      { weight: '400', style: 'normal', src: 'local("JetBrains Mono Regular"), local("JetBrainsMono-Regular"), local("JetBrains Mono")' },
      { weight: '400', style: 'italic', src: 'local("JetBrains Mono Italic"), local("JetBrainsMono-Italic")' },
      { weight: '500', style: 'normal', src: 'local("JetBrains Mono Medium"), local("JetBrainsMono-Medium")' },
      { weight: '600', style: 'normal', src: 'local("JetBrains Mono SemiBold"), local("JetBrainsMono-SemiBold")' },
      { weight: '700 900', style: 'normal', src: 'local("JetBrains Mono Bold"), local("JetBrainsMono-Bold")' },
      { weight: '700 900', style: 'italic', src: 'local("JetBrains Mono Bold Italic"), local("JetBrainsMono-BoldItalic")' },
    ];
    for (const face of faces) {
      rules.push(buildFontFaceRule('FSHeSheMono', face.src, { weight: face.weight, style: face.style }));
    }
    monoStack = '"FSHeSheMono", "JetBrains Mono", Consolas, monospace';
  } else if (prefs.monoFont === 'cascadia') {
    monoActive = true;
    monoStack = '"Cascadia Code", "Cascadia Mono", Consolas, monospace';
  } else if (prefs.monoFont === 'custom') {
    const clean = sanitizeCssFontName(prefs.customMonoFont);
    if (clean) {
      monoActive = true;
      monoStack = `"${clean}", ui-monospace, Consolas, monospace`;
    }
  }

  return {
    bodyActive,
    monoActive,
    bodyStack,
    monoStack,
    css: rules.join('\n'),
  };
}

function formatRgb(color) {
  const { r, g, b } = parseColor(color);
  return `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
}

function injectStylesheet() {
  if (typeof GM_addStyle === 'function') {
    try {
      return GM_addStyle(__FS_HESHE_CSS__);
    } catch {
      // 回退为手动 style 标签注入
    }
  }
  const doc = document;
  if (!doc || typeof doc.createElement !== 'function') return null;
  const existing = typeof doc.getElementById === 'function' ? doc.getElementById(FALLBACK_STYLE_ID) : null;
  if (existing) return existing;
  const style = doc.createElement('style');
  style.id = FALLBACK_STYLE_ID;
  style.textContent = __FS_HESHE_CSS__;
  const parent = doc.head || doc.documentElement;
  if (parent && typeof parent.appendChild === 'function') {
    parent.appendChild(style);
  }
  return style;
}

// ----------------------------------------------------------------------------
// 2. 运行时 DOM 状态同步器 & 首屏防闪烁（anti-FOUC）
// ----------------------------------------------------------------------------
const appliedVarKeys = new Set();
let currentPrefs = normalizePrefs(readJsonStorage(PREFS_CACHE_KEY));
let lastRenderedState = null;
let fontStyleEl = null;
let lastFontCss = null;

function syncFontStylesheet(css) {
  const doc = document;
  if (!doc || typeof doc.createElement !== 'function') return;
  const existing =
    fontStyleEl && fontStyleEl.isConnected
      ? fontStyleEl
      : typeof doc.getElementById === 'function'
        ? doc.getElementById(FONT_STYLE_ID)
        : null;
  if (existing && lastFontCss === css) {
    fontStyleEl = existing;
    return;
  }
  if (!css) {
    if (existing) {
      existing.textContent = '';
      fontStyleEl = existing;
    }
    lastFontCss = '';
    return;
  }
  const style = existing || doc.createElement('style');
  if (!existing) {
    style.id = FONT_STYLE_ID;
    const parent = doc.head || doc.documentElement;
    if (parent && typeof parent.appendChild === 'function') {
      parent.appendChild(style);
    }
  }
  style.textContent = css;
  fontStyleEl = style;
  lastFontCss = css;
}

function applyFontVars(root, fontCfg) {
  if (!root || !root.style) return;
  if (fontCfg.bodyActive && fontCfg.bodyStack) {
    root.style.setProperty('--fs-he-font-body', fontCfg.bodyStack);
    root.style.setProperty('--he-font-body', fontCfg.bodyStack);
    appliedVarKeys.add('--fs-he-font-body');
    appliedVarKeys.add('--he-font-body');
  } else {
    root.style.removeProperty('--fs-he-font-body');
    appliedVarKeys.delete('--fs-he-font-body');
  }
  if (fontCfg.monoActive && fontCfg.monoStack) {
    root.style.setProperty('--fs-he-font-mono', fontCfg.monoStack);
    root.style.setProperty('--he-font-mono', fontCfg.monoStack);
    appliedVarKeys.add('--fs-he-font-mono');
    appliedVarKeys.add('--he-font-mono');
  } else {
    root.style.removeProperty('--fs-he-font-mono');
    appliedVarKeys.delete('--fs-he-font-mono');
  }
}

function applyAttrsForPrefs(root, prefs) {
  const fontCfg = resolveFontConfig(prefs);
  root.setAttribute('data-fs-heshe', 'on');
  root.setAttribute('data-fs-heshe-bubble', prefs.bubbleStyle);
  root.setAttribute('data-fs-heshe-sticker-fog', prefs.stickerFog ? 'on' : 'off');
  root.setAttribute('data-fs-heshe-media-dim', prefs.mediaDim ? 'on' : 'off');
  root.removeAttribute('data-fs-heshe-font');
  root.setAttribute('data-fs-heshe-body-font', fontCfg.bodyActive ? 'on' : 'off');
  root.setAttribute('data-fs-heshe-mono-font', fontCfg.monoActive ? 'on' : 'off');
  root.setAttribute('data-fs-heshe-hide-qx-title', prefs.hideQixinTitle ? 'on' : 'off');
  syncFontStylesheet(fontCfg.css);
  applyFontVars(root, fontCfg);
  return fontCfg;
}

function clearDomOverrides() {
  const root = document.documentElement;
  syncFontStylesheet('');
  if (!root) return;
  for (const attr of MANAGED_ATTRS) {
    root.removeAttribute(attr);
  }
  if (root.style) {
    for (const key of appliedVarKeys) {
      root.style.removeProperty(key);
    }
    root.style.colorScheme = '';
  }
  appliedVarKeys.clear();
}

function applyBootSnapshotSync() {
  injectStylesheet();
  const root = document.documentElement;
  if (!root) return;

  const cachedPrefs = readJsonStorage(PREFS_CACHE_KEY);
  if (cachedPrefs) {
    currentPrefs = normalizePrefs(cachedPrefs);
  }
  if (!currentPrefs.enabled) {
    clearDomOverrides();
    return;
  }

  const boot = readJsonStorage(BOOT_SNAPSHOT_KEY);
  if (boot && boot.enabled !== false) {
    if (boot.m) {
      root.setAttribute('data-he-mode', boot.m);
      if (root.style) root.style.colorScheme = boot.m;
    }
    if (boot.c) root.setAttribute('data-he-color-mode', boot.c);
    if (boot.t) root.setAttribute('data-he-texture', boot.t);
    if (boot.p) {
      root.setAttribute('data-he-palette', boot.p);
      root.setAttribute('data-he-theme', boot.p);
    }
    if (boot.o) root.setAttribute('data-he-motion', boot.o);
    if (boot.d) root.setAttribute('data-he-deep-dark', 'true');

    if (boot.v && typeof boot.v === 'object' && root.style) {
      for (const [k, v] of Object.entries(boot.v)) {
        if (typeof v === 'string' && v.length > 0) {
          root.style.setProperty(k, v);
          appliedVarKeys.add(k);
        }
      }
    }
  }

  // 必须在恢复缓存变量之后写入字体变量与 @font-face，避免首帧被默认字体栈覆盖
  applyAttrsForPrefs(root, currentPrefs);
}

// 必须在 document-start 同步执行，抢在首帧绘制前恢复属性与缓存变量
applyBootSnapshotSync();

// ----------------------------------------------------------------------------
// 3. 三轴语义变量派生（deriveTokens：明/暗 × 三境质感 × 全色板）
// ----------------------------------------------------------------------------
function buildBrandAndNeutralBridge({
  isDark,
  isSeal,
  baseGround,
  basePanel,
  baseSurface,
  sidebarSolid,
  deskBg,
  elevatedSolid,
  text1,
  swatch,
  accent,
}) {
  const out = {};
  const accentRgb = formatRgb(accent);

  // 19 阶中性色（暗色沿用既有梯阶，浅色由表面色向墨色线性过渡）
  const darkSteps = [0.12, 0.18, 0.24, 0.31, 0.38, 0.44, 0.51, 0.57, 0.64, 0.71, 0.78, 0.84, 0.89, 0.94];
  const neutrals = [
    baseSurface,
    isDark ? sidebarSolid : isSeal ? '#F7F7F5' : basePanel,
    isDark ? baseGround : deskBg,
    elevatedSolid,
  ];
  for (let i = 0; i < 14; i += 1) {
    const t = isDark ? darkSteps[i] : 0.08 + ((0.88 - 0.08) * i) / 13;
    neutrals.push(mixColorsOklab(baseSurface, text1, t));
  }
  neutrals.push(text1);

  for (let i = 0; i < neutrals.length; i += 1) {
    const idx = String(i + 1).padStart(2, '0');
    out[`--fs-he-neutrals${idx}`] = neutrals[i];
    out[`--fs-he-neutrals${idx}-rgb`] = formatRgb(neutrals[i]);
  }

  // 11 阶 --color-primary00..10 与 12 阶 --fds-g-color-brand-0..11 桥接变量
  let primaryList;
  let primaryRgbSrc;
  let fdsBrand;

  if (isDark) {
    const p00Solid = mixColorsOklab(baseGround, accent, 0.08);
    const p01Solid = mixColorsOklab(baseGround, accent, 0.14);
    const p02Solid = mixColorsOklab(baseGround, accent, 0.22);
    primaryList = [
      withAlpha(accent, 0.08),
      withAlpha(accent, 0.14),
      withAlpha(accent, 0.22),
      mixColorsOklab(baseGround, accent, 0.42),
      mixColorsOklab(baseGround, accent, 0.65),
      mixColorsOklab(accent, '#ffffff', 0.16),
      accent,
      mixColorsOklab(accent, '#000000', 0.14),
      mixColorsOklab(accent, '#ffffff', 0.34),
      mixColorsOklab(accent, '#ffffff', 0.56),
      mixColorsOklab(accent, '#ffffff', 0.78),
    ];
    primaryRgbSrc = [
      p00Solid,
      p01Solid,
      p02Solid,
      primaryList[3],
      primaryList[4],
      primaryList[5],
      accent,
      primaryList[7],
      primaryList[8],
      primaryList[9],
      primaryList[10],
    ];
    fdsBrand = [
      withAlpha(accent, 0.08),
      withAlpha(accent, 0.14),
      withAlpha(accent, 0.22),
      mixColorsOklab(baseGround, accent, 0.4),
      mixColorsOklab(baseGround, accent, 0.6),
      mixColorsOklab(baseGround, accent, 0.8),
      accent,
      mixColorsOklab(accent, '#ffffff', 0.14),
      mixColorsOklab(accent, '#ffffff', 0.28),
      mixColorsOklab(accent, '#ffffff', 0.42),
      mixColorsOklab(accent, '#ffffff', 0.56),
      mixColorsOklab(accent, '#ffffff', 0.7),
    ];
  } else {
    primaryList = [
      mixColorsOklab(baseSurface, swatch, 0.05),
      mixColorsOklab(baseSurface, swatch, 0.11),
      mixColorsOklab(baseSurface, swatch, 0.22),
      mixColorsOklab(baseSurface, swatch, 0.4),
      mixColorsOklab(baseSurface, swatch, 0.6),
      mixColorsOklab(baseSurface, swatch, 0.8),
      accent,
      mixColorsOklab(accent, '#000000', 0.14),
      mixColorsOklab(accent, '#000000', 0.28),
      mixColorsOklab(accent, '#000000', 0.42),
      mixColorsOklab(accent, '#000000', 0.56),
    ];
    primaryRgbSrc = primaryList;
    fdsBrand = [
      mixColorsOklab(baseSurface, swatch, 0.06),
      mixColorsOklab(baseSurface, swatch, 0.12),
      mixColorsOklab(baseSurface, swatch, 0.24),
      mixColorsOklab(baseSurface, swatch, 0.42),
      mixColorsOklab(baseSurface, swatch, 0.62),
      mixColorsOklab(baseSurface, swatch, 0.82),
      accent,
      mixColorsOklab(accent, '#000000', 0.12),
      mixColorsOklab(accent, '#000000', 0.24),
      mixColorsOklab(accent, '#000000', 0.36),
      mixColorsOklab(accent, '#000000', 0.48),
      mixColorsOklab(accent, '#000000', 0.6),
    ];
  }

  for (let i = 0; i < primaryList.length; i += 1) {
    const idx = String(i).padStart(2, '0');
    out[`--fs-he-primary${idx}`] = primaryList[i];
    out[`--fs-he-primary${idx}-rgb`] = formatRgb(primaryRgbSrc[i]);
  }
  for (let i = 0; i < fdsBrand.length; i += 1) {
    out[`--fs-he-fds-brand-${i}`] = fdsBrand[i];
  }
  out['--fs-he-fds-brand-6-rgb'] = accentRgb;

  return { bridge: out, neutrals, primaryList, primaryRgbSrc };
}

function deriveQixinTokens({ isDark, texture, palette, tokens }) {
  const isSeal = texture === 'seal';
  const isPorcelain = texture === 'porcelain';
  const isPaper = texture === 'paper';

  const swatch = palette.swatch || palette.fill || '#72B2BE';
  const accent = palette.fill || swatch;
  const ink = palette.ink || accent;
  const accentRgb = formatRgb(accent);

  const baseGround = tokens['--he-bg'] || (isDark ? '#151514' : '#ECEAE3');
  const rawPanel = tokens['--he-panel-base-bg'] || (isDark ? '#1F1F1D' : '#FAF9F5');
  const rawSurface = tokens['--he-surface-base-bg'] || (isDark ? '#242321' : '#FCFCF9');
  const rawHeader = tokens['--he-header-base-bg'] || (isDark ? '#1A1A19' : '#F3F1EB');

  const basePanel = isSeal
    ? rawPanel
    : mixColorsOklab(rawPanel, swatch, isDark ? 0.055 : 0.025);
  const baseSurface = isSeal
    ? rawSurface
    : mixColorsOklab(rawSurface, swatch, isDark ? 0.065 : 0.025);
  const baseHeader = isSeal
    ? rawHeader
    : mixColorsOklab(rawHeader, swatch, isDark ? 0.07 : 0.035);

  const text1 = tokens['--he-text'] || (isDark ? '#EDE7DC' : '#231F1A');
  const text2 = tokens['--he-text-secondary'] || (isDark ? '#A39B8F' : '#665F54');
  const text3 = mixColorsOklab(text2, baseSurface, isDark ? 0.28 : 0.25);
  const text4 = mixColorsOklab(text2, baseSurface, isDark ? 0.5 : 0.48);

  const border1 = tokens['--he-border'];
  const border2 = isSeal
    ? tokens['--he-border-strong']
    : withAlpha(text1, isDark ? 0.16 : 0.18);
  const borderStrong = tokens['--he-border-strong'];
  const onAccent = readableOn(accent, '#1c1917', '#ffffff');

  const radiusBubble = isSeal ? '3px' : isPorcelain ? '14px' : '10px';
  const radiusCard = isSeal ? '3px' : isPorcelain ? '14px' : '10px';
  const radiusCtrl = isSeal ? '2px' : isPorcelain ? '10px' : '6px';

  const paperGrain = isPaper ? (isDark ? PAPER_GRAIN_DARK : PAPER_GRAIN_LIGHT) : 'none';

  if (isDark) {
    const deskBg = baseGround;
    const chatBg = isPorcelain
      ? withAlpha(basePanel, 0.84)
      : mixColorsOklab(baseGround, basePanel, 0.72);
    const surfaceBg = isPorcelain ? withAlpha(baseSurface, 0.82) : baseSurface;
    const chromeBg = surfaceBg;
    const navBg = mixColorsOklab(baseGround, '#000000', isSeal ? 0.24 : 0.28);
    const topbarSolid = mixColorsOklab(baseGround, '#000000', isSeal ? 0.1 : 0.14);
    const topbarBg = isPorcelain ? withAlpha(baseHeader, 0.84) : topbarSolid;
    const sidebarSolid = mixColorsOklab(baseGround, basePanel, 0.62);
    const sidebarBg = isPorcelain ? withAlpha(basePanel, 0.78) : sidebarSolid;
    const elevatedSolid = mixColorsOklab(baseSurface, '#ffffff', isSeal ? 0.055 : 0.065);
    const elevatedBg = isPorcelain ? withAlpha(elevatedSolid, 0.9) : elevatedSolid;
    const inputBg = mixColorsOklab(baseGround, baseSurface, 0.45);

    const bubbleOtherBg = mixColorsOklab(chatBg, '#ffffff', isSeal ? 0.065 : 0.075);
    const bubbleOtherBorder = isSeal ? withAlpha(text1, 0.34) : withAlpha(text1, 0.12);
    const bubbleOtherText = ensureContrast(text1, bubbleOtherBg, 7.0);

    const bubbleMineBg = mixColorsOklab(chatBg, accent, isSeal ? 0.20 : 0.24);
    const bubbleMineBorder = isSeal ? withAlpha(accent, 0.65) : withAlpha(accent, 0.38);
    const bubbleMineText = ensureContrast(
      mixColorsOklab(text1, '#ffffff', 0.25),
      bubbleMineBg,
      6.0
    );

    const stickyBg = isSeal ? withAlpha(text1, 0.055) : withAlpha(swatch, 0.08);
    const activeBg = isSeal ? withAlpha(accent, 0.18) : withAlpha(accent, 0.2);
    const hoverBg = withAlpha(text1, 0.065);
    const quoteBg = 'rgba(0, 0, 0, 0.24)';
    const linkSeed = mixColorsOklab('#69A9FF', swatch, 0.18);
    const link = ensureContrast(linkSeed, bubbleOtherBg, 5.0);
    const linkHover = ensureContrast(mixColorsOklab(link, '#ffffff', 0.22), bubbleOtherBg, 6.2);
    const navInk = ensureContrast(mixColorsOklab(text2, navBg, 0.1), navBg, 4.5);
    const navInkActive = ensureContrast(text1, navBg, 7.0);
    const navSelectedRgb = formatRgb(elevatedSolid);
    const elevEffective = isPorcelain ? compositeOver(elevatedBg, baseGround) : elevatedSolid;
    const hoverOnElev = compositeOver(hoverBg, elevEffective);
    const pickerMuted = ensureContrast(ensureContrast(text2, elevEffective, 4.75), hoverOnElev, 4.75);
    const bubbleMeta = ensureContrast(ensureContrast(text2, bubbleOtherBg, 4.75), bubbleMineBg, 4.75);

    const { bridge, neutrals, primaryList, primaryRgbSrc } = buildBrandAndNeutralBridge({
      isDark: true,
      isSeal,
      baseGround,
      basePanel,
      baseSurface,
      sidebarSolid,
      deskBg,
      elevatedSolid,
      text1,
      swatch,
      accent,
    });

    const neutralLegacy = {};
    for (let i = 0; i < neutrals.length; i += 1) {
      const idx = String(i + 1).padStart(2, '0');
      neutralLegacy[`--color-neutrals${idx}`] = neutrals[i];
      neutralLegacy[`--color-neutrals${idx}-rgb`] = formatRgb(neutrals[i]);
    }

    return {
      '--fs-he-nav-bg': navBg,
      '--fs-he-nav-ink': navInk,
      '--fs-he-nav-ink-active': navInkActive,
      '--fs-he-nav-selected-rgb': navSelectedRgb,
      '--fs-he-topbar-bg': topbarBg,
      '--fs-he-sidebar-bg': sidebarBg,
      '--fs-he-desk-bg': deskBg,
      '--fs-he-chat-bg': chatBg,
      '--fs-he-chrome-bg': chromeBg,
      '--fs-he-canvas-bg': chatBg,
      '--fs-he-surface-bg': surfaceBg,
      '--fs-he-surface-solid': baseSurface,
      '--fs-he-chrome-solid': baseSurface,
      '--fs-he-hover-solid': compositeOver(hoverBg, baseSurface),
      '--fs-he-active-solid': compositeOver(activeBg, baseSurface),
      '--fs-he-elevated-bg': elevatedBg,
      '--fs-he-input-bg': inputBg,
      '--fs-he-hover-bg': hoverBg,
      '--fs-he-text-1': text1,
      '--fs-he-text-2': text2,
      '--fs-he-text-3': text3,
      '--fs-he-text-4': text4,
      '--fs-he-picker-muted': pickerMuted,
      '--fs-he-bubble-meta': bubbleMeta,
      '--fs-he-border-1': border1,
      '--fs-he-border-2': border2,
      '--fs-he-border-strong': borderStrong,
      '--fs-he-bubble-other-bg': bubbleOtherBg,
      '--fs-he-bubble-other-border': bubbleOtherBorder,
      '--fs-he-bubble-other-text': bubbleOtherText,
      '--fs-he-bubble-mine-bg': bubbleMineBg,
      '--fs-he-bubble-mine-border': bubbleMineBorder,
      '--fs-he-bubble-mine-text': bubbleMineText,
      '--fs-he-sticky-bg': stickyBg,
      '--fs-he-active-bg': activeBg,
      '--fs-he-quote-bg': quoteBg,
      '--fs-he-link': link,
      '--fs-he-link-hover': linkHover,
      '--fs-he-accent-rgb': accentRgb,
      '--fs-he-on-accent': onAccent,
      '--fs-he-selection-bg': withAlpha(accent, 0.56),
      '--fs-he-selection-fg': readableOn(compositeOver(withAlpha(accent, 0.56), baseGround), '#141413', '#ffffff'),
      '--fs-he-badge-bg': '#cf4f3c',
      '--fs-he-badge-fg': '#fff5f3',
      '--fs-he-badge-undeal-bg': '#2b1b1d',
      '--fs-he-badge-undeal-border': 'rgba(235, 110, 90, 0.52)',
      '--fs-he-badge-undeal-fg': '#ff9c86',
      '--fs-he-highlight-bg': 'rgba(255, 193, 7, 0.28)',
      '--fs-he-highlight-fg': '#ffe082',
      '--fs-he-footer-tint': 'rgba(0, 0, 0, 0.22)',
      '--fs-he-mask-bg': withAlpha(baseSurface, 0.78),
      '--fs-he-paper-grain-bg': paperGrain,
      '--fs-he-scrollbar-thumb': tokens['--he-scrollbar-thumb'],
      '--fs-he-scrollbar-thumb-hover': tokens['--he-scrollbar-thumb-hover'],
      '--fs-he-shadow-pop': tokens['--he-shadow-lg'],
      '--fs-he-shadow-card': tokens['--he-shadow-sm'],
      '--fs-he-radius-bubble': radiusBubble,
      '--fs-he-radius-card': radiusCard,
      '--fs-he-radius-ctrl': radiusCtrl,

      ...bridge,
      ...neutralLegacy,

      '--color-primary01': primaryList[1],
      '--color-primary01-rgb': formatRgb(primaryRgbSrc[1]),
      '--color-primary02': primaryList[2],
      '--color-primary03': primaryList[3],
      '--color-primary04': primaryList[4],
      '--color-primary05': primaryList[5],
      '--color-primary06': primaryList[6],
      '--color-primary06-rgb': accentRgb,
      '--color-primary07': primaryList[7],
      '--color-primary08': primaryList[8],
      '--color-primary09': primaryList[9],
      '--color-primary10': primaryList[10],
    };
  }

  // 浅色模式
  const deskBg = isSeal ? baseGround : mixColorsOklab(baseGround, rawPanel, 0.35);
  const chatBg = isSeal
    ? '#FFFFFF'
    : isPorcelain
      ? withAlpha(mixColorsOklab(rawSurface, '#FFFFFF', 0.3), 0.88)
      : mixColorsOklab(rawSurface, swatch, 0.015);
  const chromeSolid = isSeal ? '#FFFFFF' : mixColorsOklab(rawSurface, baseHeader, 0.45);
  const chromeBg = isSeal
    ? '#FFFFFF'
    : isPorcelain
      ? withAlpha(baseSurface, 0.82)
      : chromeSolid;
  const navBg = isSeal ? '#FFFFFF' : mixColorsOklab(baseHeader, baseGround, 0.35);
  const topbarBg = isPorcelain ? withAlpha(baseHeader, 0.82) : baseHeader;
  const sidebarBg = isPorcelain ? withAlpha(basePanel, 0.76) : basePanel;
  const surfaceBg = isPorcelain ? withAlpha(baseSurface, 0.82) : baseSurface;
  const elevatedSolid = isSeal
    ? '#FFFFFF'
    : mixColorsOklab(baseSurface, '#FFFFFF', 0.45);
  const elevatedBg = isPorcelain ? withAlpha('#FFFFFF', 0.9) : elevatedSolid;
  const inputBg = isSeal ? '#FFFFFF' : mixColorsOklab(baseSurface, '#FFFFFF', 0.6);

  const bubbleOtherBg = isSeal ? '#F4F4F2' : mixColorsOklab(rawSurface, baseHeader, 0.85);
  const bubbleOtherBorder = isSeal ? tokens['--he-border-strong'] : withAlpha(text1, 0.10);
  const bubbleOtherText = ensureContrast(text1, bubbleOtherBg, 7.0);

  const bubbleMineBg = isSeal
    ? mixColorsOklab('#FFFFFF', ink, 0.10)
    : mixColorsOklab('#FFFFFF', swatch, 0.14);
  const bubbleMineBorder = isSeal
    ? withAlpha(ink, 0.45)
    : withAlpha(swatch, 0.24);
  const bubbleMineText = ensureContrast(text1, bubbleMineBg, 6.0);

  const stickyBg = isSeal ? 'rgba(20, 20, 19, 0.045)' : mixColorsOklab(basePanel, swatch, 0.08);
  const activeBg = isSeal ? withAlpha(ink, 0.12) : withAlpha(swatch, 0.16);
  const hoverBg = withAlpha(text1, 0.05);
  const quoteBg = withAlpha(text1, 0.045);
  const linkSeed = mixColorsOklab('#1964D8', swatch, 0.22);
  const link = ensureContrast(linkSeed, bubbleOtherBg, 4.6);
  const linkHover = ensureContrast(mixColorsOklab(link, '#000000', 0.2), bubbleOtherBg, 5.5);
  const navInk = text2;
  const navInkActive = ensureContrast(ink, navBg, 4.6);
  const navSelectedRgb = formatRgb(mixColorsOklab(baseHeader, swatch, 0.18));
  const elevEffective = isPorcelain ? compositeOver(elevatedBg, baseGround) : elevatedSolid;
  const hoverOnElev = compositeOver(hoverBg, elevEffective);
  const pickerMuted = ensureContrast(ensureContrast(text2, elevEffective, 4.75), hoverOnElev, 4.75);
  const bubbleMeta = ensureContrast(ensureContrast(text2, bubbleOtherBg, 4.75), bubbleMineBg, 4.75);

  const { bridge } = buildBrandAndNeutralBridge({
    isDark: false,
    isSeal,
    baseGround,
    basePanel,
    baseSurface,
    sidebarSolid: basePanel,
    deskBg,
    elevatedSolid,
    text1,
    swatch,
    accent,
  });

  return {
    '--fs-he-nav-bg': navBg,
    '--fs-he-nav-ink': navInk,
    '--fs-he-nav-ink-active': navInkActive,
    '--fs-he-nav-selected-rgb': navSelectedRgb,
    '--fs-he-topbar-bg': topbarBg,
    '--fs-he-sidebar-bg': sidebarBg,
    '--fs-he-desk-bg': deskBg,
    '--fs-he-chat-bg': chatBg,
    '--fs-he-chrome-bg': chromeBg,
    '--fs-he-canvas-bg': chatBg,
    '--fs-he-surface-bg': surfaceBg,
    '--fs-he-surface-solid': baseSurface,
    '--fs-he-chrome-solid': chromeSolid,
    '--fs-he-hover-solid': compositeOver(hoverBg, baseSurface),
    '--fs-he-active-solid': compositeOver(activeBg, baseSurface),
    '--fs-he-elevated-bg': elevatedBg,
    '--fs-he-input-bg': inputBg,
    '--fs-he-hover-bg': hoverBg,
    '--fs-he-text-1': text1,
    '--fs-he-text-2': text2,
    '--fs-he-text-3': text3,
    '--fs-he-text-4': text4,
    '--fs-he-picker-muted': pickerMuted,
    '--fs-he-bubble-meta': bubbleMeta,
    '--fs-he-border-1': border1,
    '--fs-he-border-2': border2,
    '--fs-he-border-strong': borderStrong,
    '--fs-he-bubble-other-bg': bubbleOtherBg,
    '--fs-he-bubble-other-border': bubbleOtherBorder,
    '--fs-he-bubble-other-text': bubbleOtherText,
    '--fs-he-bubble-mine-bg': bubbleMineBg,
    '--fs-he-bubble-mine-border': bubbleMineBorder,
    '--fs-he-bubble-mine-text': bubbleMineText,
    '--fs-he-sticky-bg': stickyBg,
    '--fs-he-active-bg': activeBg,
    '--fs-he-quote-bg': quoteBg,
    '--fs-he-link': link,
    '--fs-he-link-hover': linkHover,
    '--fs-he-accent-rgb': formatRgb(ink),
    '--fs-he-on-accent': onAccent,
    '--fs-he-selection-bg': withAlpha(swatch, 0.34),
    '--fs-he-selection-fg': text1,
    '--fs-he-badge-bg': '#c84232',
    '--fs-he-badge-fg': '#ffffff',
    '--fs-he-badge-undeal-bg': '#fff1ee',
    '--fs-he-badge-undeal-border': 'rgba(200, 66, 50, 0.42)',
    '--fs-he-badge-undeal-fg': '#b03425',
    '--fs-he-highlight-bg': 'rgba(245, 158, 11, 0.24)',
    '--fs-he-highlight-fg': '#78350f',
    '--fs-he-footer-tint': withAlpha(text1, 0.035),
    '--fs-he-mask-bg': withAlpha(baseSurface, 0.78),
    '--fs-he-paper-grain-bg': paperGrain,
    '--fs-he-scrollbar-thumb': tokens['--he-scrollbar-thumb'],
    '--fs-he-scrollbar-thumb-hover': tokens['--he-scrollbar-thumb-hover'],
    '--fs-he-shadow-pop': tokens['--he-shadow-lg'],
    '--fs-he-shadow-card': tokens['--he-shadow-sm'],
    '--fs-he-radius-bubble': radiusBubble,
    '--fs-he-radius-card': radiusCard,
    '--fs-he-radius-ctrl': radiusCtrl,
    ...bridge,
  };
}

// ----------------------------------------------------------------------------
// 4. GM 存储适配与跨标签页实时同步
// ----------------------------------------------------------------------------
let isApplyingRemote = false;

const gmStorageAdapter = {
  get(key, defaultValue = null) {
    try {
      if (typeof GM_getValue === 'function') {
        const val = GM_getValue(key, defaultValue);
        return val === undefined ? defaultValue : val;
      }
    } catch {
      // ignore
    }
    return defaultValue;
  },
  set(key, value) {
    if (isApplyingRemote) return;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
      }
    } catch {
      // ignore
    }
  },
  remove(key) {
    if (isApplyingRemote) return;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, undefined);
      }
    } catch {
      // ignore
    }
  },
};

function readInitialPrefs() {
  const fromGm = gmStorageAdapter.get(GM_KEYS.prefs, null);
  const resolved = normalizePrefs(fromGm || readJsonStorage(PREFS_CACHE_KEY) || DEFAULT_PREFS);
  writeJsonStorage(PREFS_CACHE_KEY, resolved);
  return resolved;
}

// 虚拟 DOM target：使 manager 专注于状态与 Token 计算，真实 DOM 写入统一受 enabled 总开关管控
function createVirtualTarget() {
  const attrs = new Map();
  const vars = new Map();
  return {
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    removeAttribute(k) {
      attrs.delete(k);
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    style: {
      colorScheme: '',
      setProperty(k, v) {
        vars.set(k, String(v));
      },
      removeProperty(k) {
        vars.delete(k);
      },
    },
  };
}

const virtualTarget = createVirtualTarget();

const manager = createThemeManager({
  defaultMode: 'auto',
  defaultTexture: 'paper',
  defaultPalette: 'auto',
  defaultMotion: 'off',
  autoIncludeFestivals: true,
  syncTabs: false,
  autoRefreshOnDayChange: true,
  storage: gmStorageAdapter,
  storageKeys: {
    mode: GM_KEYS.mode,
    texture: GM_KEYS.texture,
    palette: GM_KEYS.palette,
    motion: GM_KEYS.motion,
  },
  bootSnapshotKey: null,
  target: virtualTarget,
  varPrefix: 'he-',
  injectCssVars: false,
  syncDarkClass: false,
  deriveTokens: deriveQixinTokens,
});

// ----------------------------------------------------------------------------
// 5. 真实 DOM 应用、首屏快照持久化与天象画布生命周期
// ----------------------------------------------------------------------------
let atmosphereBinding = null;
let atmosphereCanvas = null;

function teardownAtmosphere() {
  if (atmosphereBinding) {
    try {
      atmosphereBinding.destroy();
    } catch {
      // ignore
    }
    atmosphereBinding = null;
  }
  if (atmosphereCanvas && atmosphereCanvas.parentNode) {
    atmosphereCanvas.parentNode.removeChild(atmosphereCanvas);
  }
  atmosphereCanvas = null;
}

function syncAtmosphere(state, prefs) {
  if (!isTopWindow || !prefs.enabled || state.motion === 'off') {
    teardownAtmosphere();
    return;
  }
  if (!document.body || typeof document.createElement !== 'function') {
    return;
  }
  if (!atmosphereCanvas) {
    const existing = typeof document.getElementById === 'function'
      ? document.getElementById(ATMOSPHERE_CANVAS_ID)
      : null;
    atmosphereCanvas = existing || document.createElement('canvas');
    atmosphereCanvas.id = ATMOSPHERE_CANVAS_ID;
    atmosphereCanvas.setAttribute('aria-hidden', 'true');
    if (!atmosphereCanvas.parentNode) {
      document.body.appendChild(atmosphereCanvas);
    }
  }
  if (!atmosphereBinding) {
    atmosphereBinding = bindAtmosphere(manager, atmosphereCanvas, {
      enabled: true,
      respectReducedMotion: true,
    });
  }
}

function writeBootSnapshot(state, prefs) {
  if (!prefs.enabled) {
    writeJsonStorage(BOOT_SNAPSHOT_KEY, { enabled: false });
    return;
  }
  if (state.previewPaletteId || state.isTransient) return;
  writeJsonStorage(BOOT_SNAPSHOT_KEY, {
    enabled: true,
    m: state.resolvedMode,
    c: state.mode,
    t: state.texture,
    p: state.activePalette.cssId,
    o: state.motion,
    d: Boolean(state.isDark && state.activePalette.deepDark),
    v: state.tokens,
  });
}

function applyDomState(state, prefs) {
  lastRenderedState = state;
  const root = document.documentElement;
  if (!root) return;

  if (!prefs.enabled) {
    clearDomOverrides();
    teardownAtmosphere();
    writeBootSnapshot(state, prefs);
    syncPickerUi(state, prefs);
    return;
  }

  root.setAttribute('data-he-mode', state.resolvedMode);
  root.setAttribute('data-he-color-mode', state.mode);
  root.setAttribute('data-he-texture', state.texture);
  root.setAttribute('data-he-tone', state.tone);
  root.setAttribute('data-he-motion', state.motion);
  root.setAttribute('data-he-palette', state.activePalette.cssId);
  root.setAttribute('data-he-palette-setting', state.paletteId);
  root.setAttribute('data-he-theme', state.activePalette.cssId);
  root.setAttribute('data-he-theme-setting', state.paletteId);

  if (state.isDark && state.activePalette.deepDark) {
    root.setAttribute('data-he-deep-dark', 'true');
  } else {
    root.removeAttribute('data-he-deep-dark');
  }

  if (state.previewPaletteId) {
    root.setAttribute('data-he-preview', state.previewPaletteId);
  } else {
    root.removeAttribute('data-he-preview');
  }

  const fontCfg = resolveFontConfig(prefs);
  const nextTokens = { ...state.tokens };
  if (fontCfg.bodyActive && fontCfg.bodyStack) {
    nextTokens['--fs-he-font-body'] = fontCfg.bodyStack;
    nextTokens['--he-font-body'] = fontCfg.bodyStack;
  }
  if (fontCfg.monoActive && fontCfg.monoStack) {
    nextTokens['--fs-he-font-mono'] = fontCfg.monoStack;
    nextTokens['--he-font-mono'] = fontCfg.monoStack;
  }

  if (root.style) {
    root.style.colorScheme = state.resolvedMode;
    const nextKeys = new Set(Object.keys(nextTokens));
    for (const oldKey of appliedVarKeys) {
      if (!nextKeys.has(oldKey)) {
        root.style.removeProperty(oldKey);
      }
    }
    for (const [k, v] of Object.entries(nextTokens)) {
      root.style.setProperty(k, v);
    }
    appliedVarKeys.clear();
    for (const k of nextKeys) appliedVarKeys.add(k);
  }

  // 在主题 token 写入后同步字体属性与 @font-face，避免 --he-font-body / --he-font-mono 被默认值覆盖
  applyAttrsForPrefs(root, prefs);

  writeBootSnapshot(state, prefs);
  syncAtmosphere(state, prefs);
  syncPickerUi(state, prefs);
}

function updatePrefs(patch, { persist = true } = {}) {
  const next = normalizePrefs({ ...currentPrefs, ...patch });
  const prevShowTrigger = currentPrefs.showTopbarTrigger;
  currentPrefs = next;
  writeJsonStorage(PREFS_CACHE_KEY, next);
  if (persist && !isApplyingRemote) {
    gmStorageAdapter.set(GM_KEYS.prefs, next);
  }
  const state = manager.getState();
  applyDomState(state, next);
  if (isTopWindow && prevShowTrigger !== next.showTopbarTrigger) {
    if (next.showTopbarTrigger) {
      ensureTopbarMounted();
    } else {
      unmountTopbar();
    }
  }
  return next;
}

// ----------------------------------------------------------------------------
// 6. 顶栏 Shadow DOM 主题选择器（仅顶层窗口）
// ----------------------------------------------------------------------------
const ICON_SEAL =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4" class="swatch-core" fill="currentColor" stroke="none"/></svg>';

const PICKER_CSS = `
:host {
  display: inline-flex;
  align-items: center;
  margin-right: 8px;
  font-family: var(--he-font-body, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif);
  flex-shrink: 0;
}
* { box-sizing: border-box; }
.trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: var(--he-radius-sm, 8px);
  border: 1px solid transparent;
  background: transparent;
  color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}
.trigger:hover,
.trigger.active {
  background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
  border-color: var(--he-border-strong, rgba(0, 0, 0, 0.16));
  color: var(--fs-he-text-1, var(--he-text, #1f2329));
}
.trigger .swatch-core {
  color: var(--he-primary, #72B2BE);
}
.trigger.disabled .swatch-core {
  color: #9ca3af;
}
.popover {
  position: fixed;
  top: 52px;
  right: 16px;
  width: min(304px, calc(100vw - 24px));
  max-height: calc(100vh - 68px);
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--he-radius-md, 12px);
  background: var(--fs-he-elevated-bg, var(--he-panel-bg, #ffffff));
  backdrop-filter: var(--he-backdrop, none);
  -webkit-backdrop-filter: var(--he-backdrop, none);
  border: var(--he-border-width, 1px) solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.12)));
  box-shadow: var(--he-surface-highlight, 0 0 0 0 transparent), var(--he-shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.2));
  color: var(--fs-he-text-1, var(--he-text, #1f2329));
  display: flex;
  flex-direction: column;
  gap: 9px;
  z-index: 99999;
  font-size: 12px;
  line-height: 1.4;
}
.popover[hidden] { display: none; }
.popover::-webkit-scrollbar { width: 5px; }
.popover::-webkit-scrollbar-thumb {
  background: var(--he-scrollbar-thumb, rgba(0, 0, 0, 0.18));
  border-radius: 999px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.head-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--fs-he-text-1, #1f2329);
}
.head-meta {
  font-size: 11px;
  color: var(--he-ink, var(--he-primary, #2e6f7d));
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sep {
  height: 1px;
  background: var(--fs-he-border-1, var(--he-border, rgba(0, 0, 0, 0.08)));
}
.section-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
  margin-bottom: 4px;
}
.seg {
  display: flex;
  gap: 3px;
  padding: 2px;
  border-radius: var(--he-radius-sm, 8px);
  background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.05));
}
.seg-btn {
  flex: 1;
  border: 1px solid transparent;
  background: transparent;
  color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
  border-radius: calc(var(--he-radius-sm, 8px) - 2px);
  padding: 4px 6px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}
.seg-btn:hover {
  background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
}
.seg-btn.active {
  background: var(--fs-he-surface-bg, #ffffff);
  color: var(--he-ink, var(--he-primary, #2e6f7d));
  border-color: var(--fs-he-border-1, rgba(0, 0, 0, 0.1));
  font-weight: 600;
  box-shadow: var(--he-shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.08));
}
.auto-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: var(--he-radius-sm, 8px);
  border: 1px solid var(--fs-he-border-1, rgba(0, 0, 0, 0.09));
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}
.auto-btn:hover { background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.05)); }
.auto-btn.active {
  border-color: var(--he-ink, var(--he-primary, #2e6f7d));
  background: var(--he-primary-soft, rgba(114, 178, 190, 0.14));
  font-weight: 600;
}
.swatch-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}
.swatch-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.swatch-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
}
.pal-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 6px;
  border-radius: var(--he-radius-sm, 7px);
  border: 1px solid transparent;
  background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.035));
  color: inherit;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  overflow: hidden;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}
.pal-btn:hover {
  border-color: var(--fs-he-border-strong, rgba(0, 0, 0, 0.22));
}
.pal-btn.active {
  border-color: var(--he-ink, var(--he-primary, #2e6f7d));
  background: var(--he-primary-soft, rgba(114, 178, 190, 0.15));
  font-weight: 600;
}
.pal-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  flex-shrink: 0;
  border: none;
  box-shadow: inset 0 0 0 1px var(--he-border-strong, rgba(0, 0, 0, 0.18));
}
.solar-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 4px 2px;
  border: none;
  background: transparent;
  color: var(--fs-he-picker-muted, #4f5562);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.solar-toggle:hover { color: var(--fs-he-text-1, #1f2329); }
.solar-meta {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.solar-caret {
  font-size: 14px;
  line-height: 1;
  display: inline-block;
  transform: translateY(-0.5px);
}
.solar-drawer { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
.solar-drawer[hidden] { display: none; }
.season-tag {
  font-size: 10px;
  color: var(--fs-he-picker-muted, #4f5562);
  margin-bottom: 2px;
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 4px 2px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}
.switch-row:hover { opacity: 0.9; }
.switch-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.tag-dark {
  font-size: 10px;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
  color: var(--fs-he-picker-muted, #4f5562);
}
.pill {
  position: relative;
  width: 30px;
  height: 17px;
  border-radius: 999px;
  background: var(--he-border-strong, rgba(0, 0, 0, 0.22));
  transition: background-color 0.16s ease;
  flex-shrink: 0;
}
.pill::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  transition: transform 0.16s ease;
}
.switch-row[aria-checked="true"] .pill {
  background: var(--he-primary, #2e6f7d);
}
.switch-row[aria-checked="true"] .pill::after {
  transform: translateX(13px);
}
.inline-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.inline-row .seg { width: 136px; flex-shrink: 0; }
.inline-row .seg-btn { padding: 3px 4px; font-size: 11px; }
.font-select {
  width: 146px;
  flex-shrink: 0;
  padding: 4px 8px;
  border-radius: var(--he-radius-sm, 8px);
  border: 1px solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.16)));
  background: var(--fs-he-input-bg, var(--fs-he-surface-bg, #ffffff));
  color: var(--fs-he-text-1, var(--he-text, #1f2329));
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.14s ease;
}
.font-select:hover,
.font-select:focus {
  border-color: var(--he-ink, var(--he-primary, #2e6f7d));
}
.font-select option {
  background: var(--fs-he-elevated-bg, var(--fs-he-surface-bg, #ffffff));
  color: var(--fs-he-text-1, var(--he-text, #1f2329));
}
.font-custom-wrap {
  margin-top: -4px;
}
.font-custom-wrap[hidden] {
  display: none;
}
.font-custom-input {
  width: 100%;
  padding: 5px 8px;
  border-radius: var(--he-radius-sm, 8px);
  border: 1px solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.16)));
  background: var(--fs-he-input-bg, var(--fs-he-surface-bg, #ffffff));
  color: var(--fs-he-text-1, var(--he-text, #1f2329));
  font: inherit;
  font-size: 11px;
  outline: none;
  transition: border-color 0.14s ease;
}
.font-custom-input::placeholder {
  color: var(--fs-he-picker-muted, var(--he-text-secondary, #6b7280));
}
.font-custom-input:focus {
  border-color: var(--he-ink, var(--he-primary, #2e6f7d));
}
.hint {
  font-size: 10px;
  color: var(--fs-he-picker-muted, #4f5562);
  text-align: center;
}
`;

let pickerHost = null;
let pickerShadow = null;
let pickerOpen = false;
let solarExpanded = false;
let mountObserver = null;
let globalListenersBound = false;

function findTopbarInsertAnchor(doc) {
  const selectors = [
    '.fx-g-topnav-container .top-header-wrap > .avatar-box',
    '.top-header-wrap > .avatar-box',
    '.fx-top-header-wrap > .avatar-box',
    '.fx-g-topnav-container .avatar-box',
    '.top-header-wrap .avatar-box',
  ];
  for (const sel of selectors) {
    const node = doc.querySelector(sel);
    if (node && node.parentElement && !node.closest('.popover, [aria-hidden="true"]')) {
      return { parent: node.parentElement, before: node };
    }
  }
  return null;
}

function positionPopover() {
  if (!pickerShadow) return;
  const trigger = pickerShadow.querySelector('.trigger');
  const popover = pickerShadow.querySelector('.popover');
  if (!trigger || !popover) return;
  const rect = trigger.getBoundingClientRect();
  const top = Math.max(8, Math.round(rect.bottom + 8));
  const right = Math.max(12, Math.round(window.innerWidth - rect.right));
  popover.style.top = `${top}px`;
  popover.style.right = `${right}px`;
  popover.style.maxHeight = `${Math.max(220, window.innerHeight - top - 16)}px`;
}

function setPickerOpen(nextOpen) {
  if (!pickerShadow) return;
  pickerOpen = Boolean(nextOpen);
  const trigger = pickerShadow.querySelector('.trigger');
  const popover = pickerShadow.querySelector('.popover');
  if (popover) popover.hidden = !pickerOpen;
  if (trigger) {
    trigger.classList.toggle('active', pickerOpen);
    trigger.setAttribute('aria-expanded', String(pickerOpen));
  }
  if (pickerOpen) {
    positionPopover();
    syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
  } else {
    manager.clearPreview();
  }
}

function makePaletteButton(item, labelText) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pal-btn';
  btn.setAttribute('data-palette-id', item.id);
  btn.title = item.note ? `${item.name} · ${item.note}` : item.name;
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = item.displaySwatch || item.swatch || item.light?.fill || '#888';
  const label = document.createElement('span');
  label.className = 'pal-name';
  label.textContent = labelText || item.name;
  btn.append(dot, label);
  return btn;
}

function buildPickerDom(shadow) {
  shadow.innerHTML = `
    <style>${PICKER_CSS}</style>
    <button type="button" class="trigger" aria-haspopup="dialog" aria-expanded="false" title="纷享合社主题（点击打开 · Shift+点击切换明暗）" aria-label="纷享合社主题">
      ${ICON_SEAL}
    </button>
    <div class="popover" role="dialog" aria-label="纷享合社主题设置" hidden>
      <div class="head">
        <span class="head-title">合社主题</span>
        <span class="head-meta" data-role="meta"></span>
      </div>
      <button type="button" class="switch-row" role="switch" data-pref="enabled" aria-checked="true">
        <span>启用合社主题</span><span class="pill" aria-hidden="true"></span>
      </button>
      <div class="sep"></div>
      <div>
        <div class="section-label"><span>明暗</span></div>
        <div class="seg" data-group="mode">
          <button type="button" class="seg-btn" data-mode="light">浅色</button>
          <button type="button" class="seg-btn" data-mode="dark">深色</button>
          <button type="button" class="seg-btn" data-mode="auto">跟随系统</button>
        </div>
      </div>
      <div>
        <div class="section-label"><span>三境质感</span></div>
        <div class="seg" data-group="texture">
          <button type="button" class="seg-btn" data-texture="paper">宣笺</button>
          <button type="button" class="seg-btn" data-texture="porcelain">瓷釉</button>
          <button type="button" class="seg-btn" data-texture="seal">墨印</button>
        </div>
      </div>
      <div>
        <div class="section-label"><span>天象动效</span></div>
        <div class="seg" data-group="motion">
          <button type="button" class="seg-btn" data-motion="off">关闭</button>
          <button type="button" class="seg-btn" data-motion="subtle">轻盈</button>
          <button type="button" class="seg-btn" data-motion="ambient">悠然</button>
        </div>
      </div>
      <div class="sep"></div>
      <div>
        <div class="section-label"><span>四时与传统色</span></div>
        <button type="button" class="auto-btn" data-palette-id="auto">
          <span class="dot" data-role="auto-dot"></span>
          <span data-role="auto-label">四时流转</span>
        </button>
        <div class="swatch-grid-4" data-role="static-grid" style="margin-top:6px;"></div>
      </div>
      <div>
        <button type="button" class="solar-toggle" data-role="solar-toggle" aria-expanded="false">
          <span>二十四节气</span>
          <span class="solar-meta"><span data-role="solar-locked"></span><span class="solar-caret" data-role="solar-caret" aria-hidden="true">▾</span></span>
        </button>
        <div class="solar-drawer" data-role="solar-drawer" hidden></div>
      </div>
      <div>
        <div class="section-label"><span>岁时节令</span></div>
        <div class="swatch-grid-2" data-role="festival-grid"></div>
      </div>
      <div>
        <div class="section-label"><span>隐藏秘色</span></div>
        <div class="swatch-grid-2" data-role="easter-grid"></div>
      </div>
      <div class="sep"></div>
      <div class="inline-row">
        <span>气泡风格</span>
        <div class="seg" data-group="bubbleStyle">
          <button type="button" class="seg-btn" data-bubble="heshe">合社</button>
          <button type="button" class="seg-btn" data-bubble="native">原生</button>
        </div>
      </div>
      <div class="inline-row">
        <span>正文字体</span>
        <select class="font-select" data-font-select="bodyFont" aria-label="正文字体">
          <option value="lxgw-wenkai">霞鹜文楷</option>
          <option value="noto-sans">思源黑体</option>
          <option value="noto-serif">思源宋体</option>
          <option value="native">系统原生</option>
          <option value="custom">自定义…</option>
        </select>
      </div>
      <div class="font-custom-wrap" data-custom-wrap="bodyFont" hidden>
        <input type="text" class="font-custom-input" data-custom-input="bodyFont" placeholder="输入本机正文字体名，回车生效" maxlength="80" aria-label="自定义正文字体名">
      </div>
      <div class="inline-row">
        <span>代码字体</span>
        <select class="font-select" data-font-select="monoFont" aria-label="代码字体">
          <option value="maple-mono">Maple Mono NF CN</option>
          <option value="jetbrains-mono">JetBrains Mono</option>
          <option value="cascadia">Cascadia Code</option>
          <option value="native">系统等宽</option>
          <option value="custom">自定义…</option>
        </select>
      </div>
      <div class="font-custom-wrap" data-custom-wrap="monoFont" hidden>
        <input type="text" class="font-custom-input" data-custom-input="monoFont" placeholder="输入本机等宽字体名，回车生效" maxlength="80" aria-label="自定义代码字体名">
      </div>
      <button type="button" class="switch-row" role="switch" data-pref="stickerFog" aria-checked="true">
        <span class="switch-label">大表情浅雾垫层 <span class="tag-dark">仅暗色</span></span>
        <span class="pill" aria-hidden="true"></span>
      </button>
      <button type="button" class="switch-row" role="switch" data-pref="mediaDim" aria-checked="false">
        <span class="switch-label">截图降亮护眼 <span class="tag-dark">仅暗色</span></span>
        <span class="pill" aria-hidden="true"></span>
      </button>
      <button type="button" class="switch-row" role="switch" data-pref="hideQixinTitle" aria-checked="true">
        <span>隐藏「企信」标题栏</span>
        <span class="pill" aria-hidden="true"></span>
      </button>
      <button type="button" class="switch-row" role="switch" data-pref="showTopbarTrigger" aria-checked="true">
        <span>显示顶栏按钮</span>
        <span class="pill" aria-hidden="true"></span>
      </button>
      <div class="hint">Shift + 点击顶栏图标可快捷切换明暗</div>
    </div>
  `;

  // 渲染静态传统八色
  const staticGrid = shadow.querySelector('[data-role="static-grid"]');
  for (const item of STATIC_PALETTES) {
    staticGrid.appendChild(makePaletteButton(item, item.name));
  }

  // 渲染二十四节气四季分组抽屉
  const solarDrawer = shadow.querySelector('[data-role="solar-drawer"]');
  for (const group of SOLAR_PALETTES_BY_SEASON) {
    const block = document.createElement('div');
    const tag = document.createElement('div');
    tag.className = 'season-tag';
    tag.textContent = `${group.season}季`;
    const grid = document.createElement('div');
    grid.className = 'swatch-grid-3';
    for (const item of group.items) {
      grid.appendChild(makePaletteButton(item, item.term));
    }
    block.append(tag, grid);
    solarDrawer.appendChild(block);
  }

  // 渲染四大岁时节令
  const festGrid = shadow.querySelector('[data-role="festival-grid"]');
  for (const item of FESTIVAL_PALETTES) {
    festGrid.appendChild(makePaletteButton(item, item.name.split('·')[0]));
  }

  // 渲染两款隐藏秘色
  const easterGrid = shadow.querySelector('[data-role="easter-grid"]');
  for (const item of EASTER_PALETTES) {
    easterGrid.appendChild(makePaletteButton(item, item.name.split('·')[0]));
  }

  // 事件绑定
  const trigger = shadow.querySelector('.trigger');
  const popover = shadow.querySelector('.popover');

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) {
      const isDarkNow = currentPrefs.enabled && manager.getState().isDark;
      if (!currentPrefs.enabled) {
        updatePrefs({ enabled: true });
      }
      manager.setMode(isDarkNow ? 'light' : 'dark');
      return;
    }
    setPickerOpen(!pickerOpen);
  });

  popover.addEventListener('click', (e) => {
    e.stopPropagation();
    const target = e.target;

    const modeBtn = target.closest('[data-mode]');
    if (modeBtn) {
      manager.setMode(modeBtn.getAttribute('data-mode'));
      return;
    }
    const texBtn = target.closest('[data-texture]');
    if (texBtn) {
      manager.setTexture(texBtn.getAttribute('data-texture'));
      return;
    }
    const motionBtn = target.closest('[data-motion]');
    if (motionBtn) {
      manager.setMotion(motionBtn.getAttribute('data-motion'));
      return;
    }
    const bubbleBtn = target.closest('[data-bubble]');
    if (bubbleBtn) {
      updatePrefs({ bubbleStyle: bubbleBtn.getAttribute('data-bubble') });
      return;
    }
    const prefRow = target.closest('[data-pref]');
    if (prefRow) {
      const key = prefRow.getAttribute('data-pref');
      updatePrefs({ [key]: !currentPrefs[key] });
      return;
    }
    const palBtn = target.closest('[data-palette-id]');
    if (palBtn) {
      manager.setPalette(palBtn.getAttribute('data-palette-id'));
      return;
    }
    const solarToggle = target.closest('[data-role="solar-toggle"]');
    if (solarToggle) {
      solarExpanded = !solarExpanded;
      solarDrawer.hidden = !solarExpanded;
      solarToggle.setAttribute('aria-expanded', String(solarExpanded));
      syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
    }
  });

  popover.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-font-select]');
    if (sel) {
      const key = sel.getAttribute('data-font-select');
      updatePrefs({ [key]: sel.value });
      return;
    }
    const input = e.target.closest('[data-custom-input]');
    if (input) {
      const key = input.getAttribute('data-custom-input');
      const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
      updatePrefs({ [prefKey]: input.value.trim() });
    }
  });

  popover.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const input = e.target.closest('[data-custom-input]');
    if (!input) return;
    e.preventDefault();
    const key = input.getAttribute('data-custom-input');
    const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
    updatePrefs({ [prefKey]: input.value.trim() });
  });

  popover.addEventListener('mouseover', (e) => {
    if (!currentPrefs.enabled) return;
    const palBtn = e.target.closest('[data-palette-id]');
    if (palBtn) {
      manager.setPreview(palBtn.getAttribute('data-palette-id'));
    }
  });

  popover.addEventListener('mouseleave', () => {
    manager.clearPreview();
  });
}

function syncPickerUi(state, prefs) {
  if (!pickerShadow || !state) return;
  const trigger = pickerShadow.querySelector('.trigger');
  if (trigger) {
    trigger.classList.toggle('disabled', !prefs.enabled);
  }
  const meta = pickerShadow.querySelector('[data-role="meta"]');
  if (meta) {
    meta.textContent = prefs.enabled
      ? `${state.activePalette.name}${state.activePalette.phenology ? ' · ' + state.activePalette.phenology : ''}`
      : '已停用';
  }
  const autoBtn = pickerShadow.querySelector('.auto-btn');
  const autoDot = pickerShadow.querySelector('[data-role="auto-dot"]');
  const autoLabel = pickerShadow.querySelector('[data-role="auto-label"]');
  const autoPal = state.autoPalette;
  const termPhrase = autoPal && autoPal.phenology ? autoPal.phenology : '';
  if (autoDot) autoDot.style.background = 'linear-gradient(135deg, #7AAED6 0%, #E9C358 100%)';
  if (autoLabel) autoLabel.textContent = termPhrase ? `四时流转 · ${termPhrase}` : '四时流转';
  if (autoBtn) {
    autoBtn.title = autoPal
      ? `${autoPal.name}${termPhrase ? ' · ' + termPhrase : ''}`
      : '四时流转';
  }

  const solarLocked = pickerShadow.querySelector('[data-role="solar-locked"]');
  const solarCaret = pickerShadow.querySelector('[data-role="solar-caret"]');
  if (solarLocked) {
    solarLocked.textContent = state.paletteId.startsWith('solar-')
      ? state.savedPalette.solarTerm || ''
      : '';
  }
  if (solarCaret) {
    solarCaret.textContent = solarExpanded ? '▴' : '▾';
  }

  for (const btn of pickerShadow.querySelectorAll('[data-mode]')) {
    btn.classList.toggle('active', btn.getAttribute('data-mode') === state.mode);
  }
  for (const btn of pickerShadow.querySelectorAll('[data-texture]')) {
    btn.classList.toggle('active', btn.getAttribute('data-texture') === state.texture);
  }
  for (const btn of pickerShadow.querySelectorAll('[data-motion]')) {
    btn.classList.toggle('active', btn.getAttribute('data-motion') === state.motion);
  }
  for (const btn of pickerShadow.querySelectorAll('[data-bubble]')) {
    btn.classList.toggle('active', btn.getAttribute('data-bubble') === prefs.bubbleStyle);
  }
  for (const sel of pickerShadow.querySelectorAll('[data-font-select]')) {
    const key = sel.getAttribute('data-font-select');
    sel.value = prefs[key];
    const wrap = pickerShadow.querySelector(`[data-custom-wrap="${key}"]`);
    if (wrap) wrap.hidden = prefs[key] !== 'custom';
    const input = pickerShadow.querySelector(`[data-custom-input="${key}"]`);
    if (input && pickerShadow.activeElement !== input) {
      const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
      input.value = prefs[prefKey] || '';
    }
  }
  for (const btn of pickerShadow.querySelectorAll('[data-palette-id]')) {
    btn.classList.toggle('active', btn.getAttribute('data-palette-id') === state.paletteId);
  }
  for (const row of pickerShadow.querySelectorAll('[data-pref]')) {
    const key = row.getAttribute('data-pref');
    row.setAttribute('aria-checked', String(Boolean(prefs[key])));
  }
}

function disconnectMountObserver() {
  if (mountObserver) {
    mountObserver.disconnect();
    mountObserver = null;
  }
}

function bindGlobalPickerListeners() {
  if (globalListenersBound) return;
  globalListenersBound = true;
  document.addEventListener('click', (e) => {
    if (!pickerOpen || !pickerHost) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (!path.includes(pickerHost)) {
      setPickerOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (pickerOpen && e.key === 'Escape') {
      setPickerOpen(false);
    }
  });
  window.addEventListener('resize', () => {
    if (pickerOpen) positionPopover();
  });
}

function mountTopbarTrigger() {
  if (!isTopWindow || !currentPrefs.showTopbarTrigger) return false;
  if (pickerHost && pickerHost.isConnected) return true;

  const existing = document.getElementById(TOPBAR_HOST_ID);
  if (existing) {
    pickerHost = existing;
    pickerShadow = existing.shadowRoot || null;
    return true;
  }

  const anchor = findTopbarInsertAnchor(document);
  if (!anchor) return false;

  const host = document.createElement('div');
  host.id = TOPBAR_HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  buildPickerDom(shadow);
  anchor.parent.insertBefore(host, anchor.before);

  pickerHost = host;
  pickerShadow = shadow;
  bindGlobalPickerListeners();
  syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
  disconnectMountObserver();
  return true;
}

function unmountTopbar() {
  setPickerOpen(false);
  disconnectMountObserver();
  if (pickerHost && pickerHost.parentNode) {
    pickerHost.parentNode.removeChild(pickerHost);
  }
  pickerHost = null;
  pickerShadow = null;
}

function ensureTopbarMounted() {
  if (!isTopWindow || !currentPrefs.showTopbarTrigger) return;
  if (mountTopbarTrigger()) return;
  if (mountObserver || typeof MutationObserver !== 'function') return;
  const root = document.body || document.documentElement;
  if (!root) return;
  mountObserver = new MutationObserver(() => {
    if (mountTopbarTrigger()) {
      disconnectMountObserver();
    }
  });
  mountObserver.observe(root, { childList: true, subtree: true });
}

// ----------------------------------------------------------------------------
// 7. 油猴菜单命令（仅顶层窗口）
// ----------------------------------------------------------------------------
function registerMenuCommands() {
  if (!isTopWindow || typeof GM_registerMenuCommand !== 'function') return;

  GM_registerMenuCommand('切换合社主题开关', () => {
    updatePrefs({ enabled: !currentPrefs.enabled });
  });

  GM_registerMenuCommand('切换明暗（浅色 / 深色）', () => {
    const isDarkNow = currentPrefs.enabled && manager.getState().isDark;
    if (!currentPrefs.enabled) updatePrefs({ enabled: true });
    manager.setMode(isDarkNow ? 'light' : 'dark');
  });

  GM_registerMenuCommand('切换质感（宣笺 / 瓷釉 / 墨印）', () => {
    const cur = manager.getState().texture;
    const next = VALID_TEXTURES[(VALID_TEXTURES.indexOf(cur) + 1) % VALID_TEXTURES.length];
    manager.setTexture(next);
  });

  GM_registerMenuCommand('切换天象（关闭 / 轻盈 / 悠然）', () => {
    const cur = manager.getState().motion;
    const next = VALID_MOTIONS[(VALID_MOTIONS.indexOf(cur) + 1) % VALID_MOTIONS.length];
    manager.setMotion(next);
  });

  GM_registerMenuCommand('显示 / 隐藏顶栏主题按钮', () => {
    updatePrefs({ showTopbarTrigger: !currentPrefs.showTopbarTrigger });
  });

  GM_registerMenuCommand('打开合社主题面板', () => {
    if (!currentPrefs.showTopbarTrigger) {
      updatePrefs({ showTopbarTrigger: true });
    }
    ensureTopbarMounted();
    setPickerOpen(true);
  });

  GM_registerMenuCommand('恢复默认设置', () => {
    manager.setMode('auto');
    manager.setTexture('paper');
    manager.setPalette('auto');
    manager.setMotion('off');
    updatePrefs({ ...DEFAULT_PREFS });
  });
}

// ----------------------------------------------------------------------------
// 8. 跨标签页实时同步监听
// ----------------------------------------------------------------------------
function bindCrossTabSync() {
  if (typeof GM_addValueChangeListener !== 'function') return;

  const onValueChange = (getCurrent, applyFn) => (_name, _oldValue, newValue) => {
    if (isApplyingRemote) return;
    if (newValue === getCurrent()) return;
    isApplyingRemote = true;
    try {
      applyFn(newValue);
    } finally {
      isApplyingRemote = false;
    }
  };

  GM_addValueChangeListener(
    GM_KEYS.mode,
    onValueChange(
      () => manager.getState().mode,
      (val) => {
        if (VALID_MODES.includes(val)) manager.setMode(val, { persist: false });
      }
    )
  );

  GM_addValueChangeListener(
    GM_KEYS.texture,
    onValueChange(
      () => manager.getState().texture,
      (val) => {
        if (VALID_TEXTURES.includes(val)) manager.setTexture(val, { persist: false });
      }
    )
  );

  GM_addValueChangeListener(
    GM_KEYS.palette,
    onValueChange(
      () => manager.getState().paletteId,
      (val) => {
        manager.setPalette(val || 'auto', { persist: false });
      }
    )
  );

  GM_addValueChangeListener(
    GM_KEYS.motion,
    onValueChange(
      () => manager.getState().motion,
      (val) => {
        if (VALID_MOTIONS.includes(val)) manager.setMotion(val, { persist: false });
      }
    )
  );

  GM_addValueChangeListener(GM_KEYS.prefs, (_name, _oldValue, newValue) => {
    if (isApplyingRemote) return;
    const normalized = normalizePrefs(newValue || DEFAULT_PREFS);
    if (JSON.stringify(normalized) === JSON.stringify(currentPrefs)) return;
    isApplyingRemote = true;
    try {
      updatePrefs(normalized, { persist: false });
    } finally {
      isApplyingRemote = false;
    }
  });
}

// ----------------------------------------------------------------------------
// 9. 启动流程
// ----------------------------------------------------------------------------
currentPrefs = readInitialPrefs();
manager.subscribe((state) => applyDomState(state, currentPrefs));
manager.init();
bindCrossTabSync();

const onReady = () => {
  syncAtmosphere(manager.getState(), currentPrefs);
  if (isTopWindow) {
    registerMenuCommands();
    ensureTopbarMounted();
    window.addEventListener('hashchange', () => {
      if (currentPrefs.showTopbarTrigger && (!pickerHost || !pickerHost.isConnected)) {
        ensureTopbarMounted();
      }
    });
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', onReady, { once: true });
} else {
  onReady();
}
