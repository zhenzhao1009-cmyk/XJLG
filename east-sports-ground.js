import { blocked, inRing } from './navigation.js';

const LAYER = 'east-sports-ground';
const TRACK_FEATURE = `${LAYER}-track`;
const CENTER = [528.253, -487.484];
const AXIS_LENGTH = Math.hypot(.24631, .96919);
const NORTH = [.24631 / AXIS_LENGTH, -.96919 / AXIS_LENGTH];
const EAST = [-NORTH[1], NORTH[0]];
const SOURCE_Y = .17;
const EYE_HEIGHT = 1.66;
const LANES = 8;
const PITCH_WIDTH = 60;
const PITCH_LENGTH = 100;
const ROUTE = [
  [410, -192], [391, -214], [391, -262], [434, -332],
  [503.5, -389.8], [507.32, -405.10],
];
const ENTRANCE = ROUTE[ROUTE.length - 1];
const PATH_OFFSETS = [-1.5, -1.25, -.625, 0, .625, 1.25, 1.5];

function local(x, z) {
  const dx = x - CENTER[0], dz = z - CENTER[1];
  return [dx * EAST[0] + dz * EAST[1], dx * NORTH[0] + dz * NORTH[1]];
}

function world([east, north], y) {
  return [
    CENTER[0] + east * EAST[0] + north * NORTH[0],
    y,
    CENTER[1] + east * EAST[1] + north * NORTH[1],
  ];
}

function topProfile(meshes, featureId, width, length) {
  const source = meshes.filter(mesh => mesh.featureId === featureId && mesh.fitPositions?.length);
  let y = -Infinity;
  for (const { fitPositions } of source) {
    for (let i = 1; i < fitPositions.length; i += 3) y = Math.max(y, fitPositions[i]);
  }
  if (!Number.isFinite(y) || Math.abs(y - SOURCE_Y) > .025) return null;

  const edges = [];
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  for (const { fitPositions: positions, indexData: indices } of source) {
    const points = [];
    for (let i = 0; i < positions.length; i += 3) {
      points.push(Math.abs(positions[i + 1] - y) <= .007 ? local(positions[i], positions[i + 2]) : null);
    }
    const count = indices ? indices.length : points.length;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = points[indices ? indices[i] : i];
      const b = points[indices ? indices[i + 1] : i + 1];
      const c = points[indices ? indices[i + 2] : i + 2];
      if (!a || !b || !c) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-5) continue;
      edges.push([a, b], [b, c], [c, a]);
      for (const point of [a, b, c]) {
        for (let axis = 0; axis < 2; axis++) {
          min[axis] = Math.min(min[axis], point[axis]);
          max[axis] = Math.max(max[axis], point[axis]);
        }
      }
    }
  }
  if (!edges.length || Math.abs(max[0] - min[0] - width) > .75 ||
      Math.abs(max[1] - min[1] - length) > .75 ||
      max.some((value, axis) => !Number.isFinite(value) || Math.abs(value + min[axis]) > 1)) return null;
  return { edges, y };
}

function outerRadius(edges, east, north) {
  let radius = 0;
  for (const [a, b] of edges) {
    const sideA = a[0] * north - a[1] * east;
    const sideB = b[0] * north - b[1] * east;
    if ((sideA >= 0) === (sideB >= 0)) continue;
    const t = sideA / (sideA - sideB);
    radius = Math.max(radius, (a[0] + (b[0] - a[0]) * t) * east + (a[1] + (b[1] - a[1]) * t) * north);
  }
  return radius;
}

function fitTrack(meshes) {
  const ring = topProfile(meshes, 'xjit-northeast-track-ring', 92.52, 176.90);
  const field = topProfile(meshes, 'xjit-northeast-track-infield', 73, 157.38);
  if (!ring || !field) return null;

  // A shared angular grid lets the track, its edge bands and the turf meet at the same vertices.
  const rays = [];
  let fieldGrowth = 0;
  for (let i = 0; i < 144; i++) {
    const angle = i * Math.PI / 72;
    const east = Math.cos(angle), north = Math.sin(angle);
    const outer = outerRadius(ring.edges, east, north) - .16;
    const inner = outerRadius(field.edges, east, north) - .04;
    if (inner < 34 || outer - inner < 7.4 || outer - inner > 18) return null;
    const pitchRadius = Math.min((PITCH_WIDTH / 2 + .55) / Math.abs(east), (PITCH_LENGTH / 2 + .55) / Math.abs(north));
    fieldGrowth = Math.max(fieldGrowth, pitchRadius - inner);
    rays.push({ east, north, outer, inner });
  }
  if (fieldGrowth > 2.4 || rays.some(ray => ray.outer - ray.inner - fieldGrowth < 7.4)) return null;
  const outer = rays.map(ray => [ray.east * ray.outer, ray.north * ray.outer]);
  const inner = rays.map(ray => [ray.east * (ray.inner + fieldGrowth), ray.north * (ray.inner + fieldGrowth)]);
  for (const east of [-30.3, 30.3]) {
    for (const north of [-50.3, 50.3]) {
      if (!inRing(east, north, inner)) return null;
    }
  }
  return { rays, fieldGrowth, outer, inner, y: Math.max(ring.y, field.y) + .043 };
}

function fitPath(track, nav, sampleGround) {
  const segments = ROUTE.slice(1).map(([x, z], i) => {
    const dx = x - ROUTE[i][0], dz = z - ROUTE[i][1];
    const length = Math.hypot(dx, dz);
    return { dx, dz, length, normal: [-dz / length, dx / length] };
  });
  const joins = ROUTE.map((_, i) => {
    const before = segments[i - 1]?.normal ?? segments[i].normal;
    const after = segments[i]?.normal ?? before;
    const scale = 1 + before[0] * after[0] + before[1] * after[1];
    return [(before[0] + after[0]) / scale, (before[1] + after[1]) / scale];
  });

  const rows = [];
  for (const [i, { dx, dz, length, normal }] of segments.entries()) {
    const steps = Math.ceil(length / 1.5);
    for (let step = i ? 1 : 0; step <= steps; step++) {
      const t = step / steps;
      const across = step === 0 ? joins[i] : step === steps ? joins[i + 1] : normal;
      const previous = rows[rows.length - 1];
      const approach = i ? 1 : Math.min(1, t * length / 3);
      const merge = i === segments.length - 1 ? Math.max(0, Math.min(1, (7 - (1 - t) * length) / 3.4)) : 0;
      const joinY = track.y - .014;
      const row = [];
      for (const [column, offset] of PATH_OFFSETS.entries()) {
        const x = ROUTE[i][0] + dx * t + across[0] * offset;
        const z = ROUTE[i][1] + dz * t + across[1] * offset;
        if (blocked(x, z, nav, .32)) return null;
        if (previous) {
          const [px, , pz] = previous[column];
          for (const along of [1 / 3, 2 / 3]) {
            if (blocked(px + (x - px) * along, pz + (z - pz) * along, nav, .46)) return null;
          }
        }
        const ground = sampleGround(x, z, NaN);
        if (!Number.isFinite(ground)) return null;
        const shoulder = Math.min(1, (1.5 - Math.abs(offset)) / .25);
        let y = ground + .010 + .016 * shoulder * approach;
        // The final metres blend up to the south edge and continue beneath the track.
        y += merge * merge * (3 - 2 * merge) * Math.max(0, Math.min(.09, joinY - y));
        if (merge && inRing(...local(x, z), track.outer)) {
          if (ground > track.y - .005) return null;
          y = Math.min(y, joinY);
        }
        if (y < -.15 || y > 1.35) return null;
        row.push([x, y, z]);
      }
      rows.push(row);
    }
  }
  if (blocked(...ENTRANCE, nav, .58) ||
      rows[rows.length - 1].some(([x, , z]) => !inRing(...local(x, z), track.outer))) return null;
  return rows;
}

function batch(name, color, category = 'ground') {
  return { name, color: [...color, 1], category, positions: [], indices: [] };
}

function vertex(mesh, point) {
  const index = mesh.positions.length / 3;
  mesh.positions.push(...point);
  return index;
}

function quad(mesh, a, b, c, d) {
  mesh.indices.push(a, b, c, a, c, d);
}

function strip(mesh, outside, inside, y, closed = true) {
  const a = outside.map(point => vertex(mesh, world(point, y)));
  const b = inside.map(point => vertex(mesh, world(point, y)));
  const count = closed ? a.length : a.length - 1;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % a.length;
    quad(mesh, a[i], a[next], b[next], b[i]);
  }
}

function fan(mesh, points, y, center, centerY = y) {
  const rim = points.map(point => vertex(mesh, world(point, y)));
  const root = center ? vertex(mesh, world(center, centerY)) : rim[0];
  const first = center ? 0 : 1;
  const end = center ? rim.length : rim.length - 1;
  for (let i = first; i < end; i++) mesh.indices.push(root, rim[i], rim[(i + 1) % rim.length]);
}

function rectangle(mesh, west, south, east, north, y) {
  fan(mesh, [[west, south], [east, south], [east, north], [west, north]], y);
}

function ellipse(east, north, width, length, count = 16) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2 * Math.PI / count;
    return [east + width * Math.cos(angle), north + length * Math.sin(angle)];
  });
}

function paintArc(mesh, east, north, radius, from, to, width, y, steps) {
  const closed = to - from === 2 * Math.PI;
  const points = r => Array.from({ length: steps + (closed ? 0 : 1) }, (_, i) => {
    const angle = from + (to - from) * i / steps;
    return [east + r * Math.cos(angle), north + r * Math.sin(angle)];
  });
  strip(mesh, points(radius + width / 2), points(radius - width / 2), y, closed);
}

function buildPath(mesh, rows, from, to) {
  let previous;
  for (const row of rows) {
    const current = row.slice(from, to + 1).map(point => vertex(mesh, point));
    if (previous) {
      for (let i = 0; i + 1 < current.length; i++) {
        quad(mesh, previous[i], previous[i + 1], current[i + 1], current[i]);
      }
    }
    previous = current;
  }
}

function westEdge(contour, north) {
  let west = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i], b = contour[(i + 1) % contour.length];
    if ((a[1] > north) === (b[1] > north)) continue;
    west = Math.min(west, a[0] + (b[0] - a[0]) * (north - a[1]) / (b[1] - a[1]));
  }
  return west;
}

function buildTrack(track, rubber, edging, paint) {
  const { rays, fieldGrowth, outer, inner, y } = track;
  const shoulder = .43;
  const lineAt = (fraction, offset = 0) => rays.map(ray => {
    const inside = ray.inner + fieldGrowth + shoulder;
    const radius = inside + (ray.outer - shoulder - inside) * fraction + offset;
    return [ray.east * radius, ray.north * radius];
  });
  const innerLane = lineAt(0), outerLane = lineAt(1);
  strip(edging, outer, outerLane, y);
  strip(edging, innerLane, inner, y);
  strip(rubber, outerLane, innerLane, y);
  for (let i = 0; i <= LANES; i++) {
    strip(paint, lineAt(i / LANES, .065), lineAt(i / LANES, -.065), y + .029);
  }
  for (const [north, width] of [[27.5, .18], [-27.5, .28]]) {
    const south = north - width / 2, end = north + width / 2;
    fan(paint, [
      [westEdge(outerLane, south), south], [westEdge(innerLane, south), south],
      [westEdge(innerLane, end), end], [westEdge(outerLane, end), end],
    ], y + .046);
  }
}

function buildPitch(track, turf, mowing, paint) {
  const { inner, y } = track;
  const halfWidth = PITCH_WIDTH / 2, halfLength = PITCH_LENGTH / 2;
  const line = .13, paintY = y + .038;
  fan(turf, inner, y, [0, 0]);
  for (let north = -halfLength; north < halfLength; north += 20) {
    rectangle(mowing, -halfWidth, north, halfWidth, north + 10, y + .018);
  }
  rectangle(paint, -halfWidth, -halfLength, -halfWidth + line, halfLength, paintY);
  rectangle(paint, halfWidth - line, -halfLength, halfWidth, halfLength, paintY);
  rectangle(paint, -halfWidth + line, -halfLength, halfWidth - line, -halfLength + line, paintY);
  rectangle(paint, -halfWidth + line, halfLength - line, halfWidth - line, halfLength, paintY);
  rectangle(paint, -halfWidth + line, -line / 2, halfWidth - line, line / 2, paintY);
  paintArc(paint, 0, 0, 9.15, 0, 2 * Math.PI, line, paintY, 48);
  fan(paint, ellipse(0, 0, .17, .17), paintY);

  const arcAngle = Math.asin(5.5 / 9.15);
  for (const sign of [-1, 1]) {
    const goal = halfLength * sign;
    for (const [halfBoxWidth, depth] of [[20.16, 16.5], [9.16, 5.5]]) {
      const front = goal - sign * depth;
      const back = goal - sign * line;
      const edge = front + sign * line;
      const boxSouth = Math.min(edge, back), boxNorth = Math.max(edge, back);
      rectangle(paint, -halfBoxWidth, boxSouth, -halfBoxWidth + line, boxNorth, paintY);
      rectangle(paint, halfBoxWidth - line, boxSouth, halfBoxWidth, boxNorth, paintY);
      rectangle(paint, -halfBoxWidth, Math.min(edge, front), halfBoxWidth, Math.max(edge, front), paintY);
    }
    const spot = goal - sign * 11;
    fan(paint, ellipse(0, spot, .16, .16), paintY);
    const from = sign < 0 ? arcAngle : Math.PI + arcAngle;
    const to = sign < 0 ? Math.PI - arcAngle : 2 * Math.PI - arcAngle;
    paintArc(paint, 0, spot, 9.15, from, to, line, paintY, 22);
  }
}

function buildPlanting(track, beds, leaves) {
  const { inner, y } = track;
  for (const east of [-33.55, 33.55]) {
    for (const north of [-25, -13, 13, 25]) {
      const bed = ellipse(east, north, .77, 2.45);
      if (bed.some(point => !inRing(...point, inner))) continue;
      fan(beds, bed, y + .022);
      for (const [across, along, height] of [[-.22, -1.32, .19], [.17, -.15, .28], [-.1, 1.13, .23]]) {
        const center = [east + across, north + along];
        fan(leaves, ellipse(...center, .39, .56, 7), y + .027, center, y + height);
      }
    }
  }
}

function compileMesh(mesh) {
  const positions = new Float32Array(mesh.positions);
  if (positions.length / 3 > 65535 || !positions.every(Number.isFinite)) return null;
  const indices = new Uint16Array(mesh.indices);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (!(ny > 1e-7)) return null;
    for (const j of [a, b, c]) {
      normals[j] += nx;
      normals[j + 1] += ny;
      normals[j + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    normals[i] /= length;
    normals[i + 1] /= length;
    normals[i + 2] /= length;
  }
  return { ...mesh, positions, indices, normals };
}

function landmark(y) {
  return {
    id: 'northeast-track', name: '东区操场',
    position: [ENTRANCE[0], y + EYE_HEIGHT, ENTRANCE[1]],
    target: [528.25, 1.83, -487.48],
  };
}

export function addEastSportsGround(renderer, nav, sampleGround) {
  if (!Array.isArray(renderer?.meshes) || typeof renderer.addMesh !== 'function' ||
      !nav || typeof sampleGround !== 'function') return null;
  const existing = renderer.meshes.find(mesh => mesh.layer === LAYER && mesh.featureId === TRACK_FEATURE);
  if (existing) return blocked(...ENTRANCE, nav, .58) ? null : landmark(existing.bounds.max[1]);

  const track = fitTrack(renderer.meshes);
  if (!track) return null;
  const rows = fitPath(track, nav, sampleGround);
  if (!rows) return null;

  // The ground sampler includes the paving, rubber and turf and skips landscaping meshes.
  const rubber = batch('track', [.45, .211, .166]);
  const edging = batch('track-edging', [.328, .238, .191]);
  const turf = batch('turf', [.217, .335, .177]);
  const paving = batch('approach', [.47, .424, .352]);
  const pavingEdges = batch('approach-shoulders', [.373, .342, .287]);
  const mowing = batch('mowing', [.238, .364, .193], 'landscaping');
  const paint = batch('paint', [.87, .84, .76], 'landscaping');
  const beds = batch('planting-beds', [.144, .248, .124], 'landscaping');
  const leaves = batch('groundcover', [.16, .301, .119], 'landscaping');
  buildTrack(track, rubber, edging, paint);
  buildPitch(track, turf, mowing, paint);
  buildPath(paving, rows, 1, 5);
  buildPath(pavingEdges, rows, 0, 1);
  buildPath(pavingEdges, rows, 5, 6);
  buildPlanting(track, beds, leaves);
  const meshes = [rubber, edging, turf, paving, pavingEdges, mowing, paint, beds, leaves]
    .filter(mesh => mesh.indices.length).map(compileMesh);
  if (meshes.some(mesh => !mesh)) return null;

  const json = { materials: meshes.map(({ name, color }) => ({
    name, pbrMetallicRoughness: { baseColorFactor: color },
  })) };
  const start = renderer.meshes.length;
  try {
    for (const [material, mesh] of meshes.entries()) {
      renderer.addMesh(mesh.positions, mesh.normals, mesh.indices, { material }, null,
        mesh.category, json, LAYER, `${LAYER}-${mesh.name}`);
    }
  } catch {
    for (const mesh of renderer.meshes.splice(start)) {
      for (const buffer of [mesh.positions, mesh.normals, mesh.index]) {
        if (buffer) renderer.gl?.deleteBuffer?.(buffer);
      }
    }
    return null;
  }
  if (Number.isFinite(renderer.triangles)) {
    renderer.triangles += meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  }
  renderer.shadowDirty = true;
  return landmark(track.y);
}
