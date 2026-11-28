import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const PORT = 8096;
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
  page.on('console', m => { if (m.type() === 'error') console.log('ERROR:', m.text().slice(0,200)); });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main[data-loaded="true"]', { timeout: 60000 });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  await sleep(3000);
  // 打开地图（Tab 或按钮）
  await page.evaluate(() => document.querySelector('.game-minimap')?.click());
  await sleep(2000);
  await page.screenshot({ path: DIR + 'screenshots/tab-map.png' });
  console.log('tab-map.png');
  // 检查地图 canvas 是否加载了图片
  const info = await page.evaluate(() => {
    const c = document.querySelector('.game-overview-canvas');
    return { w: c?.width, h: c?.height, baseReady: !!window.__campusRenderer };
  });
  console.log('map canvas:', JSON.stringify(info));
  await browser.close();
} finally { server.kill(); }
