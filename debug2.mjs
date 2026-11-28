import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox'],
});
const page = await browser.newPage();
page.on('console', m => console.log('CONSOLE['+m.type()+']:', m.text().slice(0,300)));
page.on('pageerror', e => console.log('PAGEERROR:', (e.stack||e.message).slice(0,500)));
page.on('requestfailed', r => console.log('REQFAILED:', r.url().slice(-80), r.failure()?.errorText));
page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(-80)); });
await page.goto('http://localhost:8090/', { waitUntil: 'domcontentloaded' });
for (const sec of [3, 5, 10, 15, 25]) {
  await new Promise(r => setTimeout(r, sec * 1000));
  const state = await page.evaluate(() => ({
    title: document.getElementById('loading-title')?.textContent,
    progress: document.getElementById('progress-text')?.textContent,
    loaded: document.getElementById('app')?.dataset.loaded,
    meshes: document.getElementById('app')?.dataset.meshes,
  }));
  console.log(`T+${sec}s:`, JSON.stringify(state));
  if (state.loaded === 'true') break;
}
await browser.close();
