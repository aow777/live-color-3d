/**
 * Whole-triangle paint_color values for Bambu Studio / PrusaSlicer.
 *
 * The on-disk format is TriangleSelector's bit stream: nibbles are stored
 * least-significant-nibble last, each node is a 2-bit split count plus a
 * 2-bit state, and state 3 is an escape that adds the following 4-bit groups
 * (a group of 15 means "add 15 and keep reading"). A split of 0 is a leaf.
 * This file is an independent implementation of that public encoding.
 */

function pushBits(bits: number[], value: number, width: number) {
  for (let i = 0; i < width; i++) bits.push((value >> i) & 1);
}

/** Encode one 1-based filament slot. Slot 0 (unpainted) returns an empty string. */
export function encodeFilamentSlot(slot: number): string {
  if (!slot || slot < 0) return "";
  const bits: number[] = [];
  pushBits(bits, 0, 2);
  if (slot < 3) {
    pushBits(bits, slot, 2);
  } else {
    pushBits(bits, 3, 2);
    let remainder = slot - 3;
    while (remainder >= 15) {
      pushBits(bits, 15, 4);
      remainder -= 15;
    }
    pushBits(bits, remainder, 4);
  }
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    let nibble = 0;
    for (let bit = 0; bit < 4; bit++) nibble |= (bits[i + bit] ?? 0) << bit;
    hex = nibble.toString(16).toUpperCase() + hex;
  }
  return hex;
}

/**
 * Decode a paint_color string to one slot for the whole triangle.
 * Subdivided triangles contribute every leaf; the most common leaf wins.
 */
export function decodeFilamentSlot(code: string): number {
  if (!code) return 0;
  const nibbles: number[] = [];
  for (let i = code.length - 1; i >= 0; i--) {
    const n = Number.parseInt(code[i], 16);
    if (Number.isNaN(n)) return 0;
    nibbles.push(n);
  }
  let cursor = 0;
  const total = nibbles.length * 4;
  const read = (width: number) => {
    let value = 0;
    for (let bit = 0; bit < width; bit++) {
      if (cursor >= total) return value;
      const nibble = nibbles[cursor >> 2];
      value |= ((nibble >> (cursor & 3)) & 1) << bit;
      cursor++;
    }
    return value;
  };
  const tally = new Map<number, number>();
  const walk = (depth: number) => {
    if (depth > 24 || cursor >= total) return;
    const split = read(2);
    if (split === 0) {
      let state = read(2);
      if (state === 3) {
        state = 3;
        let extra = read(4);
        while (extra === 15) {
          state += 15;
          extra = read(4);
        }
        state += extra;
      }
      tally.set(state, (tally.get(state) ?? 0) + 1);
      return;
    }
    read(2);
    for (let child = 0; child <= split; child++) walk(depth + 1);
  };
  walk(0);
  let best = 0;
  let count = -1;
  for (const [state, hits] of tally) {
    if (hits > count) {
      best = state;
      count = hits;
    }
  }
  return best;
}
