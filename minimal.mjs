#!/usr/bin/env node
/**
 * minimal.mjs — 精简为：校园 + 地图（含全部地图细节）+ 人物 + 自行车（单人）。
 * 做法：给与地图无关的附加视觉层函数加早退 return，不改 import、不改调用点。
 * 严格保留：game-hud（小地图/地标/传送）、navigation.json、campus-info.json、
 *           all landmarks/collisions、avatar+bike、campus-core、sky、ground sampler。
 * 禁用：战斗、国旗、围栏、荷花池栏、湖边步道、木桥、体育场/球场附加、草树细节层、城市远景、外景地面。
 * 幂等；备份 app.js.minimal-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'app.js');
await copyFile(FILE, FILE + '.minimal-backup').catch(() => {});
let s = await readFile(FILE, 'utf8');

const TAG = '/*精简*/';
const targets = [
  'loadOptionalScenery', 'loadCampusCombat', 'loadCampusNationalFlag',
  'loadCampusPerimeter', 'loadCampusLakesideWalkway', 'loadCampusWoodenBridge',
  'loadCampusExteriorGround',
];
for (const name of targets) {
  const re = new RegExp(`(function ${name}\\([^)]*\\)\\s*\\{)(?!${TAG})`);
  if (re.test(s)) {
    s = s.replace(re, `$1${TAG}return;/* 精简版：仅保留校园/地图/人物/自行车 */`);
    console.log('disabled:', name);
  } else console.log('already/skip:', name);
}

// 跳过 loadModel 里的球场/球门附加层（不影响地图碰撞数据，仅跳过模型替换）
s = s.replace(/loadSportsFencesOnce\(renderer,SCENE_ASSETS\.sportsFences,[\s\S]*?requestRender\(\);\}\);(?=loadGoalsOnce)/,
  '/*精简：球场附加层*/\n');
s = s.replace(/loadGoalsOnce\(renderer,SCENE_ASSETS\.goals,[\s\S]*?requestRender\(\);\}\);(?=\}catch\(e\))/,
  '/*精简：球门附加层*/\n');

await writeFile(FILE, s, 'utf8');
console.log('Minimal mode applied. Backup: app.js.minimal-backup');
