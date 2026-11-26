export function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace("#", "");
  const n = Number.parseInt(cleaned, 16);
  if (!Number.isFinite(n) || cleaned.length !== 6) return [200, 200, 200];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

/** 1-based index of the closest palette color in RGB. */
export function nearestFilament(hex: string, palette: { hex: string }[]): number {
  const [r, g, b] = hexToRgb(hex);
  let best = 1;
  let score = Number.POSITIVE_INFINITY;
  palette.forEach((filament, index) => {
    const [r2, g2, b2] = hexToRgb(filament.hex);
    const distance = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (distance < score) {
      score = distance;
      best = index + 1;
    }
  });
  return best;
}
