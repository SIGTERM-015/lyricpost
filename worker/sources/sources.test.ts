import { describe, expect, it } from "vitest";
import { HttpError } from "../http.ts";
import { mapItunesLookupPayload } from "./apple.ts";
import { dedupeTracks, mapDeezerSearchPayload, mapDeezerTrack } from "./deezer.ts";
import {
  entryToLyrics,
  parseLrclibList,
  rankLrclibEntries,
  type LrclibEntry,
} from "./lrclib.ts";
import { parseSpotifyEmbedHtml, parseSpotifyOembed } from "./spotify.ts";
import { pickMatchingDeezerTrack } from "./youtube.ts";

describe("Spotify embed parser", () => {
  it("extracts Track metadata, largest image, and hex accent from __NEXT_DATA__", () => {
    const nextData = {
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                name: "Bohemian Rhapsody - Remastered 2011",
                artists: [{ name: "Queen" }],
                duration: 354320,
                visualIdentity: {
                  image: [
                    { url: "https://i.scdn.co/image/small", maxWidth: 64 },
                    { url: "https://i.scdn.co/image/large", maxWidth: 640 },
                    { url: "https://i.scdn.co/image/medium", maxWidth: 300 },
                  ],
                  backgroundBase: { red: 16, green: 32, blue: 255 },
                },
              },
            },
          },
        },
      },
    };
    const html = `<!doctype html><html><head></head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script></body></html>`;

    const track = parseSpotifyEmbedHtml(html, "4u7EnebtmKWzUH433cf5Qv");
    expect(track).toEqual({
      ref: "sp:4u7EnebtmKWzUH433cf5Qv",
      platform: "spotify",
      title: "Bohemian Rhapsody - Remastered 2011",
      artists: ["Queen"],
      album: null,
      durationSec: 354,
      cover: "https://i.scdn.co/image/large",
      url: "https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv",
      accent: "#1020ff",
    });
  });

  it("returns null when __NEXT_DATA__ is missing or malformed", () => {
    expect(parseSpotifyEmbedHtml("<html></html>", "4u7EnebtmKWzUH433cf5Qv")).toBeNull();
    expect(
      parseSpotifyEmbedHtml(
        `<script id="__NEXT_DATA__" type="application/json">{not json</script>`,
        "4u7EnebtmKWzUH433cf5Qv",
      ),
    ).toBeNull();
  });

  it("parses Spotify oEmbed payload", () => {
    expect(
      parseSpotifyOembed(
        {
          title: "Bohemian Rhapsody",
          thumbnail_url: "https://i.scdn.co/image/thumb",
        },
        "4u7EnebtmKWzUH433cf5Qv",
      ),
    ).toEqual({
      title: "Bohemian Rhapsody",
      cover: "https://i.scdn.co/image/thumb",
    });
  });
});

describe("Deezer mapping and deduplication", () => {
  it("maps search items and dedupes identical (lowercased title, first artist)", () => {
    const payload = {
      data: [
        {
          id: 101,
          title: "Bohemian Rhapsody",
          duration: 354,
          link: "https://www.deezer.com/track/101",
          artist: { name: "Queen" },
          album: {
            title: "A Night At The Opera",
            cover_xl: "https://cdn-images.dzcdn.net/1000x1000.jpg",
          },
        },
        {
          id: 202,
          title: "bohemian rhapsody",
          duration: 355,
          link: "https://www.deezer.com/track/202",
          artist: { name: "QUEEN" },
          album: {
            title: "Greatest Hits",
            cover_xl: "https://cdn-images.dzcdn.net/other.jpg",
          },
        },
        {
          id: 303,
          title: "Under Pressure",
          duration: 248,
          link: "https://www.deezer.com/track/303",
          artist: { name: "Queen" },
          contributors: [{ name: "Queen" }, { name: "David Bowie" }],
          album: {
            title: "Hot Space",
            cover_xl: "https://cdn-images.dzcdn.net/hotspace.jpg",
          },
        },
      ],
    };

    const tracks = mapDeezerSearchPayload(payload);
    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toEqual({
      ref: "dz:101",
      platform: "deezer",
      title: "Bohemian Rhapsody",
      artists: ["Queen"],
      album: "A Night At The Opera",
      durationSec: 354,
      cover: "https://cdn-images.dzcdn.net/1000x1000.jpg",
      url: "https://www.deezer.com/track/101",
      accent: null,
    });
    expect(tracks[1]?.artists).toEqual(["Queen", "David Bowie"]);
  });

  it("maps full track with deduped contributors, main artist first", () => {
    const track = mapDeezerTrack({
      id: 4091937401,
      title: "Get Lucky",
      duration: 369,
      link: "https://www.deezer.com/track/4091937401",
      artist: { name: "Daft Punk" },
      contributors: [
        { name: "Pharrell Williams" },
        { name: "Daft Punk" },
        { name: "Nile Rodgers" },
        { name: "pharrell williams" },
      ],
      album: {
        title: "Random Access Memories",
        cover_xl: "https://cdn-images.dzcdn.net/ram.jpg",
      },
    });
    expect(track?.artists).toEqual(["Daft Punk", "Pharrell Williams", "Nile Rodgers"]);
  });

  it("throws 502 HttpError when Deezer returns an error object with HTTP 200", () => {
    expect(() =>
      mapDeezerSearchPayload({ error: { type: "QuotaException", message: "Quota limit exceeded", code: 4 } }),
    ).toThrow(HttpError);
  });

  it("dedupeTracks preserves order and first occurrence", () => {
    const t1 = mapDeezerTrack({
      id: 1,
      title: "Song",
      duration: 100,
      artist: { name: "Artist" },
    })!;
    const t2 = mapDeezerTrack({
      id: 2,
      title: "SONG",
      duration: 200,
      artist: { name: "artist" },
    })!;
    expect(dedupeTracks([t1, t2])).toEqual([t1]);
  });
});

describe("YouTube -> Deezer candidate matching", () => {
  it("picks the first track matching normalized title and artist loosely", () => {
    const tracks = [
      mapDeezerTrack({
        id: 1,
        title: "Something Else",
        duration: 200,
        artist: { name: "Queen" },
      })!,
      mapDeezerTrack({
        id: 2,
        title: "Bohemian Rhapsody (Remastered 2011)",
        duration: 354,
        artist: { name: "Queen" },
        album: { title: "A Night At The Opera", cover_xl: "https://cdn.example/cover.jpg" },
      })!,
    ];
    const match = pickMatchingDeezerTrack(tracks, "Queen", "Bohemian Rhapsody");
    expect(match?.ref).toBe("dz:2");
  });

  it("matches accented characters across Rosalía / DESPECHÁ", () => {
    const tracks = [
      mapDeezerTrack({
        id: 55,
        title: "DESPECHÁ",
        duration: 157,
        artist: { name: "ROSALÍA" },
      })!,
    ];
    expect(pickMatchingDeezerTrack(tracks, "Rosalia", "Despecha")?.ref).toBe("dz:55");
  });
});

describe("Apple Music / iTunes lookup mapping", () => {
  it("maps song lookup result and upgrades artwork resolution", () => {
    const payload = {
      resultCount: 1,
      results: [
        {
          wrapperType: "track",
          kind: "song",
          trackName: "Bohemian Rhapsody",
          artistName: "Queen",
          collectionName: "A Night at the Opera",
          trackTimeMillis: 354947,
          artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg",
          trackViewUrl: "https://music.apple.com/us/album/bohemian-rhapsody/6781024026?i=6781024437",
        },
      ],
    };

    expect(mapItunesLookupPayload(payload, "6781024437")).toEqual({
      ref: "am:6781024437",
      platform: "apple",
      title: "Bohemian Rhapsody",
      artists: ["Queen"],
      album: "A Night at the Opera",
      durationSec: 355,
      cover: "https://is1-ssl.mzstatic.com/image/thumb/Music/1000x1000bb.jpg",
      url: "https://music.apple.com/us/album/bohemian-rhapsody/6781024026?i=6781024437",
      accent: null,
    });
  });

  it("returns null when resultCount is 0", () => {
    expect(mapItunesLookupPayload({ resultCount: 0, results: [] }, "123")).toBeNull();
  });
});

describe("lrclib mapping and ranking", () => {
  const fixture: LrclibEntry[] = parseLrclibList([
    {
      id: 1,
      trackName: "Bohemian Rhapsody",
      artistName: "Queen",
      albumName: "Greatest Hits",
      duration: 380,
      instrumental: false,
      plainLyrics: "Is this the real life?\nIs this just fantasy?",
      syncedLyrics: "[00:00.50] Is this the real life?\n[00:03.20] Is this just fantasy?",
    },
    {
      id: 2,
      trackName: "Bohemian Rhapsody",
      artistName: "Queen",
      albumName: "A Night At The Opera",
      duration: 355,
      instrumental: false,
      plainLyrics: "Is this the real life?\nIs this just fantasy?",
      syncedLyrics: null,
    },
    {
      id: 3,
      trackName: "Bohemian Rhapsody",
      artistName: "Queen",
      albumName: "A Night At The Opera",
      duration: 354,
      instrumental: false,
      plainLyrics: "Is this the real life?\nIs this just fantasy?",
      syncedLyrics: "[00:00.40] Is this the real life?\n[00:03.10] Is this just fantasy?",
    },
    {
      id: 3, // duplicate id should be ignored
      trackName: "Bohemian Rhapsody",
      artistName: "Queen",
      albumName: "Duplicate",
      duration: 354,
      instrumental: false,
      plainLyrics: "dup",
      syncedLyrics: null,
    },
  ]);

  it("ranks duration <= 3s first, then synced over plain, then title/album", () => {
    const result = rankLrclibEntries(fixture, {
      title: "Bohemian Rhapsody - Remastered 2011",
      artist: "Queen",
      album: "A Night at the Opera",
      durationSec: 354,
    });

    expect(result.lyrics?.id).toBe(3);
    expect(result.lyrics?.synced).toBe(true);
    expect(result.lyrics?.lines[0]).toEqual({ timeMs: 400, text: "Is this the real life?" });
    // Next best is id 2 (within 3s, plain), then id 1 (26s off, synced)
    expect(result.candidates.map((c) => c.id)).toEqual([2, 1]);
  });

  it("handles instrumental tracks with no text", () => {
    const entries = parseLrclibList([
      {
        id: 99,
        trackName: "Orion",
        artistName: "Metallica",
        albumName: "Master of Puppets",
        duration: 507,
        instrumental: true,
        plainLyrics: null,
        syncedLyrics: null,
      },
    ]);
    const res = rankLrclibEntries(entries, {
      title: "Orion",
      artist: "Metallica",
      durationSec: 507,
    });
    expect(res).toEqual({
      lyrics: {
        id: 99,
        title: "Orion",
        artist: "Metallica",
        album: "Master of Puppets",
        durationSec: 507,
        instrumental: true,
        synced: false,
        lines: [],
      },
      candidates: [],
    });
  });

  it("returns {lyrics: null, candidates: []} when no entries exist", () => {
    expect(rankLrclibEntries([], { title: "Nope", artist: "Nobody" })).toEqual({
      lyrics: null,
      candidates: [],
    });
  });

  it("falls back to plainLyrics when syncedLyrics has no valid timestamps", () => {
    const lyrics = entryToLyrics({
      id: 10,
      trackName: "Test",
      artistName: "Artist",
      albumName: null,
      duration: 200,
      instrumental: false,
      syncedLyrics: "not valid lrc",
      plainLyrics: "Line one\nLine two",
    });
    expect(lyrics).toEqual({
      id: 10,
      title: "Test",
      artist: "Artist",
      album: null,
      durationSec: 200,
      instrumental: false,
      synced: false,
      lines: [
        { timeMs: null, text: "Line one" },
        { timeMs: null, text: "Line two" },
      ],
    });
  });
});
