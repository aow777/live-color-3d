import assert from "node:assert/strict";
import test from "node:test";
import { mixLimits } from "../lib/limits";
import { quotePrint } from "../lib/pricing";
import { fitsPrinter, scaleToFitFactor, shopPrinters } from "../lib/printers";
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
