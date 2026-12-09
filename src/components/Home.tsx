import { useSignal, useSignalEffect } from "@preact/signals";
import { useRef } from "preact/hooks";
import { parseLink } from "../../shared/links.ts";
import type { Track } from "../../shared/types.ts";
import { searchTracks } from "../api.ts";
import { BRAND_PATHS } from "../brand-paths.ts";
import { fmtTime, t } from "../i18n.ts";
import { clearRecents, goCustom, homeError, openLink, openTrack, recents, view } from "../store.ts";

type Results =
  | { status: "idle" }
  | { status: "loading"; q: string }
  | { status: "done"; q: string; tracks: Track[] }
  | { status: "error"; q: string };

function TrackRow({ track, onPick }: { track: Track; onPick: () => void }) {
  return (
    <li>
      <button type="button" class="track-row" onClick={onPick}>
        {track.cover ? <img src={track.cover} alt="" loading="lazy" /> : <span class="track-row-blank" />}
        <span class="track-row-text">
          <span class="track-row-title">{track.title}</span>
          <span class="track-row-meta">
            {track.artists.join(", ")}
            {track.album ? ` – ${track.album}` : ""}
          </span>
        </span>
        {track.durationSec ? <span class="track-row-time">{fmtTime(track.durationSec * 1000)}</span> : null}
      </button>
    </li>
  );
}

export function Home() {
  const query = useSignal("");
  const results = useSignal<Results>({ status: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);
  const opening = view.value.name === "opening";

  const link = parseLink(query.value);
  const isLink = link !== null;

  // Search as you type, debounced and cancellable.
  useSignalEffect(() => {
    const q = query.value.trim();
    if (q.length < 2 || parseLink(q)) {
      results.value = { status: "idle" };
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      results.value = { status: "loading", q };
      searchTracks(q, ctrl.signal)
        .then((tracks) => (results.value = { status: "done", q, tracks }))
        .catch(() => {
          if (!ctrl.signal.aborted) results.value = { status: "error", q };
        });
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  });

  const submit = (e: Event) => {
    e.preventDefault();
    const q = query.value.trim();
    if (!q) return inputRef.current?.focus();
    if (isLink) return void openLink(q);
    const r = results.value;
    if (r.status === "done" && r.q === q && r.tracks[0]) openTrack(r.tracks[0]);
  };

  const r = results.value;
  const errorText = homeError.value;

  return (
    <main class="home">
      <section class="home-hero">
        <h1 class="home-headline">{t.homeHeadline}</h1>
        <p class="home-lead">{t.homeLead}</p>

        <form class={`omnibox${opening ? " is-busy" : ""}`} onSubmit={submit} role="search">
          <label class="visually-hidden" for="omnibox-input">
            {t.inputLabel}
          </label>
          <input
            id="omnibox-input"
            ref={inputRef}
            type="text"
            inputMode="search"
            autoComplete="off"
            autoFocus
            spellcheck={false}
            placeholder={t.inputPlaceholder}
            value={query.value}
            onInput={(e) => {
              query.value = e.currentTarget.value;
              homeError.value = null;
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData("text") ?? "";
              if (parseLink(pasted)?.kind === "ref" || parseLink(pasted)?.kind === "short") {
                e.preventDefault();
                query.value = pasted.trim();
                void openLink(pasted.trim());
              }
            }}
            aria-describedby="omnibox-status"
            readOnly={opening}
            aria-busy={opening}
          />
          {isLink && (
            <button type="submit" class="omnibox-go" disabled={opening}>
              {opening ? t.opening : t.openLink}
            </button>
          )}
        </form>

        <div id="omnibox-status" class="omnibox-status" aria-live="polite">
          {errorText ? (
            <p class="error-text">{errorText}</p>
          ) : opening ? (
            <p class="muted">{t.opening}</p>
          ) : (
            <p class="supported">
              <span>{t.supportedLinks}</span>
              {(["spotify", "youtube", "apple", "deezer"] as const).map((p) => (
                <svg key={p} viewBox="0 0 24 24" role="img" aria-label={t.labels[p]}>
                  <title>{t.labels[p]}</title>
                  <path d={BRAND_PATHS[p]} fill="currentColor" />
                </svg>
              ))}
            </p>
          )}
        </div>

        {r.status !== "idle" && !isLink && (
          <div class="results" aria-busy={r.status === "loading"}>
            {r.status === "loading" && <p class="muted results-note">{t.searching}</p>}
            {r.status === "error" && <p class="error-text results-note">{t.searchFailed}</p>}
            {r.status === "done" && r.tracks.length === 0 && <p class="muted results-note">{t.noResults(r.q)}</p>}
            {r.status === "done" && r.tracks.length > 0 && (
              <ul class="track-list">
                {r.tracks.map((tr) => (
                  <TrackRow key={tr.ref} track={tr} onPick={() => openTrack(tr)} />
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {r.status === "idle" && recents.value.length > 0 && (
        <section class="recents" aria-labelledby="recents-h">
          <div class="section-head">
            <h2 id="recents-h">{t.recents}</h2>
            <button type="button" class="text-button" onClick={clearRecents}>
              {t.clearRecents}
            </button>
          </div>
          <ul class="recent-grid">
            {recents.value.map((tr) => (
              <li key={tr.ref}>
                <button type="button" class="recent" onClick={() => openTrack(tr)}>
                  {tr.cover ? <img src={tr.cover} alt="" loading="lazy" /> : <span class="track-row-blank" />}
                  <span class="recent-title">{tr.title}</span>
                  <span class="recent-artist">{tr.artists.join(", ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p class="home-custom">
        <button type="button" class="text-button" onClick={goCustom}>
          {t.customCta}
        </button>
      </p>
    </main>
  );
}
