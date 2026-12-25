import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const extDistDir = path.join(distDir, 'extension');
const usDistDir = path.join(distDir, 'userscript');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         朱批 · 网页批注
// @namespace    local.zhupi.annotator
// @version      ${pkg.version}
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

`;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateSealPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = Math.max(2, Math.round(size * 0.16));

  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * (size * 4 + 1) + 1 + x * 4;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = a;
  };

  const inRoundedRect = (x, y, pad, rad) => {
    const x0 = pad;
    const y0 = pad;
    const x1 = size - 1 - pad;
    const y1 = size - 1 - pad;
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = x < x0 + rad ? x0 + rad : x > x1 - rad ? x1 - rad : x;
    const cy = y < y0 + rad ? y0 + rad : y > y1 - rad ? y1 - rad : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      if (inRoundedRect(x, y, 0, radius)) {
        setPixel(x, y, 0xb8, 0x3b, 0x3b, 255);
      }
    }
  }

  const inset = Math.max(2, Math.round(size * 0.14));
  const stroke = Math.max(1, Math.round(size * 0.065));
  for (let y = inset; y < size - inset; y++) {
    for (let x = inset; x < size - inset; x++) {
      const onEdge =
        x < inset + stroke ||
        x >= size - inset - stroke ||
        y < inset + stroke ||
        y >= size - inset - stroke;
      if (onEdge) setPixel(x, y, 0xfa, 0xf8, 0xf4, 235);
    }
  }

  const drawRect = (rx, ry, rw, rh) => {
    const x0 = Math.round(rx * size);
    const y0 = Math.round(ry * size);
    const x1 = Math.max(x0 + 1, Math.round((rx + rw) * size));
    const y1 = Math.max(y0 + 1, Math.round((ry + rh) * size));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        setPixel(x, y, 0xfa, 0xf8, 0xf4, 255);
      }
    }
  };

  drawRect(0.28, 0.3, 0.15, 0.08);
  drawRect(0.33, 0.25, 0.07, 0.48);
  drawRect(0.28, 0.52, 0.17, 0.07);
  drawRect(0.51, 0.28, 0.07, 0.42);
  drawRect(0.51, 0.43, 0.18, 0.07);
  drawRect(0.66, 0.28, 0.07, 0.44);
  drawRect(0.51, 0.65, 0.22, 0.07);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function run() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(extDistDir, 'icons'), { recursive: true });
  fs.mkdirSync(usDistDir, { recursive: true });

  // 1. Extension content script (vanilla JS, self-contained)
  await build({
    configFile: false,
    root: rootDir,
    build: {
      target: 'es2022',
      outDir: extDistDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      cssCodeSplit: false,
      lib: {
        entry: path.join(rootDir, 'src/entries/extension-content.ts'),
        name: 'ZhupiExtensionContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
    },
  });

  // 2. Extension MV3 background worker
  await build({
    configFile: false,
    root: rootDir,
    build: {
      target: 'es2022',
      outDir: extDistDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      lib: {
        entry: path.join(rootDir, 'src/entries/extension-background.ts'),
        name: 'ZhupiExtensionBackground',
        formats: ['iife'],
        fileName: () => 'background.js',
      },
    },
  });

  fs.copyFileSync(
    path.join(rootDir, 'extension/manifest.json'),
    path.join(extDistDir, 'manifest.json')
  );
  for (const size of [16, 32, 48, 128]) {
    fs.writeFileSync(path.join(extDistDir, 'icons', `icon${size}.png`), generateSealPng(size));
  }

  // 3. ScriptCat / Tampermonkey userscript (zero-framework, clean readable JS)
  await build({
    configFile: false,
    root: rootDir,
    build: {
      target: 'es2022',
      outDir: usDistDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: false,
      cssCodeSplit: false,
      lib: {
        entry: path.join(rootDir, 'src/entries/userscript.ts'),
        name: 'ZhupiUserscript',
        formats: ['iife'],
        fileName: () => 'zhupi.user.js',
      },
    },
  });

  const usPath = path.join(usDistDir, 'zhupi.user.js');
  const rawUs = fs.readFileSync(usPath, 'utf8');
  fs.writeFileSync(usPath, USERSCRIPT_HEADER + rawUs, 'utf8');

  console.log('\n[zhupi] 构建完成:');
  console.log('  Chrome/Edge 扩展目录:', extDistDir);
  console.log('  ScriptCat 用户脚本: ', usPath);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
