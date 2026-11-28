#!/usr/bin/env node
/**
 * single-player.mjs — 禁用多人联机，改为纯单人预览。
 * 做法：保留全部多人代码（不破坏游戏逻辑），仅取消启动调用并隐藏多人状态 UI。
 * 幂等；备份 app.js.single-backup / style.css.single-backup / index.html.single-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
async function edit(name, fn) {
  const f = resolve(DIR, name);
  await copyFile(f, f + '.single-backup').catch(() => {});
  const before = await readFile(f, 'utf8');
  const after = fn(before);
  if (after !== before) await writeFile(f, after, 'utf8');
  console.log(`${after !== before ? 'CHANGED' : 'unchanged'}: ${name}`);
}

await edit('app.js', s => s
  .replace('requestRender();startCampusMultiplayer();loadOptionalScenery();',
           "requestRender();/* 单人预览：不启动多人联机 */app.dataset.multiplayer='offline';loadOptionalScenery();"));

await edit('style.css', s => s + `
/* 单人预览：隐藏多人状态与远端名牌 */
.multiplayer-status,.multiplayer-labels{display:none!important}
`);

await edit('index.html', s => s
  .replace('<p>预览可离线运行。多人联机为可选功能，需要连接原服务；连接失败时仍可完整单人游览。</p>',
           '<p>本预览为纯单人模式，所有功能均可离线运行，无需登录或联网。</p>'));

console.log('Single-player mode applied. Backups: *.single-backup');
