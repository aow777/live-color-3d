import assert from "node:assert/strict";
import test from "node:test";
import { mixLimits } from "../lib/limits";
import { quotePrint } from "../lib/pricing";
import { addMix } from "../lib/mixes";
import { fitsPrinter, paintedToolheads, scaleToFitFactor, shopPrinters } from "../lib/printers";
import { buildPainted3mf } from "../lib/threemf";
import type { PricingConfig } from "../lib/types";
import JSZip from "jszip";

const rates: PricingConfig = {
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

test("H3C uses the published bed and 9 tools, P3C stays a 256 mm cube", () => {
  assert.deepEqual(
    [shopPrinters.h3c.bedX, shopPrinters.h3c.bedY, shopPrinters.h3c.bedZ, shopPrinters.h3c.maxPhysical],
    [330, 320, 325, 9],
  );
  assert.equal(shopPrinters.h3c.maxComponents, 3);
  assert.deepEqual([shopPrinters.p3c.bedX, shopPrinters.p3c.bedY, shopPrinters.p3c.bedZ], [256, 256, 256]);
  assert.equal(shopPrinters.p3c.maxComponents, 3);
  assert.equal(mixLimits("bambu", "h3c").maxPhysical, 9);
  assert.equal(mixLimits("bambu", "p3c").maxPhysical, 32);
  assert.equal(mixLimits("toolchanger").maxPhysical, 4);
  assert.equal(mixLimits("toolchanger").maxComponents, 4);
});

test("a 300 mm cube fits the H3C and not the P3C", () => {
  const cube = { x: 300, y: 300, z: 300 };
  assert.equal(fitsPrinter(cube, shopPrinters.h3c), true);
  assert.equal(fitsPrinter(cube, shopPrinters.p3c), false);
  assert.equal(scaleToFitFactor(cube, shopPrinters.h3c), 1);
  const scaled = scaleToFitFactor(cube, shopPrinters.p3c);
  assert.ok(scaled < 1);
  assert.ok(300 * scaled <= shopPrinters.p3c.bedX + 0.5);
});

test("an oversized model is warned on both printers and can scale to fit", () => {
  const huge = { triangles: 12, volumeMm3: 1000, areaMm2: 600, sizeMm: { x: 400, y: 100, z: 100 } };
  const h3c = quotePrint(huge, [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }], rates);
  assert.equal(h3c.fitsBed, false);
  assert.equal(h3c.printerId, "h3c");
  assert.ok(h3c.scaleToFit < 1);
  assert.ok(400 * h3c.scaleToFit <= 330);
  const p3c = quotePrint(huge, [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }], { ...rates, printerId: "p3c" });
  assert.equal(p3c.fitsBed, false);
  assert.equal(p3c.bed.printer, "Bambu Lab P3C");
  assert.equal(p3c.bed.x, 256);
  const small = quotePrint(
    { ...huge, sizeMm: { x: 20, y: 20, z: 20 } },
    [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }],
    { ...rates, printerId: "p3c" },
  );
  assert.equal(small.fitsBed, true);
  assert.equal(small.scaleToFit, 1);
});

test("the painted 3MF names the selected Bambu printer", async () => {
  const bytes = await buildPainted3mf({
    name: "P3C",
    verts: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tris: new Uint32Array([0, 1, 2]),
    paint: new Uint8Array([1]),
    filaments: [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }],
    bed: { x: shopPrinters.p3c.bedX, y: shopPrinters.p3c.bedY, z: shopPrinters.p3c.bedZ },
    mode: "bambu",
    printer: "p3c",
  });
  const zip = await JSZip.loadAsync(bytes);
  const settings = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string")) as {
    printer_model: string;
    printable_height: string;
    printable_area: string[];
  };
  assert.equal(settings.printer_model, "Bambu Lab P3C");
  assert.equal(settings.printable_height, "256");
  assert.ok(settings.printable_area.includes("256x256"));
});

test("the Snapmaker U1 is a 270 mm cube with 4 toolheads", () => {
  assert.deepEqual([shopPrinters.u1.bedX, shopPrinters.u1.bedY, shopPrinters.u1.bedZ], [270, 270, 270]);
  assert.equal(shopPrinters.u1.maxPhysical, 4);
  assert.equal(shopPrinters.u1.maxComponents, 4);
  assert.equal(mixLimits("bambu", "u1").maxPhysical, 4);
  assert.equal(mixLimits("bambu", "u1").maxComponents, 4);
  assert.equal(mixLimits("bambu", "h3c").maxComponents, 3);
  const four = addMix(
    [
      { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
      { name: "Black", hex: "#000000", line: "PLA Basic" },
      { name: "Red", hex: "#C12E1F", line: "PLA Basic" },
      { name: "Blue", hex: "#0A2989", line: "PLA Basic" },
    ],
    [1, 2, 3, 4],
    [25, 25, 25, 25],
    "bambu",
    "u1",
  );
  assert.ok(!("error" in four));
  const refused = addMix(
    [
      { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
      { name: "Black", hex: "#000000", line: "PLA Basic" },
      { name: "Red", hex: "#C12E1F", line: "PLA Basic" },
      { name: "Blue", hex: "#0A2989", line: "PLA Basic" },
    ],
    [1, 2, 3, 4],
    [25, 25, 25, 25],
    "bambu",
    "h3c",
  );
  assert.ok("error" in refused);
  const cube = { x: 280, y: 100, z: 100 };
  assert.equal(fitsPrinter(cube, shopPrinters.u1), false);
  assert.equal(fitsPrinter({ x: 200, y: 200, z: 200 }, shopPrinters.u1), true);
  const scaled = scaleToFitFactor(cube, shopPrinters.u1);
  assert.ok(scaled < 1);
  assert.ok(280 * scaled <= 270.5);
  const quote = quotePrint(
    { triangles: 12, volumeMm3: 1000, areaMm2: 600, sizeMm: cube },
    [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }],
    { ...rates, printerId: "u1" },
  );
  assert.equal(quote.fitsBed, false);
  assert.equal(quote.bed.printer, "Snapmaker U1");
  assert.equal(quote.bed.x, 270);
  assert.ok(quote.scaleToFit < 1);
  assert.equal(
    paintedToolheads(new Uint8Array([1, 5]), [
      { name: "White", hex: "#FFFFFF", line: "PLA" },
      { name: "Black", hex: "#000000", line: "PLA" },
      { name: "Red", hex: "#C12E1F", line: "PLA" },
      { name: "Blue", hex: "#0A2989", line: "PLA" },
      { name: "Mix", hex: "#888888", line: "Snapmaker mix", mixed: true, components: [2, 3, 4], percents: [34, 33, 33] },
    ]),
    4,
  );
});

test("a U1 coloring exports as a Snapmaker U1 project", async () => {
  const bytes = await buildPainted3mf({
    name: "U1",
    verts: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tris: new Uint32Array([0, 1, 2]),
    paint: new Uint8Array([1]),
    filaments: [{ name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" }],
    bed: { x: 270, y: 270, z: 270 },
    mode: "bambu",
    printer: "u1",
  });
  const zip = await JSZip.loadAsync(bytes);
  const root = await zip.file("3D/3dmodel.model")!.async("string");
  const settings = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string")) as {
    printer_model: string;
    printable_height: string;
  };
  assert.match(root, /Snapmaker_Orca-/);
  assert.equal(settings.printer_model, "Snapmaker U1");
  assert.equal(settings.printable_height, "270");
});
