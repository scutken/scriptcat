import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ZHUPI_DIR = path.join(ROOT, 'zhupi');
const DIST_US = path.join(ZHUPI_DIR, 'dist', 'userscript', 'zhupi.user.js');
const OUT_FILE = path.join(ROOT, 'zhupi.user.js');

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(npmCmd, ['--prefix', ZHUPI_DIR, 'run', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (!fs.existsSync(DIST_US)) {
  throw new Error(`[build-zhupi] Missing output: ${DIST_US}`);
}

fs.copyFileSync(DIST_US, OUT_FILE);
const bytes = fs.statSync(OUT_FILE).size;
console.log(`[build-zhupi] Copied ${OUT_FILE} (${bytes} bytes)`);
