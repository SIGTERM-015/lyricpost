import type { LyricLine } from "./types.ts";

const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/** Parses LRC text (one or more `[mm:ss.xx]` stamps per line) into sorted lines. */
export function parseSynced(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (stamps.length === 0) continue;
    const text = raw.replace(STAMP, "").trim();
    if (!text) continue;
    for (const [, m, s, frac = "0"] of stamps) {
      const ms = Number(frac.padEnd(3, "0"));
      lines.push({ timeMs: Number(m) * 60_000 + Number(s) * 1000 + ms, text });
    }
  }
  return lines.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
}

export function parsePlain(text: string): LyricLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text) => ({ timeMs: null, text }));
}
