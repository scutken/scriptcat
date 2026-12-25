/**
 * 使用 esbuild 将 src/fs-dev/entry.js（含 Tiptap/ProseMirror 富文本内核）打包为单文件 fs-dev.user.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ENTRY_FILE = path.join(ROOT, 'src', 'fs-dev', 'entry.js');
const OUT_FILE = path.join(ROOT, 'fs-dev.user.js');

const HEADER = `// ==UserScript==
// @name         纷享开发者助手
// @namespace    https://docs.scriptcat.org/
// @version      1.3.0
// @description  纷享工作台与企信效率套件（非官方）：企信富文本发送（Tiptap/ProseMirror）、群聊自动 @Bot、会话收藏胶囊、CRM 列表数据 ID 复制，每项可独立开关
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

await esbuild.build({
  entryPoints: [ENTRY_FILE],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  minify: false,
  charset: 'utf8',
  outfile: OUT_FILE,
  banner: { js: HEADER },
});

const content = fs.readFileSync(OUT_FILE, 'utf8');
const lines = content.split('\n').length;
const bytes = fs.statSync(OUT_FILE).size;
console.log(`Built ${OUT_FILE} (${lines} lines, ${bytes} bytes / ${(bytes / 1024).toFixed(1)} KB)`);
