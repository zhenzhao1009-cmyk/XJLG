#!/usr/bin/env node
/**
 * minimal-ground.mjs — 恢复地面 PBR 材质层（修复点阵占位纹理），继续跳过草/树/花/围栏。
 * 做法：loadOptionalScenery 不再整体 return；改为保留 sceneDetails 初始化 + ground 加载，
 *       其余加载调用加 /*no* / return 早退。
 * 备份 app.js.minimal-ground-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'app.js');
await copyFile(FILE, FILE + '.minimal-ground-backup').catch(() => {});
let s = await readFile(FILE, 'utf8');

// 1) 移除整体早退
s = s.replace('async function loadOptionalScenery(){/*精简*/return;/* 精简版：仅保留校园/地图/人物/自行车 */',
              'async function loadOptionalScenery(){');

// 2) 在荷花池围栏加载前插入早退（保留前面的 sceneDetails 初始化）
const mark = " app.dataset.lotusFence='loading';";
const idx = s.indexOf(mark, s.indexOf('async function loadOptionalScenery()'));
if (idx > 0) {
  s = s.slice(0, idx) + '\n /* 精简版：跳过草/树/花/围栏，仅保留地面材质 */if(!sceneDetails){return;}\n' + s.slice(idx);
} else {
  console.log('WARN: lotusFence mark not found');
}

// 3) 地面加载那行保留，但它在一个 try 块里，早退会跳过它。
//    改为把 ground 加载移到早退之前：直接在早退前插入独立的 ground 加载。
const groundCall = "  const ground=sceneDetails.loadLayer({id:'ground',url:SCENE_ASSETS.landscape,fallbackLayers:['ground24-texture-fallback-asphalt','ground24-texture-fallback-grass','ground38-bank-fallback-grass']}).then(layer=>{for(const material of layer.prepared?.materialSet||[])installLeafGroundPrefilter(material);requestRender();}).catch(error=>{console.warn('Optional ground textures unavailable; core retained',error);requestRender();});";
const insertAt = s.indexOf('\n /* 精简版：跳过草/树/花/围栏，仅保留地面材质 */if(!sceneDetails){return;}');
if (insertAt > 0 && s.includes(groundCall)) {
  s = s.slice(0, insertAt) + '\n' + groundCall + s.slice(insertAt);
} else {
  console.log('WARN: ground call not found or insert point missing');
}

await writeFile(FILE, s, 'utf8');
console.log('Minimal ground layer restored. Backup: app.js.minimal-ground-backup');
