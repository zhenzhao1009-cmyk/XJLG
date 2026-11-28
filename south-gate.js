import { blocked } from './navigation.js?v=20261015-g22-r4';
import { buildSouthGateCheckpoints, CHECKPOINT_COLORS } from './south-gate-checkpoints.js';

const LAYER = 'south-gate-design';
// Metres in the campus site frame. The door axes sit 2.5 m inside the two apron edges.
const CENTER = [9.5, 440];
const GRADE = .17;
const WALL = [37, 56];
const DOOR = [48.4, 51.6];
const WINDOW = [42.65, 44.5];
const WALL_DEPTH = 1.16;
const STONE_X = 5.15, STONE_Z = 6.7;
const SIDES = [{ name: 'west', sign: -1 }, { name: 'east', sign: 1 }];
const PALETTE = {
  'Brick red': '#ab473e', 'Annex red': '#993f38', 'Dark coping': '#6e483c',
  'Limestone trim': '#e1d7bd', 'Name stone': '#ccbb97', 'Red inscription': '#9e3228',
  'Recessed glazing': '#50666a', 'Deep reveal': '#364848', 'Paving': '#bfb9a8',
  'Kerb stone': '#d2c8b0', 'Deep planting bed': '#665340', 'Low hedging': '#586b46',
  'Red flowers': '#984f44', 'Yellow flowers': '#bc9854', 'Lane paint': '#e0dcca',
  ...CHECKPOINT_COLORS,
};

function worldTransform(rotationDegrees) {
  const angle = rotationDegrees * Math.PI / 180;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  return ([x, y, z]) => {
    const east = CENTER[0] + x, south = CENTER[1] + z;
    return [cos * east + sin * south, y, -sin * east + cos * south];
  };
}

function front(x) {
  const t = (x - WALL[0]) / (WALL[1] - WALL[0]);
  return .48 + 2.55 * Math.sin(t * Math.PI) + .92 * t;
}

function wallTop(x) {
  const t = (x - WALL[0]) / (WALL[1] - WALL[0]);
  return GRADE + 5.75 + 3.45 * Math.sin(t * Math.PI / 2) ** 1.17;
}

function samples(from, to, maxStep = .48) {
  const steps = Math.ceil((to - from) / maxStep);
  return Array.from({ length: steps + 1 }, (_, i) => from + (to - from) * i / steps);
}

function rectangle(x0, x1, z0, z1) {
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

function ellipse(x, z, rx, rz, count = 48) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2 * Math.PI / count;
    return [x + rx * Math.cos(angle), z + rz * Math.sin(angle)];
  });
}

function geometry(world) {
  const batches = new Map();
  function group(id, category) {
    function face(material, points) {
      const key = `${id ?? category}:${material}`;
      if (!batches.has(key)) batches.set(key, { id, category, material, positions: [], normals: [] });
      const { positions, normals } = batches.get(key);
      const vertices = points.map(world);
      const [a, b, c] = vertices;
      const u = b.map((value, i) => value - a[i]), v = c.map((value, i) => value - a[i]);
      const n = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]];
      const length = Math.hypot(...n);
      if (length < 1e-8) return;
      const normal = n.map(value => value / length);
      for (let i = 1; i < vertices.length - 1; i++) {
        positions.push(...a, ...vertices[i], ...vertices[i + 1]);
        normals.push(...normal, ...normal, ...normal);
      }
    }
    // The plan polygon runs clockwise from above. Reverse it for the top normal.
    function slab(material, plan, low, high, topMaterial = material) {
      face(topMaterial, plan.slice().reverse().map(([x, z]) => [x, high, z]));
      for (const [i, [x, z]] of plan.entries()) {
        const [xx, zz] = plan[(i + 1) % plan.length];
        face(material, [[xx, low, zz], [x, low, z], [x, high, z], [xx, high, zz]]);
      }
    }
    const box = (material, x0, x1, y0, y1, z0, z1) =>
      slab(material, rectangle(x0, x1, z0, z1), y0, y1);
    return { face, slab, box };
  }
  return { group, batches };
}

function wallBand(group, sign, from, to, bottom, top, material, offset = 0, depth = WALL_DEPTH) {
  const stations = samples(from, to);
  const point = (x, height, forward) => [sign * x, height(x), front(x) + offset - (forward ? 0 : depth)];
  const emit = points => group.face(material, sign > 0 ? points : points.reverse());
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i];
    const A = point(a, bottom, true), B = point(b, bottom, true);
    const C = point(b, top, true), D = point(a, top, true);
    const aBack = point(a, bottom, false), bBack = point(b, bottom, false);
    const cBack = point(b, top, false), dBack = point(a, top, false);
    emit([A, B, C, D]);
    emit([bBack, aBack, dBack, cBack]);
    emit([D, C, cBack, dBack]);
    emit([aBack, bBack, B, A]);
    if (i === 1) emit([aBack, A, D, dBack]);
    if (i === stations.length - 1) emit([B, bBack, cBack, C]);
  }
}

function buildWing(group, sign) {
  const [left, right] = WALL;
  const [doorLeft, doorRight] = DOOR;
  const [windowLeft, windowRight] = WINDOW;
  const level = height => () => GRADE + height;
  const band = (a, b, low, high, material, offset, depth) =>
    wallBand(group, sign, a, b, low, high, material, offset, depth);
  for (const [a, b] of [[left, windowLeft], [windowRight, doorLeft], [doorRight, right]]) {
    band(a, b, level(-.25), wallTop, 'Brick red');
  }
  band(windowLeft, windowRight, level(-.25), level(4.2), 'Brick red');
  band(windowLeft, windowRight, level(5.62), wallTop, 'Brick red');
  band(windowLeft, windowRight, level(4.2), level(5.62), 'Recessed glazing', -.45, .12);
  band(doorLeft, doorRight, level(5.62), wallTop, 'Brick red');
  band(left, right, wallTop, x => wallTop(x) + .10, 'Dark coping', .065, 1.29);

  for (const [a, b] of [[doorLeft - .34, doorLeft], [doorRight, doorRight + .34]]) {
    band(a, b, level(-.07), level(5.64), 'Limestone trim', .16, 1.45);
  }
  band(doorLeft - .34, doorRight + .34, level(5.62), level(6.01), 'Limestone trim', .16, 1.45);
  for (const [a, b] of [[windowLeft - .15, windowLeft], [windowRight, windowRight + .15]]) {
    band(a, b, level(4.14), level(5.68), 'Limestone trim', .09, .26);
  }
  for (const [low, high] of [[4.08, 4.2], [5.62, 5.74]]) {
    band(windowLeft - .15, windowRight + .15, level(low), level(high), 'Limestone trim', .09, .26);
  }

  const box = (material, a, b, low, high, z0, z1) =>
    group.box(material, Math.min(sign*a, sign*b), Math.max(sign*a, sign*b), GRADE + low, GRADE + high, z0, z1);
  box('Annex red', 53.05, 66.65, -.25, 3.34, -7.7, .74);
  box('Dark coping', 52.82, 66.87, 3.32, 3.56, -7.91, .95);
  box('Limestone trim', 53, 66.70, -.16, .25, -7.76, .78);
  box('Limestone trim', 55.7, 65.57, .94, 2.72, .72, .81);
  for (const x of [55.85, 58.27, 60.69, 63.11]) {
    box('Recessed glazing', x, x + 2.25, 1.08, 2.58, .81, .845);
  }
  box('Limestone trim', 53.93, 55.38, -.04, 2.7, .72, .81);
  box('Deep reveal', 54.08, 55.24, .03, 2.52, .81, .845);
}

function buildApproach(group, markings) {
  const y = GRADE + .061;
  const top = (target, material, points, height) =>
    target.face(material, points.slice().reverse().map(([x, z]) => [x, height, z]));
  for (const { sign } of SIDES) {
    const xs = [sign * 47.95, sign * 52.05].sort((a, b) => a - b);
    group.slab('Paving', rectangle(...xs, -10, 24), 0, y);
    const x = sign < 0 ? -23.5 : 33.5;
    const z = 20, direction = -sign;
    const depth = [z - 1.65*direction, z + .48*direction].sort((a, b) => a - b);
    top(markings, 'Lane paint', rectangle(x-.14, x+.14, ...depth), y);
    const head = [[x-.48,z+.48*direction],[x+.48,z+.48*direction],[x,z+1.25*direction]];
    top(markings, 'Lane paint', direction < 0 ? head.reverse() : head, y);
  }
}

function drawLettering(group, material, text, { x, y, z, size, pitch, font }) {
  const canvas = document.createElement('canvas');
  const resolution = 80;
  canvas.width = canvas.height = resolution;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pixel = size / resolution;
  const letters = Array.from(text);
  for (const [i, letter] of letters.entries()) {
    const left = x + (i - (letters.length - 1) / 2) * pitch - size / 2;
    ctx.clearRect(0, 0, resolution, resolution);
    ctx.fillText(letter, 40, 42);
    const rgba = ctx.getImageData(0, 0, resolution, resolution).data;
    for (let row = 0; row < resolution; row++) {
      let start = -1;
      for (let col = 0; col <= resolution; col++) {
        const painted = col < resolution && rgba[(row * resolution + col) * 4 + 3] >= 104;
        if (painted && start < 0) start = col;
        if (painted || start < 0) continue;
        const a = left + start * pixel, b = left + col * pixel, top = y - row * pixel;
        group.face(material, [[a,top-pixel,z],[b,top-pixel,z],[b,top,z],[a,top,z]]);
        start = -1;
      }
    }
  }
}

function buildIsland(group, outline) {
  group.slab('Kerb stone', outline, GRADE - .035, GRADE + .165);
  group.slab('Deep planting bed', ellipse(STONE_X, STONE_Z, 17.22, 3.96), GRADE + .145, GRADE + .202);
  const tops = [1.4,1.65,1.82,1.76,1.88,1.81,1.9,1.86,1.93,1.81,1.86,1.83,1.92,1.8,1.86,1.72,1.46];
  const rock = (x, h, z) => [STONE_X + x, GRADE + h, STONE_Z + z];
  const face = points => group.face('Name stone', points);
  const low = .202, wall = 1.67;
  for (let i = 1; i < tops.length; i++) {
    const a = -14.45 + (i - 1) * 28.9 / 16, b = a + 28.9 / 16;
    const ha = tops[i - 1], hb = tops[i];
    face([rock(a,low,wall),rock(b,low,wall),rock(b,hb-.14,wall),rock(a,ha-.14,wall)]);
    face([rock(a,ha-.14,wall),rock(b,hb-.14,wall),rock(b,hb,1.24),rock(a,ha,1.24)]);
    face([rock(a,ha,1.24),rock(b,hb,1.24),rock(b,hb-.14,-.94),rock(a,ha-.14,-.94)]);
    face([rock(b,low,-.94),rock(a,low,-.94),rock(a,ha-.14,-.94),rock(b,hb-.14,-.94)]);
  }
  const end = (x, top) => [rock(x,low,-.94),rock(x,low,wall),rock(x,top-.14,wall),rock(x,top,1.24),rock(x,top-.14,-.94)];
  face(end(-14.45,tops[0]));
  face(end(14.45,tops.at(-1)).reverse());
  drawLettering(group, 'Red inscription', '新疆理工学院', {
    x: STONE_X, y: GRADE + 1.52, z: STONE_Z + 1.703, size: 1.02, pitch: 4.2,
    font: 'bold 73px KaiTi, "Kaiti SC", "Noto Serif CJK SC", serif',
  });

  for (let i = -28; i <= 28; i++) {
    const dx = i * .53, z = STONE_Z + 2.17 * Math.sqrt(1 - (dx/17.3)**2);
    const x = STONE_X + dx, h = GRADE + .47 + .055 * Math.sin(i * 1.38);
    const plan = ellipse(x, z, .34, .305, 6);
    for (const [j, [xx, zz]] of plan.entries()) {
      const [nextX, nextZ] = plan[(j + 1) % plan.length];
      group.face('Low hedging', [[nextX,GRADE+.20,nextZ],[xx,GRADE+.20,zz],[x,h,z]]);
    }
    const flowerZ = z + .50;
    const blooms = ellipse(x, flowerZ, .19 + .05 * Math.cos(i * 3.1), .18, 5);
    group.slab(i % 6 < 2 ? 'Yellow flowers' : 'Red flowers', blooms, GRADE + .205, GRADE + .244);
  }
}

function obstacle(world, id, category, height, plans) {
  const polygons = plans.map(plan => {
    const ring = plan.map(([x, z]) => {
      const [wx, , wz] = world([x, 0, z]);
      return [wx, wz];
    });
    return [[...ring, ring[0]]];
  });
  const xs = polygons.flat(2).map(([x]) => x), zs = polygons.flat(2).map(([, z]) => z);
  return { id, height, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    polygons, category, collisionGroup: LAYER };
}

function compileNavigation(world, island) {
  const buildings = SIDES.flatMap(({ name, sign }) => {
    const wallPlan = (a, b) => {
      const xs = samples(a, b);
      return [...xs.map(x => [sign*x, front(x) + .16]),
        ...xs.reverse().map(x => [sign*x, front(x) - 1.29])];
    };
    const annex = rectangle(sign*52.82, sign*66.87, -7.91, .95);
    return [obstacle(world, `${LAYER}-wing-${name}`, 'public', GRADE + 9.3,
      [wallPlan(WALL[0], DOOR[0]), wallPlan(DOOR[1], WALL[1])]),
    obstacle(world, `${LAYER}-annex-${name}`, 'public', GRADE + 3.56, [annex])];
  });
  const planter = obstacle(world, `${LAYER}-island`, 'landscaping', GRADE + 1.93, [island]);
  return { buildings, planter };
}

function linearColor(hex) {
  return [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2).concat(1);
}

function replaceBuildingBounds(renderer, added, ids) {
  for (const id of ids) {
    const bounds = added.filter(mesh => mesh.id === id).map(mesh => mesh.bounds);
    const min = [0,1,2].map(i => Math.min(...bounds.map(b => b.min[i])));
    const max = [0,1,2].map(i => Math.max(...bounds.map(b => b.max[i])));
    renderer.buildingBounds.set(id, { min, max });
  }
}

export function installSouthGate(renderer, nav) {
  const rotation = nav.siteToWorld?.rotationDegrees;
  const ids = new Set(SIDES.map(({ name }) => `xjit-south-gate-${name}`));
  const oldIds = new Set(SIDES.map(({ name }) => `xjit-photo-south-gate-${name}`));
  const legacy = renderer.meshes.filter(mesh => mesh.layer === 'photo-estimated-landmarks' && ids.has(mesh.id));
  if (!Number.isFinite(rotation) || ![...ids].every(id => legacy.some(mesh => mesh.id === id && mesh.count)) ||
      ![...oldIds].every(id => nav.obstacles.some(o => o.id === id))) {
    throw new Error('South gate source geometry or navigation is missing');
  }
  const world = worldTransform(rotation);
  const model = geometry(world);
  for (const { name, sign } of SIDES) buildWing(model.group(`xjit-south-gate-${name}`, 'public'), sign);
  buildApproach(model.group(null, 'road'), model.group(null, 'landscaping'));
  const island = ellipse(STONE_X, STONE_Z, 17.65, 4.35);
  const landscape = model.group(null, 'landscaping');
  buildIsland(landscape, island);
  const fixtures = buildSouthGateCheckpoints(landscape, GRADE, drawLettering).map(({ name, height, plans }) =>
    obstacle(world, `${LAYER}-${name}`, 'landscaping', height, plans));
  const { buildings, planter } = compileNavigation(world, island);
  const nextObstacles = [...nav.obstacles.filter(o => !oldIds.has(o.id)), ...buildings, planter, ...fixtures];
  const nextNav = { ...nav, obstacles: nextObstacles };
  for (const x of [-50, 50, -23.5, 33.5]) {
    for (const z of samples(-9, 4.1, .35)) {
      const [wx, , wz] = world([x, GRADE, z]);
      if (blocked(wx, wz, nextNav, .94)) throw new Error('South gate approach is obstructed');
    }
  }
  const batches = [...model.batches.values()];
  const json = { materials: batches.map(({ material }) => ({ name: material,
    pbrMetallicRoughness: { baseColorFactor: linearColor(PALETTE[material]) } })) };
  const start = renderer.meshes.length;
  try {
    for (const [material, batch] of batches.entries()) {
      renderer.addMesh(new Float32Array(batch.positions), new Float32Array(batch.normals), null,
        { material }, batch.id, batch.category, json, LAYER, `${LAYER}-${material}`);
    }
    const gl = renderer.gl;
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('South gate WebGL upload failed');
  } catch (error) {
    for (const mesh of renderer.meshes.splice(start)) {
      renderer.gl.deleteBuffer(mesh.positions);
      renderer.gl.deleteBuffer(mesh.normals);
    }
    throw error;
  }
  const added = renderer.meshes.slice(start);
  const oldTriangles = legacy.reduce((count, mesh) => count + mesh.count / 3, 0);
  for (const mesh of legacy) mesh.count = 0;
  replaceBuildingBounds(renderer, added, ids);
  nav.obstacles = nextObstacles;
  if (Array.isArray(nav.buildingPolygons)) {
    nav.buildingPolygons = [...nav.buildingPolygons.filter(o => !oldIds.has(o.id)), ...buildings];
  }
  renderer.triangles += added.reduce((count, mesh) => count + mesh.count / 3, 0) - oldTriangles;
  renderer.shadowDirty = true;

  const position = world([4, GRADE + 1.65, 66]);
  const target = world([0, 2.75, 0]);
  const targetRoad = world([0, GRADE + 1.65, -5]);
  return { buildingIds: ids, target, azimuth: rotation * Math.PI / 180 + .10,
    approach: { position, target: targetRoad } };
}
