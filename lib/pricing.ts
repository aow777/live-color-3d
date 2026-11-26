import type { Filament, PricingConfig, Quote } from "./types";
import type { MeshStats } from "./mesh";
import { fitsPrinter, scaleToFitFactor, shopPrinter } from "./printers";

export function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function estimateGrams(stats: MeshStats, config: PricingConfig): number {
  const shell = Math.min(stats.areaMm2 * config.wallThicknessMm, stats.volumeMm3 || stats.areaMm2 * config.wallThicknessMm);
  const infill = Math.max(0, stats.volumeMm3 - shell) * config.infill;
  const grams = ((shell + infill) / 1000) * config.plaDensityGPerCm3;
  if (!Number.isFinite(grams) || grams <= 0) return config.minimumGrams;
  return Math.max(config.minimumGrams, grams);
}

export function quotePrint(stats: MeshStats, filaments: Filament[], config: PricingConfig): Quote {
  const printer = shopPrinter(config.printerId);
  const grams = estimateGrams(stats, config);
  const colors = Math.max(1, filaments.length);
  const fitsBed = fitsPrinter(stats.sizeMm, printer);
  const lines = [
    {
      label: "Shop base",
      cents: config.baseCents,
      note: `Placeholder. Covers setup on the ${printer.name}.`,
    },
    {
      label: `Material, about ${grams.toFixed(1)} g`,
      cents: Math.round(grams * config.perGramCents),
      note: "Placeholder. Estimated from surface and volume, not a slicer.",
    },
    {
      label: colors > 1 ? `${colors - 1} extra color${colors - 1 === 1 ? "" : "s"}` : "Single color",
      cents: Math.max(0, colors - 1) * config.extraColorCents,
      note: "Placeholder. Each color past the first.",
    },
    {
      label: "Shipping",
      cents: config.shippingCents,
      note: "Placeholder flat rate from Willacoochee.",
    },
  ];
  const totalCents = lines.reduce((sum, line) => sum + line.cents, 0);
  return {
    placeholderRates: config.placeholder,
    currency: "usd",
    grams,
    triangles: stats.triangles,
    colors,
    sizeMm: stats.sizeMm,
    fitsBed,
    scaleToFit: scaleToFitFactor(stats.sizeMm, printer),
    printerId: printer.id,
    bed: {
      x: printer.bedX,
      y: printer.bedY,
      z: printer.bedZ,
      placeholder: false,
      printer: printer.name,
    },
    lines,
    totalCents,
    volumeMm3: stats.volumeMm3,
    areaMm2: stats.areaMm2,
    filaments,
  };
}
