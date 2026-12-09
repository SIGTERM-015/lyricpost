import { useSignal } from "@preact/signals";
import { fmtTime, t } from "../i18n.ts";
import {
  clearSelection,
  lyrics,
  pickLine,
  retryLyrics,
  selection,
  setManualLyrics,
  switchLyrics,
} from "../store.ts";

function ManualEditor({ initial, onDone }: { initial: string; onDone: () => void }) {
  const text = useSignal(initial);
  return (
    <form
      class="manual-editor"
      onSubmit={(e) => {
        e.preventDefault();
        setManualLyrics(text.value);
        onDone();
      }}
    >
      <label class="visually-hidden" for="manual-lyrics">
        {t.lyricsPlaceholder}
      </label>
      <textarea
        id="manual-lyrics"
        rows={14}
        placeholder={t.lyricsPlaceholder}
        value={text.value}
        onInput={(e) => (text.value = e.currentTarget.value)}
        autoFocus
      />
      <div class="row-end">
        <button type="button" class="button ghost" onClick={onDone}>
          {t.cancel}
        </button>
        <button type="submit" class="button" disabled={!text.value.trim()}>
          {t.useLyrics}
        </button>
      </div>
    </form>
  );
}

export function LyricsPane() {
  const editing = useSignal(false);
  const st = lyrics.value;

  if (st.status === "loading") {
    return (
      <div class="lyrics-state" aria-busy="true">
        <p class="muted">{t.loadingLyrics}</p>
        <div class="skeleton" aria-hidden="true">
          {[72, 54, 80, 40, 66, 58, 75].map((w, i) => (
            <span key={i} style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
    );
  }

  if (st.status === "error") {
    return (
      <div class="lyrics-state">
        <p>{t.lyricsFailed}</p>
        <div class="row">
          <button type="button" class="button" onClick={retryLyrics}>
            {t.retry}
          </button>
          <button type="button" class="button ghost" onClick={() => setManualLyrics("")}>
            {t.writeLyrics}
          </button>
        </div>
      </div>
    );
  }

  if (editing.value || (st.origin.kind === "manual" && st.lines.length === 0)) {
    return (
      <ManualEditor
        initial={st.lines.map((l) => l.text).join("\n")}
        onDone={() => (editing.value = false)}
      />
    );
  }

  if (st.lines.length === 0) {
    return (
      <div class="lyrics-state">
        <p>{st.instrumental ? t.instrumental : t.noLyrics}</p>
        <div class="row">
          <button type="button" class="button" onClick={() => (editing.value = true)}>
            {t.writeLyrics}
          </button>
          {st.candidates[0] && (
            <button type="button" class="button ghost" onClick={() => switchLyrics(st.candidates[0]!.id)}>
              {t.otherVersion}
            </button>
          )}
        </div>
      </div>
    );
  }

  const picked = new Set(selection.value);
  const synced = st.origin.kind === "lrclib" && st.origin.entry.synced;
  const source =
    st.origin.kind === "manual" ? t.ownLyrics : st.origin.kind === "lrclib" && synced ? t.syncedFrom : t.plainFrom;

  return (
    <div class="lyrics">
      <div class="lyrics-toolbar">
        <p class="muted small">
          {t.pickHint} <span class="range-hint">{t.rangeHint}</span>
        </p>
        <div class="row">
          {st.candidates.length > 0 && (
            <label class="select-wrap">
              <span class="visually-hidden">{t.otherVersion}</span>
              <select
                value=""
                onChange={(e) => {
                  const id = Number(e.currentTarget.value);
                  if (id) void switchLyrics(id);
                }}
              >
                <option value="">{t.otherVersion}</option>
                {st.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {t.versionLabel(c)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" class="text-button" onClick={() => (editing.value = true)}>
            {t.editLyrics}
          </button>
        </div>
      </div>

      <ol class="lines" aria-label={t.lyricsTab}>
        {st.lines.map((line, i) => {
          const on = picked.has(i);
          return (
            <li key={i}>
              <button
                type="button"
                class={`line${on ? " is-on" : ""}`}
                aria-pressed={on}
                onClick={(e) => {
                  // Shift-click extends: stop the browser from selecting text.
                  if (e.shiftKey) getSelection()?.removeAllRanges();
                  pickLine(i, e.shiftKey);
                }}
              >
                {synced && line.timeMs !== null && <time>{fmtTime(line.timeMs)}</time>}
                <span>{line.text}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <p class="muted small lyrics-source">{source}</p>

      {selection.value.length > 0 && (
        <div class="selection-bar" role="status">
          <span>{t.selected(selection.value.length)}</span>
          <button type="button" class="text-button" onClick={clearSelection}>
            {t.clear}
          </button>
        </div>
      )}
    </div>
  );
}
