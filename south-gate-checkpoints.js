export const CHECKPOINT_COLORS = {
  'Fence metal': '#383e41',
  'Galvanized rail': '#c3cdce',
  'Checkpoint metal': '#68777c',
  'Checkpoint bezel': '#2a343b',
  'Checkpoint sign': '#243b3b',
  'Checkpoint lettering': '#f6f3e9',
  'Checkpoint status': '#62df94',
  'Barrier housing': '#d5a24e',
  'Barrier white': '#e9e7da',
  'Barrier red': '#c33d35',
};

// These ends correspond to the two existing perimeter panels next to the south gate.
const PERIMETER_LINKS = [
  { name: 'west', from: [-56.31, 4.46], to: [-56.31, .71] },
  { name: 'east', from: [66.64, 5.04], to: [66.54, .71] },
];
const DRIVEWAYS = [
  { name: 'west', wing: -37, outsideEdge: -28.6, islandEdge: -12.42, barrier: -18.65 },
  { name: 'east', wing: 37, outsideEdge: 37, islandEdge: 22.72, barrier: 27.55 },
];
const VEHICLE_LINE = 7.15;

function rectangle(x0, x1, z0, z1) {
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

function strip(from, to, width) {
  const [x, z] = from, [xx, zz] = to;
  const length = Math.hypot(xx - x, zz - z);
  const dx = -(zz - z) * width / (2 * length), dz = (xx - x) * width / (2 * length);
  return [[x-dx,z-dz],[xx-dx,zz-dz],[xx+dx,zz+dz],[x+dx,z+dz]];
}

function elevationBar(group, material, a, b, z, width, depth) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = -(b[1] - a[1]) * width / (2 * length), dy = (b[0] - a[0]) * width / (2 * length);
  const profile = [[a[0]-dx,a[1]-dy],[b[0]-dx,b[1]-dy],[b[0]+dx,b[1]+dy],[a[0]+dx,a[1]+dy]];
  const front = profile.map(([x,y]) => [x,y,z+depth/2]);
  const back = profile.map(([x,y]) => [x,y,z-depth/2]);
  group.face(material, front);
  group.face(material, back.slice().reverse());
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    group.face(material, [front[j],front[i],back[i],back[j]]);
  }
}

function fence(group, from, to, grade, top, tall) {
  const material = tall ? 'Fence metal' : 'Galvanized rail';
  const at = t => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const base = tall ? .19 : .10;
  group.slab('Kerb stone', strip(from, to, tall ? .34 : .19), -.05, grade + base);
  for (const y of [grade + .34, top - (tall ? .37 : .18)]) {
    group.slab(material, strip(from, to, .096), y - .037, y + .037);
  }

  const bays = Math.max(1, Math.ceil(length / 2.8));
  const count = Math.ceil(length / (tall ? .19 : .17));
  for (let i = 1; i < count; i++) {
    const [x,z] = at(i / count), lo = grade + base, hi = top - (tall ? .19 : .12);
    group.box(material, x-.029, x+.029, lo, hi, z-.029, z+.029);
    if (!tall) continue;
    const corners = rectangle(x-.041, x+.041, z-.041, z+.041);
    for (const [k, [xx,zz]] of corners.entries()) {
      const [nextX,nextZ] = corners[(k+1)%4];
      group.face(material, [[nextX,hi,nextZ],[xx,hi,zz],[x,top,z]]);
    }
  }
  for (let i = 0; i <= bays; i++) {
    const [x,z] = at(i / bays), post = tall ? .096 : .069;
    group.box(material, x-post, x+post, -.05, top-.042, z-post, z+post);
    group.box(material, x-post-.018, x+post+.018, top-.070, top, z-post-.018, z+post+.018);
  }
  return strip(from, to, tall ? .36 : .21);
}

function foldedGate(group, from, to, z, grade) {
  const direction = Math.sign(to - from), length = Math.abs(to - from);
  const count = 7, width = length / count;
  const bottom = grade + .32, upper = grade + 1.18;
  for (let i = 0; i < count; i++) {
    const x = from + direction * i * width, xx = x + direction * width;
    group.box('Galvanized rail', x-.038,x+.038,grade+.19,grade+1.34,z-.29,z+.29);
    for (const railZ of [z-.24,z+.24]) {
      elevationBar(group, 'Galvanized rail', [x,bottom], [xx,upper], railZ, .048, .038);
      elevationBar(group, 'Galvanized rail', [x,upper], [xx,bottom], railZ, .048, .038);
    }
    group.box('Checkpoint bezel', x-.082,x+.082,grade+.024,grade+.19,z-.22,z+.22);
  }
  group.box('Galvanized rail', to-.18,to+.18,grade+.08,grade+1.40,z-.34,z+.34);
  group.box('Checkpoint bezel', to-.141,to+.141,grade+1.28,grade+1.35,z+.338,z+.367);
  return rectangle(Math.min(from-.082,to-.18), Math.max(from+.082,to+.18), z-.37, z+.37);
}

function raisedBarrier(group, x, z, direction, grade) {
  group.box('Kerb stone', x-.30,x+.30,grade-.060,grade+.085,z-.50,z+.50);
  group.box('Barrier housing', x-.21,x+.21,grade+.08,grade+1.14,z-.30,z+.30);
  group.box('Checkpoint bezel', x-.217,x+.217,grade+1.12,grade+1.22,z-.306,z+.306);
  group.box('Checkpoint bezel', x-.105,x+.105,grade+.72,grade+1.03,z+.299,z+.316);
  group.box('Checkpoint status', x-.076,x+.076,grade+.93,grade+.99,z+.314,z+.328);
  const joint = slot => [x + direction * (.14 + .026*slot), grade + 1.17 + .35*slot];
  for (let i = 0; i < 10; i++) {
    elevationBar(group, i % 2 ? 'Barrier red' : 'Barrier white', joint(i), joint(i + 1), z, .125, .077);
  }
  return rectangle(x-.32, x+.32, z-.51, z+.51);
}

function pedestrianCheckpoint(group, x, grade, lettering) {
  const checkpointZ = 5.7;
  const fixtures = [];
  for (const side of [-1, 1]) {
    const column = x + side*1.43;
    group.box('Checkpoint metal', column-.10,column+.10,grade+.061,grade+2.55,checkpointZ-.146,checkpointZ+.146);
    group.box('Checkpoint metal', column-.185,column+.185,grade+.064,grade+1.045,checkpointZ-.56,checkpointZ+.51);
    group.box('Checkpoint bezel', column-.163,column+.163,grade+.97,grade+1.085,checkpointZ+.01,checkpointZ+.544);
    group.box('Checkpoint status', column-.105,column+.105,grade+1.069,grade+1.094,checkpointZ+.24,checkpointZ+.342);
    // Each leaf rests parallel to the queue instead of narrowing the opening.
    group.box('Checkpoint metal', column-.023,column+.023,grade+.43,grade+.94,checkpointZ-.968,checkpointZ-.47);
    fixtures.push(rectangle(column-.186,column+.186,checkpointZ-.97,checkpointZ+.556));

    const railX = x + side * 1.53, near = 6.34, far = 10.15;
    for (const z of [near, (near+far)/2, far]) {
      group.box('Galvanized rail', railX-.052,railX+.052,grade+.062,grade+1.035,z-.052,z+.052);
    }
    for (const y of [grade+.455, grade+1.001]) {
      group.box('Galvanized rail', railX-.038,railX+.038,y-.029,y+.029,near,far);
    }
    fixtures.push(rectangle(railX-.058,railX+.058,near-.055,far+.055));
  }
  group.box('Checkpoint sign', x-1.54,x+1.54,grade+2.38,grade+2.78,checkpointZ-.160,checkpointZ+.160);
  lettering(group, 'Checkpoint lettering', '安检通道', {
    x, y: grade + 2.697, z: checkpointZ+.168, size: .235, pitch: .365,
    font: 'bold 72px "Microsoft YaHei", "PingFang SC", sans-serif',
  });
  return fixtures;
}

export function buildSouthGateCheckpoints(group, grade, lettering) {
  const obstacles = [];
  for (const { name, from, to } of PERIMETER_LINKS) {
    obstacles.push({ name: `perimeter-link-${name}`, height: 3.3,
      plans: [fence(group, from, to, grade, 3.3, true)] });
  }
  for (const { name, wing, outsideEdge, islandEdge, barrier } of DRIVEWAYS) {
    const outward = Math.sign(outsideEdge - barrier);
    const row = [wing, VEHICLE_LINE];
    const panels = [fence(group, [wing,.47], row, grade, grade+1.33, false)];
    if (outsideEdge !== wing) {
      panels.push(fence(group, row, [outsideEdge,VEHICLE_LINE], grade, grade+1.33, false));
    }
    obstacles.push({ name: `vehicle-fence-${name}`, height: grade+1.33, plans: panels });
    const motor = barrier - outward * .54;
    obstacles.push({ name: `folded-gate-${name}`, height: grade+1.40,
      plans: [foldedGate(group, islandEdge, motor, VEHICLE_LINE, grade)] });
    obstacles.push({ name: `vehicle-barrier-${name}`, height: grade+1.25,
      plans: [raisedBarrier(group, barrier, VEHICLE_LINE, outward, grade)] });
    obstacles.push({ name: `pedestrian-screening-${name}`, height: grade+2.78,
      plans: pedestrianCheckpoint(group, Math.sign(wing)*50, grade, lettering) });
  }
  return obstacles;
}
