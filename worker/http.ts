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
    // Error pages are often plain text ("Not Found"); let callers act on the status.
    if (!response.ok) return { status: response.status, data: undefined };
    throw new HttpError(502, "Upstream returned invalid JSON");
  }
  return { status: response.status, data };
}

/** Reads at most `limit` bytes of a body as text, cancelling the rest. */
export async function readTextCapped(response: Response, limit: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(Math.min(size, limit));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.length - offset);
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.length) break;
  }
  return new TextDecoder().decode(bytes);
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
