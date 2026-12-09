/** Line selection is a sorted list of unique line indexes. */

export function toggleLine(selection: number[], index: number, anchor: number | null, extend: boolean): number[] {
  const set = new Set(selection);
  if (extend && anchor !== null) {
    const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
    for (let i = from; i <= to; i++) set.add(i);
  } else if (set.has(index)) {
    set.delete(index);
  } else {
    set.add(index);
  }
  return [...set].sort((a, b) => a - b);
}

/** `[3,4,5,6,9]` → `"3-6,9"` */
export function encodeRanges(selection: number[]): string {
  const parts: string[] = [];
  let start: number | undefined;
  let prev: number | undefined;
  for (const i of [...selection, Number.NaN]) {
    if (prev !== undefined && i === prev + 1) {
      prev = i;
      continue;
    }
    if (start !== undefined) parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = i;
  }
  return parts.join(",");
}

/** Inverse of `encodeRanges`; ignores malformed parts and indexes ≥ `max`. */
export function decodeRanges(text: string, max: number): number[] {
  const set = new Set<number>();
  for (const part of text.split(",")) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const from = Number(m[1]);
    const to = Math.min(Number(m[2] ?? m[1]), max - 1, from + 200);
    for (let i = from; i <= to; i++) set.add(i);
  }
  return [...set].sort((a, b) => a - b);
}
