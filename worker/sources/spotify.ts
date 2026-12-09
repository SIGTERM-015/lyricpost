import {
  HttpError,
  normalizeText,
  stripTitleEditions,
  asFiniteNumber,
  asNonEmptyString,
  fetchJson,
  fetchWithTimeout,
  isRecord,
} from "../http.ts";
import { searchDeezer } from "./deezer.ts";
import type { Track } from "../../shared/types.ts";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const NEXT_DATA_RE =
  /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;

function rgbToHex(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const r = asFiniteNumber(value.red);
  const g = asFiniteNumber(value.green);
  const b = asFiniteNumber(value.blue);
  if (r === null || g === null || b === null) return null;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const hex = (n: number) => clamp(n).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function pickLargestImage(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  let bestUrl: string | null = null;
  let bestWidth = -1;
  for (const img of images) {
    if (!isRecord(img)) continue;
    const url = asNonEmptyString(img.url);
    if (!url) continue;
    const width = asFiniteNumber(img.maxWidth) ?? asFiniteNumber(img.width) ?? 0;
    if (bestUrl === null || width > bestWidth) {
      bestUrl = url;
      bestWidth = width;
    }
  }
  return bestUrl;
}

export function extractSpotifyNextData(html: string): unknown | null {
  const match = html.match(NEXT_DATA_RE);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

export function parseSpotifyEmbedHtml(html: string, id: string): Track | null {
  const nextData = extractSpotifyNextData(html);
  if (!isRecord(nextData)) return null;

  const props = isRecord(nextData.props) ? nextData.props : null;
  const pageProps = props && isRecord(props.pageProps) ? props.pageProps : null;
  const state = pageProps && isRecord(pageProps.state) ? pageProps.state : null;
  const data = state && isRecord(state.data) ? state.data : null;
  const entity = data && isRecord(data.entity) ? data.entity : null;
  if (!entity) return null;

  const title = asNonEmptyString(entity.name) ?? asNonEmptyString(entity.title);
  if (!title) return null;

  const artists: string[] = [];
  if (Array.isArray(entity.artists)) {
    for (const artist of entity.artists) {
      if (!isRecord(artist)) continue;
      const name = asNonEmptyString(artist.name);
      if (name) artists.push(name);
    }
  }
  if (artists.length === 0) {
    const subtitle = asNonEmptyString(entity.subtitle);
    if (subtitle) artists.push(subtitle);
  }

  const durationMs = asFiniteNumber(entity.duration);
  const durationSec =
    durationMs !== null && durationMs > 0 ? Math.round(durationMs / 1000) : null;

  const visualIdentity = isRecord(entity.visualIdentity) ? entity.visualIdentity : null;
  const cover =
    pickLargestImage(visualIdentity?.image) ??
    (isRecord(entity.coverArt) ? pickLargestImage(entity.coverArt.sources) : null);
  const accent = rgbToHex(visualIdentity?.backgroundBase);

  return {
    ref: `sp:${id}`,
    platform: "spotify",
    title,
    artists,
    album: null,
    durationSec,
    cover,
    url: `https://open.spotify.com/track/${id}`,
    accent,
  };
}

export function parseSpotifyOembed(
  data: unknown,
  id: string,
): { title: string; cover: string | null } | null {
  if (!isRecord(data)) return null;
  const title = asNonEmptyString(data.title);
  if (!title) return null;
  const cover = asNonEmptyString(data.thumbnail_url);
  return { title, cover };
}

export async function resolveSpotifyTrack(id: string): Promise<Track> {
  const trackUrl = `https://open.spotify.com/track/${id}`;
  const embedUrl = `https://open.spotify.com/embed/track/${id}`;

  let embedNotFound = false;
  try {
    const res = await fetchWithTimeout(embedUrl, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (res.status === 404) {
      embedNotFound = true;
    } else if (res.ok) {
      const html = await res.text();
      const parsed = parseSpotifyEmbedHtml(html, id);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to oEmbed fallback
  }

  const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(trackUrl)}`;
  const { status, data } = await fetchJson(oembedUrl, {
    headers: { "User-Agent": BROWSER_UA },
  });
  if (status === 404) {
    throw new HttpError(404, "Spotify track not found");
  }
  if (status >= 400) {
    if (embedNotFound) {
      throw new HttpError(404, "Spotify track not found");
    }
    throw new HttpError(502, `Spotify oEmbed returned HTTP ${status}`);
  }

  const oembed = parseSpotifyOembed(data, id);
  if (!oembed) {
    throw new HttpError(502, "Unexpected Spotify oEmbed response");
  }

  // Try Deezer search to fill artist, album, and duration.
  let artists: string[] = [];
  let album: string | null = null;
  let durationSec: number | null = null;
  try {
    // oEmbed has no artist, so only trust a hit whose title is the same song.
    const wanted = normalizeText(stripTitleEditions(oembed.title));
    const matches = await searchDeezer(oembed.title, 5);
    const first = matches.find((m) => normalizeText(stripTitleEditions(m.title)) === wanted);
    if (first) {
      artists = first.artists;
      album = first.album;
      durationSec = first.durationSec;
    }
  } catch {
    // Keep partial oEmbed metadata if Deezer fails.
  }

  return {
    ref: `sp:${id}`,
    platform: "spotify",
    title: oembed.title,
    artists,
    album,
    durationSec,
    cover: oembed.cover,
    url: trackUrl,
    accent: null,
  };
}
