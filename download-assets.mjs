#!/usr/bin/env node
/**
 * extract-assets.mjs — 下载 campus.sayqz.com（云游校园）全部已枚举资产到指定目录。
 *
 * 无第三方依赖，需 Node >= 18（使用全局 fetch / crypto.webcrypto-free 的 node:crypto）。
 *
 * 用法：
 *   node extract-assets.mjs --out <dir> [选项]
 *
 * 选项：
 *   --out <dir>          必填。输出目录（相对或绝对路径均可），资产按清单中的相对路径落盘。
 *   --manifest <file>    可选。读取 asset-manifest.json；支持 {assets:[...]} 或纯数组两种形态，
 *                        条目字段兼容 {url|u, local_path|p, bytes|b, sha256|s}。给出时优先于内联列表。
 *   --force              已有文件也重新下载（默认：sha256 相符则跳过）。
 *   --dry-run            只列出将要处理/下载的条目，不发起任何网络请求。
 *   --concurrency <n>    并发数，默认 3，硬上限 3。
 *   --delay <ms>         每个请求结束后的礼让等待，默认 200 ms；传 0 关闭。
 *   --timeout <ms>       单请求超时，默认 180000。
 *   --retries <n>        失败重试次数，默认 2（即最多 3 次尝试）。
 *   -h, --help           显示帮助。
 *
 * 退出码：0 全部成功（或 dry-run）；1 有失败条目；2 参数错误。
 *
 * 说明：CDN 条目在内联清单中 sha256 为 null（枚举时仅做了 HEAD），此时仅核对字节数；
 *      本地条目带 sha256，落盘后会强校验。
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

/* ============================ 内联资产列表（由 asset-manifest.json 生成） ============================ */
// o=origin  p=输出相对路径  b=期望字节(null=未知)  s=期望 sha256(null=不校验)  u=下载 URL
const INLINE_ASSETS = [
  { o: "cdn", p: "cdn/20261015-g24-r8-scene/flower-details.glb", b: 14425272, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g24-r8-scene/flower-details.glb" },
  { o: "cdn", p: "cdn/20261015-g24-r8-scene/sky.jpg", b: 268258, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g24-r8-scene/sky.jpg" },
  { o: "cdn", p: "cdn/20261015-g33-leaf-assets-v1/groundcover-placements.json", b: 2567990, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g33-leaf-assets-v1/groundcover-placements.json" },
  { o: "cdn", p: "cdn/20261015-g33-leaf-assets-v1/groundcover-prototypes.glb", b: 7706728, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g33-leaf-assets-v1/groundcover-prototypes.glb" },
  { o: "cdn", p: "cdn/20261015-g36-r16-stadium/stadium.glb", b: 1157132, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g36-r16-stadium/stadium.glb" },
  { o: "cdn", p: "cdn/20261015-g37-r17-courts-rotation/sports-courts.glb", b: 3780216, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g37-r17-courts-rotation/sports-courts.glb" },
  { o: "cdn", p: "cdn/20261015-g38-r20-fullshore/campus-core.glb", b: 34892088, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g38-r20-fullshore/campus-core.glb" },
  { o: "cdn", p: "cdn/20261015-g38-r20-fullshore/landscape-textures.glb", b: 33772760, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g38-r20-fullshore/landscape-textures.glb" },
  { o: "cdn", p: "cdn/20261015-g38-r21-neargrass/bermuda-green4-edgepad.glb", b: 5693260, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g38-r21-neargrass/bermuda-green4-edgepad.glb" },
  { o: "cdn", p: "cdn/20261015-g39-r22-localshrubs/local-shrubs.glb", b: 1435596, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-g39-r22-localshrubs/local-shrubs.glb" },
  { o: "cdn", p: "cdn/20261015-r23-mapletrees/maple-author-lods-edgepad.glb", b: 9535168, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r23-mapletrees/maple-author-lods-edgepad.glb" },
  { o: "cdn", p: "cdn/20261015-r24-volumegrass/curved-grass-cover-lods-edgepad.glb", b: 2742572, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r24-volumegrass/curved-grass-cover-lods-edgepad.glb" },
  { o: "cdn", p: "cdn/20261015-r25-fullviewgrass/grass-fullview-proxy-tiles.glb", b: 1953844, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r25-fullviewgrass/grass-fullview-proxy-tiles.glb" },
  { o: "cdn", p: "cdn/20261015-r29-parcel-fences/lotus-parcel-fences.glb", b: 4687428, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r29-parcel-fences/lotus-parcel-fences.glb" },
  { o: "cdn", p: "cdn/20261015-r30b-flag-direction/national-flagpole.glb", b: 202292, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r30b-flag-direction/national-flagpole.glb" },
  { o: "cdn", p: "cdn/20261015-r32-lakeside-walkway/lakeside-brick-pbr.glb", b: 7955140, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r32-lakeside-walkway/lakeside-brick-pbr.glb" },
  { o: "cdn", p: "cdn/20261015-r32-lakeside-walkway/lakeside-walkway-core.glb", b: 2939576, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r32-lakeside-walkway/lakeside-walkway-core.glb" },
  { o: "cdn", p: "cdn/20261015-r33-tall-perimeter/campus-tall-perimeter.glb", b: 17984784, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r33-tall-perimeter/campus-tall-perimeter.glb" },
  { o: "cdn", p: "cdn/20261015-r36e-wooden-bridge/wooden-bridge-core.glb", b: 4776132, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r36e-wooden-bridge/wooden-bridge-core.glb" },
  { o: "cdn", p: "cdn/20261015-r36e-wooden-bridge/wooden-bridge-pbr.glb", b: 10461072, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r36e-wooden-bridge/wooden-bridge-pbr.glb" },
  { o: "cdn", p: "cdn/20261015-r37-combat/combat-clips.json", b: 2076221, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-r37-combat/combat-clips.json" },
  { o: "cdn", p: "cdn/20261015-rocketbox-adult09-v1/rocketbox-adult09.glb", b: 30531436, s: null, u: "https://cdn.sayqz.com/campus-tour/20261015-rocketbox-adult09-v1/rocketbox-adult09.glb" },
  { o: "cdn", p: "cdn/city-horizon-v1/city-horizon.webp", b: 95952, s: null, u: "https://cdn.sayqz.com/campus-tour/city-horizon-v1/city-horizon.webp" },
  { o: "local", p: "app-icon-192.png", b: 18344, s: "fcec024ad8f2e5cccdd672c77b22a5cdfea9706b67ba6f064b79376ff1713ed6", u: "https://campus.sayqz.com/app-icon-192.png" },
  { o: "local", p: "app-icon-512.png", b: 102081, s: "a203713e7d5ee6235b1939cf263e4aa96472506a6f89a5e564e901c1779d5759", u: "https://campus.sayqz.com/app-icon-512.png" },
  { o: "local", p: "app-icon.png", b: 16384, s: "5d8b26fdf937c41617483bcd24b31ad96bdfb7e68f0341fa83df8c00193a4ad1", u: "https://campus.sayqz.com/app-icon.png" },
  { o: "local", p: "assets/campus_adult09_walk_jog_run.glb", b: 552, s: "a980b60a8922f510d2da527e74ec9443a57dcc65444dbd6a3ae87dceb28090eb", u: "https://campus.sayqz.com/assets/campus_adult09_walk_jog_run.glb" },
  { o: "local", p: "assets/campus-info.json", b: 413620, s: "e78656102524cb254e565063326484d76648ae090e202efdedb4c2b224bfbc0e", u: "https://campus.sayqz.com/assets/campus-info.json" },
  { o: "local", p: "assets/campus-logo-lockup.png", b: 214603, s: "dad83c93207fa578b8540f9b73806bbdce0b781c40a3bb9f2ff49d9bbf15dcd1", u: "https://campus.sayqz.com/assets/campus-logo-lockup.png" },
  { o: "local", p: "assets/campus-logo-mark.png", b: 39976, s: "a436a6cd69b31bedf0b9d2fbe0cc880b944c665f525ccc16929e187e68b0b696", u: "https://campus.sayqz.com/assets/campus-logo-mark.png" },
  { o: "local", p: "assets/campus-overview.jpg", b: 1213989, s: "67ee87b5041e00eed1df30b85cb1047f48ead996d757dd402d83190a450ae352", u: "https://campus.sayqz.com/assets/campus-overview.jpg" },
  { o: "local", p: "assets/CITY-HORIZON-SOURCE.json", b: 1047, s: "1f226df0773b3608a87c6d64ba5bf8e6bd8390de8e05dc9d34a2ab9e7faaab04", u: "https://campus.sayqz.com/assets/CITY-HORIZON-SOURCE.json" },
  { o: "local", p: "assets/COMBAT-LICENSES.txt", b: 1841, s: "77ebba61868a31cd61596461c2b559aea43b2fe81d15e87e0f6016f1ca7c334f", u: "https://campus.sayqz.com/assets/COMBAT-LICENSES.txt" },
  { o: "local", p: "assets/exterior-ground.json", b: 22970, s: "973ebad314bb7a61c2fa30dcff3a1d5e44a3e5e6df87ef6c82146c44f2b1075b", u: "https://campus.sayqz.com/assets/exterior-ground.json" },
  { o: "local", p: "assets/fullview-grass-contract.json", b: 3569, s: "d5b17c5ac6b58fe66ed651c96791c19439a1dae6f118ac782eef6bc9c90354ce", u: "https://campus.sayqz.com/assets/fullview-grass-contract.json" },
  { o: "local", p: "assets/FULLVIEW-GRASS-SOURCE.json", b: 6028, s: "aa164f8df9d767652b065faa38baa57ec6342aecb132d4b15069e790eb584e0f", u: "https://campus.sayqz.com/assets/FULLVIEW-GRASS-SOURCE.json" },
  { o: "local", p: "assets/goals-collision.json", b: 54784, s: "0ed5056f96de6b2a795cd201d3417bb0d855a1b624131b02d66cfbecb9a82d34", u: "https://campus.sayqz.com/assets/goals-collision.json" },
  { o: "local", p: "assets/lakeside-walkway-contract.json", b: 1634890, s: "ddef58edbdf56b1fa8469eeaa301e9b8ef50adafc9d15efcf1994a5f995d5f5f", u: "https://campus.sayqz.com/assets/lakeside-walkway-contract.json" },
  { o: "local", p: "assets/library-flowerground-info.json", b: 5197, s: "5c4122860b15ae45e56594066b0cddd3ebb0a88a029426b722c236ba80e87162", u: "https://campus.sayqz.com/assets/library-flowerground-info.json" },
  { o: "local", p: "assets/LICENSE-Microsoft-Rocketbox.txt", b: 1066, s: "17474e386e0b9e1a700cc3d06b2b0882a2c376d9c6b49c7f8274409b8f8d2352", u: "https://campus.sayqz.com/assets/LICENSE-Microsoft-Rocketbox.txt" },
  { o: "local", p: "assets/lotus-enclosure-contract.json", b: 3677, s: "3d49fd05d4cadda1140f17a9c68c1c1db6124cfc4ac26d984e6caf17e726a8f4", u: "https://campus.sayqz.com/assets/lotus-enclosure-contract.json" },
  { o: "local", p: "assets/lotus-enclosure-navigation.json", b: 17655, s: "aef1681adc4e1ef881ef781aa7785be393a796782943907f5dc7ea3b47177518", u: "https://campus.sayqz.com/assets/lotus-enclosure-navigation.json" },
  { o: "local", p: "assets/MAPLE-ATTRIBUTION.txt", b: 966, s: "002083378fac316a675c5c356c6df12947300454dfeadf17c071264ac0decfa5", u: "https://campus.sayqz.com/assets/MAPLE-ATTRIBUTION.txt" },
  { o: "local", p: "assets/MAPLE-SOURCE.json", b: 6763, s: "24e6ce80a220569fee3404c34726ea32129b198aa086dcdc3d73b45aca9cb3b7", u: "https://campus.sayqz.com/assets/MAPLE-SOURCE.json" },
  { o: "local", p: "assets/national-flag-contract.json", b: 6676, s: "16b2656dff6dfdd7d5eca41fbbc2d47ef4c51833860e9985eabace4b24b4faa8", u: "https://campus.sayqz.com/assets/national-flag-contract.json" },
  { o: "local", p: "assets/navigation.json", b: 374745, s: "24ded22de2af4b23533c36d9485bd06a0d8212baf6530845c5490ba0fb293592", u: "https://campus.sayqz.com/assets/navigation.json" },
  { o: "local", p: "assets/perimeter-contract.json", b: 12907, s: "e3b12bce1999156b617c469b793539ebabc2968f5612a587fb3b1900fbecfab3", u: "https://campus.sayqz.com/assets/perimeter-contract.json" },
  { o: "local", p: "assets/perimeter-navigation.json", b: 13913, s: "737aedffcb55842132e756effd2ea7092c9d241ccb5ba04ea56474a5f871e19e", u: "https://campus.sayqz.com/assets/perimeter-navigation.json" },
  { o: "local", p: "assets/ROCKETBOX-SOURCE.txt", b: 2041, s: "5ef510be486bc344de43f9e2fd70f5676d2f645d802143de172b86e0b0042678", u: "https://campus.sayqz.com/assets/ROCKETBOX-SOURCE.txt" },
  { o: "local", p: "assets/SCENE-ASSETS-SOURCE.txt", b: 8160, s: "a1b4a8b8be1f97cb124fa72e45c364240d663d00023fe731e9652ad5ce989037", u: "https://campus.sayqz.com/assets/SCENE-ASSETS-SOURCE.txt" },
  { o: "local", p: "assets/shrub-navigation.json", b: 58165, s: "a627b82d2866672dd02d03eaaf96d4bde9436ab86ba6ee37a4c2872f814ccfa2", u: "https://campus.sayqz.com/assets/shrub-navigation.json" },
  { o: "local", p: "assets/trees.json", b: 28749, s: "96e33402268e104f33b802618fd615e3be4ccff73dee5d3d0d1766b1bee6509f", u: "https://campus.sayqz.com/assets/trees.json" },
  { o: "local", p: "assets/VOLUME-GRASS-ATTRIBUTION.txt", b: 1500, s: "b84883e03b429cd0fa1ede35aed7f541d0cb77ac422be7bf571b58ea16f2a7d3", u: "https://campus.sayqz.com/assets/VOLUME-GRASS-ATTRIBUTION.txt" },
  { o: "local", p: "assets/volume-grass-boundary.json", b: 2036, s: "510ff92b5b4a78fa19fcba51293207516b9e6f63402361b0685f4d02f7b21d96", u: "https://campus.sayqz.com/assets/volume-grass-boundary.json" },
  { o: "local", p: "assets/VOLUME-GRASS-SOURCE.json", b: 37331, s: "f86267aad99db59155999607908c5ec46a77895a9c592331dcfcd7838bd64fb3", u: "https://campus.sayqz.com/assets/VOLUME-GRASS-SOURCE.json" },
  { o: "local", p: "assets/west-sports-navigation.json", b: 160296, s: "384f12b54d263a6b539aee2281a3e76f1ffefe9f7cf5f54a3580fe47ab2c8206", u: "https://campus.sayqz.com/assets/west-sports-navigation.json" },
  { o: "local", p: "assets/wooden-bridge-contract.json", b: 631578, s: "f60d0e77ed667a163efc9bd865d61e70ef7e20a57b5fc56fcc1df26d8b47571c", u: "https://campus.sayqz.com/assets/wooden-bridge-contract.json" },
  { o: "local", p: "favicon-32.png", b: 1238, s: "81806c4f365503e5e37056c8eb04c5c81f87ec4291eddea0ee6fbe8dd5d41ea6", u: "https://campus.sayqz.com/favicon-32.png" },
  { o: "local", p: "favicon.svg", b: 4455, s: "e7abcecca3dc85efc639f0c0c86c337265539784da27457dd024b522e75db872", u: "https://campus.sayqz.com/favicon.svg" },
  { o: "local", p: "manifest.webmanifest", b: 599, s: "b96bbedbd7b7650f6a9b2cae46e873fdf3272901c4bda2ae2fe3086c6d6d7d54", u: "https://campus.sayqz.com/manifest.webmanifest" },
];
/* ================================================================================================ */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_CONCURRENCY = 3;

/* ------------------------------------ 参数解析 ------------------------------------ */
function parseArgs(argv) {
  const o = { out: null, manifest: null, force: false, dryRun: false, concurrency: 3, delay: 200, timeout: 180000, retries: 2 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) fail(`缺少参数值: ${a}`); return v; };
    switch (a) {
      case '--out': case '-o': o.out = next(); break;
      case '--manifest': case '-m': o.manifest = next(); break;
      case '--force': case '-f': o.force = true; break;
      case '--dry-run': o.dryRun = true; break;
      case '--concurrency': case '-c': o.concurrency = Math.min(MAX_CONCURRENCY, Math.max(1, Number(next()) || 1)); break;
      case '--delay': o.delay = Math.max(0, Number(next()) || 0); break;
      case '--timeout': o.timeout = Math.max(1000, Number(next()) || 180000); break;
      case '--retries': o.retries = Math.max(0, Number(next()) || 0); break;
      case '-h': case '--help': usage(0); break;
      default: fail(`未知参数: ${a}`);
    }
  }
  return o;
}
function usage(code) {
  console.log(`extract-assets.mjs — 下载已枚举的云游校园资产（Node >= 18，无依赖）

用法:
  node extract-assets.mjs --out <dir> [--manifest <file>] [--force] [--dry-run]
                          [--concurrency 1..3] [--delay ms] [--timeout ms] [--retries n]

示例:
  node extract-assets.mjs --out ./campus-assets --dry-run
  node extract-assets.mjs --out ./campus-assets
  node extract-assets.mjs --out ./campus-assets --force
  node extract-assets.mjs --out ./campus-assets --manifest ./asset-manifest.json`);
  process.exit(code);
}
function fail(msg) { console.error(`错误: ${msg}`); process.exit(2); }

/* ------------------------------------ 清单装载 ------------------------------------ */
const FIELD = { url: ['url', 'u'], path: ['local_path', 'path', 'p'], bytes: ['bytes', 'b'], sha: ['sha256', 's'], origin: ['origin', 'o'] };
const pick = (obj, keys) => { for (const k of keys) if (obj[k] !== undefined) return obj[k]; return undefined; };

function normalize(entry, index) {
  const url = pick(entry, FIELD.url);
  if (!url || typeof url !== 'string') throw new Error(`第 ${index + 1} 条缺少 url`);
  const rawPath = pick(entry, FIELD.path);
  // 默认落盘路径：local → assets/<basename 或完整相对路径>；cdn → cdn/<host 后的路径>
  let rel = rawPath;
  if (!rel) {
    const u = new URL(url);
    rel = u.hostname.includes('cdn.')
      ? 'cdn/' + u.pathname.replace(/^\/+/, '').replace(/^campus-tour\//, '')
      : u.pathname.replace(/^\/+/, '') || 'index';
  }
  // 防御：去掉绝对路径与 ..，避免写到输出目录之外
  rel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (rel.split('/').some(seg => seg === '..')) throw new Error(`第 ${index + 1} 条路径含 ..，已拒绝: ${rel}`);
  return {
    origin: pick(entry, FIELD.origin) || (url.includes('cdn.') ? 'cdn' : 'local'),
    url,
    rel,
    bytes: pick(entry, FIELD.bytes) ?? null,
    sha256: pick(entry, FIELD.sha) ?? null,
  };
}

async function loadList(opts) {
  if (opts.manifest) {
    const raw = await readFile(opts.manifest, 'utf8');
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed.assets || parsed.files || parsed.entries);
    if (!Array.isArray(arr)) throw new Error('--manifest 里找不到 assets/files/entries 数组');
    console.error(`[i] 从清单读取 ${arr.length} 条: ${opts.manifest}`);
    return arr.map(normalize);
  }
  return INLINE_ASSETS.map(normalize);
}

/* ------------------------------------ 工具 ------------------------------------ */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const human = n => n === null || n === undefined ? '?' : `${n.toLocaleString('en-US')} B`;
const sha256hex = buf => createHash('sha256').update(buf).digest('hex');
async function fileSize(p) { try { return (await stat(p)).size; } catch { return null; } }

async function fetchWithRetry(url, timeout, retries) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr;
}

/* ------------------------------------ 单条处理 ------------------------------------ */
async function handle(entry, opts, state) {
  const dest = join(opts.out, entry.rel);
  const tag = `[${entry.origin}] ${entry.rel}`;

  if (opts.dryRun) {
    state.planned.push(entry);
    console.log(`DRY  ${tag}  <- ${entry.url}  ${entry.bytes ? human(entry.bytes) : ''}`);
    return;
  }

  const existing = await fileSize(dest);
  if (existing !== null && !opts.force) {
    if (entry.sha256) {
      const got = sha256hex(await readFile(dest));
      if (got === entry.sha256) {
        state.skipped.push(entry);
        console.log(`SKIP ${tag}  (sha256 已符)`);
        return;
      }
      console.log(`REDO ${tag}  (sha256 不符，重下)`);
    } else if (entry.bytes === null || existing === entry.bytes) {
      state.skipped.push(entry);
      console.log(`SKIP ${tag}  (字节数已符 ${human(existing)})`);
      return;
    } else {
      console.log(`REDO ${tag}  (字节 ${existing} != ${entry.bytes}，重下)`);
    }
  }

  try {
    const buf = await fetchWithRetry(entry.url, opts.timeout, opts.retries);
    if (entry.bytes !== null && buf.length !== entry.bytes) {
      throw new Error(`字节数不符: 期望 ${entry.bytes}, 实际 ${buf.length}`);
    }
    if (entry.sha256) {
      const got = sha256hex(buf);
      if (got !== entry.sha256) throw new Error(`sha256 不符: 期望 ${entry.sha256}, 实际 ${got}`);
    }
    await mkdir(dirname(dest), { recursive: true });
    const tmp = `${dest}.part`;
    await writeFile(tmp, buf);
    await rename(tmp, dest);
    state.done.push({ entry, bytes: buf.length });
    console.log(`OK   ${tag}  ${human(buf.length)}${entry.sha256 ? '  sha256 ok' : ''}`);
  } catch (e) {
    await rm(`${dest}.part`, { force: true }).catch(() => { });
    state.failed.push({ entry, error: e.message });
    console.log(`FAIL ${tag}  ${e.message}`);
  } finally {
    if (opts.delay) await sleep(opts.delay);
  }
}

/* ------------------------------------ 主流程 ------------------------------------ */
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.out) usage(2);
  opts.out = isAbsolute(opts.out) ? opts.out : resolve(process.cwd(), opts.out);

  let list;
  try { list = await loadList(opts); } catch (e) { fail(e.message); }
  if (!list.length) fail('资产列表为空');

  const local = list.filter(x => x.origin === 'local').length;
  console.log(`[*] 目标目录: ${opts.out}`);
  console.log(`[*] 条目 ${list.length}（local ${local} / cdn ${list.length - local}），并发 ${opts.dryRun ? 0 : opts.concurrency}，重试 ${opts.retries}${opts.force ? '，--force 强制重下' : ''}`);

  if (!opts.dryRun) await mkdir(opts.out, { recursive: true });

  const state = { planned: [], done: [], skipped: [], failed: [] };
  const queue = list.slice();
  const workers = Array.from({ length: opts.dryRun ? 1 : opts.concurrency }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (item) await handle(item, opts, state);
    }
  });
  await Promise.all(workers);

  const bytes = state.done.reduce((s, x) => s + x.bytes, 0);
  console.log('\n================ 汇总 ================');
  if (opts.dryRun) {
    console.log(`计划处理 ${state.planned.length} 条，期望字节合计 ${human(state.planned.reduce((s, x) => s + (x.bytes || 0), 0))}（dry-run 未发起请求）`);
  } else {
    console.log(`新下载 ${state.done.length} 条 / ${human(bytes)}`);
    console.log(`跳过   ${state.skipped.length} 条`);
    console.log(`失败   ${state.failed.length} 条`);
    if (state.failed.length) {
      for (const f of state.failed) console.log(`  - ${f.entry.rel}: ${f.error}`);
      process.exit(1);
    }
  }
}

main().catch(e => { console.error(`未捕获错误: ${e.stack || e.message}`); process.exit(1); });
