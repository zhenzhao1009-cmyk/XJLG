import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const OUT = fileURLToPath(new URL('./screenshots/', import.meta.url));
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox', '--window-size=1366,768'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
page.on('console', m => { if (m.type() === 'error') console.log('ERROR:', m.text().slice(0,300)); });
await page.goto('http://localhost:8081/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('main[data-loaded="true"]', { timeout: 60000 });
// 关闭说明对话框
await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
await new Promise(r => setTimeout(r, 1000));
await page.screenshot({ path: OUT + 'walk-view.png' });
console.log('walk-view.png');
// 切鸟瞰
await page.click('#aerial-mode');
await new Promise(r => setTimeout(r, 1500));
await page.screenshot({ path: OUT + 'aerial-view.png' });
console.log('aerial-view.png');
await browser.close();
