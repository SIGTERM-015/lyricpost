export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export const UPSTREAM_TIMEOUT_MS = 8_000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit = {},
): Promise<Response> {
  const signal = init.signal ?? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, `Upstream request failed`);
  }
}

export async function fetchJson(
  url: string,
  init: RequestInit = {},
): Promise<{ status: number; data: unknown }> {
  const response = await fetchWithTimeout(url, init);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new HttpError(502, `Upstream returned HTTP ${response.status}`);
    }
    throw new HttpError(502, "Upstream returned invalid JSON");
  }
  return { status: response.status, data };
}

/** Lowercase, decompose accents, strip punctuation and parenthesized/bracketed parts. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Lowercase, decompose accents, strip punctuation (keeps text inside parentheses). */
export function normalizeLoose(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const EDITION_SUFFIX_RE =
  /\s*(?:[-–—]\s*(?:remaster(?:ed)?(?:\s+\d{4})?|\d{4}\s+remaster(?:ed)?|live(?:\s+[^-–—]*)?|radio\s+edit|single\s+version|album\s+version|acoustic(?:\s+version)?|mono|stereo|deluxe(?:\s+edition)?|explicit|clean|bonus\s+track|original\s+mix|extended(?:\s+mix|\s+version)?)|\((?:remaster(?:ed)?[^)]*|\d{4}\s+remaster[^)]*|live[^)]*|radio\s+edit|single\s+version|album\s+version|acoustic[^)]*|mono|stereo|deluxe[^)]*|explicit|clean|bonus\s+track|feat\.?[^)]*|ft\.?[^)]*)\)|\[(?:remaster(?:ed)?[^\]]*|\d{4}\s+remaster[^\]]*|live[^\]]*|radio\s+edit|explicit|clean|feat\.?[^\]]*|ft\.?[^\]]*)\])\s*$/i;

/** Strip common Spotify/streaming edition suffixes (" - Remastered 2011", "(Remastered)", "- Live", etc.). */
export function stripTitleEditions(title: string): string {
  let current = title.trim();
  for (let i = 0; i < 4; i++) {
    const next = current.replace(EDITION_SUFFIX_RE, "").trim();
    if (next === current || next.length === 0) break;
    current = next;
  }
  return current;
}
