#!/usr/bin/env node
/**
 * minimal-ui.mjs — 精简版 UI 收尾：隐藏战斗按钮，更新说明文案。
 * 幂等；备份 style.css.minimal-backup / index.html.minimal-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
async function edit(name, fn) {
  const f = resolve(DIR, name);
  await copyFile(f, f + '.minimal-backup').catch(() => {});
  const before = await readFile(f, 'utf8');
  const after = fn(before);
  if (after !== before) await writeFile(f, after, 'utf8');
  console.log(`${after !== before ? 'CHANGED' : 'unchanged'}: ${name}`);
}

await edit('style.css', s => s + `
/* 精简版：隐藏战斗与多人相关 UI，仅保留校园/地图/人物/自行车 */
.combat-controls,.combat-button,[class*=combat],[id*=combat]{display:none!important}
`);

await edit('index.html', s => s
  .replace('电脑：WASD / 方向键移动，按住 Shift 加速，E 上下车；点击画面锁定鼠标后转动视角，左键出拳；Tab 打开地图选择落脚点，Esc 释放鼠标。<br>',
           '电脑：WASD / 方向键移动，按住 Shift 加速，E 上下车；点击画面锁定鼠标后转动视角；Tab 打开地图选择落脚点，Esc 释放鼠标。<br>')
  .replace('<p>本预览为纯单人模式，所有功能均可离线运行，无需登录或联网。</p>',
           '<p>本预览为纯单人模式，包含校园场景、小地图导航、人物漫游与电助力车，所有功能均可离线运行，无需登录或联网。</p>'));

console.log('Minimal UI applied. Backups: *.minimal-backup');
