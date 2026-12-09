import type { TrackRef } from "./types.ts";

/** A pasted link, classified before any network request. */
export type ParsedLink =
  | { kind: "ref"; ref: TrackRef }
  /** Short links that need a redirect to be followed server-side. */
  | { kind: "short"; platform: "spotify" | "deezer"; url: string }
  | { kind: "unsupported"; reason: "not-a-track" | "unknown-site" };

const YT_ID = /^[\w-]{11}$/;

/** Returns null when the input does not look like a URL at all (treat it as a search). */
export function parseLink(input: string): ParsedLink | null {
  const text = input.trim();

  const spotifyUri = text.match(/^spotify:track:([A-Za-z0-9]{22})$/);
  if (spotifyUri) return { kind: "ref", ref: `sp:${spotifyUri[1]}` };

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  // "bohemian rhapsody" parses as a URL with a space-free host only if it has a dot.
  if (/\s/.test(text) || !url.hostname.includes(".")) return null;

  const host = url.hostname.replace(/^(www|m)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  switch (host) {
    case "open.spotify.com":
    case "play.spotify.com": {
      // /track/<id> or /intl-es/track/<id>
      const i = parts.indexOf("track");
      const id = i >= 0 ? parts[i + 1] : undefined;
      return id && /^[A-Za-z0-9]{22}$/.test(id)
        ? { kind: "ref", ref: `sp:${id}` }
        : { kind: "unsupported", reason: "not-a-track" };
    }
    case "spotify.link":
    case "spotify.app.link":
      return { kind: "short", platform: "spotify", url: url.href };

    case "youtube.com":
    case "music.youtube.com":
    case "youtube-nocookie.com": {
      const id =
        url.searchParams.get("v") ??
        (["shorts", "embed", "live", "v"].includes(parts[0] ?? "") ? parts[1] : undefined);
      return id && YT_ID.test(id)
        ? { kind: "ref", ref: `yt:${id}` }
        : { kind: "unsupported", reason: "not-a-track" };
    }
    case "youtu.be": {
      const id = parts[0];
      return id && YT_ID.test(id)
        ? { kind: "ref", ref: `yt:${id}` }
        : { kind: "unsupported", reason: "not-a-track" };
    }

    case "deezer.com": {
      const i = parts.indexOf("track");
      const id = i >= 0 ? parts[i + 1] : undefined;
      return id && /^\d+$/.test(id)
        ? { kind: "ref", ref: `dz:${id}` }
        : { kind: "unsupported", reason: "not-a-track" };
    }
    case "deezer.page.link":
    case "link.deezer.com":
      return { kind: "short", platform: "deezer", url: url.href };

    case "music.apple.com":
    case "itunes.apple.com": {
      // /<cc>/album/<slug>/<albumId>?i=<trackId>  or  /<cc>/song/<slug>/<trackId>
      const fromQuery = url.searchParams.get("i");
      const fromSong = parts.includes("song") ? parts.at(-1) : undefined;
      const id = fromQuery ?? fromSong;
      return id && /^\d+$/.test(id)
        ? { kind: "ref", ref: `am:${id}` }
        : { kind: "unsupported", reason: "not-a-track" };
    }
  }
  // Without a scheme, "R.E.M." or "t.A.T.u" is a search, not a website.
  return hasScheme ? { kind: "unsupported", reason: "unknown-site" } : null;
}

export function isTrackRef(value: string): value is TrackRef {
  return /^(dz:\d+|sp:[A-Za-z0-9]{22}|yt:[\w-]{11}|am:\d+)$/.test(value);
}
