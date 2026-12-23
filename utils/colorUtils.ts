/**
 * Pure color conversion, WCAG contrast, and quantized logo palette extraction
 * utilities for the Admin Themes Studio.
 */

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export type WcagContrastRating = "AAA" | "AA" | "AA Large" | "Low";

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Validates and normalizes a CSS hex color string into lowercase `#rrggbb`.
 * Returns `null` if invalid.
 */
export function normalizeHex(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const expanded = raw
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return `#${raw.toLowerCase()}`;
  }
  return null;
}

export function sanitizeHex(
  input: string | null | undefined,
  fallback = "#1b4332"
): string {
  return normalizeHex(input) ?? fallback;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = sanitizeHex(hex).slice(1);
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const rr = Math.round(clamp(r, 0, 255))
    .toString(16)
    .padStart(2, "0");
  const gg = Math.round(clamp(g, 0, 255))
    .toString(16)
    .padStart(2, "0");
  const bb = Math.round(clamp(b, 0, 255))
    .toString(16)
    .padStart(2, "0");
  return `#${rr}${gg}${bb}`;
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
        break;
      case gn:
        h = ((bn - rn) / delta + 2) * 60;
        break;
      default:
        h = ((rn - gn) / delta + 4) * 60;
        break;
    }
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hexToHsl(hex: string): HslColor {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

function channelToLinear(v: number): number {
  const s = clamp(v, 0, 255) / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * channelToLinear(r) +
    0.7152 * channelToLinear(g) +
    0.0722 * channelToLinear(b)
  );
}

/** WCAG 2.1 contrast ratio between two hex colors (1..21). */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function wcagContrastRating(ratio: number): WcagContrastRating {
  if (ratio >= 7) return "AAA";
  if (ratio >= 4.5) return "AA";
  if (ratio >= 3) return "AA Large";
  return "Low";
}

/**
 * Extracts up to `maxColors` visually distinct dominant colors from RGBA pixel
 * data (`Uint8ClampedArray` or number array), skipping transparent pixels and
 * de-duplicating colors within a perceptual RGB distance threshold.
 */
export function extractPaletteFromImageData(
  rgba: ArrayLike<number>,
  maxColors = 6
): string[] {
  const buckets = new Map<
    string,
    { count: number; rSum: number; gSum: number; bSum: number; satWeight: number }
  >();

  const len = rgba.length;
  // Stride across large images to keep extraction instantaneous
  const pixelCount = Math.floor(len / 4);
  const pixelStep = Math.max(1, Math.floor(pixelCount / 10000));

  for (let p = 0; p < pixelCount; p += pixelStep) {
    const i = p * 4;
    const a = rgba[i + 3];
    if (a < 140) continue; // ignore transparent / anti-aliased edge pixels

    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    // Quantize to 24-step buckets (11 bins per channel)
    const rq = Math.round(r / 24);
    const gq = Math.round(g / 24);
    const bq = Math.round(b / 24);
    const key = `${rq},${gq},${bq}`;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = (r + g + b) / 3;
    // Slightly boost saturated mid-tones over pure black/white backgrounds
    const weight =
      lum < 18 || lum > 242 ? 0.35 : 1 + sat * 1.6;

    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.satWeight += weight;
    } else {
      buckets.set(key, {
        count: 1,
        rSum: r,
        gSum: g,
        bSum: b,
        satWeight: weight,
      });
    }
  }

  const candidates = [...buckets.values()]
    .map((b) => ({
      r: Math.round(b.rSum / b.count),
      g: Math.round(b.gSum / b.count),
      b: Math.round(b.bSum / b.count),
      score: b.satWeight,
    }))
    .sort((a, b) => b.score - a.score);

  const selected: { r: number; g: number; b: number }[] = [];
  const minDistSq = 46 * 46;

  for (const c of candidates) {
    if (selected.length >= maxColors) break;
    const tooClose = selected.some((s) => {
      const dr = s.r - c.r;
      const dg = s.g - c.g;
      const db = s.b - c.b;
      return dr * dr + dg * dg + db * db < minDistSq;
    });
    if (!tooClose) {
      selected.push(c);
    }
  }

  return selected.map((c) => rgbToHex(c.r, c.g, c.b));
}
