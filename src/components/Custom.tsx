import { useSignal } from "@preact/signals";
import { t } from "../i18n.ts";
import { goHome, openTrack } from "../store.ts";

/** Reads an image file into a data URL, downscaled so permalinks and exports stay light. */
async function readCover(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(1000, Math.max(bitmap.width, bitmap.height));
  const scale = size / Math.max(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // Keep transparency for PNG/WebP art; JPEG would turn it black.
  return file.type === "image/jpeg" ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
}

export function Custom() {
  const cover = useSignal<string | null>(null);
  const title = useSignal("");
  const artist = useSignal("");
  const lyrics = useSignal("");
  const error = useSignal<string | null>(null);

  const submit = (e: Event) => {
    e.preventDefault();
    const lines = lyrics.value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text) => ({ timeMs: null, text }));
    if (!title.value.trim()) return (error.value = t.needTitle);
    if (lines.length === 0) return (error.value = t.needLyrics);
    openTrack(
      {
        ref: null,
        platform: "custom",
        title: title.value.trim(),
        artists: artist.value.trim() ? [artist.value.trim()] : [],
        album: null,
        durationSec: null,
        cover: cover.value,
        url: null,
        accent: null,
      },
      { manualLines: lines },
    );
  };

  return (
    <main class="custom">
      <header class="custom-head">
        <button type="button" class="icon-button" onClick={goHome} aria-label={t.back} title={t.back}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <div>
          <h1>{t.customTitle}</h1>
          <p class="muted">{t.customLead}</p>
        </div>
      </header>

      <form class="custom-form" onSubmit={submit} noValidate>
        <label class="cover-drop">
          {cover.value ? <img src={cover.value} alt="" /> : <span class="cover-blank" aria-hidden="true" />}
          <span class="button ghost">{cover.value ? t.coverChange : t.coverPick}</span>
          <input
            type="file"
            accept="image/*"
            class="visually-hidden"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              if (!file) return;
              try {
                cover.value = await readCover(file);
                error.value = null;
              } catch {
                error.value = t.coverUnreadable;
              }
            }}
          />
        </label>
        <div class="custom-fields">
          <label>
            <span>{t.songTitle}</span>
            <input value={title.value} onInput={(e) => (title.value = e.currentTarget.value)} required />
          </label>
          <label>
            <span>{t.songArtist}</span>
            <input value={artist.value} onInput={(e) => (artist.value = e.currentTarget.value)} />
          </label>
          <label>
            <span>{t.lyricsTab}</span>
            <textarea
              rows={10}
              placeholder={t.lyricsPlaceholder}
              value={lyrics.value}
              onInput={(e) => (lyrics.value = e.currentTarget.value)}
            />
          </label>
          {error.value && <p class="error-text">{error.value}</p>}
          <div class="row-end">
            <button type="submit" class="button primary">
              {t.createCard}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
