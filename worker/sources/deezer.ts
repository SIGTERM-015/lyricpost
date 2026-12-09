import {
  HttpError,
  asFiniteNumber,
  asNonEmptyString,
  fetchJson,
  isRecord,
} from "../http.ts";
import type { Track } from "../../shared/types.ts";

const DEEZER_API = "https://api.deezer.com";

export function parseDeezerError(data: unknown): { code: number | null; message: string } | null {
  if (!isRecord(data) || !isRecord(data.error)) return null;
  const code = asFiniteNumber(data.error.code);
  const message = asNonEmptyString(data.error.message) ?? "Deezer API error";
  return { code, message };
}

function extractArtists(raw: Record<string, unknown>, includeContributors: boolean): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: unknown) => {
    const clean = asNonEmptyString(name);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    names.push(clean);
  };

  if (isRecord(raw.artist)) {
    add(raw.artist.name);
  }
  if (includeContributors && Array.isArray(raw.contributors)) {
    for (const contributor of raw.contributors) {
      if (isRecord(contributor)) add(contributor.name);
    }
  }
  return names;
}

export function mapDeezerTrack(
  raw: unknown,
  options: { includeContributors?: boolean } = {},
): Track | null {
  if (!isRecord(raw)) return null;
  const id = asFiniteNumber(raw.id);
  const title = asNonEmptyString(raw.title);
  if (id === null || !title) return null;

  const artists = extractArtists(raw, options.includeContributors ?? true);
  const albumObj = isRecord(raw.album) ? raw.album : null;
  const album = albumObj ? asNonEmptyString(albumObj.title) : null;
  const cover = albumObj
    ? (asNonEmptyString(albumObj.cover_xl) ??
      asNonEmptyString(albumObj.cover_big) ??
      asNonEmptyString(albumObj.cover_medium) ??
      asNonEmptyString(albumObj.cover))
    : null;
  const duration = asFiniteNumber(raw.duration);
  const url = asNonEmptyString(raw.link) ?? `https://www.deezer.com/track/${id}`;

  return {
    ref: `dz:${id}`,
    platform: "deezer",
    title,
    artists,
    album,
    durationSec: duration !== null && duration > 0 ? Math.round(duration) : null,
    cover,
    url,
    accent: null,
  };
}

export function dedupeTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const track of tracks) {
    const key = `${track.title.trim().toLowerCase()}\0${(track.artists[0] ?? "").trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(track);
  }
  return out;
}

export function mapDeezerSearchPayload(data: unknown): Track[] {
  const err = parseDeezerError(data);
  if (err) {
    throw new HttpError(502, `Deezer error: ${err.message}`);
  }
  if (!isRecord(data) || !Array.isArray(data.data)) {
    throw new HttpError(502, "Unexpected Deezer search response");
  }
  const tracks: Track[] = [];
  for (const item of data.data) {
    const mapped = mapDeezerTrack(item, { includeContributors: true });
    if (mapped) tracks.push(mapped);
  }
  return dedupeTracks(tracks);
}

export async function searchDeezer(query: string, limit: number): Promise<Track[]> {
  const url = `${DEEZER_API}/search?q=${encodeURIComponent(query)}&limit=${encodeURIComponent(String(limit))}`;
  const { status, data } = await fetchJson(url);
  if (status >= 400) {
    throw new HttpError(502, `Deezer returned HTTP ${status}`);
  }
  return mapDeezerSearchPayload(data);
}

export async function resolveDeezerTrack(id: string): Promise<Track> {
  const url = `${DEEZER_API}/track/${encodeURIComponent(id)}`;
  const { status, data } = await fetchJson(url);
  if (status === 404) {
    throw new HttpError(404, "Deezer track not found");
  }
  if (status >= 400) {
    throw new HttpError(502, `Deezer returned HTTP ${status}`);
  }
  const err = parseDeezerError(data);
  if (err) {
    if (err.code === 800) {
      throw new HttpError(404, "Deezer track not found");
    }
    throw new HttpError(502, `Deezer error: ${err.message}`);
  }
  const track = mapDeezerTrack(data, { includeContributors: true });
  if (!track) {
    throw new HttpError(502, "Unexpected Deezer track response");
  }
  return track;
}
