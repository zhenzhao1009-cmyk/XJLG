#!/usr/bin/env node
/**
 * fix-lotus-season.mjs — 精简版删除了荷花开关 UI，但 app.js 仍直接访问该元素导致脚本中断。
 * 改为可选链保护。幂等；备份 app.js.lotus-fix-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'app.js');
await copyFile(FILE, FILE + '.lotus-fix-backup').catch(() => {});
let s = await readFile(FILE, 'utf8');
const old = "$('lotus-season').onchange=()=>{";
const neu = "$('lotus-season')?.addEventListener?.('change',()=>{";
if (s.includes(old)) {
  s = s.replace(old, neu);
  // 原来的结尾是 };，改成 }); 只在紧接着的这一段替换
  const start = s.indexOf(neu);
  const end = s.indexOf("};", start);
  if (end > 0) s = s.slice(0, end) + "});" + s.slice(end + 2);
  await writeFile(FILE, s, 'utf8');
  console.log('fixed lotus-season null access');
} else console.log('already fixed or not found');
