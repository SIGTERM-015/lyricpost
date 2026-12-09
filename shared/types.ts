/** Where a track was found. `custom` is a song the user typed in by hand. */
export type Platform = "spotify" | "youtube" | "deezer" | "apple" | "custom";

/**
 * Stable reference to a track, used in permalinks and caches.
 * `<platform prefix>:<id>`, e.g. `dz:4091937401`, `sp:4u7EnebtmKWzUH433cf5Qv`.
 */
export type TrackRef = `${"dz" | "sp" | "yt" | "am"}:${string}`;

export interface Track {
  ref: TrackRef | null;
  platform: Platform;
  title: string;
  artists: string[];
  album: string | null;
  durationSec: number | null;
  /** Largest cover available (CORS-enabled CDN URL or data: URL). */
  cover: string | null;
  /** Platform page for the track, when there is one. */
  url: string | null;
  /** Background colour suggested by the platform (Spotify only), `#rrggbb`. */
  accent: string | null;
}

export interface LyricLine {
  /** Start time in milliseconds for synced lyrics, null for plain ones. */
  timeMs: number | null;
  text: string;
}

export interface LyricsCandidate {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  durationSec: number | null;
  synced: boolean;
}

export interface Lyrics {
  id: number;
  /** The lrclib entry's own metadata, which can differ from the track's. */
  title: string;
  artist: string;
  album: string | null;
  durationSec: number | null;
  instrumental: boolean;
  synced: boolean;
  lines: LyricLine[];
}

export interface SearchResponse {
  tracks: Track[];
}
export interface ResolveResponse {
  track: Track;
}
export interface LyricsResponse {
  lyrics: Lyrics | null;
  /** Other lrclib entries for the same song, best first, excluding `lyrics`. */
  candidates: LyricsCandidate[];
}
export interface ErrorResponse {
  error: string;
}
