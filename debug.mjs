import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox'],
});
const page = await browser.newPage();
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE:', m.text()); });
page.on('pageerror', e => console.log('PAGEERROR:', e.stack || e.message));
await page.goto('http://localhost:8081/', { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 20000));
const state = await page.evaluate(() => ({
  title: document.getElementById('loading-title')?.textContent,
  detail: document.getElementById('loading-detail')?.textContent,
}));
console.log('STATE:', JSON.stringify(state));
await browser.close();
