import { describe, expect, it } from "vitest";
import { parseLink } from "./links.ts";

describe("parseLink", () => {
  it.each([
    ["https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv?si=abc", "sp:4u7EnebtmKWzUH433cf5Qv"],
    ["https://open.spotify.com/intl-es/track/4u7EnebtmKWzUH433cf5Qv", "sp:4u7EnebtmKWzUH433cf5Qv"],
    ["spotify:track:4u7EnebtmKWzUH433cf5Qv", "sp:4u7EnebtmKWzUH433cf5Qv"],
    ["https://www.youtube.com/watch?v=fJ9rUzIMcZQ&list=x", "yt:fJ9rUzIMcZQ"],
    ["youtube.com/watch?v=fJ9rUzIMcZQ", "yt:fJ9rUzIMcZQ"],
    ["https://youtu.be/fJ9rUzIMcZQ?t=10", "yt:fJ9rUzIMcZQ"],
    ["https://music.youtube.com/watch?v=fJ9rUzIMcZQ&feature=share", "yt:fJ9rUzIMcZQ"],
    ["https://m.youtube.com/shorts/fJ9rUzIMcZQ", "yt:fJ9rUzIMcZQ"],
    ["https://www.deezer.com/es/track/4091937401", "dz:4091937401"],
    ["https://music.apple.com/us/album/bohemian-rhapsody/6781024026?i=6781024437", "am:6781024437"],
    ["https://music.apple.com/es/song/bohemian-rhapsody/6781024437", "am:6781024437"],
  ])("%s → %s", (input, ref) => {
    expect(parseLink(input)).toEqual({ kind: "ref", ref });
  });

  it("flags short links for server-side resolution", () => {
    expect(parseLink("https://spotify.link/ZOxEXmCQhBb")).toEqual({
      kind: "short",
      platform: "spotify",
      url: "https://spotify.link/ZOxEXmCQhBb",
    });
    expect(parseLink("https://link.deezer.com/s/31pMAmvtVwRq0bTaHOEGO")?.kind).toBe("short");
  });

  it("rejects non-track links", () => {
    expect(parseLink("https://open.spotify.com/album/1GbtB4zTqAsyfZEsm1RZfx")).toEqual({
      kind: "unsupported",
      reason: "not-a-track",
    });
    expect(parseLink("https://example.com/song")).toEqual({ kind: "unsupported", reason: "unknown-site" });
    expect(parseLink("youtube.com/feed/trending")).toEqual({ kind: "unsupported", reason: "not-a-track" });
  });

  it("treats plain text as a search", () => {
    expect(parseLink("bohemian rhapsody")).toBeNull();
    expect(parseLink("queen")).toBeNull();
    expect(parseLink("  ")).toBeNull();
    expect(parseLink("R.E.M.")).toBeNull();
    expect(parseLink("t.A.T.u")).toBeNull();
    expect(parseLink("Mr.Brightside")).toBeNull();
  });
});
