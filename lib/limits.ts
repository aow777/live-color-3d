import { shopPrinter, type ShopPrinterId } from "./printers";
import type { PrinterMode } from "./types";

/**
 * Limits copied from how CthulHue drives the slicers, not a tighter cap of our own.
 * Bambu Studio stores at most 64 mixes, and each mix lists 2 or 3 spools.
 * A P3C follows that A1/P1 project cap of 32 real spools.
 * An H3C loads 9 tools through SwapTek and the AMS 3H, so the physical cap is 9.
 * A Snapmaker-style toolchanger still has 4 heads. Its mix row can name 3 or 4 of them.
 */
export function mixLimits(mode: PrinterMode, printerId?: ShopPrinterId) {
  if (mode === "toolchanger") return { maxPhysical: 4, maxMixes: 64, maxComponents: 4 };
  const printer = shopPrinter(printerId ?? "p3c");
  return { maxPhysical: printer.maxPhysical, maxMixes: printer.maxMixes, maxComponents: printer.maxComponents };
}
