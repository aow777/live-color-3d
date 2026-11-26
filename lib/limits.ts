import type { PrinterMode } from "./types";

/**
 * Limits copied from how CthulHue drives the slicers, not a tighter cap of our own.
 * Bambu Studio stores at most 32 real spools and 64 mixes, and each mix lists 2 or 3 spools.
 * A toolchanger has 4 heads. Full Spectrum's mix row can name 3 or 4 of those heads
 * (pair mode for 2, explicit weights for 3+). CthulHue still stops at 64 mixes there.
 */
export function mixLimits(mode: PrinterMode) {
  if (mode === "toolchanger") return { maxPhysical: 4, maxMixes: 64, maxComponents: 4 };
  return { maxPhysical: 32, maxMixes: 64, maxComponents: 3 };
}
