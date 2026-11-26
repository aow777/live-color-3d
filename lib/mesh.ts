import { shadeBand } from "./mixes";

export type MeshStats = {
  triangles: number;
  volumeMm3: number;
  areaMm2: number;
  sizeMm: { x: number; y: number; z: number };
};

export function weldPositions(positions: Float32Array): { verts: Float32Array; tris: Uint32Array } {
  const map = new Map<string, number>();
  const verts: number[] = [];
  const tris: number[] = [];
  const triangles = positions.length / 9;
  for (let t = 0; t < triangles; t++) {
    for (let corner = 0; corner < 3; corner++) {
      const offset = t * 9 + corner * 3;
      const x = positions[offset];
      const y = positions[offset + 1];
      const z = positions[offset + 2];
      const key = `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
      let id = map.get(key);
      if (id === undefined) {
        id = verts.length / 3;
        map.set(key, id);
        verts.push(x, y, z);
      }
      tris.push(id);
    }
  }
  return { verts: Float32Array.from(verts), tris: Uint32Array.from(tris) };
}

export function buildAdjacency(tris: Uint32Array): Int32Array {
  const triangles = tris.length / 3;
  const adj = new Int32Array(tris.length);
  adj.fill(-1);
  const edges = new Map<string, number>();
  for (let t = 0; t < triangles; t++) {
    for (let edge = 0; edge < 3; edge++) {
      const a = tris[t * 3 + edge];
      const b = tris[t * 3 + ((edge + 1) % 3)];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const previous = edges.get(key);
      if (previous === undefined) edges.set(key, t * 3 + edge);
      else {
        adj[t * 3 + edge] = Math.floor(previous / 3);
        adj[previous] = t;
        edges.delete(key);
      }
    }
  }
  return adj;
}

export function triangleFrames(verts: Float32Array, tris: Uint32Array) {
  const triangles = tris.length / 3;
  const centroids = new Float32Array(triangles * 3);
  const normals = new Float32Array(triangles * 3);
  for (let t = 0; t < triangles; t++) {
    const ia = tris[t * 3] * 3;
    const ib = tris[t * 3 + 1] * 3;
    const ic = tris[t * 3 + 2] * 3;
    const ax = verts[ia];
    const ay = verts[ia + 1];
    const az = verts[ia + 2];
    const bx = verts[ib];
    const by = verts[ib + 1];
    const bz = verts[ib + 2];
    const cx = verts[ic];
    const cy = verts[ic + 1];
    const cz = verts[ic + 2];
    centroids[t * 3] = (ax + bx + cx) / 3;
    centroids[t * 3 + 1] = (ay + by + cy) / 3;
    centroids[t * 3 + 2] = (az + bz + cz) / 3;
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    normals[t * 3] = nx / length;
    normals[t * 3 + 1] = ny / length;
    normals[t * 3 + 2] = nz / length;
  }
  return { centroids, normals };
}

export function meshStats(verts: Float32Array, tris: Uint32Array): MeshStats {
  const triangles = tris.length / 3;
  let signed = 0;
  let area = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let t = 0; t < triangles; t++) {
    const ia = tris[t * 3] * 3;
    const ib = tris[t * 3 + 1] * 3;
    const ic = tris[t * 3 + 2] * 3;
    const ax = verts[ia];
    const ay = verts[ia + 1];
    const az = verts[ia + 2];
    const bx = verts[ib];
    const by = verts[ib + 1];
    const bz = verts[ib + 2];
    const cx = verts[ic];
    const cy = verts[ic + 1];
    const cz = verts[ic + 2];
    signed += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (const [x, y, z] of [
      [ax, ay, az],
      [bx, by, bz],
      [cx, cy, cz],
    ]) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  const rawVolume = Math.abs(signed) / 6;
  const sizeMm = {
    x: Number.isFinite(minX) ? maxX - minX : 0,
    y: Number.isFinite(minY) ? maxY - minY : 0,
    z: Number.isFinite(minZ) ? maxZ - minZ : 0,
  };
  const box = Math.max(0, sizeMm.x) * Math.max(0, sizeMm.y) * Math.max(0, sizeMm.z);
  return {
    triangles,
    volumeMm3: box > 0 ? Math.min(rawVolume, box) : rawVolume,
    areaMm2: area,
    sizeMm,
  };
}

export function countSlots(paint: Uint8Array): number {
  const seen = new Set<number>();
  for (const slot of paint) if (slot > 0) seen.add(slot);
  return seen.size;
}

/** Distance from a point to a triangle, squared. */
export function pointTriangleDistance2(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const x = ax + abx * v - px;
    const y = ay + aby * v - py;
    const z = az + abz * v - pz;
    return x * x + y * y + z * z;
  }
  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const x = ax + acx * w - px;
    const y = ay + acy * w - py;
    const z = az + acz * w - pz;
    return x * x + y * y + z * z;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const x = bx + (cx - bx) * w - px;
    const y = by + (cy - by) * w - py;
    const z = bz + (cz - bz) * w - pz;
    return x * x + y * y + z * z;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const x = ax + abx * v + acx * w - px;
  const y = ay + aby * v + acy * w - py;
  const z = az + abz * v + acz * w - pz;
  return x * x + y * y + z * z;
}

/** Paint triangles the brush sphere touches, walking adjacency. The hit triangle is always included. */
export function paintDisk(args: {
  seed: number;
  slot: number;
  point: [number, number, number];
  radius: number;
  verts: Float32Array;
  tris: Uint32Array;
  centroids: Float32Array;
  normals: Float32Array;
  adj: Int32Array;
  paint: Uint8Array;
  camera: [number, number, number];
  touched?: number[];
}): number {
  const { seed, slot, point, radius, verts, tris, centroids, normals, adj, paint, camera, touched } = args;
  const triangles = paint.length;
  if (seed < 0 || seed >= triangles) return 0;
  const radiusSq = radius * radius;
  const seen = new Uint8Array(triangles);
  const stack = [seed];
  seen[seed] = 1;
  let changed = 0;
  while (stack.length) {
    const tri = stack.pop() as number;
    const ia = tris[tri * 3] * 3;
    const ib = tris[tri * 3 + 1] * 3;
    const ic = tris[tri * 3 + 2] * 3;
    const distanceSq =
      tri === seed
        ? 0
        : pointTriangleDistance2(
            point[0],
            point[1],
            point[2],
            verts[ia],
            verts[ia + 1],
            verts[ia + 2],
            verts[ib],
            verts[ib + 1],
            verts[ib + 2],
            verts[ic],
            verts[ic + 1],
            verts[ic + 2],
          );
    if (distanceSq > radiusSq) continue;
    const cx = centroids[tri * 3];
    const cy = centroids[tri * 3 + 1];
    const cz = centroids[tri * 3 + 2];
    const nx = normals[tri * 3];
    const ny = normals[tri * 3 + 1];
    const nz = normals[tri * 3 + 2];
    const facing = nx * (camera[0] - cx) + ny * (camera[1] - cy) + nz * (camera[2] - cz);
    if (tri !== seed && facing <= 0) continue;
    if (paint[tri] !== slot) {
      paint[tri] = slot;
      changed++;
      touched?.push(tri);
    }
    for (let edge = 0; edge < 3; edge++) {
      const next = adj[tri * 3 + edge];
      if (next >= 0 && seen[next] === 0) {
        seen[next] = 1;
        stack.push(next);
      }
    }
  }
  return changed;
}

/** Soft brush: the hit triangle is fully the shade color, and the falloff picks a ramp step. */
export function paintSoft(args: {
  seed: number;
  point: [number, number, number];
  radius: number;
  verts: Float32Array;
  tris: Uint32Array;
  centroids: Float32Array;
  normals: Float32Array;
  adj: Int32Array;
  paint: Uint8Array;
  camera: [number, number, number];
  ramp: number[];
  touched?: number[];
}): number {
  const { seed, point, radius, verts, tris, centroids, normals, adj, paint, camera, ramp, touched } = args;
  if (!ramp.length || seed < 0 || seed >= paint.length) return 0;
  const radiusSq = radius * radius;
  const seen = new Uint8Array(paint.length);
  const stack = [seed];
  seen[seed] = 1;
  let changed = 0;
  while (stack.length) {
    const tri = stack.pop() as number;
    const ia = tris[tri * 3] * 3;
    const ib = tris[tri * 3 + 1] * 3;
    const ic = tris[tri * 3 + 2] * 3;
    const distanceSq =
      tri === seed
        ? 0
        : pointTriangleDistance2(
            point[0],
            point[1],
            point[2],
            verts[ia],
            verts[ia + 1],
            verts[ia + 2],
            verts[ib],
            verts[ib + 1],
            verts[ib + 2],
            verts[ic],
            verts[ic + 1],
            verts[ic + 2],
          );
    if (distanceSq > radiusSq) continue;
    const cx = centroids[tri * 3];
    const cy = centroids[tri * 3 + 1];
    const cz = centroids[tri * 3 + 2];
    const facing =
      normals[tri * 3] * (camera[0] - cx) +
      normals[tri * 3 + 1] * (camera[1] - cy) +
      normals[tri * 3 + 2] * (camera[2] - cz);
    if (tri !== seed && facing <= 0) continue;
    const level = 1 - Math.min(1, Math.sqrt(distanceSq) / Math.max(radius, 0.001));
    const step = shadeBand(cz, normals[tri * 3 + 2], cx, cy, level, ramp.length);
    const slot = ramp[step] || ramp[ramp.length - 1];
    if (paint[tri] !== slot) {
      paint[tri] = slot;
      changed++;
      touched?.push(tri);
    }
    for (let edge = 0; edge < 3; edge++) {
      const next = adj[tri * 3 + edge];
      if (next >= 0 && seen[next] === 0) {
        seen[next] = 1;
        stack.push(next);
      }
    }
  }
  return changed;
}

export function paintGradient(args: {
  origin: [number, number, number];
  direction: [number, number, number];
  span: number;
  ramp: number[];
  centroids: Float32Array;
  paint: Uint8Array;
  only?: Uint8Array;
  touched?: number[];
}): number {
  const { origin, direction, span, ramp, centroids, paint, only, touched } = args;
  const length = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  const dx = direction[0] / length;
  const dy = direction[1] / length;
  const dz = direction[2] / length;
  let changed = 0;
  for (let tri = 0; tri < paint.length; tri++) {
    if (only && !only[tri]) continue;
    const along =
      (centroids[tri * 3] - origin[0]) * dx +
      (centroids[tri * 3 + 1] - origin[1]) * dy +
      (centroids[tri * 3 + 2] - origin[2]) * dz;
    const level = Math.max(0, Math.min(1, along / Math.max(span, 0.001)));
    const step = Math.max(0, Math.min(ramp.length - 1, Math.round(level * (ramp.length - 1))));
    const slot = ramp[step] || ramp[0];
    if (paint[tri] !== slot) {
      paint[tri] = slot;
      changed++;
      touched?.push(tri);
    }
  }
  return changed;
}

export function colorRegions(paint: Uint8Array, adj: Int32Array): { slot: number; triangles: number[] }[] {
  const seen = new Uint8Array(paint.length);
  const regions: { slot: number; triangles: number[] }[] = [];
  for (let start = 0; start < paint.length; start++) {
    if (seen[start]) continue;
    const slot = paint[start];
    const triangles: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const tri = stack.pop() as number;
      triangles.push(tri);
      for (let edge = 0; edge < 3; edge++) {
        const next = adj[tri * 3 + edge];
        if (next >= 0 && !seen[next] && paint[next] === slot) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    regions.push({ slot, triangles });
  }
  regions.sort((a, b) => b.triangles.length - a.triangles.length);
  return regions;
}

/** Recolor a connected region. creaseCos blocks an edge when the normals differ more than that. */
export function fillRegion(args: {
  seed: number;
  slot: number;
  paint: Uint8Array;
  normals: Float32Array;
  adj: Int32Array;
  creaseCos: number;
  touched?: number[];
}): number {
  const { seed, slot, paint, normals, adj, creaseCos, touched } = args;
  if (seed < 0 || seed >= paint.length) return 0;
  const source = paint[seed];
  if (source === slot) return 0;
  const seen = new Uint8Array(paint.length);
  const stack = [seed];
  seen[seed] = 1;
  let changed = 0;
  while (stack.length) {
    const tri = stack.pop() as number;
    if (paint[tri] === source) {
      paint[tri] = slot;
      changed++;
      touched?.push(tri);
      const nx = normals[tri * 3];
      const ny = normals[tri * 3 + 1];
      const nz = normals[tri * 3 + 2];
      for (let edge = 0; edge < 3; edge++) {
        const next = adj[tri * 3 + edge];
        if (next < 0 || seen[next]) continue;
        const dot =
          nx * normals[next * 3] + ny * normals[next * 3 + 1] + nz * normals[next * 3 + 2];
        if (dot < creaseCos) continue;
        if (paint[next] !== source) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
  }
  return changed;
}
