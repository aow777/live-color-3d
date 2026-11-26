import assert from "node:assert/strict";
import test from "node:test";
import { buildAdjacency, fillRegion, meshStats, paintDisk, triangleFrames, weldPositions } from "../lib/mesh";
import { quotePrint } from "../lib/pricing";
import type { PricingConfig } from "../lib/types";

function quad() {
  const positions = new Float32Array([
    0, 0, 0, 2, 0, 0, 0, 2, 0,
    2, 0, 0, 2, 2, 0, 0, 2, 0,
  ]);
  return weldPositions(positions);
}

test("a 10 mm cube is about 1000 cubic millimetres", () => {
  const s = 10;
  const faces: number[] = [];
  const corners = [
    [0, 0, 0],
    [s, 0, 0],
    [s, s, 0],
    [0, s, 0],
    [0, 0, s],
    [s, 0, s],
    [s, s, s],
    [0, s, s],
  ];
  const tris = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ];
  for (const [a, b, c] of tris) {
    for (const index of [a, b, c]) faces.push(...corners[index]);
  }
  const mesh = weldPositions(Float32Array.from(faces));
  const stats = meshStats(mesh.verts, mesh.tris);
  assert.ok(Math.abs(stats.volumeMm3 - 1000) < 1);
  assert.equal(stats.sizeMm.x, 10);
});

test("brush and fill stay on connected triangles", () => {
  const mesh = quad();
  const frames = triangleFrames(mesh.verts, mesh.tris);
  const adj = buildAdjacency(mesh.tris);
  const paint = new Uint8Array([1, 1]);
  const touched: number[] = [];
  paintDisk({
    seed: 0,
    slot: 2,
    point: [frames.centroids[0], frames.centroids[1], frames.centroids[2]],
    radius: 0.2,
    verts: mesh.verts,
    tris: mesh.tris,
    centroids: frames.centroids,
    normals: frames.normals,
    adj,
    paint,
    camera: [0.3, 0.3, 5],
    touched,
  });
  assert.equal(paint[0], 2);
  assert.equal(paint[1], 1);
  fillRegion({ seed: 0, slot: 3, paint, normals: frames.normals, adj, creaseCos: 0.5, touched: [] });
  assert.equal(paint[0], 3);
  assert.equal(paint[1], 1);
});

test("quote uses the placeholder rate card", () => {
  const config: PricingConfig = {
    placeholder: true,
    currency: "usd",
    baseCents: 800,
    perGramCents: 12,
    extraColorCents: 250,
    shippingCents: 700,
    plaDensityGPerCm3: 1.24,
    wallThicknessMm: 1.2,
    infill: 0.15,
    minimumGrams: 1,
    printerId: "h3c",
    printerName: "Bambu Lab H3C",
    bedX: 330,
    bedY: 320,
    bedZ: 325,
    bedPlaceholder: false,
  };
  const quote = quotePrint(
    { triangles: 12, volumeMm3: 1000, areaMm2: 600, sizeMm: { x: 10, y: 10, z: 10 } },
    [
      { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
      { name: "Red", hex: "#C12E1F", line: "PLA Basic" },
    ],
    config,
  );
  assert.equal(quote.placeholderRates, true);
  assert.equal(quote.colors, 2);
  assert.ok(quote.fitsBed);
  assert.equal(quote.lines[2].cents, 250);
  assert.equal(quote.totalCents, quote.lines.reduce((sum, line) => sum + line.cents, 0));
});
