#!/usr/bin/env node
// 用 8081 端口启动服务器 + 截图，避开 8080 上可能残留的旧进程
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
const PORT = 8081;
const server = spawn('node', ['serve.mjs', String(PORT)], { cwd: DIR, stdio: 'ignore' });
await sleep(2000);
try {
  // 临时改截图脚本的 URL
  const shot = resolve(DIR, 'screenshot.mjs');
  const orig = await readFile(shot, 'utf8');
  const patched = orig.replace(/http:\/\/localhost:\d+\//, `http://localhost:${PORT}/`);
  await writeFile(shot, patched, 'utf8');
  const r = spawnSync('node', ['screenshot.mjs'], { cwd: DIR, stdio: 'inherit' });
  await writeFile(shot, orig, 'utf8');
  process.exitCode = r.status ?? 1;
} finally {
  server.kill();
}
