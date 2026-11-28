import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const PORT = 8093;
const server = spawn('node', ['serve.mjs', String(PORT)], { cwd: DIR, stdio: 'ignore' });
await sleep(1500);
try {
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox', '--window-size=1366,768'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main[data-loaded="true"]', { timeout: 60000 });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  await sleep(1500);
  // 找出所有地标 id，看看有无球场相关地标
  const ids = await page.evaluate(() => [...document.querySelectorAll('.landmark-button')].map(b=>b.dataset.id));
  console.log('landmarks:', ids.join(','));
  // 用地图传送到球场区域（西侧球场大致坐标需要从 navigation 数据确认；先尝试 gymnasium 或 teaching）
  // 鸟瞰模式下用 renderer 聚焦 west-stadium 旁边的球场：直接操作 app 的全局不可行（模块作用域）
  // 用 places-dialog 中的地标
  const btn = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.landmark-button')];
    return all.map(b => ({id:b.dataset.id, name:b.querySelector('.landmark-name')?.textContent}));
  });
  console.log(JSON.stringify(btn));
  await browser.close();
} finally { server.kill(); }
