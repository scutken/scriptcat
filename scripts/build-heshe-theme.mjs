import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCRIPT_ROOT = path.resolve(__dirname, '..');

function resolveHeThemeSrc() {
  const candidates = [
    process.env.HE_THEME_SRC ? path.resolve(process.env.HE_THEME_SRC) : null,
    path.resolve(SCRIPT_ROOT, '..', 'he-theme', 'src'),
    path.resolve(SCRIPT_ROOT, 'node_modules', '@heshe', 'theme', 'src'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'color.js'))) {
      return dir;
    }
  }
  throw new Error(
    '[build-heshe-theme] Cannot locate @heshe/theme src. Run `npm install` or set HE_THEME_SRC.'
  );
}

const HE_THEME_SRC = resolveHeThemeSrc();
const SRC_DIR = path.join(SCRIPT_ROOT, 'src', 'fs-heshe-theme');
const CSS_PATH = path.join(SRC_DIR, 'qixin.css');
const WORKSPACE_CSS_PATH = path.join(SRC_DIR, 'workspace.css');
const ENTRY_PATH = path.join(SRC_DIR, 'entry.js');
const OUT_PATH = path.join(SCRIPT_ROOT, 'fs-heshe-theme.user.js');

// Dependency-ordered list of all 9 @heshe/theme source modules
const HE_MODULES = [
  'color',
  'solar-term',
  'textures',
  'presets',
  'storage',
  'tokens',
  'manager',
  'picker',
  'atmosphere',
];

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         纷享合社主题
// @namespace    https://github.com/scutken/he-theme
// @version      1.1.5
// @description  基于 @heshe/theme 合社色谱（明暗 × 宣笺/瓷釉/墨印 × 传统八色/24节气/岁时节令）的纷享企信、待办、CRM 与工作台主题适配（非官方）
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          合社主题
// @tag          主题美化
// @tag          深色模式
// @match        https://*.fxiaoke.com/XV/UI/Home*
// @match        https://crm.ceshi112.com/XV/UI/Home*
// @match        https://*.sharecrm.com/XV/UI/Home*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// ==/UserScript==`;

function normalizeNewlines(text) {
  return text.replace(/\r\n/g, '\n');
}

function transformNamedSpecifiers(specifierBlock) {
  return specifierBlock
    .split(',')
    .map((part) => part.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').trim())
    .filter(Boolean)
    .map((entry) => {
      const aliasMatch = entry.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      if (aliasMatch) {
        return `${aliasMatch[1]}: ${aliasMatch[2]}`;
      }
      return entry;
    })
    .join(', ');
}

function transformHeModule(moduleName, rawSource) {
  let code = normalizeNewlines(rawSource);
  const exportsList = [];

  // 1. Rewrite relative named imports (single-line or multi-line)
  code = code.replace(
    /^import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/([A-Za-z0-9_-]+)\.js['"]\s*;?\s*$/gm,
    (_full, specifiers, depName) => {
      if (!HE_MODULES.includes(depName)) {
        throw new Error(`[build-heshe-theme] ${moduleName}.js imports unknown module ./${depName}.js`);
      }
      const destructured = transformNamedSpecifiers(specifiers);
      return `const { ${destructured} } = __heRequire('${depName}');`;
    }
  );

  // 2. Rewrite export function / export class / export const declarations
  code = code.replace(
    /^export\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)\b/gm,
    (_full, asyncKw = '', fnName) => {
      exportsList.push(fnName);
      return `${asyncKw}function ${fnName}`;
    }
  );

  code = code.replace(
    /^export\s+class\s+([A-Za-z_$][\w$]*)\b/gm,
    (_full, clsName) => {
      exportsList.push(clsName);
      return `class ${clsName}`;
    }
  );

  code = code.replace(
    /^export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm,
    (_full, kw, varName) => {
      exportsList.push(varName);
      return `${kw} ${varName}`;
    }
  );

  // 3. Fail loudly if any unrewritten top-level import/export statement remains
  const residualMatch = code.match(/^(?:import|export)\s+(?:\{|const|let|var|function|async|class|default|\*)/m);
  if (residualMatch) {
    throw new Error(
      `[build-heshe-theme] Residual ESM syntax in ${moduleName}.js: ${residualMatch[0]}`
    );
  }

  // Deduplicate exported identifiers while preserving declaration order
  const uniqueExports = [...new Set(exportsList)];
  if (uniqueExports.length === 0) {
    throw new Error(`[build-heshe-theme] No exports discovered in ${moduleName}.js`);
  }

  const exportReturn = `return {\n  ${uniqueExports.join(',\n  ')},\n};`;
  const indentedBody = `${code.trim()}\n\n${exportReturn}`
    .split('\n')
    .map((line) => (line.length > 0 ? `      ${line}` : ''))
    .join('\n');

  return {
    name: moduleName,
    exportsCount: uniqueExports.length,
    factoryCode: `    '${moduleName}': function (__heRequire) {\n${indentedBody}\n    },`,
  };
}

function build() {
  const factories = [];
  const summary = [];

  for (const modName of HE_MODULES) {
    const modPath = path.join(HE_THEME_SRC, `${modName}.js`);
    if (!fs.existsSync(modPath)) {
      throw new Error(`[build-heshe-theme] Missing @heshe/theme module: ${modPath}`);
    }
    const raw = fs.readFileSync(modPath, 'utf8');
    const result = transformHeModule(modName, raw);
    factories.push(result.factoryCode);
    summary.push(`${modName}(${result.exportsCount})`);
  }

  const cssRaw = `${normalizeNewlines(fs.readFileSync(CSS_PATH, 'utf8'))}\n\n${normalizeNewlines(fs.readFileSync(WORKSPACE_CSS_PATH, 'utf8'))}`;
  const entryRaw = normalizeNewlines(fs.readFileSync(ENTRY_PATH, 'utf8')).trim();

  const indentedEntry = entryRaw
    .split('\n')
    .map((line) => (line.length > 0 ? `  ${line}` : ''))
    .join('\n');

  const bundle = `${USERSCRIPT_HEADER}

(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // @heshe/theme 内嵌模块注册表（零外部依赖，构建自 @heshe/theme）
  // --------------------------------------------------------------------------
  const __heModules = {
${factories.join('\n\n')}
  };

  const __heCache = Object.create(null);

  function __heRequire(id) {
    if (Object.prototype.hasOwnProperty.call(__heCache, id)) {
      return __heCache[id];
    }
    const factory = __heModules[id];
    if (!factory) {
      throw new Error('[fs-heshe-theme] Unknown @heshe/theme module: ' + id);
    }
    const mod = factory(__heRequire);
    __heCache[id] = mod;
    return mod;
  }

  const __FS_HESHE_CSS__ = ${JSON.stringify(cssRaw)};

${indentedEntry}
})();
`;

  fs.writeFileSync(OUT_PATH, bundle, 'utf8');
  const lineCount = bundle.split('\n').length;
  const byteSize = Buffer.byteLength(bundle, 'utf8');
  console.log(
    `[build-heshe-theme] Wrote ${OUT_PATH}\n` +
      `  modules (${HE_MODULES.length}): ${summary.join(', ')}\n` +
      `  output: ${lineCount} lines, ${byteSize} bytes`
  );
}

build();
