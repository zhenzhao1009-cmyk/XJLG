#!/usr/bin/env node
/**
 * skin-dialog.mjs — 把 info 对话框从 5000+ 字符的开发者笔记替换为面向访客的清爽版本。
 * 幂等；备份 index.html.skin-dialog-backup。
 */
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FILE = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname, 'index.html');
await copyFile(FILE, FILE + '.skin-dialog-backup').catch(() => {});
let html = await readFile(FILE, 'utf8');

const NEW = `<dialog id="info-dialog"><button class="dialog-close" aria-label="关闭说明">×</button>
<h2>校园模型说明</h2>
<p>这里是一份可交互的校园三维预览：你可以从空中俯瞰校园全貌，也可以走进其中，沿路经过图书馆、涌泉湖、教学区与运动场。欢迎慢慢逛。</p>
<div class="note-grid"><section><h3>怎么游览</h3>
<p><strong>鸟瞰</strong>：拖动旋转视角，滚轮或双指缩放，右键拖动平移；点击建筑可查看详情并跳转。<br>
<strong>漫游</strong>：轻推摇杆步行，推满慢跑；点「快速跑」可加速；右侧拖动环视。<br>
<strong>电脑</strong>：WASD / 方向键移动，按住 Shift 加速，E 上下车；点击画面锁定鼠标后转动视角，左键出拳；Tab 打开地图选择落脚点，Esc 释放鼠标。<br>
<strong>手机</strong>：横屏体验更佳；点小地图展开后可选择落脚点。</p>
</section><section><h3>关于这份预览</h3>
<p>本预览为校园环境的示意性三维表达，供教学展示与交流使用。场景中的建筑、道路与景观为模型化呈现，部分尺寸、树位与设施细节为示意估计，并非测绘成果，不用于实地导航、无障碍判断或施工依据。学校实际建筑与设施请以校方公开信息为准。</p>
<p>预览可离线运行。多人联机为可选功能，需要连接原服务；连接失败时仍可完整单人游览。</p>
</section></div>
<p class="notice">建议横屏或使用较新浏览器。低性能设备可点右下角 ◐ 切换省电画质。</p>
<details><summary>素材来源与许可</summary>
<p>三维引擎：Three.js（MIT）。人物模型：Microsoft Rocketbox（MIT）。枫树模型：LOLIPOP（CC BY 4.0）。草地与部分贴图：Poly Haven（CC0）。格斗动作：CMU Graphics Lab 动捕、Quaternius（CC0）。校园模型及场景配置为原项目自制，仅用于本预览展示。完整来源说明见 <code>assets/</code> 内各 SOURCE / LICENSE 文件。</p>
</details>
<button class="primary dialog-close-action">开始探索校园 <span>↗</span></button></dialog>`;

const re = /<dialog id="info-dialog">[\s\S]*?<\/dialog>/;
if (!re.test(html)) throw new Error('info-dialog not found');
html = html.replace(re, NEW);
await writeFile(FILE, html, 'utf8');
console.log('Info dialog rewritten. Backup: index.html.skin-dialog-backup');
