/** Colour helpers: palette extraction from a cover and text contrast. */

export type Hex = `#${string}`;

function toHex(r: number, g: number, b: number): Hex {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return [h, s, l];
}

function hslToHex(h: number, s: number, l: number): Hex {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** Pulls a colour into the mid-tone band where both light and dark text stay legible. */
function cardTone(r: number, g: number, b: number): Hex {
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToHex(h, Math.min(s, 0.78), Math.min(0.62, Math.max(0.3, l)));
}

interface Bucket {
  r: number;
  g: number;
  b: number;
  count: number;
  score: number;
  hue: number;
}

/**
 * Picks up to `max` distinct, card-friendly colours from RGBA pixel data.
 * Vivid hues rank above greys; near-identical hues are merged.
 */
export function extractPalette(data: ArrayLike<number>, max = 5): Hex[] {
  const HUE_BUCKETS = 15;
  const hues: (Bucket | undefined)[] = [];
  const neutral = { r: 0, g: 0, b: 0, count: 0 };

  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (data[i + 3]! < 128) continue;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.15 || l < 0.1 || l > 0.93) {
      neutral.r += r;
      neutral.g += g;
      neutral.b += b;
      neutral.count++;
      continue;
    }
    const key = Math.floor(h / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
    const bucket = (hues[key] ??= { r: 0, g: 0, b: 0, count: 0, score: 0, hue: 0 });
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.count++;
    bucket.score += s * (1 - Math.abs(l - 0.5));
  }

  const ranked = hues
    .filter((b): b is Bucket => !!b && b.count > 0)
    .map((b) => ({ ...b, hue: rgbToHsl(b.r / b.count, b.g / b.count, b.b / b.count)[0] }))
    .sort((a, b) => b.score - a.score);

  const picked: Bucket[] = [];
  for (const bucket of ranked) {
    const close = picked.some((p) => {
      const d = Math.abs(p.hue - bucket.hue);
      return Math.min(d, 360 - d) < 22;
    });
    if (!close) picked.push(bucket);
    if (picked.length === max) break;
  }

  const colours = picked.map((b) => cardTone(b.r / b.count, b.g / b.count, b.b / b.count));
  if (colours.length < max && neutral.count > 0) {
    const n = neutral.count;
    const [, , l] = rgbToHsl(neutral.r / n, neutral.g / n, neutral.b / n);
    colours.push(hslToHex(0, 0, Math.min(0.62, Math.max(0.3, l))));
  }
  return colours;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Which text tone reads better on `bg`. */
export function textToneFor(bg: string): "light" | "dark" {
  const L = luminance(bg);
  // Contrast against white vs. against near-black (#141414, L≈0.007).
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.057 ? "light" : "dark";
}

/** A darker sibling of `hex`, used for frame gradients. */
export function shade(hex: string, lightness: number): Hex {
  const [h, s] = rgbToHsl(...hexToRgb(hex));
  return hslToHex(h, Math.min(1, s * 1.05), lightness);
}

/** Reads a palette from an image URL (needs CORS headers on the image). */
export async function paletteFromImage(src: string): Promise<Hex[]> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = src;
  await img.decode();
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  return extractPalette(ctx.getImageData(0, 0, size, size).data);
}
