import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { faceOutward, writeBinaryStl } from "../lib/stl";

function pushTri(target: number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
  target.push(ax, ay, az, bx, by, bz, cx, cy, cz);
}

function coin(): Float32Array {
  const radius = 18;
  const height = 4;
  const sides = 48;
  const points: number[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    points.push(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  const tris: number[] = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [x1, y1] = [points[i * 2], points[i * 2 + 1]];
    const [x2, y2] = [points[j * 2], points[j * 2 + 1]];
    pushTri(tris, 0, 0, height, x1, y1, height, x2, y2, height);
    pushTri(tris, 0, 0, 0, x2, y2, 0, x1, y1, 0);
    pushTri(tris, x1, y1, 0, x1, y1, height, x2, y2, height);
    pushTri(tris, x1, y1, 0, x2, y2, height, x2, y2, 0);
  }
  return faceOutward(Float32Array.from(tris));
}

function star(): Float32Array {
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? 22 : 9;
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  const height = 4;
  const tris: number[] = [];
  for (let i = 0; i < 10; i++) {
    const j = (i + 1) % 10;
    const [x1, y1] = points[i];
    const [x2, y2] = points[j];
    pushTri(tris, 0, 0, height, x1, y1, height, x2, y2, height);
    pushTri(tris, 0, 0, 0, x2, y2, 0, x1, y1, 0);
    pushTri(tris, x1, y1, 0, x1, y1, height, x2, y2, height);
    pushTri(tris, x1, y1, 0, x2, y2, height, x2, y2, 0);
  }
  return faceOutward(Float32Array.from(tris));
}

async function main() {
  const root = path.join(process.cwd(), "public", "catalog");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "example-coin.stl"), writeBinaryStl(coin()));
  await writeFile(path.join(root, "example-star.stl"), writeBinaryStl(star()));
  console.log("wrote example STL files");
}

main();
