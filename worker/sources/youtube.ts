import {
  HttpError,
  asNonEmptyString,
  fetchJson,
  isRecord,
  normalizeText,
} from "../http.ts";
import { cleanYoutubeTitle } from "../youtube-title.ts";
import { searchDeezer } from "./deezer.ts";
import type { Track } from "../../shared/types.ts";

export function parseYoutubeOembed(
  data: unknown,
): { title: string; authorName: string } | null {
  if (!isRecord(data)) return null;
  const title = asNonEmptyString(data.title);
  if (!title) return null;
  const authorName = asNonEmptyString(data.author_name) ?? "";
  return { title, authorName };
}

function artistsMatchLoosely(derivedArtist: string, candidateArtists: string[]): boolean {
  const normDerived = normalizeText(derivedArtist);
  if (!normDerived) return true;
  const derivedTokens = normDerived.split(" ").filter(Boolean);

  for (const candidate of candidateArtists) {
    const normCandidate = normalizeText(candidate);
    if (!normCandidate) continue;
    if (
      normCandidate === normDerived ||
      normCandidate.includes(normDerived) ||
      normDerived.includes(normCandidate)
    ) {
      return true;
    }
    // Check token overlap for multi-word artist names / VEVO concatenated names (e.g. "QueenOfficial" vs "Queen")
    const compactDerived = normDerived.replace(/\s+/g, "");
    const compactCandidate = normCandidate.replace(/\s+/g, "");
    if (
      compactDerived.length >= 3 &&
      compactCandidate.length >= 3 &&
      (compactDerived.includes(compactCandidate) || compactCandidate.includes(compactDerived))
    ) {
      return true;
    }
    const candidateTokens = new Set(normCandidate.split(" ").filter(Boolean));
    if (
      derivedTokens.length > 0 &&
      derivedTokens.every((tok) => candidateTokens.has(tok))
    ) {
      return true;
    }
  }
  return false;
}

export function pickMatchingDeezerTrack(
  candidates: Track[],
  derivedArtist: string,
  derivedTitle: string,
): Track | null {
  const normDerivedTitle = normalizeText(derivedTitle);
  if (!normDerivedTitle) return null;

  for (const track of candidates) {
    const normCandidateTitle = normalizeText(track.title);
    if (!normCandidateTitle) continue;
    const titleMatches =
      normCandidateTitle === normDerivedTitle ||
      normCandidateTitle.includes(normDerivedTitle) ||
      normDerivedTitle.includes(normCandidateTitle);
    if (!titleMatches) continue;
    if (artistsMatchLoosely(derivedArtist, track.artists)) {
      return track;
    }
  }
  return null;
}

export async function resolveYoutubeTrack(id: string): Promise<Track> {
  const watchUrl = `https://www.youtube.com/watch?v=${id}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
  const { status, data } = await fetchJson(oembedUrl);
  if (status === 404 || status === 400 || status === 401 || status === 403) {
    throw new HttpError(404, "YouTube video not found");
  }
  if (status >= 400) {
    throw new HttpError(502, `YouTube oEmbed returned HTTP ${status}`);
  }

  const oembed = parseYoutubeOembed(data);
  if (!oembed) {
    throw new HttpError(502, "Unexpected YouTube oEmbed response");
  }

  const { artist, title } = cleanYoutubeTitle(oembed.title, oembed.authorName);

  let matched: Track | null = null;
  if (title) {
    try {
      if (artist) {
        const structuredQuery = `artist:"${artist.replace(/"/g, "")}" track:"${title.replace(/"/g, "")}"`;
        const structuredResults = await searchDeezer(structuredQuery, 8);
        matched = pickMatchingDeezerTrack(structuredResults, artist, title);
      }
      if (!matched) {
        const plainQuery = artist ? `${artist} ${title}` : title;
        const plainResults = await searchDeezer(plainQuery, 8);
        matched = pickMatchingDeezerTrack(plainResults, artist, title);
      }
    } catch {
      // Fall back to oEmbed-derived metadata if Deezer fails
    }
  }

  if (matched) {
    return {
      ref: `yt:${id}`,
      platform: "youtube",
      title: matched.title,
      artists: matched.artists,
      album: matched.album,
      durationSec: matched.durationSec,
      cover: matched.cover,
      url: watchUrl,
      accent: null,
    };
  }

  return {
    ref: `yt:${id}`,
    platform: "youtube",
    title: title || oembed.title,
    artists: artist ? [artist] : [],
    album: null,
    durationSec: null,
    cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: watchUrl,
    accent: null,
  };
}
