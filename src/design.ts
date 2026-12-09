import type { Platform } from "../shared/types.ts";

/** Everything about how the card looks; serialised into the permalink. */
export interface Design {
  template: "card" | "poster" | "quote";
  format: "card" | "square" | "story";
  backdrop: "cover" | "tint";
  font: "figtree" | "newsreader" | "courier" | "bricolage";
  size: "s" | "m" | "l";
  align: "left" | "center";
  tone: "auto" | "light" | "dark";
  /** Card background, `#rrggbb`. */
  bg: string;
  label: Exclude<Platform, "custom"> | "none";
}

export const OPTIONS = {
  template: ["card", "poster", "quote"],
  format: ["card", "square", "story"],
  backdrop: ["cover", "tint"],
  font: ["figtree", "newsreader", "courier", "bricolage"],
  size: ["s", "m", "l"],
  align: ["left", "center"],
  tone: ["auto", "light", "dark"],
  label: ["spotify", "youtube", "apple", "deezer", "none"],
} as const satisfies { [K in Exclude<keyof Design, "bg">]: readonly Design[K][] };

export const DEFAULT_BG = "#549aab";

export function defaultDesign(platform: Platform, bg = DEFAULT_BG): Design {
  return {
    template: "card",
    format: "card",
    backdrop: "cover",
    font: "figtree",
    size: "m",
    align: "left",
    tone: "auto",
    bg,
    // Search results come from Deezer without the user choosing it, so they get no label;
    // a pasted Spotify/YouTube/Apple link keeps its platform.
    label: platform === "custom" || platform === "deezer" ? "none" : platform,
  };
}

const PARAM: Record<keyof Design, string> = {
  template: "tpl",
  format: "fmt",
  backdrop: "bd",
  font: "f",
  size: "sz",
  align: "al",
  tone: "tx",
  bg: "bg",
  label: "lb",
};

/** Writes only the fields that differ from `base`. */
export function writeDesign(params: URLSearchParams, design: Design, base: Design): void {
  for (const key of Object.keys(PARAM) as (keyof Design)[]) {
    if (design[key] === base[key]) continue;
    params.set(PARAM[key], key === "bg" ? design.bg.slice(1) : design[key]);
  }
}

/** Reads design overrides; unknown values are ignored. Returns which keys were present. */
export function readDesign(params: URLSearchParams, base: Design): { design: Design; explicit: Set<keyof Design> } {
  const design = { ...base };
  const explicit = new Set<keyof Design>();
  for (const key of Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]) {
    const value = params.get(PARAM[key]);
    if (value && (OPTIONS[key] as readonly string[]).includes(value)) {
      (design as Record<string, string>)[key] = value;
      explicit.add(key);
    }
  }
  const bg = params.get(PARAM.bg);
  if (bg && /^[0-9a-f]{6}$/i.test(bg)) {
    design.bg = `#${bg.toLowerCase()}`;
    explicit.add("bg");
  }
  return { design, explicit };
}
