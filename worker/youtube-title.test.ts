import { describe, expect, it } from "vitest";
import { cleanYoutubeAuthor, cleanYoutubeTitle } from "./youtube-title.ts";

describe("cleanYoutubeTitle", () => {
  it("cleans Queen – Bohemian Rhapsody (Official Video Remastered)", () => {
    expect(
      cleanYoutubeTitle("Queen – Bohemian Rhapsody (Official Video Remastered)", "Queen Official"),
    ).toEqual({
      artist: "Queen",
      title: "Bohemian Rhapsody",
    });
  });

  it("cleans Michael Jackson - Billie Jean (Official Video)", () => {
    expect(
      cleanYoutubeTitle("Michael Jackson - Billie Jean (Official Video)", "Michael Jackson"),
    ).toEqual({
      artist: "Michael Jackson",
      title: "Billie Jean",
    });
  });

  it("cleans Daft Punk - Get Lucky (Official Audio) ft. Pharrell Williams, Nile Rodgers", () => {
    expect(
      cleanYoutubeTitle(
        "Daft Punk - Get Lucky (Official Audio) ft. Pharrell Williams, Nile Rodgers",
        "Daft Punk",
      ),
    ).toEqual({
      artist: "Daft Punk",
      title: "Get Lucky",
    });
  });

  it("cleans Rosalía - DESPECHÁ (Official Video)", () => {
    expect(cleanYoutubeTitle("Rosalía - DESPECHÁ (Official Video)", "ROSALÍA")).toEqual({
      artist: "Rosalía",
      title: "DESPECHÁ",
    });
  });

  it("falls back to cleaned author when there is no separator", () => {
    expect(cleanYoutubeTitle("Rolling in the Deep", "Adele - Topic")).toEqual({
      artist: "Adele",
      title: "Rolling in the Deep",
    });
  });

  it("strips bracketed music video / lyrics / visualizer / HD / 4K / remastered tags", () => {
    expect(
      cleanYoutubeTitle(
        "Radiohead - Creep [Official Music Video] (HD) [Remastered 2009]",
        "Radiohead",
      ),
    ).toEqual({
      artist: "Radiohead",
      title: "Creep",
    });

    expect(
      cleanYoutubeTitle("The Weeknd — Blinding Lights (Official Visualizer) 4K", "TheWeekndVEVO"),
    ).toEqual({
      artist: "The Weeknd",
      title: "Blinding Lights",
    });

    expect(cleanYoutubeTitle("Coldplay | Fix You (Lyrics)", "Coldplay Official")).toEqual({
      artist: "Coldplay",
      title: "Fix You",
    });
  });

  it("strips secondary pipe noise segments and preserves meaningful parentheticals", () => {
    expect(
      cleanYoutubeTitle("Taylor Swift - All Too Well (10 Minute Version) | Official Lyric Video"),
    ).toEqual({
      artist: "Taylor Swift",
      title: "All Too Well",
    });

    expect(cleanYoutubeTitle("Pink Floyd - Another Brick in the Wall (Part 2) (Official Audio)")).toEqual({
      artist: "Pink Floyd",
      title: "Another Brick in the Wall (Part 2)",
    });
  });

  it("cleans VEVO and Official suffixes from author names", () => {
    expect(cleanYoutubeAuthor("Adele - Topic")).toBe("Adele");
    expect(cleanYoutubeAuthor("TaylorSwiftVEVO")).toBe("TaylorSwift");
    expect(cleanYoutubeAuthor("Queen Official")).toBe("Queen");
    expect(cleanYoutubeAuthor("Coldplay Official Channel")).toBe("Coldplay");
  });
});
