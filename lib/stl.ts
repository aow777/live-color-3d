/** Read a binary or ASCII STL into an unwelded position buffer (9 floats per triangle). */
export function parseStl(buffer: ArrayBuffer): Float32Array {
  if (buffer.byteLength < 84) throw new Error("This STL is empty.");
  const view = new DataView(buffer);
  const declared = view.getUint32(80, true);
  if (declared > 0 && buffer.byteLength === 84 + declared * 50) {
    return readBinaryStl(view, declared);
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  if (/^\s*solid/i.test(text) && /facet/i.test(text)) return readAsciiStl(text);
  throw new Error("This file is not a readable STL.");
}

function readBinaryStl(view: DataView, count: number): Float32Array {
  const positions = new Float32Array(count * 9);
  let offset = 84;
  for (let t = 0; t < count; t++) {
    offset += 12;
    for (let k = 0; k < 9; k++) {
      const value = view.getFloat32(offset, true);
      if (!Number.isFinite(value)) throw new Error("This STL has a vertex that is not a real number.");
      positions[t * 9 + k] = value;
      offset += 4;
    }
    offset += 2;
  }
  return positions;
}

function readAsciiStl(text: string): Float32Array {
  const values: number[] = [];
  const pattern = /vertex\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error("This STL has a vertex that is not a real number.");
    }
    values.push(x, y, z);
  }
  if (values.length < 9 || values.length % 9 !== 0) throw new Error("This ASCII STL has no complete triangles.");
  return Float32Array.from(values);
}

export function writeBinaryStl(positions: Float32Array): Uint8Array {
  const triangles = positions.length / 9;
  const out = new Uint8Array(84 + triangles * 50);
  const view = new DataView(out.buffer);
  const header = "STLWKR example shape";
  for (let i = 0; i < header.length && i < 80; i++) out[i] = header.charCodeAt(i);
  view.setUint32(80, triangles, true);
  let offset = 84;
  for (let t = 0; t < triangles; t++) {
    const o = t * 9;
    const ax = positions[o];
    const ay = positions[o + 1];
    const az = positions[o + 2];
    const bx = positions[o + 3];
    const by = positions[o + 4];
    const bz = positions[o + 5];
    const cx = positions[o + 6];
    const cy = positions[o + 7];
    const cz = positions[o + 8];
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
    view.setFloat32(offset, nx / length, true);
    view.setFloat32(offset + 4, ny / length, true);
    view.setFloat32(offset + 8, nz / length, true);
    for (let k = 0; k < 9; k++) view.setFloat32(offset + 12 + k * 4, positions[o + k], true);
    offset += 50;
  }
  return out;
}

/** Flip triangles when the signed volume is negative so the shell faces outward. */
export function faceOutward(positions: Float32Array): Float32Array {
  const triangles = positions.length / 9;
  let signed = 0;
  for (let t = 0; t < triangles; t++) {
    const o = t * 9;
    signed +=
      positions[o] * (positions[o + 4] * positions[o + 8] - positions[o + 5] * positions[o + 7]) -
      positions[o + 1] * (positions[o + 3] * positions[o + 8] - positions[o + 5] * positions[o + 6]) +
      positions[o + 2] * (positions[o + 3] * positions[o + 7] - positions[o + 4] * positions[o + 6]);
  }
  if (signed >= 0) return positions;
  const flipped = positions.slice();
  for (let t = 0; t < triangles; t++) {
    const o = t * 9;
    for (let k = 0; k < 3; k++) {
      const a = flipped[o + 3 + k];
      flipped[o + 3 + k] = flipped[o + 6 + k];
      flipped[o + 6 + k] = a;
    }
  }
  return flipped;
}
