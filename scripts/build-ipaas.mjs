import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src', 'fs-ipaas');
const OUT_FILE = path.join(ROOT_DIR, 'fs-ipaas.user.js');

const HEADER = `// ==UserScript==
// @name         纷享iPaaS助手
// @namespace    https://docs.scriptcat.org/
// @version      1.0.3
// @description  纷享 iPaaS 工作台套件（非官方）：集成流 apiName 显示与复制、新标签页编辑、快捷刷新、批量删除、流程调试变量查看器，每项可独立开关
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          iPaaS
// @tag          工作流管理
// @tag          批量操作
// @match        https://*.fxiaoke.com/XV/UI/manage*
// @match        https://crm.ceshi112.com/XV/UI/manage*
// @match        https://*.sharecrm.com/XV/UI/manage*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        unsafeWindow
// ==/UserScript==`;

const MODULE_ORDER = [
  'settings.js',
  'workflow-list.js',
  'var-debugger.js',
  'entry.js',
];

function moduleVarName(fileName) {
  const base = fileName.replace(/\.js$/, '').replace(/[^a-zA-Z0-9]+/g, '_');
  return `__mod_${base}`;
}

function indentBlock(text, spaces = 4) {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? `${pad}${line}` : ''))
    .join('\n');
}

function transformModule(fileName, rawSource) {
  const source = rawSource.replace(/\r\n/g, '\n');
  const importBindings = [];
  const exportedNames = [];

  // Strip static named imports (single-line or multi-line)
  let body = source.replace(
    /^import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/([^'"]+)['"];\s*$/gm,
    (_match, namesChunk, targetFile) => {
      const normalized = namesChunk
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => part.replace(/\s+as\s+/, ': '));
      if (normalized.length > 0) {
        importBindings.push(`const { ${normalized.join(', ')} } = ${moduleVarName(targetFile)};`);
      }
      return '';
    }
  );

  // Collect and strip top-level exports
  body = body.replace(
    /^export\s+(async\s+function|function|const|let)\s+([a-zA-Z0-9_$]+)/gm,
    (_match, keyword, name) => {
      exportedNames.push(name);
      return `${keyword} ${name}`;
    }
  );

  // Fail loudly if unsupported import/export syntax remains at line start
  if (/^(import|export)\s/m.test(body)) {
    throw new Error(`Unsupported import/export syntax left in ${fileName}`);
  }

  const parts = [];
  if (importBindings.length > 0) {
    parts.push(importBindings.join('\n'));
  }
  const trimmedBody = body.trim();
  if (trimmedBody) {
    parts.push(trimmedBody);
  }
  if (exportedNames.length > 0) {
    parts.push(`return {\n  ${exportedNames.join(',\n  ')},\n};`);
  }

  const wrappedBody = indentBlock(parts.join('\n\n'), 4);
  if (exportedNames.length > 0) {
    return `  // === module: ${fileName} ===\n  const ${moduleVarName(fileName)} = (() => {\n${wrappedBody}\n  })();`;
  }
  return `  // === module: ${fileName} ===\n  (() => {\n${wrappedBody}\n  })();`;
}

function build() {
  const sections = MODULE_ORDER.map((fileName) => {
    const filePath = path.join(SRC_DIR, fileName);
    const source = fs.readFileSync(filePath, 'utf8');
    return transformModule(fileName, source);
  });

  const output = `${HEADER}\n\n(function () {\n  'use strict';\n\n${sections.join('\n\n')}\n})();\n`;
  fs.writeFileSync(OUT_FILE, output, 'utf8');

  const lines = output.split('\n').length - 1;
  console.log(
    `Built ${OUT_FILE} from ${MODULE_ORDER.length} modules (${lines} lines, ${Buffer.byteLength(output, 'utf8')} bytes)`
  );
}

build();
