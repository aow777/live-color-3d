import assert from "node:assert/strict";
import test from "node:test";
import { decalSample, mixesForImage } from "../lib/decal";
import type { Filament } from "../lib/types";

test("a decal can be moved, scaled, and rotated back into image pixels", () => {
  const pose = { cx: 100, cy: 80, width: 40, height: 20, scale: 2, rot: 0 };
  const center = decalSample(100, 80, pose);
  assert.ok(center);
  assert.equal(Math.round(center.u), 20);
  assert.equal(Math.round(center.v), 10);
  const right = decalSample(100 + 10, 80, pose);
  assert.equal(Math.round(right!.u), 25);
  assert.equal(decalSample(100 + 100, 80, pose), null);
  const turned = decalSample(100, 80 - 10, { ...pose, rot: Math.PI / 2 });
  assert.ok(Math.abs(turned!.u - 15) < 0.2);
  assert.ok(Math.abs(turned!.v - 10) < 0.2);
});

test("a photo color between two spools becomes a new mix", () => {
  const palette: Filament[] = [
    { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
    { name: "Black", hex: "#000000", line: "PLA Basic" },
  ];
  const next = mixesForImage(Array.from({ length: 12 }, () => "#808080"), palette, "bambu");
  assert.ok(next.length > palette.length);
  assert.ok(next.some((filament) => filament.mixed && filament.components?.length === 2));
});
