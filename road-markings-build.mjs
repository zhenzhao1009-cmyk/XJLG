#!/usr/bin/env node
// Generate paint from the horizontal faces of the modeled carriageways.
// Usage: node road-markings-build.mjs [--out assets/road-markings.json] [--png preview.png]
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const coreFile = new URL('./assets/cdn/20261015-g38-r20-fullshore/campus-core.glb', import.meta.url);
const perimeterFile = new URL('./assets/cdn/20261015-r33-tall-perimeter/campus-tall-perimeter.glb', import.meta.url);
const defaultOutput = fileURLToPath(new URL('./assets/road-markings.json', import.meta.url));
const nav = JSON.parse(fs.readFileSync(new URL('./assets/navigation.json', import.meta.url), 'utf8'));
const angle = -nav.siteToWorld.rotationDegrees * Math.PI / 180;
const cos = Math.cos(angle), sin = Math.sin(angle);
const toSite = ([x, , z]) => [cos * x + sin * z, -sin * x + cos * z];
const toWorld = ([x, z], y) => [cos * x - sin * z, y, sin * x + cos * z];
const NETWORK = 'Road network';
const LIBRARY = 'xjit-library-ground-';
const NE_ACCESS = 'xjit-perimeter-northeast-main-access';
const HEATING_ROAD = 'xjit-east-heating-bounded-road';
const SOUTH_AXIS = 'xjit-south-axis-source-ground';
const CENTER = {width: .15, dash: 3, period: 9, minRoadWidth: 5.2, color: [.78, .60, .10, 1]};
const EDGE = {width: .12, setback: .45, minRoadWidth: 4, color: [.86, .86, .82, 1]};
const LIFT = .02;
const MAX_ROAD_WIDTH = 16;
const STATION_STEP = 2;
const EPS = .002;

// Approximate axes in the campus site frame. The plan and aerial reference identify
// vehicle corridors and junction openings. Each axis selects the connected strip
// on the actual GLB surface, which supplies the position of every paint edge.
const corridors = [
  ['west-perimeter', NETWORK, [[-453,468],[-679.62,463.01],[-668.8,-214.68],[-445,-208.4]]],
  ['northwest-link', NETWORK, [[-422,-208.4],[-271,-209.4],[-235,-221.4]]],
  ['northwest-diagonal', NETWORK, [[-211,-229.6],[-92,-270.5]]],
  ['west-dormitories-north', NETWORK, [[-433,-197],[-438,143]]],
  ['west-dormitories-south', NETWORK, [[-438,160],[-441,457]]],
  ['west-teaching-upper', NETWORK, [[-223,-216],[-224.7,-99]]],
  ['west-teaching-lower', NETWORK, [[-224.8,-85],[-224.7,7]]],
  ['west-stadium-east', 'xjit-west-sports-east-road-pdf6630-6626-6627-v1', [[-223,193],[-225,389]]],
  ['west-of-lotus-plaza', NETWORK, [[-178,182],[-70,224],[-48,224]]],
  ['library-north', LIBRARY + 'north_design_road', [[-66,-278.4],[102,-277.9]]],
  ['library-west', LIBRARY + 'west_8m_road', [[-76.5,-257],[-76.5,-152]]],
  ['library-east', LIBRARY + 'east_8m_road', [[111.6,-257],[111.6,-151]]],
  ['library-southwest-outside', LIBRARY + 'south_14m_road', [[-120,-135],[-87,-135]]],
  ['library-southwest', LIBRARY + 'south_14m_road', [[-66,-134.8],[-33,-134.7]]],
  ['library-southeast', LIBRARY + 'south_14m_road', [[68,-134.2],[101,-134.1]]],
  ['library-southeast-outside', LIBRARY + 'south_14m_road', [[123,-134],[165,-133.9]]],
  ['north-lake-to-taoyuan', NETWORK, [[218,-278.4],[359.8,-280.1],[495,-230.6]]],
  ['east-dormitories-loop', NETWORK, [[510,-237],[549.78,-322.84],[690.39,-326.12],[689.4,-261.16],[670,-225.8],[670.7,-214]]],
  ['east-junction-to-gate', NETWORK, [[519,-220],[551.3,-203.8],[659,-203.4]]],
  ['east-gate-internal-approach', NETWORK, [[683,-203.1],[701,-203.2]]],
  ['east-lake-north', NETWORK, [[504.8,-214],[503.7,-158]]],
  ['east-lake-middle', NETWORK, [[503.6,-132],[502.6,-86]]],
  ['east-lake-south', NETWORK, [[499.9,77],[497.6,213]]],
  ['administration', 'lakeside-admin-access-road', [[388,-146],[488,-146.4]]],
  ['east-of-lotus-plaza', NETWORK, [[84,224.2],[368,224.3]]],
  ['east-of-lake-crossing', NETWORK, [[423,224.5],[485,224.4]]],
  ['east-perimeter-north', [NETWORK, HEATING_ROAD], [[669.6,-192],[670,-184.6],[692,-154.2],[687.4,83],[687.5,214]]],
  ['east-perimeter-south', [NETWORK, HEATING_ROAD], [[687.6,236],[687.5,283],[682.8,291],[680,466]]],
  ['south-axis-west-north', SOUTH_AXIS, [[-4.7,265],[-4.7,330]], 'divided'],
  ['south-axis-west-south', SOUTH_AXIS, [[-4.7,343],[-4.8,403]], 'divided'],
  ['south-axis-east-north', SOUTH_AXIS, [[35.5,266],[35.4,330]], 'divided'],
  ['south-axis-east-south', SOUTH_AXIS, [[35.4,344],[35.4,403]], 'divided'],
  ['south-perimeter-west', NETWORK, [[-430,468],[-163.2,463.4],[-56.5,417]]],
  ['south-perimeter-east', NETWORK, [[84,424.7],[203.2,466.4],[481,467.6]]],
  ['northeast-main-access', NE_ACCESS, [[677,-708],[675.4,-339]]],
];

function readGlb(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw new Error(`Invalid GLB: ${file.pathname}`);
  }
  let json, bin;
  for (let offset = 12; offset < bytes.length;) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) json = JSON.parse(bytes.toString('utf8', offset, offset + length));
    if (type === 0x004e4942) bin = bytes.subarray(offset, offset + length);
    offset += length;
  }
  if (!json || !bin) throw new Error(`Missing GLB geometry: ${file.pathname}`);
  return {json, bin};
}

function readAccessor(json, bin, index) {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  const component = {5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4]}[accessor.componentType];
  if (!component || accessor.sparse || !['VEC3', 'SCALAR'].includes(accessor.type)) throw new Error('Unsupported road accessor');
  const [read, bytes] = component;
  const size = accessor.type === 'VEC3' ? 3 : 1;
  const stride = view.byteStride || size * bytes;
  const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  return Array.from({length: accessor.count}, (_, i) => {
    const start = offset + i * stride;
    return size === 1 ? bin[read](start) : [bin[read](start), bin[read](start + bytes), bin[read](start + 2 * bytes)];
  });
}

function transform(node, [x, y, z]) {
  const matrix = node.matrix;
  if (matrix) return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
  ];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation || [0, 0, 0, 1];
  x *= sx; y *= sy; z *= sz;
  const ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x);
  return [x + qw * ax + qy * az - qz * ay + tx,
    y + qw * ay + qz * ax - qx * az + ty,
    z + qw * az + qx * ay - qy * ax + tz];
}

const names = new Set(corridors.flatMap(([, source]) => source));
const surfaces = new Map();
const cross = ([x, z], [u, v]) => x * v - z * u;
const sub = ([x, z], [u, v]) => [x - u, z - v];
const dot = ([x, z], [u, v]) => x * u + z * v;
const along = ([x, z], [dx, dz], distance) => [x + dx * distance, z + dz * distance];
const unit = ([x, z]) => { const length = Math.hypot(x, z); return [x / length, z / length]; };
const lerp = (a, b, t) => along(a, sub(b, a), t);

function collectSurfaces(file) {
  const {json, bin} = readGlb(file);
  function visit(i, parentTransform, parentExtras = {}) {
    const node = json.nodes[i];
    const extras = {...parentExtras, ...node.extras};
    const world = point => parentTransform(transform(node, point));
    const mesh = json.meshes[node.mesh];
    const name = extras.featureId ?? mesh?.extras?.featureId ?? node.name;
    if (mesh && names.has(name)) {
      const triangles = surfaces.get(name) || [];
      for (const primitive of mesh.primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const points = readAccessor(json, bin, primitive.attributes.POSITION).map(world);
        const height = points.reduce((top, point) => Math.max(top, point[1]), -Infinity);
        const indices = primitive.indices === undefined ? points.map((_, k) => k) : readAccessor(json, bin, primitive.indices);
        for (let k = 0; k < indices.length; k += 3) {
          const vertices = [points[indices[k]], points[indices[k + 1]], points[indices[k + 2]]];
          if (vertices.some(point => height - point[1] > EPS)) continue;
          const points2d = vertices.map(toSite);
          const area = cross(sub(points2d[1], points2d[0]), sub(points2d[2], points2d[0]));
          if (Math.abs(area) < 1e-6) continue;
          const inward = points2d.map((point, j) => {
            const [dx, dz] = unit(sub(points2d[(j + 1) % 3], point));
            const normal = area > 0 ? [-dz, dx] : [dz, -dx];
            return [normal[0], normal[1], -dot(normal, point)];
          });
          const xs = points2d.map(p => p[0]), zs = points2d.map(p => p[1]);
          triangles.push({points: points2d, inward, height, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]});
        }
      }
      surfaces.set(name, triangles);
    }
    for (const child of node.children || []) visit(child, world, extras);
  }
  for (const root of json.scenes[json.scene ?? 0].nodes) visit(root, point => point);
}

// Intersect a line normal to the road with the tops of the road triangles.
// Union the intervals so triangulation seams disappear and median islands remain.
function crossSection(triangles, point, normal) {
  const [x, z] = point;
  const radius = 14;
  const intervals = [];
  for (const {bounds: [x0, z0, x1, z1], inward} of triangles) {
    if (x < x0 - radius || x > x1 + radius || z < z0 - radius || z > z1 + radius) continue;
    let low = -radius, high = radius;
    for (const [a, b, c] of inward) {
      const d = a * x + b * z + c;
      const slope = a * normal[0] + b * normal[1];
      if (slope > 1e-9) low = Math.max(low, -d / slope);
      else if (slope < -1e-9) high = Math.min(high, -d / slope);
      else if (d < -EPS) { high = -Infinity; break; }
    }
    if (high > low) intervals.push([low, high]);
  }
  intervals.sort((a,b) => a[0] - b[0]);
  const strips = [];
  for (const [low, high] of intervals) {
    const previous = strips.at(-1);
    if (previous && low <= previous[1] + EPS) previous[1] = Math.max(previous[1], high);
    else strips.push([low, high]);
  }
  return strips.find(([lo, hi]) => lo <= EPS && hi >= -EPS && lo > -radius && hi < radius);
}

function roadHeight(triangles, [x, z]) {
  let height = -Infinity;
  for (const {bounds: [x0, z0, x1, z1], inward, height: y} of triangles) {
    if (y <= height || x < x0 - EPS || x > x1 + EPS || z < z0 - EPS || z > z1 + EPS) continue;
    if (inward.every(([a, b, c]) => a * x + b * z + c >= -EPS)) height = y;
  }
  return height;
}

function roadRows(points, triangles) {
  const directions = points.slice(1).map((point, i) => unit(sub(point, points[i])));
  const rows = [];
  for (let i = 0; i < directions.length; i++) {
    const a = points[i], b = points[i + 1], forward = directions[i];
    const length = Math.hypot(...sub(b, a));
    const steps = Math.ceil(length / STATION_STEP);
    for (let step = i === 0 ? 0 : 1; step <= steps; step++) {
      const point = lerp(a, b, step / steps);
      const following = step === steps ? directions[i + 1] : null;
      const tangent = following ? unit(along(forward, following, 1)) : forward;
      const normal = [-tangent[1], tangent[0]];
      const scale = dot(tangent, forward);
      const section = crossSection(triangles, point, normal);
      const atBend = following && dot(forward, following) < .999;
      const [lo, hi] = section || [0, 0];
      const width = (hi - lo) * scale;
      if (width < EDGE.minRoadWidth - EPS || width > MAX_ROAD_WIDTH) {
        rows.push({point, atBend, valid: false});
        continue;
      }
      rows.push({point, normal, scale, lo, hi, width, atBend, valid: true, center: along(point, normal, (lo + hi) / 2)});
    }
  }
  // A perpendicular slice close to a sharp elbow also cuts the next leg.
  // Between a valid bisector row and a nearby straight row, use the painted
  // strip's exact pavement checks instead of discarding the bend's approach.
  for (let i = 1; i < rows.length - 1; i++) {
    const bend = rows[i];
    if (!bend.atBend || !bend.valid) continue;
    for (const direction of [-1, 1]) {
      for (let j = i + direction; j > 0 && j < rows.length - 1; j += direction) {
        const row = rows[j];
        if (row.atBend || Math.hypot(...sub(row.point, bend.point)) > bend.width * .65) break;
        if (row.valid && Math.abs(row.width - bend.width) < .15) break;
        row.skip = true;
      }
    }
  }
  return rows.filter(row => !row.skip).map(row => row.valid ? row : null);
}

function stripe(row, type) {
  const half = type === 'center' ? CENTER.width / 2 : EDGE.width / 2;
  const middle = type === 'center' ? (row.lo + row.hi) / 2 : type === 'left' ?
    row.lo + (EDGE.setback + half) / row.scale : row.hi - (EDGE.setback + half) / row.scale;
  return [along(row.point, row.normal, middle - half / row.scale), along(row.point, row.normal, middle + half / row.scale)];
}

function addPaint(mesh, triangles, [leftA, rightA], [leftB, rightB]) {
  const width = sub(rightA, leftA);
  if (cross(width, sub(leftB, leftA)) >= -1e-7 || cross(sub(rightB, leftB), sub(rightB, rightA)) >= -1e-7) return false;
  const steps = Math.ceil(Math.max(Math.hypot(...sub(leftB, leftA)), Math.hypot(...sub(rightB, rightA))) / .6);
  for (let i = 1; i < steps; i++) {
    const l = lerp(leftA, leftB, i / steps), r = lerp(rightA, rightB, i / steps);
    if (!Number.isFinite(roadHeight(triangles, l)) || !Number.isFinite(roadHeight(triangles, r)) || !Number.isFinite(roadHeight(triangles, lerp(l, r, .5)))) return false;
  }
  const points = [leftA, rightA, rightB, leftB].map(point => toWorld(point, roadHeight(triangles, point) + LIFT));
  if (!points.flat().every(Number.isFinite)) return false;
  const base = mesh.positions.length / 3;
  mesh.positions.push(...points.flat());
  mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  return true;
}

function paintCorridor([name, source, points, direction], triangles, center, edges) {
  const rows = roadRows(points, triangles);
  let at = 0, edgeQuads = 0, centerQuads = 0;
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i - 1], after = rows[i];
    if (!before || !after) { at = 0; continue; }
    const distance = Math.hypot(...sub(after.center, before.center));
    const joinDistance = before.atBend || after.atBend ? MAX_ROAD_WIDTH : STATION_STEP * 2;
    if (distance < .001 || distance > joinDistance) { at = 0; continue; }
    for (const side of ['left', 'right']) edgeQuads += Number(addPaint(edges, triangles, stripe(before, side), stripe(after, side)));
    const end = at + distance;
    if (direction !== 'divided' && Math.min(before.width, after.width) >= CENTER.minRoadWidth - EPS) {
      const a = stripe(before, 'center'), b = stripe(after, 'center');
      const sample = s => a.map((p, k) => lerp(p, b[k], (s - at) / distance));
      const period = CENTER.period;
      for (let dash = Math.floor(at / period) * period; dash < end; dash += period) {
        const lo = Math.max(at, dash), hi = Math.min(end, dash + CENTER.dash);
        if (hi > lo + .001) centerQuads += Number(addPaint(center, triangles, sample(lo), sample(hi)));
      }
    }
    at = end;
  }
  if (!edgeQuads || (direction !== 'divided' && !centerQuads)) throw new Error(`No supported paint on ${name} (${source})`);
  return {name, edgeQuads, centerQuads};
}

function makeMesh(surface, name, color) {
  return {surface, name, color, positions: [], indices: []};
}

async function saveDebugPng(file, meshes) {
  const {default: puppeteer} = await import('puppeteer-core');
  const bounds = [-710, -740, 1470, 1280];
  const polygon = (points, paint) => `<polygon points="${points.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ')}" fill="${paint}"/>`;
  const pavement = [...surfaces.values()].flatMap(surface => surface.map(({points}) => polygon(points, '#575e61')));
  const paint = meshes.flatMap(mesh => {
    const path = [];
    for (let i = 0; i < mesh.positions.length; i += 12) {
      const points = [0,3,6,9].map(k => toSite(mesh.positions.slice(i + k, i + k + 3)));
      path.push(polygon(points, mesh.name === 'center-dashes' ? '#e7b937' : '#f2efe6'));
    }
    return path;
  });
  const browser = await puppeteer.launch({executablePath: process.env.CAMPUS_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    const page = await browser.newPage();
    await page.setViewport({width: bounds[2], height: bounds[3]});
    await page.setContent(`<body style="margin:0;background:#dfe3dc"><svg xmlns="http://www.w3.org/2000/svg" width="${bounds[2]}" height="${bounds[3]}" viewBox="${bounds.join(' ')}">${pavement.join('')}${paint.join('')}</svg></body>`);
    await page.screenshot({path: file});
  } finally {
    await browser.close();
  }
}

const args = process.argv.slice(2);
const argValue = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const output = argValue('--out', defaultOutput);
if (!output || (args.includes('--png') && !argValue('--png', null))) throw new Error('Expected a file after --out or --png');
collectSurfaces(coreFile);
collectSurfaces(perimeterFile);
for (const name of names) if (!surfaces.get(name)?.length) throw new Error(`Road surface missing: ${name}`);
const groups = Object.fromEntries(['core', 'perimeter'].map(surface => [surface, [
  makeMesh(surface, 'center-dashes', CENTER.color), makeMesh(surface, 'edge-lines', EDGE.color),
]]));
const stats = corridors.map(corridor => {
  const source = corridor[1];
  const triangles = [source].flat().flatMap(name => surfaces.get(name));
  return paintCorridor(corridor, triangles, ...groups[source === NE_ACCESS ? 'perimeter' : 'core']);
});
const meshes = Object.values(groups).flat();
for (const mesh of meshes) {
  if (mesh.positions.length / 3 > 65535) throw new Error('Road markings exceed the 16-bit index limit');
  mesh.positions = mesh.positions.map(v => +v.toFixed(3));
}
fs.writeFileSync(output, JSON.stringify({version: 2, meshes}));
console.log(`Wrote ${stats.length} road corridors and ${meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0)} triangles to ${output}`);
const debug = argValue('--png', null);
if (debug) await saveDebugPng(debug, meshes);
