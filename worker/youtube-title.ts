export interface CleanedYoutubeTitle {
  artist: string;
  title: string;
}

const NOISE_KEYWORDS =
  /\b(?:official(?:\s+(?:music|lyric|lyrics|audio|hd|4k|video|visualizer|visualiser|mv|clip))?|music\s+video|lyric\s+video|lyrics|audio|visualizer|visualiser|remaster(?:ed)?|hd|4k|uhd|hq|mv|m\/v|explicit|clean|version|video\s+oficial|audio\s+oficial|letra|sub\s+espa[ñn]ol|full\s+song|high\s+quality|performance\s+video|live\s+performance|topic|vevo|color\s+coded|animated|original\s+mix|radio\s+edit|album\s+version|single\s+version)\b/i;

const BRACKETED_RE = /\s*(?:\(([^)]*)\)|\[([^\]]*)\]|【([^】]*)】)/g;

const TRAILING_FEAT_RE =
  /\s+(?:ft\.?|feat\.?|featuring)\s+.+$/i;

const TRAILING_UNBRACKETED_NOISE_RE =
  /\s+(?:official\s+(?:music\s+video|lyric\s+video|video(?:\s+remastered)?|audio|visualizer)|music\s+video|lyric\s+video|lyrics|remastered(?:\s+\d{4})?|hd|4k)(?:\s+(?:remastered(?:\s+\d{4})?|hd|4k|official(?:\s+video)?))*$/i;

const SEPARATOR_RE = /\s+(?:[-–—|])\s+/;

function stripNoiseBrackets(text: string): string {
  return text.replace(BRACKETED_RE, (full, p1?: string, p2?: string, p3?: string) => {
    const inner = (p1 ?? p2 ?? p3 ?? "").trim();
    if (!inner) return "";
    if (NOISE_KEYWORDS.test(inner)) return "";
    if (/^(?:ft\.?|feat\.?|featuring)\b/i.test(inner)) return "";
    if (/^(?:19|20)\d{2}$/.test(inner)) return "";
    return full;
  });
}

function stripTrailingNoise(text: string): string {
  let out = text.trim();
  for (let i = 0; i < 4; i++) {
    const next = out
      .replace(TRAILING_FEAT_RE, "")
      .replace(TRAILING_UNBRACKETED_NOISE_RE, "")
      .replace(/\s*\(\s*\)|\s*\[\s*\]/g, "")
      .trim();
    if (next === out) break;
    out = next;
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

export function cleanYoutubeAuthor(author: string): string {
  return author
    .trim()
    .replace(/\s*[-–—]\s*Topic$/i, "")
    .replace(/\s*VEVO$/i, "")
    .replace(/\s+Official(?:\s+Channel|\s+Music)?$/i, "")
    .replace(/\s*Official$/i, "")
    .trim();
}

function cleanPart(text: string): string {
  const stripped = stripTrailingNoise(stripNoiseBrackets(text));
  // Strip wrapping quotes if the entire part is quoted, e.g. `"Bohemian Rhapsody"`
  const unquoted = stripped.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
  return unquoted || stripped;
}

export function cleanYoutubeTitle(
  videoTitle: string,
  authorName = "",
): CleanedYoutubeTitle {
  // First strip noise brackets/parens and trailing feat/noise from the raw title
  // Wait: do bracket stripping before or after splitting?
  // Note: "Queen – Bohemian Rhapsody (Official Video Remastered)" -> split on " – " gives "Queen" and "Bohemian Rhapsody (Official Video Remastered)".
  // What if there's an unbracketed "| Official Video" at the end like "Artist - Song | Official Video"?
  // Splitting on the FIRST separator (" - ", " – ", " — ", " | ") yields left = artist, right = rest.
  // If rest itself contains " | Official Video" or " - Official Video", strip that tail too.
  const trimmed = videoTitle.trim();
  const sepMatch = trimmed.match(SEPARATOR_RE);

  if (sepMatch && sepMatch.index !== undefined) {
    const leftRaw = trimmed.slice(0, sepMatch.index);
    const rightRaw = trimmed.slice(sepMatch.index + sepMatch[0].length);

    // Strip secondary pipe/dash noise sections on the right side (e.g. "Song | Official Video" or "Song - Official Audio")
    const rightSegments = rightRaw.split(SEPARATOR_RE);
    const keptRight: string[] = [];
    for (let i = 0; i < rightSegments.length; i++) {
      const seg = rightSegments[i] ?? "";
      if (i > 0 && NOISE_KEYWORDS.test(seg)) continue;
      keptRight.push(seg);
    }

    const artist = cleanPart(leftRaw);
    const title = cleanPart(keptRight.join(" - "));
    if (artist && title) {
      return { artist, title };
    }
  }

  const fallbackArtist = cleanYoutubeAuthor(authorName);
  const title = cleanPart(trimmed);
  return { artist: fallbackArtist, title };
}
