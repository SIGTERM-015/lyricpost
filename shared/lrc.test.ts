import { describe, expect, it } from "vitest";
import { parsePlain, parseSynced } from "./lrc.ts";

describe("parseSynced", () => {
  it("reads 2- and 3-digit fractions, skips empty lines and sorts repeated stamps", () => {
    const lrc = "[00:01.50] First\n[00:02.123]Second\n[00:03.00]\n[00:05.00][00:00.25] Chorus";
    expect(parseSynced(lrc)).toEqual([
      { timeMs: 250, text: "Chorus" },
      { timeMs: 1500, text: "First" },
      { timeMs: 2123, text: "Second" },
      { timeMs: 5000, text: "Chorus" },
    ]);
  });
});

describe("parsePlain", () => {
  it("drops blank lines and trims", () => {
    expect(parsePlain("  a \n\n\nb\r\n")).toEqual([
      { timeMs: null, text: "a" },
      { timeMs: null, text: "b" },
    ]);
  });
});
