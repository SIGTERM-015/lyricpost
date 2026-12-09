import { isTrackRef, parseLink } from "../shared/links.ts";
import type {
  ErrorResponse,
  LyricsResponse,
  ResolveResponse,
  SearchResponse,
  Track,
  TrackRef,
} from "../shared/types.ts";
import { HttpError, fetchWithTimeout, readTextCapped } from "./http.ts";
import { resolveAppleTrack } from "./sources/apple.ts";
import { resolveDeezerTrack, searchDeezer } from "./sources/deezer.ts";
import { getLyricsById, searchLyrics } from "./sources/lrclib.ts";
import { resolveSpotifyTrack } from "./sources/spotify.ts";
import { resolveYoutubeTrack } from "./sources/youtube.ts";

const DEFAULT_LIMIT = 8;
const MIN_LIMIT = 1;
const MAX_LIMIT = 20;
const MAX_REDIRECT_HOPS = 3;
const SPOTIFY_TRACK_URL_RE = /https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})/i;
const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400";
/** For answers that may improve on retry (partial metadata, nothing found yet). */
const SHORT_CACHE_CONTROL = "public, max-age=300, s-maxage=600";

/** Hosts a short link may redirect through; anything else stops the walk. */
const SHORT_LINK_HOSTS = new Set([
  "spotify.link",
  "spotify.app.link",
  "open.spotify.com",
  "link.deezer.com",
  "deezer.page.link",
  "www.deezer.com",
  "deezer.com",
]);
const MAX_SHORT_LINK_BODY = 256 * 1024;

function jsonResponse<T>(body: T, status = 200, cacheControl = CACHE_CONTROL): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
  };
  if (status === 200) {
    headers["Cache-Control"] = cacheControl;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

/** A track missing its artist or duration is a degraded fallback; don't pin it for a day. */
function trackCacheControl(track: Track): string {
  return track.artists.length > 0 && track.durationSec !== null ? CACHE_CONTROL : SHORT_CACHE_CONTROL;
}

function errorResponse(status: number, error: string): Response {
  const body: ErrorResponse = { error };
  return jsonResponse(body, status);
}

export function extractSpotifyTrackFromHtml(html: string): TrackRef | null {
  const match = html.match(SPOTIFY_TRACK_URL_RE);
  if (!match?.[1]) return null;
  return `sp:${match[1]}`;
}

async function resolveShortLink(
  startUrl: string,
  platform: "spotify" | "deezer",
): Promise<TrackRef> {
  let currentUrl = startUrl;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const current = new URL(currentUrl);
    if (current.protocol !== "https:" || !SHORT_LINK_HOSTS.has(current.hostname)) break;
    const res = await fetchWithTimeout(currentUrl, {
      redirect: "manual",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const location = res.headers.get("Location");
      if (!location) break;
      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).href;
      } catch {
        break;
      }

      const parsed = parseLink(nextUrl);
      if (parsed?.kind === "ref") return parsed.ref;
      if (parsed?.kind === "unsupported") {
        if (parsed.reason === "not-a-track") {
          throw new HttpError(400, "That link isn't a single track");
        }
        // Might be an intermediate redirect domain; keep following up to MAX_REDIRECT_HOPS
      }
      currentUrl = nextUrl;
      continue;
    }

    if (res.ok && platform === "spotify") {
      const body = await readTextCapped(res, MAX_SHORT_LINK_BODY);
      const fromHtml = extractSpotifyTrackFromHtml(body);
      if (fromHtml) return fromHtml;
    }

    await res.body?.cancel();
    if (res.status === 404) {
      throw new HttpError(404, "Track link not found");
    }
    break;
  }

  throw new HttpError(400, "That link isn't a single track");
}

function parseTrackRefParts(
  ref: TrackRef,
): { prefix: "dz" | "sp" | "yt" | "am"; id: string } {
  const colon = ref.indexOf(":");
  const prefix = ref.slice(0, colon);
  const id = ref.slice(colon + 1);
  if (prefix === "dz" || prefix === "sp" || prefix === "yt" || prefix === "am") {
    return { prefix, id };
  }
  throw new HttpError(400, "Invalid track reference");
}

async function resolveByRef(ref: TrackRef): Promise<Track> {
  const { prefix, id } = parseTrackRefParts(ref);
  switch (prefix) {
    case "dz":
      return resolveDeezerTrack(id);
    case "sp":
      return resolveSpotifyTrack(id);
    case "yt":
      return resolveYoutubeTrack(id);
    case "am":
      return resolveAppleTrack(id);
    default: {
      const _exhaustive: never = prefix;
      throw new HttpError(400, `Unsupported track reference: ${String(_exhaustive)}`);
    }
  }
}

async function handleSearch(url: URL): Promise<Response> {
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (!q) {
    return errorResponse(400, "Missing search query `q`");
  }

  const limitParam = url.searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (limitParam !== null && limitParam.trim() !== "") {
    if (!/^\d+$/.test(limitParam.trim())) {
      return errorResponse(400, `Invalid limit: must be an integer between ${MIN_LIMIT} and ${MAX_LIMIT}`);
    }
    const parsed = Number.parseInt(limitParam.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < MIN_LIMIT || parsed > MAX_LIMIT) {
      return errorResponse(400, `Invalid limit: must be between ${MIN_LIMIT} and ${MAX_LIMIT}`);
    }
    limit = parsed;
  }

  const tracks = await searchDeezer(q, limit);
  const body: SearchResponse = { tracks };
  return jsonResponse(body);
}

async function handleResolve(url: URL): Promise<Response> {
  const refParam = url.searchParams.get("ref")?.trim() ?? "";
  const urlParam = url.searchParams.get("url")?.trim() ?? "";

  if (!refParam && !urlParam) {
    return errorResponse(400, "Provide either `url` or `ref`");
  }

  let ref: TrackRef;
  if (refParam) {
    if (!isTrackRef(refParam)) {
      return errorResponse(400, "Invalid track reference");
    }
    ref = refParam;
  } else {
    const parsed = parseLink(urlParam);
    if (!parsed) {
      return errorResponse(400, "Paste a Spotify, YouTube, Deezer or Apple Music link");
    }
    switch (parsed.kind) {
      case "ref":
        ref = parsed.ref;
        break;
      case "short":
        ref = await resolveShortLink(parsed.url, parsed.platform);
        break;
      case "unsupported":
        if (parsed.reason === "not-a-track") {
          return errorResponse(400, "That link isn't a single track");
        }
        return errorResponse(400, "Paste a Spotify, YouTube, Deezer or Apple Music link");
      default: {
        const _exhaustive: never = parsed;
        return errorResponse(400, `Unsupported link: ${String(_exhaustive)}`);
      }
    }
  }

  const track = await resolveByRef(ref);
  const body: ResolveResponse = { track };
  return jsonResponse(body, 200, trackCacheControl(track));
}

async function handleLyrics(url: URL): Promise<Response> {
  const idParam = url.searchParams.get("id")?.trim() ?? "";
  if (idParam) {
    if (!/^\d+$/.test(idParam)) {
      return errorResponse(400, "Invalid lyrics id");
    }
    const id = Number.parseInt(idParam, 10);
    const body: LyricsResponse = await getLyricsById(id);
    return jsonResponse(body, 200, body.lyrics ? CACHE_CONTROL : SHORT_CACHE_CONTROL);
  }

  const title = url.searchParams.get("title")?.trim() ?? "";
  const artist = url.searchParams.get("artist")?.trim() ?? "";
  if (!title) {
    return errorResponse(400, "Missing `title` or `id`");
  }

  const album = url.searchParams.get("album")?.trim() || null;
  const durationParam = url.searchParams.get("duration")?.trim() ?? "";
  let durationSec: number | null = null;
  if (durationParam !== "") {
    const parsed = Number(durationParam);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return errorResponse(400, "Invalid `duration`");
    }
    durationSec = Math.round(parsed);
  }

  const body: LyricsResponse = await searchLyrics({
    title,
    artist,
    album,
    durationSec,
  });
  return jsonResponse(body, 200, body.lyrics ? CACHE_CONTROL : SHORT_CACHE_CONTROL);
}

export async function routeApiRequest(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return errorResponse(405, "Method not allowed");
  }

  const url = new URL(request.url);
  try {
    switch (url.pathname) {
      case "/api/search":
        return await handleSearch(url);
      case "/api/resolve":
        return await handleResolve(url);
      case "/api/lyrics":
        return await handleLyrics(url);
      default:
        return errorResponse(404, `No route for ${url.pathname}`);
    }
  } catch (err) {
    if (err instanceof HttpError) {
      return errorResponse(err.status, err.message);
    }
    return errorResponse(502, "Upstream service error");
  }
}
