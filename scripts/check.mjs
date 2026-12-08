/**
 * HR DRAGON BALL - Phase 1 validation script
 * ------------------------------------------------------------
 * ตรวจสอบความถูกต้องของโค้ดก่อนรันจริง โดยไม่ต้องติดตั้ง dependency ใด ๆ
 *
 * สิ่งที่ตรวจ:
 *  1. Syntax ของไฟล์ JavaScript ทุกไฟล์ (node --check)
 *  2. ไฟล์ที่ HTML อ้างอิง (css / js / รูป / manifest) มีอยู่จริง
 *  3. ลำดับ import ภายใน ES module ชี้ไปยังไฟล์ที่มีอยู่
 *  4. ไม่มีคีย์ลับหลุดเข้ามาในโฟลเดอร์ frontend
 *
 * ใช้งาน: npm run check
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'assets']);

const color = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
};

const problems = [];
const checks = { jsFiles: 0, htmlFiles: 0, refs: 0, imports: 0, secrets: 0 };

function fail(scope, message) {
  problems.push(`[${scope}] ${message}`);
}

async function walk(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (entry.name === 'appwrite-functions') continue; // คนละ runtime (Deno)
      await walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p).replace(/\\/g, '/');
}

/* ---------------------------------------------------------------- *
 * 1) Syntax check
 * ---------------------------------------------------------------- */
async function checkJavaScript(files) {
  const jsFiles = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
  for (const file of jsFiles) {
    checks.jsFiles += 1;
    const result = spawnSync(process.execPath, ['--check', file], {
      encoding: 'utf8',
      timeout: 30_000,
    });
    if (result.status !== 0) {
      const detail = (result.stderr || result.stdout || 'unknown error')
        .split('\n')
        .filter((line) => line.trim() && !line.includes('Node.js v'))
        .slice(0, 6)
        .join('\n    ');
      fail('syntax', `${rel(file)}\n    ${detail}`);
    }
  }
}

/* ---------------------------------------------------------------- *
 * 2) HTML references exist
 * ---------------------------------------------------------------- */
const ASSET_ATTRS = [
  /(?:src|href)\s*=\s*"([^"]+)"/g,
  /(?:src|href)\s*=\s*'([^']+)'/g,
];

function isExternal(url) {
  return (
    /^(?:https?:)?\/\//i.test(url) ||
    url.startsWith('data:') ||
    url.startsWith('mailto:') ||
    url.startsWith('tel:') ||
    url.startsWith('#') ||
    url.startsWith('javascript:')
  );
}

function normalizeRef(fromFile, url) {
  const clean = url.split('#')[0].split('?')[0];
  if (!clean) return null;
  if (clean.startsWith('/')) {
    // GitHub Pages project root / custom domain => ถือว่า root ของโปรเจกต์
    return path.join(ROOT, clean.replace(/^\/+/, ''));
  }
  return path.resolve(path.dirname(fromFile), clean);
}

async function checkHtmlReferences(files) {
  const htmlFiles = files.filter((f) => f.endsWith('.html'));
  for (const file of htmlFiles) {
    checks.htmlFiles += 1;
    const html = await readFile(file, 'utf8');

    for (const pattern of ASSET_ATTRS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(html))) {
        const url = match[1].trim();
        if (!url || isExternal(url)) continue;
        checks.refs += 1;
        const target = normalizeRef(file, url);
        if (!target) continue;
        if (!existsSync(target)) {
          fail('asset', `${rel(file)} อ้างถึง "${url}" แต่ไม่พบไฟล์ ${rel(target)}`);
        }
      }
    }

    // pointer ไปยังไฟล์ JS module ที่ page เรียกใช้ ต้องเป็น type=module
    const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
    for (const tag of scriptTags) {
      if (/src\s*=/.test(tag) && !/type\s*=\s*["']module["']/i.test(tag)) {
        fail('module', `${rel(file)} มี <script src> ที่ไม่ใช่ type="module": ${tag}`);
      }
    }
  }
}

/* ---------------------------------------------------------------- *
 * 3) Local ES module imports resolve
 * ---------------------------------------------------------------- */
async function checkImports(files) {
  const jsFiles = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
  const importRe = /(?:^|[^\w$])(?:import|export)\s+(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g;

  for (const file of jsFiles) {
    const source = await readFile(file, 'utf8');
    importRe.lastIndex = 0;
    let match;
    while ((match = importRe.exec(source))) {
      const spec = match[1];
      if (!spec.startsWith('.')) continue; // bare specifier / URL
      checks.imports += 1;
      const target = path.resolve(path.dirname(file), spec);
      if (!existsSync(target)) {
        fail('import', `${rel(file)} import "${spec}" แต่ไม่พบไฟล์`);
      }
    }
  }
}

/* ---------------------------------------------------------------- *
 * 4) Secret / key leak scan (frontend only)
 * ---------------------------------------------------------------- */
const SECRET_PATTERNS = [
  { name: 'Appwrite API key', re: /standard_[a-f0-9]{40,}/i },
  { name: 'Appwrite secret prefix', re: /(?:APPWRITE|APP_WRITE)_(?:API_)?KEY\s*[:=]\s*['"][^'"]{12,}/i },
  { name: 'Google API key', re: /AIza[0-9A-Za-z_-]{30,}/ },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/ },
  { name: 'Service role JWT', re: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[\w-]{20,}\.[\w-]{20,}/ },
];

async function checkSecrets(files) {
  const targets = files.filter((f) =>
    /\.(?:js|mjs|html|json|webmanifest)$/i.test(f) ||
    f.endsWith('sw.js'),
  );
  for (const file of targets) {
    const source = await readFile(file, 'utf8');
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(source)) {
        checks.secrets += 1;
        fail('secret', `${rel(file)} อาจมีข้อมูลลับ (${name})`);
      }
    }
  }
}

/* ---------------------------------------------------------------- *
 * Main
 * ---------------------------------------------------------------- */
async function main() {
  if (!existsSync(ROOT) || !(await stat(ROOT)).isDirectory()) {
    console.error(`${color.red}ไม่พบโฟลเดอร์โปรเจกต์: ${ROOT}${color.reset}`);
    process.exit(1);
  }

  console.log(`${color.cyan}HR DRAGON BALL — ตรวจสอบโค้ด (Phase 1)${color.reset}`);
  console.log(`${color.dim}โฟลเดอร์: ${ROOT}${color.reset}\n`);

  const files = await walk(ROOT);

  const tasks = [
    ['Syntax JavaScript', () => checkJavaScript(files)],
    ['ไฟล์ที่ HTML อ้างอิง', () => checkHtmlReferences(files)],
    ['Import ภายในโมดูล', () => checkImports(files)],
    ['สแกนข้อมูลลับ', () => checkSecrets(files)],
  ];

  for (const [label, run] of tasks) {
    process.stdout.write(`  • ${label} ... `);
    const before = problems.length;
    await run();
    if (problems.length === before) {
      console.log(`${color.green}ผ่าน${color.reset}`);
    } else {
      console.log(`${color.red}พบปัญหา${color.reset}`);
    }
  }

  console.log(
    `\n${color.dim}ไฟล์ JS: ${checks.jsFiles} | HTML: ${checks.htmlFiles} | asset refs: ${checks.refs} | imports: ${checks.imports}${color.reset}`,
  );

  if (problems.length) {
    console.log(`\n${color.red}พบปัญหา ${problems.length} รายการ:${color.reset}`);
    for (const problem of problems) {
      console.log(`  ${color.red}✗${color.reset} ${problem}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`\n${color.green}✓ ผ่านการตรวจสอบทั้งหมด — พร้อมรัน npm run dev${color.reset}`);
}

main().catch((error) => {
  console.error(`${color.red}ตรวจสอบไม่สำเร็จ:${color.reset}`, error);
  process.exit(1);
});
