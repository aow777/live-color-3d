import { hexToRgb } from "./color";
import { addMix } from "./mixes";
import { previewMix } from "./mixer";
import type { Filament, PrinterMode } from "./types";

export type DecalPose = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  scale: number;
  rot: number;
};

/** Screen point to image pixel, after the decal's move, scale, and rotation. */
export function decalSample(sx: number, sy: number, pose: DecalPose): { u: number; v: number } | null {
  const dx = sx - pose.cx;
  const dy = sy - pose.cy;
  const c = Math.cos(-pose.rot);
  const s = Math.sin(-pose.rot);
  const u = (dx * c - dy * s) / pose.scale + pose.width / 2;
  const v = (dx * s + dy * c) / pose.scale + pose.height / 2;
  if (u < 0 || v < 0 || u >= pose.width || v >= pose.height) return null;
  return { u, v };
}

function quantize(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const step = (channel: number) => Math.round(channel / 32) * 32;
  return `#${[step(r), step(g), step(b)].map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function distance(a: string, b: string): number {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return (ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2;
}

function bestPair(hex: string, physical: { slot: number; hex: string }[], mode: PrinterMode) {
  let best: { slots: number[]; percents: number[]; color: string; distance: number } | null = null;
  for (let i = 0; i < physical.length; i++) {
    for (let j = i + 1; j < physical.length; j++) {
      for (let share = 10; share <= 90; share += 10) {
        const percents = [share, 100 - share];
        const color = previewMix([physical[i].hex, physical[j].hex], percents, mode === "bambu");
        const score = distance(hex, color);
        if (!best || score < best.distance) {
          best = { slots: [physical[i].slot, physical[j].slot], percents, color, distance: score };
        }
      }
    }
  }
  return best;
}

/**
 * Add pair mixes for the common colors in a projected photo when a mix is closer
 * than any spool or mix already on the palette. Stops at the slicer's mix limit.
 */
export function mixesForImage(samples: string[], palette: Filament[], mode: PrinterMode, maxNew = 8): Filament[] {
  const counts = new Map<string, number>();
  for (const sample of samples) {
    const key = quantize(sample);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxNew);
  let next = palette.slice();
  for (const [hex] of ranked) {
    const physical = next
      .map((filament, index) => ({ slot: index + 1, hex: filament.hex, mixed: filament.mixed }))
      .filter((filament) => !filament.mixed);
    const pair = bestPair(hex, physical, mode);
    if (!pair) continue;
    const nearest = Math.min(...next.map((filament) => distance(hex, filament.hex)));
    if (nearest <= pair.distance) continue;
    const added = addMix(next, pair.slots, pair.percents, mode);
    if ("error" in added) break;
    next = added.palette;
  }
  return next;
}
