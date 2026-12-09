import { describe, expect, it } from "vitest";
import { extractPalette, hexToRgb, textToneFor } from "./palette.ts";

function pixels(...colours: [number, number, number, number][]): number[] {
  return colours.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat());
}

describe("extractPalette", () => {
  it("ranks the dominant vivid hue first and keeps distinct hues", () => {
    const palette = extractPalette(pixels([220, 30, 40, 60], [30, 60, 200, 30], [128, 128, 128, 100]));
    expect(palette).toHaveLength(3);
    const [red, blue, grey] = palette.map(hexToRgb) as [number, number, number][];
    expect(red[0]).toBeGreaterThan(red[2] * 3);
    expect(blue[2]).toBeGreaterThan(blue[0] * 3);
    expect(grey[0]).toBe(grey[2]);
  });

  it("merges near-identical hues", () => {
    expect(extractPalette(pixels([200, 40, 40, 50], [210, 50, 45, 50]))).toHaveLength(1);
  });

  it("falls back to a single neutral for greyscale art", () => {
    expect(extractPalette(pixels([10, 10, 10, 50], [250, 250, 250, 50]))).toEqual(["#828282"]);
  });

  it("darkens pastels into a mid-tone band", () => {
    const [pale] = extractPalette(pixels([255, 200, 210, 20]));
    const [r, g, b] = hexToRgb(pale!);
    expect(Math.max(r, g, b)).toBeLessThan(255);
    expect(Math.min(r, g, b)).toBeLessThan(100);
  });
});

describe("textToneFor", () => {
  it.each([
    ["#ffffff", "dark"],
    ["#f5d547", "dark"],
    ["#549aab", "dark"],
    ["#9d0037", "light"],
    ["#1e1b3a", "light"],
  ] as const)("%s → %s", (bg, tone) => {
    expect(textToneFor(bg)).toBe(tone);
  });
});
