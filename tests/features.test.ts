import assert from "node:assert/strict";
import test from "node:test";
import { mixLerp, measuredMix, paletteSwatches, predictMix } from "../lib/mixer";
import { addMix, pointInPolygon, shadeBand, shadeRamp } from "../lib/mixes";
import { paintGradient, paintSoft } from "../lib/mesh";
import { buildPainted3mf } from "../lib/threemf";
import type { Filament } from "../lib/types";
import JSZip from "jszip";

const stock: Filament[] = [
  { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
  { name: "Black", hex: "#000000", line: "PLA Basic" },
  { name: "Red", hex: "#C12E1F", line: "PLA Basic" },
  { name: "Blue", hex: "#0A2989", line: "PLA Basic" },
];

test("FilamentMixer turns blue and yellow into green", () => {
  const green = mixLerp([0, 33, 133], [252, 211, 0], 0.5);
  assert.deepEqual(green, [47, 141, 56]);
});

test("Bambu measured mixes are used when the spools match the table", () => {
  const color = measuredMix(["#0A2989", "#FFFFFF"], [50, 50]);
  assert.equal(color, "#2D6FB6");
  assert.notEqual(predictMix(["#0A2989", "#FFFFFF"], [50, 50]), "");
});

test("Bambu refuses a fourth spool in one mix and still allows four on a toolchanger", () => {
  const four = addMix(stock, [1, 2, 3, 4], [25, 25, 25, 25], "bambu");
  assert.ok("error" in four);
  const three = addMix(stock, [1, 2, 3], [40, 40, 20], "bambu");
  assert.ok(!("error" in three));
  const heads = addMix(stock, [1, 2, 3, 4], [25, 25, 25, 25], "toolchanger");
  assert.ok(!("error" in heads));
});

test("shade ramp adds printable mixes and stops past the slicer limit", () => {
  const mix = addMix(stock, [1, 3], [50, 50], "bambu");
  assert.ok(!("error" in mix));
  const ramp = shadeRamp(mix.palette, 1, mix.slot, 4, "bambu");
  assert.ok(!("error" in ramp));
  if ("error" in ramp) return;
  assert.equal(ramp.slots[0], 1);
  assert.equal(ramp.slots.at(-1), mix.slot);
  assert.ok(ramp.palette.filter((filament) => filament.mixed).length > 1);
  const crowded = shadeRamp(stock, 1, 3, 4, "bambu");
  assert.ok(!("error" in crowded) || crowded.error.includes("3"));
});

test("soft brush and gradient write ramp slots", () => {
  const paint = new Uint8Array([1, 1]);
  const tris = new Uint32Array([0, 1, 2, 1, 3, 2]);
  const verts = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 2, 2, 0]);
  const centroids = new Float32Array([0.7, 0.7, 0, 1.3, 1.3, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1]);
  const adj = new Int32Array([1, -1, -1, 0, -1, -1]);
  const changed = paintSoft({
    seed: 0,
    point: [0.7, 0.7, 0],
    radius: 2,
    verts,
    tris,
    centroids,
    normals,
    adj,
    paint,
    camera: [0.7, 0.7, 5],
    ramp: [1, 5, 3],
  });
  assert.ok(changed >= 1);
  assert.ok(paint[0] === 3 || paint[0] === 5);
  const gradient = new Uint8Array([1, 1, 1]);
  paintGradient({
    origin: [0, 0, 0],
    direction: [3, 0, 0],
    span: 3,
    ramp: [1, 2, 3],
    centroids: new Float32Array([0, 0, 0, 1.5, 0, 0, 3, 0, 0]),
    paint: gradient,
  });
  assert.notEqual(gradient[0], gradient[2]);
});

test("a lasso can contain a screen point", () => {
  assert.equal(pointInPolygon(1, 1, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]), true);
  assert.equal(pointInPolygon(3, 3, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]), false);
});

test("exported 3MF keeps real spools before mixes", async () => {
  const mix = addMix(stock, [1, 3], [70, 30], "bambu");
  assert.ok(!("error" in mix));
  const bytes = await buildPainted3mf({
    name: "Mix test",
    verts: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tris: new Uint32Array([0, 1, 2]),
    paint: new Uint8Array([mix.slot]),
    filaments: mix.palette,
    bed: { x: 256, y: 256, z: 256 },
    mode: "bambu",
  });
  const zip = await JSZip.loadAsync(bytes);
  const settings = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string")) as {
    filament_is_mixed: string[];
    filament_colour: string[];
  };
  const root = await zip.file("3D/3dmodel.model")!.async("string");
  assert.match(root, /BambuStudio-/);
  assert.equal(settings.filament_is_mixed[0], "0");
  assert.ok(settings.filament_is_mixed.includes("1"));
  assert.ok(settings.filament_is_mixed.indexOf("1") > 0);
});

test("toolchanger export names Snapmaker Orca and can mix four heads", async () => {
  const mix = addMix(stock, [1, 2, 3, 4], [25, 25, 25, 25], "toolchanger");
  assert.ok(!("error" in mix));
  const bytes = await buildPainted3mf({
    name: "Heads",
    verts: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tris: new Uint32Array([0, 1, 2]),
    paint: new Uint8Array([mix.slot]),
    filaments: mix.palette,
    bed: { x: 256, y: 256, z: 256 },
    mode: "toolchanger",
  });
  const zip = await JSZip.loadAsync(bytes);
  const root = await zip.file("3D/3dmodel.model")!.async("string");
  const settings = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string")) as {
    mixed_filament_definitions: string;
  };
  assert.match(root, /Snapmaker_Orca-/);
  assert.match(settings.mixed_filament_definitions, /m0/);
});

test("there are 290 numbered palette swatches", () => {
  const swatches = paletteSwatches();
  assert.equal(swatches.length, 290);
  assert.equal(swatches[0].number, 1);
  assert.equal(swatches[289].number, 290);
});

test("shade bands stay inside the step count", () => {
  for (let level = 0; level <= 1; level += 0.2) {
    const band = shadeBand(level * 5, 0.2, level, 0, level, 4);
    assert.ok(band >= 0 && band < 4);
  }
});
