import type {
  ErrorResponse,
  LyricsResponse,
  ResolveResponse,
  SearchResponse,
  Track,
  TrackRef,
} from "../shared/types.ts";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/${path}?${new URLSearchParams(params)}`, { signal });
  const body = (await res.json().catch(() => ({ error: res.statusText }))) as T | ErrorResponse;
  if (!res.ok) throw new ApiError((body as ErrorResponse).error, res.status);
  return body as T;
}

export async function searchTracks(q: string, signal?: AbortSignal): Promise<Track[]> {
  return (await get<SearchResponse>("search", { q, limit: "8" }, signal)).tracks;
}

export async function resolveTrack(by: { url: string } | { ref: TrackRef }): Promise<Track> {
  return (await get<ResolveResponse>("resolve", by)).track;
}

export function fetchLyrics(track: Track): Promise<LyricsResponse> {
  const params: Record<string, string> = { title: track.title, artist: track.artists[0] ?? "" };
  if (track.album) params.album = track.album;
  if (track.durationSec) params.duration = String(track.durationSec);
  return get<LyricsResponse>("lyrics", params);
}

export function fetchLyricsById(id: number): Promise<LyricsResponse> {
  return get<LyricsResponse>("lyrics", { id: String(id) });
}
