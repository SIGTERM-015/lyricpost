import { describe, expect, it } from "vitest";
import { extractSpotifyTrackFromHtml, routeApiRequest } from "./routes.ts";

describe("routeApiRequest boundary validation", () => {
  it("returns 405 for non-GET requests", async () => {
    const res = await routeApiRequest(
      new Request("https://lyricpost.test/api/search?q=queen", { method: "POST" }),
    );
    expect(res.status).toBe(405);
    expect(await res.json()).toEqual({ error: "Method not allowed" });
  });

  it("returns 404 for unknown /api/* paths", async () => {
    const res = await routeApiRequest(new Request("https://lyricpost.test/api/unknown"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No route for /api/unknown" });
  });

  it("validates /api/search params", async () => {
    const missing = await routeApiRequest(new Request("https://lyricpost.test/api/search"));
    expect(missing.status).toBe(400);

    const badLimit = await routeApiRequest(
      new Request("https://lyricpost.test/api/search?q=queen&limit=99"),
    );
    expect(badLimit.status).toBe(400);

    const zeroLimit = await routeApiRequest(
      new Request("https://lyricpost.test/api/search?q=queen&limit=0"),
    );
    expect(zeroLimit.status).toBe(400);
  });

  it("validates /api/resolve params and unsupported URL messages", async () => {
    const missing = await routeApiRequest(new Request("https://lyricpost.test/api/resolve"));
    expect(missing.status).toBe(400);

    const badRef = await routeApiRequest(
      new Request("https://lyricpost.test/api/resolve?ref=xx:123"),
    );
    expect(badRef.status).toBe(400);

    const notTrack = await routeApiRequest(
      new Request(
        "https://lyricpost.test/api/resolve?url=" +
          encodeURIComponent("https://open.spotify.com/album/1GbtB4zTqAsyfZEsm1RZfx"),
      ),
    );
    expect(notTrack.status).toBe(400);
    expect(await notTrack.json()).toEqual({ error: "That link isn't a single track" });

    const unknownSite = await routeApiRequest(
      new Request(
        "https://lyricpost.test/api/resolve?url=" + encodeURIComponent("https://example.com/song"),
      ),
    );
    expect(unknownSite.status).toBe(400);
    expect(await unknownSite.json()).toEqual({
      error: "Paste a Spotify, YouTube, Deezer or Apple Music link",
    });
  });

  it("validates /api/lyrics params", async () => {
    const missing = await routeApiRequest(new Request("https://lyricpost.test/api/lyrics"));
    expect(missing.status).toBe(400);

    const badId = await routeApiRequest(
      new Request("https://lyricpost.test/api/lyrics?id=abc"),
    );
    expect(badId.status).toBe(400);

    const badDuration = await routeApiRequest(
      new Request("https://lyricpost.test/api/lyrics?title=Test&duration=-5"),
    );
    expect(badDuration.status).toBe(400);
  });

  it("extracts Spotify track ref from short-link HTML fallback body", () => {
    const html = `<meta property="og:url" content="https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv?si=abc">`;
    expect(extractSpotifyTrackFromHtml(html)).toBe("sp:4u7EnebtmKWzUH433cf5Qv");
    expect(extractSpotifyTrackFromHtml("<html>nothing</html>")).toBeNull();
  });
});

describe("short links", () => {
  it("refuses to follow a short link off the allowlist", async () => {
    // spotify.link is allowed as the first hop; a redirect elsewhere stops the walk.
    const realFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(null, { status: 302, headers: { Location: "https://evil.example/track" } });
    }) as typeof fetch;
    try {
      const res = await routeApiRequest(
        new Request("https://lyricpost.test/api/resolve?url=" + encodeURIComponent("https://spotify.link/abc")),
      );
      expect(res.status).toBe(400);
      expect(calls).toEqual(["https://spotify.link/abc"]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
