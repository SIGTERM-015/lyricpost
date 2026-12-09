import { useSignal } from "@preact/signals";
import { BRAND_PATHS } from "../brand-paths.ts";
import { fmtTime, t } from "../i18n.ts";
import { textToneFor } from "../palette.ts";
import { design, goHome, selection, track } from "../store.ts";
import { LyricsPane } from "./Lyrics.tsx";
import { Studio } from "./Studio.tsx";

export function Song() {
  const tab = useSignal<"lyrics" | "card">("lyrics");
  const tr = track.value;
  if (!tr) return null;

  const platform = tr.platform === "custom" ? null : tr.platform;
  const count = selection.value.length;

  return (
    <main
      class="song"
      style={{
        "--accent": design.value.bg,
        "--accent-ink": textToneFor(design.value.bg) === "light" ? "#fff" : "#16141f",
      }}
    >
      <header class="song-head">
        <button type="button" class="icon-button" onClick={goHome} aria-label={t.newSearch} title={t.newSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        {tr.cover && <img class="song-cover" src={tr.cover} alt="" />}
        <div class="song-meta">
          <h1>{tr.title}</h1>
          <p>
            {tr.artists.join(", ")}
            {tr.album ? <span class="muted song-album"> – {tr.album}</span> : null}
            {tr.durationSec ? <span class="muted"> – {fmtTime(tr.durationSec * 1000)}</span> : null}
          </p>
        </div>
        {platform && tr.url && (
          <a class="icon-button" href={tr.url} target="_blank" rel="noopener" title={t.openOn(t.labels[platform])}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={BRAND_PATHS[platform]} fill="currentColor" />
            </svg>
            <span class="visually-hidden">{t.openOn(t.labels[platform])}</span>
          </a>
        )}
      </header>

      <div class="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab.value === "lyrics"}
          onClick={() => (tab.value = "lyrics")}
        >
          {t.lyricsTab}
        </button>
        <button type="button" role="tab" aria-selected={tab.value === "card"} onClick={() => (tab.value = "card")}>
          {t.cardTab}
          {count > 0 && <span class="badge">{count}</span>}
        </button>
      </div>

      <div class={`song-body show-${tab.value}`}>
        <section class="pane pane-lyrics" aria-label={t.lyricsTab}>
          <LyricsPane />
        </section>
        <section class="pane pane-card" aria-label={t.cardTab}>
          <Studio />
        </section>
      </div>
    </main>
  );
}
