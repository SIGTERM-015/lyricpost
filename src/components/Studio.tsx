import { useSignal } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { type Design, OPTIONS } from "../design.ts";
import { canCopyImage, canShareFiles, copyPng, downloadBlob, fileName, renderPng } from "../export.ts";
import { t } from "../i18n.ts";
import { cardText, design, edits, notify, palette, permalink, setDesign as set, track } from "../store.ts";
import { Card } from "./Card.tsx";

/** A labelled row of mutually exclusive options. */
function Segmented<K extends Exclude<keyof Design, "bg">>({
  name,
  label,
  names,
}: {
  name: K;
  label: string;
  names: Record<Design[K], string>;
}) {
  const current = design.value[name];
  return (
    <fieldset class="seg">
      <legend>{label}</legend>
      <div class="seg-options">
        {(OPTIONS[name] as readonly unknown[] as readonly Design[K][]).map((value) => (
          <label key={value} class={`seg-option${current === value ? " is-on" : ""}`}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={current === value}
              onChange={() => set(name, value)}
            />
            <span class={name === "font" ? `lc-font-${value}` : undefined}>{names[value]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Swatches() {
  const bg = design.value.bg;
  const colours = palette.value;
  return (
    <fieldset class="seg">
      <legend>{t.colour}</legend>
      <div class="swatches">
        {colours.map((c) => (
          <label key={c} class={`swatch${c === bg ? " is-on" : ""}`} style={{ "--c": c }}>
            <input type="radio" name="bg" value={c} checked={c === bg} onChange={() => set("bg", c)} />
            <span class="visually-hidden">{c}</span>
          </label>
        ))}
        <label class={`swatch swatch-custom${colours.includes(bg as never) ? "" : " is-on"}`} style={{ "--c": bg }}>
          <input type="color" value={bg} onInput={(e) => set("bg", e.currentTarget.value)} />
          <span class="visually-hidden">{t.customColour}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </label>
      </div>
    </fieldset>
  );
}

function TextEditor({ onClose }: { onClose: () => void }) {
  const text = cardText.value;
  const title = useSignal(text.title);
  const artist = useSignal(text.artist);
  const lines = useSignal(text.lines.join("\n"));
  return (
    <form
      class="text-editor"
      onSubmit={(e) => {
        e.preventDefault();
        const typed = lines.value.split("\n").map((l) => l.trim()).filter(Boolean);
        const unchanged = typed.join("\n") === text.lines.join("\n") && !edits.value?.lines;
        edits.value = {
          title: title.value,
          artist: artist.value,
          lines: unchanged || typed.length === 0 ? null : typed,
        };
        onClose();
      }}
    >
      <h3>{t.editTextTitle}</h3>
      <label>
        <span>{t.songTitle}</span>
        <input autoFocus value={title.value} onInput={(e) => (title.value = e.currentTarget.value)} />
      </label>
      <label>
        <span>{t.songArtist}</span>
        <input value={artist.value} onInput={(e) => (artist.value = e.currentTarget.value)} />
      </label>
      <label>
        <span>{t.lyricsTab}</span>
        <textarea rows={6} value={lines.value} onInput={(e) => (lines.value = e.currentTarget.value)} />
      </label>
      <div class="row-end">
        <button
          type="button"
          class="button ghost"
          onClick={() => {
            edits.value = null;
            onClose();
          }}
        >
          {t.reset}
        </button>
        <button type="submit" class="button">
          {t.done}
        </button>
      </div>
    </form>
  );
}

/** Scales the fixed-width card down to fit its stage. */
function useFit(stage: { current: HTMLElement | null }, frame: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const s = stage.current;
    const f = frame.current;
    if (!s || !f) return;
    const fit = () => {
      const card = f.firstElementChild as HTMLElement | null;
      if (!card) return;
      const sw = s.clientWidth - 32;
      // The stage grows with its content, so bound the height by the viewport, not the stage.
      const sh = Math.min(innerHeight * 0.72, 820) - 32;
      const scale = Math.min(1, sw / card.offsetWidth, sh / card.offsetHeight);
      f.style.setProperty("--fit", String(scale));
      f.style.height = `${card.offsetHeight * scale}px`;
      f.style.width = `${card.offsetWidth * scale}px`;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(s);
    const card = f.firstElementChild;
    if (card) ro.observe(card);
    fit();
    return () => ro.disconnect();
  });
}

export function Studio() {
  const stageRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  const busy = useSignal<null | "download" | "copy" | "share">(null);
  const editingText = useSignal(false);
  const tr = track.value;
  const text = cardText.value;
  useFit(stageRef, fitRef);

  if (!tr) return null;
  const frame = () => fitRef.current?.querySelector<HTMLElement>("[data-card-frame]") ?? null;
  const name = fileName(text.artist, text.title);
  const noLines = text.lines.length === 0;

  const run = async (kind: "download" | "copy" | "share") => {
    const el = frame();
    if (!el || busy.value) return;
    busy.value = kind;
    try {
      if (kind === "copy") {
        await copyPng(renderPng(el));
        notify(t.copied);
      } else {
        const blob = await renderPng(el);
        if (kind === "share") {
          const file = new File([blob], name, { type: "image/png" });
          try {
            await navigator.share({ files: [file], title: text.title });
          } catch (err) {
            if ((err as DOMException).name === "AbortError") return;
            // Safari drops the user gesture while the image renders; fall back to a download.
            downloadBlob(blob, name);
            notify(t.downloaded);
          }
        } else {
          downloadBlob(blob, name);
          notify(t.downloaded);
        }
      }
    } catch (err) {
      console.error(err);
      notify(kind === "copy" && !canCopyImage ? t.copyUnsupported : t.exportFailed);
    } finally {
      busy.value = null;
    }
  };

  const copyLink = async () => {
    if (!permalink.value) return;
    try {
      await navigator.clipboard.writeText(new URL(permalink.value, location.origin).href);
      notify(t.linkCopied);
    } catch {
      notify(t.copyLinkFailed);
    }
  };

  return (
    <div class="studio">
      <div class="stage" ref={stageRef}>
        <div class="fit" ref={fitRef}>
          <Card
            design={design.value}
            cover={tr.cover}
            title={text.title}
            artist={text.artist}
            lines={text.lines}
            placeholder={t.pickLinesPlaceholder}
          />
        </div>
      </div>

      <div class="actions">
        <button type="button" class="button primary" disabled={!!busy.value || noLines} onClick={() => run("download")}>
          {busy.value === "download" ? "…" : t.download}
        </button>
        {canShareFiles() && (
          <button type="button" class="button" disabled={!!busy.value || noLines} onClick={() => run("share")}>
            {t.share}
          </button>
        )}
        {canCopyImage && (
          <button type="button" class="button" disabled={!!busy.value || noLines} onClick={() => run("copy")}>
            {busy.value === "copy" ? "…" : t.copyImage}
          </button>
        )}
        {permalink.value && (
          <button type="button" class="button ghost" onClick={copyLink}>
            {t.copyLink}
          </button>
        )}
      </div>

      <div class="controls">
        <Swatches />
        <Segmented name="template" label={t.template} names={t.templates} />
        <Segmented name="format" label={t.format} names={t.formats} />
        <Segmented name="backdrop" label={t.backdrop} names={t.backdrops} />
        <Segmented
          name="font"
          label={t.font}
          names={{ figtree: "Figtree", newsreader: "Newsreader", courier: "Courier", bricolage: "Bricolage" }}
        />
        <Segmented name="size" label={t.size} names={t.sizes} />
        <Segmented name="align" label={t.align} names={t.aligns} />
        <Segmented name="tone" label={t.tone} names={t.tones} />
        <Segmented name="label" label={t.label} names={t.labels} />
        {editingText.value ? (
          <TextEditor onClose={() => (editingText.value = false)} />
        ) : (
          <button type="button" class="text-button" onClick={() => (editingText.value = true)}>
            {t.editText}
          </button>
        )}
      </div>
    </div>
  );
}
