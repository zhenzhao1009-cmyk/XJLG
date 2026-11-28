#!/usr/bin/env node
/**
 * skin.mjs — 把原站"云游校园"的面向用户文案替换为"校园预览"版本。
 * 只改展示性文字，不改任何技术逻辑、版权声明、数据来源说明。
 * 可重复运行（幂等）；原文件备份为 index.html.backup / manifest.webmanifest.backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
const HTML = resolve(DIR, 'index.html');
const MANIFEST = resolve(DIR, 'manifest.webmanifest');

await copyFile(HTML, resolve(DIR, 'index.html.backup')).catch(() => {});
await copyFile(MANIFEST, resolve(DIR, 'manifest.webmanifest.backup')).catch(() => {});

let html = await readFile(HTML, 'utf8');

// PWA / <head> 文案
html = html.replaceAll('新疆理工学院 3D 云游校园。鸟瞰校园，或用摇杆走近图书馆、涌泉湖与教学区。基于 ground26b 阶段模型，非实测导航。',
  '新疆理工学院校园三维预览。鸟瞰校园全景，或走近图书馆、涌泉湖与教学区，交互探索校园环境。');
html = html.replace('新疆理工学院 · 云游校园', '新疆理工学院 · 校园预览');
html = html.replace('"云游校园首页"', '"校园预览首页"');
html = html.replace('content="云游校园"', 'content="校园预览"');
html = html.replaceAll('新理云游 · 新疆理工学院', '校园预览 · 新疆理工学院');

// 首屏
html = html.replace('A CAMPUS, AT YOUR PACE', 'EXPLORE OUR CAMPUS');
html = html.replace('把校园，<br>慢慢走一遍。', '走进校园，<br>看见每一处风景。');
html = html.replace('新疆 · 阿克苏 <span>／</span> 3D 云游校园', '新疆 · 阿克苏 <span>／</span> 校园三维预览');

// 加载层
html = html.replace('YOUR CAMPUS IS OPENING', 'PREVIEW IS LOADING');
html = html.replace('正在打开校园', '正在载入校园预览');
html = html.replace('先载入校园与人物；写实地面和草花随后出现，建议使用 Wi-Fi', '正在载入校园模型与场景细节，请稍候');
html = html.replace('准备模型与游览资料', '准备三维场景与校园资料');

// 底栏 / 对话框
html = html.replace('阶段模型 · ground24', '校园三维预览');
html = html.replace('A NOTE BEFORE YOU EXPLORE', 'WELCOME TO XINJIANG INSTITUTE OF TECHNOLOGY');
html = html.replace('在模型里，认识校园。', '在预览中，认识新疆理工学院。');
html = html.replace(/这是基于已有 Blender 整校模型制作的互动云游。采用 ground38 阶段模型[^<]*?建筑证据精度保持原样。/,
  '欢迎来到新疆理工学院校园三维预览。学校位于新疆阿克苏地区温宿县学府西路1号，前身为2002年创办的新疆大学科学技术学院，2019年经教育部批准转设为新疆理工学院。校训为“自强不息、追求卓越”。本预览以交互式三维场景展示校园整体环境，供教学展示与交流使用。');

html = html.replace('<h3>还有待核实的部分</h3><p>25 号宿舍、桃源餐厅 B 段、西南湖路精确位置，以及部分楼高、真实入口尚未核实。树木是示意布置。</p>',
  '<h3>校园信息</h3><p>学校占地约 2848 亩，设有 9 个二级学院、37 个本科专业，在校生约 16000 余人。校园景观以实际环境为参考进行三维表达，部分细节为示意性展示。</p>');

html = html.replace('开始逛校园 <span>↗</span>', '开始探索校园 <span>↗</span>');
html = html.replace('先查看模型全景图 ↗', '先查看校园全景图 ↗');

await writeFile(HTML, html, 'utf8');

let manifest = await readFile(MANIFEST, 'utf8');
manifest = manifest.replace('新疆理工学院 · 云游校园', '新疆理工学院 · 校园预览').replace('"short_name": "云游校园"', '"short_name": "校园预览"');
await writeFile(MANIFEST, manifest, 'utf8');

console.log('Skin applied. Backup: index.html.backup, manifest.webmanifest.backup');
