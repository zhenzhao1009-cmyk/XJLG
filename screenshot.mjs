#!/usr/bin/env node
// 本地校园预览截图工具（复用旧分析的 puppeteer-core 与 Chrome）
// 用法：先启动 node serve.mjs 8080，再 node screenshot.mjs
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TARGET_URL = 'http://localhost:8081/';
const OUT = fileURLToPath(new URL('./screenshots/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox', '--window-size=1366,768'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log('title:', await page.title());

  // 等待加载完成（app[data-loaded=true]）
  try {
    await page.waitForSelector('main[data-loaded="true"]', { timeout: 60000 });
    console.log('loaded: yes');
  } catch {
    console.log('loaded: TIMEOUT — still showing loading screen');
    const detail = await page.evaluate(() => ({
      title: document.getElementById('loading-title')?.textContent,
      detail: document.getElementById('loading-detail')?.textContent,
      progress: document.getElementById('progress-text')?.textContent,
    }));
    console.log('loading state:', JSON.stringify(detail));
  }

  await new Promise(r => setTimeout(r, 3000));
  await page.screenshot({ path: OUT + 'aerial.png' });
  console.log('screenshot: screenshots/aerial.png');

  // 切到步行视角
  try {
    await page.click('#walk-mode');
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: OUT + 'walk.png' });
    console.log('screenshot: screenshots/walk.png');
  } catch (e) { console.log('walk mode failed:', e.message); }

  console.log('errors:', errors.length ? errors.slice(0, 10) : 'none');
} finally {
  await browser.close();
}
