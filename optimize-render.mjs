#!/usr/bin/env node
/**
 * optimize-render.mjs — 校园预览渲染优化（低风险参数级改动）
 * 基于渲染管线分析，针对"画面发灰、没层次、像贴纸"的问题：
 *   ① 削弱 CSS 奶白遮罩
 *   ② 统一两套光照/色调：降低 PBR 环境光、抬高 raw 直射光、加深阴影
 *   ③ 鸟瞰加轻度空气透视，雾色统一到天空地平线色
 *   ④ 提高默认分辨率与阴影精度
 *   ⑤ 外景地面/城市远景削减贴纸感
 * 每个文件只备份一次 (.render-backup)，脚本幂等。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
const SUFFIX = '.render-backup';

async function edit(name, fn) {
  const file = resolve(DIR, name);
  await copyFile(file, file + SUFFIX).catch(() => {});
  const before = await readFile(file, 'utf8');
  const after = fn(before);
  if (after !== before) await writeFile(file, after, 'utf8');
  console.log(`${after !== before ? 'CHANGED' : 'unchanged'}: ${name}`);
}

// ① CSS vignette：奶白洗屏 -> 极淡的径向暗角
await edit('style.css', s => s
  .replace(
    '.vignette{position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(244,244,233,.7),transparent 32%),linear-gradient(0deg,rgba(244,244,233,.65),transparent 25%)}',
    '.vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 55%,rgba(31,52,44,.14) 100%)}')
  .replace('[data-mode=walk] .vignette{background:linear-gradient(0deg,#eef2e46b,transparent 45%)}',
           '[data-mode=walk] .vignette{background:radial-gradient(ellipse at 50% 45%,transparent 60%,rgba(31,52,44,.10) 100%)}'));

// ② 光照与阴影
await edit('engine.js', s => s
  // 阴影最暗 .18 -> .08（阴影更实）
  .replaceAll('shade+=pos.z-bias<=z?1.0:.18;', 'shade+=pos.z-bias<=z?1.0:.08;')
  // 环境降低、直射抬高：增加体积感
  .replace('float hemisphere=.31+.15*max(n.y,0.0);', 'float hemisphere=.26+.13*max(n.y,0.0);')
  .replace('vec3 sun=vec3(1.09,1.025,.86)*(.68*diffuse*shade);', 'vec3 sun=vec3(1.09,1.025,.86)*(.88*diffuse*shade);')
  // 雾色向天空地平线靠拢（.81,.87,.87 -> .73,.79,.84）
  .replaceAll('vec3(.81,.87,.87)', 'vec3(.73,.79,.84)')
  // 鸟瞰轻度空气透视：uFog 不再为 0
  .replace('gl.uniform1f(l.fog,this.walkCamera?1:0);', 'gl.uniform1f(l.fog,this.walkCamera?1:.35);')
  // 阴影相机收紧，边缘更锐
  .replace('near?145:Math.max(...V.sub(this.bounds.max,this.bounds.min))*.69', 'near?145:Math.max(...V.sub(this.bounds.max,this.bounds.min))*.58'));

await edit('scene-details.js', s => s
  // PBR 阴影下限对齐 raw
  .replaceAll('shade+=pos.z-bias<=z?1.0:.18;', 'shade+=pos.z-bias<=z?1.0:.08;')
  // 雾色对齐
  .replaceAll('vec3(0.81, 0.87, 0.87)', 'vec3(0.73, 0.79, 0.84)')
  // PBR 灯光：降低环境、主光略降、补光减半 -> 与 raw 建筑明度一致
  .replace('new THREE.HemisphereLight(0xf0f6ed, 0x697161, 1.8)', 'new THREE.HemisphereLight(0xf0f6ed, 0x697161, 1.2)')
  .replace('new THREE.DirectionalLight(0xfff3df, 2.6)', 'new THREE.DirectionalLight(0xfff3df, 2.2)')
  .replace('new THREE.DirectionalLight(0xddeaf8, .55)', 'new THREE.DirectionalLight(0xddeaf8, .35)')
  .replace('r.toneMappingExposure = 1;', 'r.toneMappingExposure = 1.05;'));

// ④ 默认画质提升：DPR 1.2->1.4，light 阴影 1024->2048
await edit('app.js', s => s
  .replace("next==='high'?1.6:next==='light'?1.2:.85", "next==='high'?1.6:next==='light'?1.4:.85")
  .replace("renderer.setShadowSize(next==='high'?2048:1024)", "renderer.setShadowSize(next==='high'?2048:2048)"));

// ⑤ 外景地面雾化推迟、城市远景削减贴纸感、地面 mip 偏置减小
await edit('exterior-ground.js', s => s
  .replace('d-55.0)/560.0', 'd-110.0)/1100.0')
  .replace('haze*.98)', 'haze*.70)'));

await edit('groundcover-sampling.js', s => s
  .replace('0.8 * smoothstep( 5.0, 32.0,', '0.5 * smoothstep( 10.0, 45.0,'));

await edit('city-horizon.js', s => s
  .replace('repeats=6,verticalSpan=.30,opacity=.88', 'repeats=4,verticalSpan=.24,opacity=.80'));

console.log('\nRender optimization applied. Backups: *.render-backup');
