import { mixLimits } from "./limits";
import { previewMix } from "./mixer";
import type { ShopPrinterId } from "./printers";
import type { Filament, PrinterMode } from "./types";

export function physicalSlots(palette: Filament[]): number[] {
  return palette.map((filament, index) => (filament.mixed ? 0 : index + 1)).filter((slot) => slot > 0);
}

export function mixName(palette: Filament[], components: number[], percents: number[]): string {
  return components.map((slot, index) => `${palette[slot - 1]?.name ?? "Spool"} ${percents[index]}%`).join(" · ");
}

export function normalizePercents(values: number[]): number[] {
  const sum = values.reduce((total, value) => total + value, 0) || 1;
  const percents = values.map((value) => Math.max(0, Math.round((value * 100) / sum)));
  const drift = 100 - percents.reduce((total, value) => total + value, 0);
  if (percents.length) percents[0] += drift;
  return percents;
}

export function addMix(
  palette: Filament[],
  components: number[],
  rawPercents: number[],
  mode: PrinterMode,
  printerId?: ShopPrinterId,
): { palette: Filament[]; slot: number } | { error: string } {
  const limits = mixLimits(mode, printerId);
  const unique = [...new Set(components)];
  if (unique.length < 2) return { error: "A mix needs at least two spools." };
  if (unique.length > limits.maxComponents) {
    return {
      error:
        mode === "bambu" && limits.maxComponents <= 3
          ? "Bambu Studio stores 2 or 3 spools in one mix. This one has more."
          : "A toolchanger mix can use up to the 4 heads.",
    };
  }
  if (unique.some((slot) => !palette[slot - 1] || palette[slot - 1].mixed)) {
    return { error: "Mixes are built from real spools, not from other mixes." };
  }
  const mixes = palette.filter((filament) => filament.mixed).length;
  if (mixes >= limits.maxMixes) {
    return { error: `This slicer allows ${limits.maxMixes} mixes. Remove one before adding another.` };
  }
  const percents = normalizePercents(rawPercents);
  const hexes = unique.map((slot) => palette[slot - 1].hex);
  const color = previewMix(hexes, percents, mode === "bambu" && printerId !== "u1");
  const filament: Filament = {
    name: mixName(palette, unique, percents),
    hex: color,
    line: printerId === "u1" ? "Snapmaker mix" : mode === "bambu" ? "Bambu mix" : "Full Spectrum mix",
    mixed: true,
    components: unique,
    percents,
  };
  return { palette: [...palette, filament], slot: palette.length + 1 };
}

function recipeOf(palette: Filament[], slot: number): Record<number, number> | null {
  const filament = palette[slot - 1];
  if (!filament) return null;
  if (!filament.mixed) return { [slot]: 1 };
  const percents = filament.percents ?? [];
  const total = percents.reduce((sum, value) => sum + value, 0) || 1;
  const recipe: Record<number, number> = {};
  filament.components?.forEach((component, index) => {
    recipe[component] = (percents[index] ?? 0) / total;
  });
  return recipe;
}

/**
 * Stepped mixes from one color to another. A step that would need more spools
 * than the slicer allows fails the whole ramp, matching CthulHue.
 */
export function shadeRamp(
  palette: Filament[],
  base: number,
  shade: number,
  steps: number,
  mode: PrinterMode,
  printerId?: ShopPrinterId,
): { palette: Filament[]; slots: number[] } | { error: string } {
  const limits = mixLimits(mode, printerId);
  const from = recipeOf(palette, base);
  const to = recipeOf(palette, shade);
  if (!from || !to) return { error: "Pick two colors that are still on the palette." };
  const slots = [base];
  let next = palette.slice();
  for (let step = 1; step < steps; step++) {
    const blend = step / steps;
    const recipe: Record<number, number> = {};
    for (const [slot, share] of Object.entries(from)) recipe[+slot] = (recipe[+slot] ?? 0) + share * (1 - blend);
    for (const [slot, share] of Object.entries(to)) recipe[+slot] = (recipe[+slot] ?? 0) + share * blend;
    const components = Object.keys(recipe)
      .map(Number)
      .filter((slot) => recipe[slot] > 0.004);
    if (components.length > limits.maxComponents) {
      return {
        error:
          mode === "bambu" && limits.maxComponents <= 3
            ? "That shade would need more than 3 spools in one mix, which Bambu Studio does not store."
            : "That shade would need more than the 4 toolheads.",
      };
    }
    if (components.length === 1) {
      slots.push(components[0]);
      continue;
    }
    const existing = findRecipe(next, recipe);
    if (existing) {
      slots.push(existing);
      continue;
    }
    const added = addMix(
      next,
      components,
      components.map((slot) => recipe[slot] * 100),
      mode,
      printerId,
    );
    if ("error" in added) return added;
    next = added.palette;
    slots.push(added.slot);
  }
  slots.push(shade);
  return { palette: next, slots };
}

function findRecipe(palette: Filament[], recipe: Record<number, number>): number | null {
  for (let index = 0; index < palette.length; index++) {
    const current = recipeOf(palette, index + 1);
    if (!current) continue;
    const keys = new Set([...Object.keys(current), ...Object.keys(recipe)]);
    let same = true;
    for (const key of keys) {
      if (Math.abs((current[+key] ?? 0) - (recipe[+key] ?? 0)) > 0.01) same = false;
    }
    if (same) return index + 1;
  }
  return null;
}

export function pointInPolygon(x: number, y: number, polygon: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const hit = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

/** Horizontal bands on walls and a dot grid on flat faces, so shading prints as solid mixes. */
export function shadeBand(z: number, nz: number, x: number, y: number, level: number, steps: number): number {
  const snapped = Math.max(0, Math.min(steps - 1, Math.round(level * (steps - 1))));
  if (snapped === 0 || snapped === steps - 1) return snapped;
  const flat = Math.abs(nz) > 0.65;
  const gate = flat ? (Math.floor(x / 1.2) + Math.floor(y / 1.2)) % 2 === 0 : Math.floor(z / 0.8) % 2 === 0;
  return gate ? snapped : Math.max(0, snapped - 1);
}
