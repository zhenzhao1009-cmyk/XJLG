import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const DIR = fileURLToPath(new URL('.', import.meta.url));
fs.mkdirSync(DIR + 'screenshots/', { recursive: true });
const PORT = 8091;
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
  await sleep(2000);
  // 切到 west-stadium 地标
  const result = await page.evaluate(() => {
    const btn = document.querySelector('.landmark-button[data-id="west-stadium"]');
    if (btn) { btn.click(); return 'clicked west-stadium'; }
    return 'not found; ids=' + [...document.querySelectorAll('.landmark-button')].map(b=>b.dataset.id).join(',');
  });
  console.log(result);
  await sleep(1500);
  // 进入漫游并拉近
  await page.evaluate(() => document.getElementById('walk-mode')?.click());
  await sleep(1500);
  await page.screenshot({ path: DIR + 'screenshots/court.png' });
  console.log('court.png');
  const datasets = await page.evaluate(() => ({...document.getElementById('app').dataset}));
  console.log('datasets:', JSON.stringify({sportsFences:datasets.sportsFences, goals:datasets.goals, perimeterFence:datasets.perimeterFence, sportsFenceObstacles:datasets.sportsFenceObstacles}));
  await browser.close();
} finally { server.kill(); }
