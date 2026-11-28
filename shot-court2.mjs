import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const PORT = 8092;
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
  // 鸟瞰模式，点体育场地标聚焦（choosePlace 会把镜头对准建筑）
  await page.evaluate(() => document.querySelector('.landmark-button[data-id="west-stadium"]')?.click());
  await sleep(2000);
  // 拉近
  await page.evaluate(() => { for(let i=0;i<5;i++) document.getElementById('zoom-in')?.click(); });
  await sleep(1500);
  await page.screenshot({ path: DIR + 'screenshots/court-aerial.png' });
  console.log('court-aerial.png');
  await browser.close();
} finally { server.kill(); }
