import mixerModel from "./data/filament-mixer.json";
import measuredTable from "./data/bambu-measured-mixes.json";
import { hexToRgb } from "./color";

type Anchor = number[];
const measured = measuredTable as Record<string, Anchor[]>;
const powers = mixerModel.powers;
const coef = mixerModel.coef;
const intercept = mixerModel.intercept;

/** FilamentMixer pairwise blend. t is the share of the second color, 0..1. */
export function mixLerp(first: number[], second: number[], t: number): number[] {
  if (t <= 0) return first.slice();
  if (t >= 1) return second.slice();
  const input = [first[0], first[1], first[2], second[0], second[1], second[2], t];
  const out = [intercept[0], intercept[1], intercept[2]];
  for (let term = 0; term < 330; term++) {
    let value = 1;
    for (let axis = 0; axis < 7; axis++) {
      const exponent = powers[term * 7 + axis];
      for (let step = 0; step < exponent; step++) value *= input[axis];
    }
    out[0] += value * coef[term * 3];
    out[1] += value * coef[term * 3 + 1];
    out[2] += value * coef[term * 3 + 2];
  }
  return out.map((channel) => Math.max(0, Math.min(255, Math.trunc(channel))));
}

export function rgbToHex(rgb: number[]): string {
  return (
    "#" +
    rgb
      .map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function labToHex(l: number, a: number, b: number): string {
  const fy = (l + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  const finv = (t: number) => {
    const cubed = t * t * t;
    return cubed > 216 / 24389 ? cubed : (t * 116 - 16) / (24389 / 27);
  };
  const x = 0.95047 * finv(fx);
  const y = finv(fy);
  const z = 1.08883 * finv(fz);
  const linear = [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ];
  return (
    "#" +
    linear
      .map((channel) => {
        const clamped = Math.max(0, Math.min(1, channel));
        const gamma = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
        return Math.max(0, Math.min(255, Math.round(gamma * 255)))
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
      .toUpperCase()
  );
}

/** Bambu's measured print color, or null when this recipe is not in the table. */
export function measuredMix(hexes: string[], weights: number[]): string | null {
  if (hexes.length < 2 || hexes.length !== weights.length || hexes.length > 3) return null;
  const pairs = hexes.map((hex, index) => [hex.toUpperCase(), Math.round(weights[index])] as const);
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  const key = pairs.map((pair) => pair[0]).join("");
  const anchors = measured[key];
  if (!anchors) return null;
  let ratios = pairs.map((pair) => pair[1]);
  const sum = ratios.reduce((total, value) => total + value, 0);
  if (sum > 0 && sum !== 100) {
    ratios = ratios.map((value) => Math.round((value * 100) / sum));
    const next = ratios.reduce((total, value) => total + value, 0);
    if (next !== 100) {
      let biggest = 0;
      for (let i = 1; i < ratios.length; i++) if (ratios[i] > ratios[biggest]) biggest = i;
      ratios[biggest] += 100 - next;
    }
  }
  const count = ratios.length;
  for (const anchor of anchors) {
    if (ratios.every((value, index) => anchor[index] === value)) return String(anchor[count + 3]);
  }
  if (count === 2) {
    const ordered = anchors.slice().sort((a, b) => a[0] - b[0]);
    let low = 0;
    while (low + 2 < ordered.length && ordered[low + 1][0] <= ratios[0]) low++;
    const left = ordered[low];
    const right = ordered[Math.min(low + 1, ordered.length - 1)];
    const span = right[0] - left[0];
    const t = span > 0 ? (ratios[0] - left[0]) / span : 0;
    return labToHex(left[2] + t * (right[2] - left[2]), left[3] + t * (right[3] - left[3]), left[4] + t * (right[4] - left[4]));
  }
  const ranked = anchors
    .map((anchor) => ({
      anchor,
      distance: Math.hypot(ratios[0] - anchor[0], ratios[1] - anchor[1]),
    }))
    .sort((a, b) => a.distance - b.distance);
  if (ranked[0] && ranked[0].distance === 0) return String(ranked[0].anchor[count + 3]);
  let l = 0;
  let a = 0;
  let b = 0;
  let weight = 0;
  for (const row of ranked.slice(0, 3)) {
    const w = 1 / (row.distance * row.distance || 1e-6);
    l += w * row.anchor[count];
    a += w * row.anchor[count + 1];
    b += w * row.anchor[count + 2];
    weight += w;
  }
  return labToHex(l / weight, a / weight, b / weight);
}

/** Fold colors one after another, the way Full Spectrum previews a mix of any length. */
export function predictMix(hexes: string[], weights: number[]): string {
  let acc = 0;
  let color = [128, 128, 128];
  for (let i = 0; i < hexes.length; i++) {
    const weight = weights[i];
    if (!(weight > 0)) continue;
    if (!acc) {
      color = hexToRgb(hexes[i]);
      acc = weight;
    } else {
      const total = acc + weight;
      color = mixLerp(color, hexToRgb(hexes[i]), weight / total);
      acc = total;
    }
  }
  return rgbToHex(color);
}

/** Measured table first for 2–3 Bambu colors, otherwise the MIT predictor. */
export function previewMix(hexes: string[], weights: number[], preferMeasured: boolean): string {
  if (preferMeasured) {
    const measuredColor = measuredMix(hexes, weights);
    if (measuredColor) return measuredColor;
  }
  return predictMix(hexes, weights);
}

export type GalleryMix = {
  slots: number[];
  percents: number[];
  color: string;
  measured: boolean;
};

/** Mixes a customer can start from: Bambu's measurements when the spools match, otherwise predictions. */
export function galleryFor(physical: { slot: number; hex: string }[], mode: "bambu" | "toolchanger"): GalleryMix[] {
  if (mode === "bambu") {
    const measuredMixes = measuredGallery(physical);
    if (measuredMixes.length) return measuredMixes;
  }
  return predictedGallery(physical);
}

function measuredGallery(physical: { slot: number; hex: string }[]): GalleryMix[] {
  const byHex = new Map<string, number[]>();
  for (const spool of physical) {
    const hex = spool.hex.toUpperCase();
    const list = byHex.get(hex) ?? [];
    list.push(spool.slot);
    byHex.set(hex, list);
  }
  const out: GalleryMix[] = [];
  for (const [key, anchors] of Object.entries(measured)) {
    const hexes = key.match(/#[0-9A-F]{6}/g) ?? [];
    if (hexes.some((hex) => !byHex.has(hex))) continue;
    const slots = hexes.map((hex) => byHex.get(hex)![0]);
    for (const anchor of anchors) {
      const percents = hexes.map((_, index) => anchor[index]);
      out.push({
        slots,
        percents,
        color: String(anchor[hexes.length + 3]),
        measured: true,
      });
    }
  }
  return out;
}

function predictedGallery(physical: { slot: number; hex: string }[]): GalleryMix[] {
  const out: GalleryMix[] = [];
  const push = (spools: { slot: number; hex: string }[], percents: number[]) => {
    out.push({
      slots: spools.map((spool) => spool.slot),
      percents,
      color: predictMix(
        spools.map((spool) => spool.hex),
        percents,
      ),
      measured: false,
    });
  };
  for (let i = 0; i < physical.length; i++) {
    for (let j = i + 1; j < physical.length; j++) {
      for (let share = 10; share <= 90; share += 10) push([physical[i], physical[j]], [share, 100 - share]);
    }
  }
  const triples = [
    [60, 20, 20],
    [20, 60, 20],
    [20, 20, 60],
    [40, 40, 20],
    [40, 20, 40],
    [20, 40, 40],
  ];
  for (let i = 0; i < physical.length; i++) {
    for (let j = i + 1; j < physical.length; j++) {
      for (let k = j + 1; k < physical.length; k++) {
        for (const split of triples) push([physical[i], physical[j], physical[k]], split);
      }
    }
  }
  return out;
}

const PALETTE_COLORS = ["#000000", "#0090DA", "#E24585", "#FCE300", "#FFFFFF"];

export type SwatchRecipe = { hexes: string[]; percents: number[]; color: string; number: number };

/** The 290 numbered PLA Palette CMYKW mixes, in a stable order. */
export function paletteSwatches(): SwatchRecipe[] {
  const rows: SwatchRecipe[] = [];
  for (const [key, anchors] of Object.entries(measured)) {
    const hexes = key.match(/#[0-9A-F]{6}/g) ?? [];
    if (hexes.some((hex) => !PALETTE_COLORS.includes(hex))) continue;
    for (const anchor of anchors) {
      const percents = hexes.map((_, index) => anchor[index]);
      rows.push({ hexes, percents, color: String(anchor[hexes.length + 3]), number: 0 });
    }
  }
  rows.sort((a, b) => recipeKey(a.hexes, a.percents).localeCompare(recipeKey(b.hexes, b.percents)));
  rows.forEach((row, index) => {
    row.number = index + 1;
  });
  return rows;
}

export function recipeKey(hexes: string[], percents: number[]): string {
  return hexes
    .map((hex, index) => `${hex.toUpperCase()}:${percents[index]}`)
    .sort()
    .join("|");
}
