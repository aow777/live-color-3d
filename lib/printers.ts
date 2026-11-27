import type { Filament } from "./types";

export type ShopPrinterId = "h3c" | "p3c" | "u1";

export type ShopPrinter = {
  id: ShopPrinterId;
  name: string;
  bedX: number;
  bedY: number;
  bedZ: number;
  /** Spools the machine can load at once. */
  maxPhysical: number;
  /** Bambu Studio still stores at most this many mixes. */
  maxMixes: number;
  /** Ingredients in one mix. Bambu stores 2 or 3. The U1 can use its 4 toolheads. */
  maxComponents: number;
  settingsId: string;
  blurb: string;
};

/**
 * Real build volumes. The H3C figure is the published 330 × 320 × 325 mm bed
 * (length × width × height). The P3C is the 256 mm cube used by that class.
 * Mix rows stay on Bambu Studio's 2-or-3 spool rule. The H3C's 9 is the
 * SwapTek / AMS 3H tool count, not a fourth ingredient in one mix.
 */
export const shopPrinters: Record<ShopPrinterId, ShopPrinter> = {
  h3c: {
    id: "h3c",
    name: "Bambu Lab H3C",
    bedX: 330,
    bedY: 320,
    bedZ: 325,
    maxPhysical: 9,
    maxMixes: 64,
    maxComponents: 3,
    settingsId: "Bambu Lab H3C 0.4 nozzle",
    blurb: "SwapTek switches 9 tools. The AMS 3H holds 9 spools. A mix still uses 2 or 3 of them.",
  },
  p3c: {
    id: "p3c",
    name: "Bambu Lab P3C",
    bedX: 256,
    bedY: 256,
    bedZ: 256,
    maxPhysical: 32,
    maxMixes: 64,
    maxComponents: 3,
    settingsId: "Bambu Lab P3C 0.4 nozzle",
    blurb: "256 mm cube. Same Bambu AMS mix rules as an A1 or P1: 2 or 3 spools in each mix.",
  },
  // Build volume 270 × 270 × 270 mm and 4 toolheads:
  // https://www.snapmaker.com/en-US/snapmaker-u1/specs
  u1: {
    id: "u1",
    name: "Snapmaker U1",
    bedX: 270,
    bedY: 270,
    bedZ: 270,
    maxPhysical: 4,
    maxMixes: 64,
    maxComponents: 4,
    settingsId: "Snapmaker U1 0.4 nozzle",
    blurb: "Four toolheads, so a coloring can use 4 filaments. A mix can use up to those 4. Bed 270 × 270 × 270 mm.",
  },
};

export function shopPrinter(id: string | undefined | null): ShopPrinter {
  if (id === "p3c") return shopPrinters.p3c;
  if (id === "u1") return shopPrinters.u1;
  return shopPrinters.h3c;
}

export function isShopPrinterId(value: string | undefined | null): value is ShopPrinterId {
  return value === "h3c" || value === "p3c" || value === "u1";
}

export function printerShortName(id: ShopPrinterId): string {
  if (id === "h3c") return "H3C";
  if (id === "p3c") return "P3C";
  return "U1";
}

export function fitsPrinter(size: { x: number; y: number; z: number }, printer: ShopPrinter): boolean {
  return size.x <= printer.bedX + 0.5 && size.y <= printer.bedY + 0.5 && size.z <= printer.bedZ + 0.5;
}

/** Physical toolheads a coloring actually uses, including the spools inside a mix. */
export function paintedToolheads(paint: Uint8Array, palette: Filament[]): number {
  const used = new Set<number>();
  for (const slot of paint) {
    const filament = palette[slot - 1];
    if (!filament) continue;
    if (!filament.mixed) used.add(slot);
    else for (const component of filament.components ?? []) if (component > 0) used.add(component);
  }
  return used.size;
}

/** Uniform scale that lands inside the bed. Already-fitting models stay at 1. */
export function scaleToFitFactor(size: { x: number; y: number; z: number }, printer: ShopPrinter): number {
  const axis = (bed: number, span: number) => (bed - 0.5) / Math.max(span, 0.001);
  const factor = Math.min(axis(printer.bedX, size.x), axis(printer.bedY, size.y), axis(printer.bedZ, size.z));
  if (!Number.isFinite(factor) || factor >= 1) return 1;
  return Math.max(0.01, factor);
}
