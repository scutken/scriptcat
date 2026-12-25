/**
 * 零依赖打包脚本：将 src/fs-dev/*.js 打包为单文件 fs-dev.user.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src', 'fs-dev');
const OUT_FILE = path.join(ROOT, 'fs-dev.user.js');

const HEADER = `// ==UserScript==
// @name         纷享开发者助手
// @namespace    https://docs.scriptcat.org/
// @version      1.2.2
// @description  纷享工作台与企信效率套件（非官方）：企信富文本发送、群聊自动 @Bot、会话收藏胶囊、CRM 列表数据 ID 复制，每项可独立开关
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          企信
// @tag          开发者工具
// @tag          效率工具
// @match        https://*.fxiaoke.com/XV/UI/Home*
// @match        https://crm.ceshi112.com/XV/UI/Home*
// @match        https://*.sharecrm.com/XV/UI/Home*
// @run-at       document-end
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        unsafeWindow
// ==/UserScript==
`;

const MODULES = [
  'settings',
  'qx-rich-parser',
  'qx-rich-ui',
  'qx-at-bot',
  'qx-pinned',
  'qx-input-height',
  'crm-list-id',
  'entry',
];

function indent(code, spaces = 4) {
  const pad = ' '.repeat(spaces);
  return code
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+|\n+$/g, '')
    .split('\n')
    .map((line) => (line.length > 0 ? pad + line : ''))
    .join('\n');
}

const moduleEntries = MODULES.map((name) => {
  const filePath = path.join(SRC_DIR, `${name}.js`);
  const source = fs.readFileSync(filePath, 'utf8');
  return `  '${name}': function (module, exports, require) {\n${indent(source, 4)}\n  }`;
});

const bundle = `${HEADER}
(function () {
  'use strict';

  const __cache = Object.create(null);
  const __mods = {
${moduleEntries.join(',\n\n')}
  };

  function __require(id) {
    const key = String(id || '').replace(/^\\.\\//, '').replace(/\\.js$/, '');
    if (__cache[key]) return __cache[key].exports;
    if (!Object.prototype.hasOwnProperty.call(__mods, key)) {
      throw new Error('[fs-dev] Unknown module: ' + id);
    }
    const mod = { exports: {} };
    __cache[key] = mod;
    __mods[key](mod, mod.exports, __require);
    return mod.exports;
  }

  __require('entry');
})();
`;

fs.writeFileSync(OUT_FILE, bundle, 'utf8');
const lines = bundle.split('\n').length;
console.log(`Built ${OUT_FILE} (${lines} lines, ${Buffer.byteLength(bundle, 'utf8')} bytes)`);
