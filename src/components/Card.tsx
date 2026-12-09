import type { Design } from "../design.ts";
import { BRAND_PATHS } from "../brand-paths.ts";
import { t } from "../i18n.ts";
import { shade, textToneFor } from "../palette.ts";

interface Props {
  design: Design;
  cover: string | null;
  title: string;
  artist: string;
  lines: string[];
  /** Shown instead of lines while nothing is picked (never exported). */
  placeholder?: string;
}

/** Label glyph and wordmark text for the platform tag at the bottom of the card. */
function PlatformTag({ label }: { label: Exclude<Design["label"], "none"> }) {
  return (
    <div class="lc-tag">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={BRAND_PATHS[label]} fill="currentColor" />
      </svg>
      <span>{t.labels[label]}</span>
    </div>
  );
}

/**
 * The exported artwork: a frame (backdrop) around a card.
 * Pure function of its props so the preview and the export are the same DOM.
 */
export function Card({ design, cover, title, artist, lines, placeholder }: Props) {
  const tone = design.tone === "auto" ? textToneFor(design.bg) : design.tone;
  const empty = lines.length === 0;
  const frameStyle = {
    "--lc-bg": design.bg,
    "--lc-deep": shade(design.bg, 0.16),
    "--lc-mid": shade(design.bg, 0.3),
  } as Record<string, string>;

  return (
    <div
      class={`lc-frame lc-format-${design.format} lc-backdrop-${design.backdrop}`}
      style={frameStyle}
      data-card-frame
    >
      {design.backdrop === "cover" && cover && <img class="lc-backdrop" src={cover} alt="" crossOrigin="anonymous" />}
      {design.backdrop === "cover" && cover && <div class="lc-veil" />}
      <article
        class={`lc lc-${design.template} lc-font-${design.font} lc-size-${design.size} lc-align-${design.align} lc-tone-${tone}`}
      >
        {design.template === "poster" && cover && (
          <img class="lc-poster-art" src={cover} alt="" crossOrigin="anonymous" />
        )}
        {design.template !== "quote" && (
          <header class="lc-head">
            {design.template === "card" && cover && <img src={cover} alt="" crossOrigin="anonymous" />}
            <div>
              <div class="lc-title">{title}</div>
              <div class="lc-artist">{artist}</div>
            </div>
          </header>
        )}
        <div class={`lc-lines${empty ? " lc-empty" : ""}`}>
          {empty ? <p>{placeholder}</p> : lines.map((line, i) => <p key={i}>{line}</p>)}
        </div>
        {design.template === "quote" && (
          <footer class="lc-cite">
            {cover && <img src={cover} alt="" crossOrigin="anonymous" />}
            <div>
              <div class="lc-title">{title}</div>
              <div class="lc-artist">{artist}</div>
            </div>
          </footer>
        )}
        <footer class="lc-foot">
          {design.label !== "none" && <PlatformTag label={design.label} />}
          <img class="lc-logo" src="/logo-192.png" alt="" />
        </footer>
      </article>
    </div>
  );
}
