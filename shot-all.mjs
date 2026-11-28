#!/usr/bin/env node
// 自启动服务器 + 截取漫游/鸟瞰双视角
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const OUT = DIR + 'screenshots/';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8090;
const server = spawn('node', ['serve.mjs', String(PORT)], { cwd: DIR, stdio: 'ignore' });
await sleep(1500);
try {
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox', '--window-size=1366,768'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'error') console.log('ERROR:', m.text().slice(0,300)); });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main[data-loaded="true"]', { timeout: 60000 });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  await sleep(1200);
  await page.screenshot({ path: OUT + 'walk-view.png' });
  console.log('walk-view.png');
  await page.evaluate(() => document.getElementById('aerial-mode')?.click());
  await sleep(1800);
  await page.screenshot({ path: OUT + 'aerial-view.png' });
  console.log('aerial-view.png');
  await browser.close();
} finally { server.kill(); }
