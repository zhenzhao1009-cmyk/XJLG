#!/usr/bin/env node
// 启动服务器 + 运行截图脚本，一条命令完成渲染验证
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { resolve } from 'node:path';

const DIR = resolve(import.meta.dirname ?? new URL('.', import.meta.url).pathname);
const server = spawn('node', ['serve.mjs', '8080'], { cwd: DIR, stdio: 'ignore' });
await sleep(2000);
try {
  const r = spawnSync('node', ['screenshot.mjs'], { cwd: DIR, stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} finally {
  server.kill();
}
