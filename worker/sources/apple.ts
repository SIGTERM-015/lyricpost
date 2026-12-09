import {
  HttpError,
  asFiniteNumber,
  asNonEmptyString,
  fetchJson,
  isRecord,
} from "../http.ts";
import type { Track } from "../../shared/types.ts";

export function mapItunesLookupPayload(data: unknown, id: string): Track | null {
  if (!isRecord(data)) {
    throw new HttpError(502, "Unexpected Apple Music lookup response");
  }
  const count = asFiniteNumber(data.resultCount);
  if (count === 0 || !Array.isArray(data.results) || data.results.length === 0) {
    return null;
  }

  const song =
    data.results.find(
      (item) =>
        isRecord(item) &&
        (item.wrapperType === "track" || item.kind === "song" || asNonEmptyString(item.trackName) !== null),
    ) ?? data.results[0];

  if (!isRecord(song)) return null;

  const title = asNonEmptyString(song.trackName);
  if (!title) return null;

  const artistName = asNonEmptyString(song.artistName);
  const album = asNonEmptyString(song.collectionName);
  const trackTimeMillis = asFiniteNumber(song.trackTimeMillis);
  const durationSec =
    trackTimeMillis !== null && trackTimeMillis > 0
      ? Math.round(trackTimeMillis / 1000)
      : null;

  const artwork100 = asNonEmptyString(song.artworkUrl100);
  const cover = artwork100 ? artwork100.replace(/100x100bb/g, "1000x1000bb") : null;
  const url = asNonEmptyString(song.trackViewUrl);

  return {
    ref: `am:${id}`,
    platform: "apple",
    title,
    artists: artistName ? [artistName] : [],
    album,
    durationSec,
    cover,
    url,
    accent: null,
  };
}

/** Storefronts tried when a track isn't in the default (US) one. */
const FALLBACK_STOREFRONTS = ["es", "gb", "mx", "de", "fr", "br", "jp", "kr"];

async function lookup(id: string, country: string | null): Promise<Track | null> {
  const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song${country ? `&country=${country}` : ""}`;
  const { status, data } = await fetchJson(url);
  if (status === 404) return null;
  if (status >= 400) {
    throw new HttpError(502, `Apple Music lookup returned HTTP ${status}`);
  }
  return mapItunesLookupPayload(data, id);
}

export async function resolveAppleTrack(id: string): Promise<Track> {
  const track =
    (await lookup(id, null)) ??
    (await Promise.any(
      FALLBACK_STOREFRONTS.map(async (cc) => {
        const hit = await lookup(id, cc);
        if (!hit) throw new Error("miss");
        return hit;
      }),
    ).catch(() => null));
  if (!track) {
    throw new HttpError(404, "Apple Music track not found");
  }
  return track;
}
