#!/usr/bin/env node
/**
 * minimal-sports.mjs — 精确移除球场/球门附加模型加载调用。
 * 仅移除"用附加 GLB 替换核心表面"这一步；地图数据(navigation/campus-info/碰撞 JSON)全部保留。
 * 幂等；备份 app.js.minimal-sports-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'app.js');
await copyFile(FILE, FILE + '.minimal-sports-backup').catch(() => {});
let s = await readFile(FILE, 'utf8');

function cut(startMark, endMark, label) {
  const a = s.indexOf(startMark);
  if (a < 0) { console.log('skip (not found):', label); return; }
  const b = s.indexOf(endMark, a);
  if (b < 0) { console.log('skip (no end):', label); return; }
  s = s.slice(0, a) + `/*精简：${label}*/` + s.slice(b);
  console.log('removed:', label, `(${b - a} chars)`);
}

cut('loadSportsFencesOnce(renderer', 'loadGoalsOnce(renderer', '跳过球场附加层');
cut('loadGoalsOnce(renderer', "}catch(e){console.error('Campus tour failed:", '跳过球门附加层');

await writeFile(FILE, s, 'utf8');
console.log('Done. Backup: app.js.minimal-sports-backup');
