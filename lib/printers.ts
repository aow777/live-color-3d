export type ShopPrinterId = "h3c" | "p3c";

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
  /** Bambu Studio stores 2 or 3 spools in one mix. Not the tool count. */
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
};

export function shopPrinter(id: string | undefined | null): ShopPrinter {
  if (id === "p3c") return shopPrinters.p3c;
  return shopPrinters.h3c;
}

export function isShopPrinterId(value: string | undefined | null): value is ShopPrinterId {
  return value === "h3c" || value === "p3c";
}

export function fitsPrinter(size: { x: number; y: number; z: number }, printer: ShopPrinter): boolean {
  return size.x <= printer.bedX + 0.5 && size.y <= printer.bedY + 0.5 && size.z <= printer.bedZ + 0.5;
}

/** Uniform scale that lands inside the bed. Already-fitting models stay at 1. */
export function scaleToFitFactor(size: { x: number; y: number; z: number }, printer: ShopPrinter): number {
  const axis = (bed: number, span: number) => (bed - 0.5) / Math.max(span, 0.001);
  const factor = Math.min(axis(printer.bedX, size.x), axis(printer.bedY, size.y), axis(printer.bedZ, size.z));
  if (!Number.isFinite(factor) || factor >= 1) return 1;
  return Math.max(0.01, factor);
}
