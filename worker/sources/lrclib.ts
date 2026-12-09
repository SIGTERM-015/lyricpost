import {
  HttpError,
  asFiniteNumber,
  asNonEmptyString,
  asString,
  fetchJson,
  isRecord,
  normalizeText,
  stripTitleEditions,
} from "../http.ts";
import { parsePlain, parseSynced } from "../../shared/lrc.ts";
import type { Lyrics, LyricsCandidate, LyricsResponse } from "../../shared/types.ts";

const LRCLIB_API = "https://lrclib.net/api";
const LRCLIB_HEADERS = { "User-Agent": "LyricPost/2.0" };
const MAX_CANDIDATES = 8;

export interface LrclibEntry {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export interface LyricsQuery {
  title: string;
  artist: string;
  album?: string | null;
  durationSec?: number | null;
}

export function parseLrclibEntry(raw: unknown): LrclibEntry | null {
  if (!isRecord(raw)) return null;
  const id = asFiniteNumber(raw.id);
  const trackName = asNonEmptyString(raw.trackName) ?? asNonEmptyString(raw.name);
  const artistName = asNonEmptyString(raw.artistName);
  if (id === null || !trackName || !artistName) return null;

  const albumName = asNonEmptyString(raw.albumName);
  const duration = asFiniteNumber(raw.duration);
  const instrumental = raw.instrumental === true;
  const plainRaw = asString(raw.plainLyrics);
  const syncedRaw = asString(raw.syncedLyrics);

  const plainLyrics = plainRaw && plainRaw.trim().length > 0 ? plainRaw : null;
  const syncedLyrics = syncedRaw && syncedRaw.trim().length > 0 ? syncedRaw : null;

  return {
    id,
    trackName,
    artistName,
    albumName,
    duration: duration !== null && duration > 0 ? Math.round(duration) : null,
    instrumental,
    plainLyrics,
    syncedLyrics,
  };
}

export function parseLrclibList(data: unknown): LrclibEntry[] {
  if (!Array.isArray(data)) {
    throw new HttpError(502, "Unexpected lrclib search response");
  }
  const seen = new Set<number>();
  const entries: LrclibEntry[] = [];
  for (const item of data) {
    const parsed = parseLrclibEntry(item);
    if (!parsed || seen.has(parsed.id)) continue;
    // Skip completely empty non-instrumental entries
    if (!parsed.instrumental && !parsed.syncedLyrics && !parsed.plainLyrics) continue;
    seen.add(parsed.id);
    entries.push(parsed);
  }
  return entries;
}

function entryMeta(entry: LrclibEntry): Pick<Lyrics, "id" | "title" | "artist" | "album" | "durationSec"> {
  return {
    id: entry.id,
    title: entry.trackName,
    artist: entry.artistName,
    album: entry.albumName,
    durationSec: entry.duration,
  };
}

export function entryToLyrics(entry: LrclibEntry): Lyrics {
  if (entry.syncedLyrics) {
    const lines = parseSynced(entry.syncedLyrics);
    if (lines.length > 0) {
      return {
        ...entryMeta(entry),
        instrumental: entry.instrumental,
        synced: true,
        lines,
      };
    }
  }
  if (entry.plainLyrics) {
    return {
      ...entryMeta(entry),
      instrumental: entry.instrumental,
      synced: false,
      lines: parsePlain(entry.plainLyrics),
    };
  }
  return {
    ...entryMeta(entry),
    instrumental: entry.instrumental,
    synced: false,
    lines: [],
  };
}

export function entryToCandidate(entry: LrclibEntry): LyricsCandidate {
  return {
    id: entry.id,
    title: entry.trackName,
    artist: entry.artistName,
    album: entry.albumName,
    durationSec: entry.duration,
    synced: entry.syncedLyrics !== null && parseSynced(entry.syncedLyrics).length > 0,
  };
}

export function scoreLrclibEntry(entry: LrclibEntry, query: LyricsQuery): number {
  let score = 0;

  // 1. Strongly prefer |duration diff| <= 3s when duration is given
  if (query.durationSec != null && entry.duration !== null) {
    const diff = Math.abs(entry.duration - query.durationSec);
    if (diff <= 3) {
      score += 1000 - diff * 10;
    } else if (diff <= 10) {
      score += 200 - diff * 10;
    } else {
      score -= Math.min(diff, 300);
    }
  }

  // 2. Prefer synced over plain (and non-empty lyrics over empty instrumental unless nothing else matches)
  const hasSynced = entry.syncedLyrics !== null && parseSynced(entry.syncedLyrics).length > 0;
  const hasPlain = entry.plainLyrics !== null;
  if (hasSynced) {
    score += 300;
  } else if (hasPlain) {
    score += 150;
  } else if (entry.instrumental) {
    score += 50;
  }

  // 3. Normalized title equality (comparing both raw and edition-stripped forms)
  const qNormRaw = normalizeText(query.title);
  const qNormStripped = normalizeText(stripTitleEditions(query.title));
  const eNormRaw = normalizeText(entry.trackName);
  const eNormStripped = normalizeText(stripTitleEditions(entry.trackName));

  if (
    (qNormRaw && eNormRaw === qNormRaw) ||
    (qNormStripped && eNormStripped === qNormStripped)
  ) {
    score += 120;
  } else if (
    qNormStripped &&
    eNormStripped &&
    (eNormStripped.includes(qNormStripped) || qNormStripped.includes(eNormStripped))
  ) {
    score += 40;
  }

  // Artist match bonus
  const qArtist = normalizeText(query.artist);
  const eArtist = normalizeText(entry.artistName);
  if (qArtist && eArtist) {
    if (eArtist === qArtist) {
      score += 60;
    } else if (eArtist.includes(qArtist) || qArtist.includes(eArtist)) {
      score += 30;
    }
  }

  // 4. Album match
  if (query.album && entry.albumName) {
    const qAlbum = normalizeText(stripTitleEditions(query.album));
    const eAlbum = normalizeText(stripTitleEditions(entry.albumName));
    if (qAlbum && eAlbum) {
      if (eAlbum === qAlbum) {
        score += 50;
      } else if (eAlbum.includes(qAlbum) || qAlbum.includes(eAlbum)) {
        score += 20;
      }
    }
  }

  return score;
}

export function rankLrclibEntries(entries: LrclibEntry[], query: LyricsQuery): LyricsResponse {
  if (entries.length === 0) {
    return { lyrics: null, candidates: [] };
  }

  const ranked = entries
    .map((entry, index) => ({ entry, score: scoreLrclibEntry(entry, query), index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.entry);

  const best = ranked[0];
  if (!best) {
    return { lyrics: null, candidates: [] };
  }

  const candidates = ranked
    .slice(1, 1 + MAX_CANDIDATES)
    .map(entryToCandidate);

  return {
    lyrics: entryToLyrics(best),
    candidates,
  };
}

export async function getLyricsById(id: number): Promise<LyricsResponse> {
  const url = `${LRCLIB_API}/get/${encodeURIComponent(String(id))}`;
  const { status, data } = await fetchJson(url, { headers: LRCLIB_HEADERS });
  if (status === 404) {
    return { lyrics: null, candidates: [] };
  }
  if (status >= 400) {
    throw new HttpError(502, `lrclib returned HTTP ${status}`);
  }
  const entry = parseLrclibEntry(data);
  if (!entry) {
    throw new HttpError(502, "Unexpected lrclib response");
  }
  return {
    lyrics: entryToLyrics(entry),
    candidates: [],
  };
}

async function fetchLrclibSearch(params: URLSearchParams): Promise<LrclibEntry[]> {
  const url = `${LRCLIB_API}/search?${params.toString()}`;
  const { status, data } = await fetchJson(url, { headers: LRCLIB_HEADERS });
  if (status === 404) return [];
  if (status >= 400) {
    throw new HttpError(502, `lrclib returned HTTP ${status}`);
  }
  return parseLrclibList(data);
}

export async function searchLyrics(query: LyricsQuery): Promise<LyricsResponse> {
  const cleanTitle = stripTitleEditions(query.title) || query.title.trim();
  const cleanArtist = query.artist.trim();

  const primaryParams = new URLSearchParams();
  primaryParams.set("track_name", cleanTitle);
  if (cleanArtist) primaryParams.set("artist_name", cleanArtist);

  let entries = await fetchLrclibSearch(primaryParams);

  // If stripping edition suffix returned nothing and raw title differs, try raw title too
  if (entries.length === 0 && cleanTitle !== query.title.trim()) {
    const rawParams = new URLSearchParams();
    rawParams.set("track_name", query.title.trim());
    if (cleanArtist) rawParams.set("artist_name", cleanArtist);
    entries = await fetchLrclibSearch(rawParams);
  }

  // Fallback to free-text q=<artist> <title>
  if (entries.length === 0) {
    const fallbackParams = new URLSearchParams();
    const q = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
    fallbackParams.set("q", q);
    entries = await fetchLrclibSearch(fallbackParams);
  }

  return rankLrclibEntries(entries, query);
}
