#!/usr/bin/env node
/**
 * localize.mjs — 把 scene-config.js 里的 CDN 地址改写为本地 assets/cdn/ 路径。
 *
 * 用法:
 *   node localize.mjs --local     # 切换到本地资产（需先运行 download-assets.mjs）
 *   node localize.mjs --cdn       # 恢复原 CDN 地址
 *   node localize.mjs --status    # 查看当前状态
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'scene-config.js');
const CDN_PREFIX = 'https://cdn.sayqz.com/campus-tour/';
const LOCAL_PREFIX = './assets/cdn/';
const BACKUP = FILE + '.cdn-backup';

const mode = process.argv[2] || '--status';

try {
  const original = await readFile(FILE, 'utf8');

  if (mode === '--status') {
    const localCount = (original.match(new RegExp(LOCAL_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    const cdnCount = (original.match(new RegExp(CDN_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    console.log(`scene-config.js: ${cdnCount} CDN URLs, ${localCount} local URLs`);
    console.log(`backup exists: ${await readFile(BACKUP, 'utf8').then(() => 'yes').catch(() => 'no')}`);
    process.exit(0);
  }

  let next;
  if (mode === '--local') {
    // Save original once
    await copyFile(FILE, BACKUP).catch(() => {});
    next = original.replaceAll(CDN_PREFIX, LOCAL_PREFIX);
    console.log(`Localized: replaced ${(original.match(new RegExp(CDN_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length} CDN URLs -> local`);
  } else if (mode === '--cdn') {
    next = await readFile(BACKUP, 'utf8').catch(() => original);
    console.log('Restored original CDN URLs from backup');
  } else {
    console.error('Usage: node localize.mjs --local | --cdn | --status');
    process.exit(2);
  }

  if (next !== original) await writeFile(FILE, next, 'utf8');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
