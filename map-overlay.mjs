#!/usr/bin/env node
/**
 * map-overlay.mjs — 把 Tab 地图的底图换成 3D 正俯视渲染图 (assets/campus-map.png)。
 * 保持原有坐标变换/点击传送逻辑不变；PNG 异步加载后覆盖矢量底图，失败则保留矢量图兜底。
 * 幂等；备份 game-hud.js.map-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'game-hud.js');
await copyFile(FILE, FILE + '.map-backup').catch(() => {});
let s = await readFile(FILE, 'utf8');

// 在 createBaseMap 的 return 前插入 PNG 叠加
const old = `  ctx.strokeStyle=PALETTE.boundary;ctx.lineWidth=1.3;ctx.setLineDash([5,5]);ctx.beginPath();for(const p of n.boundary)polygonPath(ctx,p,t);ctx.stroke();
  return {image,transform:t,bounds};`;
const neu = `  ctx.strokeStyle=PALETTE.boundary;ctx.lineWidth=1.3;ctx.setLineDash([5,5]);ctx.beginPath();for(const p of n.boundary)polygonPath(ctx,p,t);ctx.stroke();
  // 3D 正俯视渲染底图（异步加载后覆盖矢量示意图；失败保留矢量兜底）
  if(!image.dataset.photoRequested){image.dataset.photoRequested='1';
    const photo=new Image();photo.onload=()=>{
      const c=image.getContext('2d');c.clearRect(0,0,width,height);
      c.fillStyle=PALETTE.outside;c.fillRect(0,0,width,height);
      c.drawImage(photo,0,0,width,height);
    };
    photo.src=new URL('./assets/campus-map.png',import.meta.url).href;
  }
  return {image,transform:t,bounds};`;

if (!s.includes('mapPhotoInstalled')) {
  if (!s.includes(old)) throw new Error('insertion point not found');
  s = s.replace(old, neu);
  await writeFile(FILE, s, 'utf8');
  console.log('Map photo overlay installed. Backup: game-hud.js.map-backup');
} else console.log('already installed');
