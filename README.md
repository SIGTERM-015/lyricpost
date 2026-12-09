# LyricPost

Turn song lyrics into shareable images. Paste a Spotify, YouTube (Music), Apple Music or Deezer link, or search by name, pick the lines and download a PNG.

## Features

- One input for links and search: Spotify, YouTube, YouTube Music, Apple Music and Deezer track links (including `spotify.link` / `link.deezer.com` short links), or free text with results as you type.
- Synced or plain lyrics from [LRCLIB](https://lrclib.net), with a picker for other versions and a hand-written fallback.
- Live preview while you pick lines (shift-click picks a range).
- Colours taken from the cover art, plus any custom colour; text contrast is automatic.
- Three styles (card, poster, quote), three formats (free, 1:1, 9:16 story), four typefaces, size, alignment, text tone and platform label.
- Download a 1080 px wide PNG, copy it, or share it (Web Share on mobile).
- Permalinks: the URL keeps the song, the lyrics version, the picked lines and the design.
- Recently opened songs, custom songs with your own cover, Spanish and English UI.

## How it works

A single Cloudflare Worker serves the static app and a small JSON API under `/api/*`:

| Endpoint | Source |
| --- | --- |
| `GET /api/search?q=` | Deezer public API |
| `GET /api/resolve?url=` or `?ref=` | Spotify embed page, YouTube oEmbed (matched to Deezer for cover and duration), Deezer, iTunes lookup |
| `GET /api/lyrics?title=&artist=&album=&duration=` or `?id=` | LRCLIB |

None of them need API keys. Successful responses are cached at the edge.

```
shared/   types, link parser, LRC parser (used by both sides)
worker/   API routes and one module per source
src/      Preact app (signals), card rendering and PNG export
```

## Development

Requires Node 22+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/) (`cf`, installed as a dev dependency).

```sh
npm install
npm run dev        # cf dev: Vite + the Worker in the local Workers runtime
npm test           # unit tests
npm run typecheck
npm run deploy     # cf deploy
```

## Credits

Originally made by [palinkiewicz](https://github.com/palinkiewicz/lyricpost), reworked by [SIGTERM](https://github.com/SIGTERM-015).
Brand icons from [Simple Icons](https://simpleicons.org) (CC0).
Not affiliated with Spotify, YouTube, Apple or Deezer.
