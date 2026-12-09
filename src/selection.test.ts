import { describe, expect, it } from "vitest";
import { decodeRanges, encodeRanges, toggleLine } from "./selection.ts";

describe("toggleLine", () => {
  it("toggles single lines and keeps them sorted", () => {
    expect(toggleLine([5], 2, null, false)).toEqual([2, 5]);
    expect(toggleLine([2, 5], 5, 2, false)).toEqual([2]);
  });
  it("extends a range from the anchor in either direction", () => {
    expect(toggleLine([1], 4, 1, true)).toEqual([1, 2, 3, 4]);
    expect(toggleLine([8], 6, 8, true)).toEqual([6, 7, 8]);
  });
});

describe("ranges", () => {
  it("round-trips", () => {
    expect(encodeRanges([3, 4, 5, 6, 9, 11, 12])).toBe("3-6,9,11-12");
    expect(decodeRanges("3-6,9,11-12", 20)).toEqual([3, 4, 5, 6, 9, 11, 12]);
    expect(encodeRanges([])).toBe("");
  });
  it("drops garbage and out-of-range lines", () => {
    expect(decodeRanges("2-4,x,7,99", 8)).toEqual([2, 3, 4, 7]);
  });
});
