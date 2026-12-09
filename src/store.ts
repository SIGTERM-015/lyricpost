import { batch, computed, effect, signal } from "@preact/signals";
import { isTrackRef } from "../shared/links.ts";
import type { LyricLine, Lyrics, LyricsCandidate, LyricsResponse, Track } from "../shared/types.ts";
import { ApiError, fetchLyrics, fetchLyricsById, resolveTrack } from "./api.ts";
import { type Design, defaultDesign, readDesign, writeDesign } from "./design.ts";
import { t } from "./i18n.ts";
import { type Hex, paletteFromImage } from "./palette.ts";
import { decodeRanges, encodeRanges, toggleLine } from "./selection.ts";

export type LyricsOrigin = { kind: "lrclib"; entry: LyricsCandidate } | { kind: "manual" } | { kind: "none" };

export type LyricsState =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      lines: LyricLine[];
      origin: LyricsOrigin;
      instrumental: boolean;
      candidates: LyricsCandidate[];
    };

/** Text typed over the card, replacing what comes from the song. */
export interface Edits {
  title: string;
  artist: string;
  /** null keeps following the selected lines. */
  lines: string[] | null;
}

export type View = { name: "home" } | { name: "opening" } | { name: "custom" } | { name: "song" };

export const view = signal<View>({ name: "home" });
export const track = signal<Track | null>(null);
export const lyrics = signal<LyricsState>({ status: "loading" });
export const selection = signal<number[]>([]);
export const anchor = signal<number | null>(null);
export const design = signal<Design>(defaultDesign("custom"));
export const palette = signal<Hex[]>([]);
export const edits = signal<Edits | null>(null);
export const homeError = signal<string | null>(null);
export const toast = signal<{ id: number; text: string } | null>(null);
export const recents = signal<Track[]>(loadRecents());

export const cardText = computed(() => {
  const tr = track.value;
  const st = lyrics.value;
  const picked = st.status === "ready" ? selection.value.map((i) => st.lines[i]?.text ?? "").filter(Boolean) : [];
  const e = edits.value;
  return {
    title: e?.title ?? tr?.title ?? "",
    artist: e?.artist ?? tr?.artists.join(", ") ?? "",
    lines: e?.lines ?? picked,
  };
});

let toastSeq = 0;
export function notify(text: string): void {
  const id = ++toastSeq;
  toast.value = { id, text };
  setTimeout(() => {
    if (toast.value?.id === id) toast.value = null;
  }, 2600);
}

// ---------------------------------------------------------------- songs

/** Increments on every song change so late async results can be dropped. */
let session = 0;
/** Increments on every lyrics change within a song (version switch, manual text). */
let lyricsSeq = 0;
/** Set once the user picks a colour, so the cover palette stops choosing for them. */
let bgTouched = false;

export function setDesign<K extends keyof Design>(key: K, value: Design[K]): void {
  if (key === "bg") bgTouched = true;
  design.value = { ...design.value, [key]: value };
}

interface OpenOptions {
  /** Line ranges from a permalink. */
  ranges?: string;
  lyricsId?: number;
  params?: URLSearchParams;
  /** Lines typed by the user (custom songs). */
  manualLines?: LyricLine[];
  history?: "push" | "replace" | "none";
}

export function openTrack(next: Track, opts: OpenOptions = {}): void {
  const id = ++session;
  lyricsSeq++;
  const base = defaultDesign(next.platform, next.accent ?? undefined);
  const { design: fromUrl, explicit } = opts.params
    ? readDesign(opts.params, base)
    : { design: base, explicit: new Set<keyof Design>() };
  bgTouched = explicit.has("bg");

  batch(() => {
    track.value = next;
    design.value = fromUrl;
    palette.value = next.accent ? [next.accent as Hex] : [];
    selection.value = [];
    anchor.value = null;
    edits.value = null;
    homeError.value = null;
    lyrics.value = opts.manualLines
      ? { status: "ready", lines: opts.manualLines, origin: { kind: "manual" }, instrumental: false, candidates: [] }
      : { status: "loading" };
    view.value = { name: "song" };
  });
  if (next.ref) rememberTrack(next);
  syncUrl(opts.history ?? "push");
  scrollTo({ top: 0 });

  if (next.cover) {
    paletteFromImage(next.cover)
      .then((colours) => {
        if (id !== session) return;
        const merged = [...new Set([...(next.accent ? [next.accent as Hex] : []), ...colours])].slice(0, 6);
        palette.value = merged;
        if (!bgTouched && !next.accent && merged[0]) design.value = { ...design.value, bg: merged[0] };
      })
      .catch(() => {});
  }
  if (!opts.manualLines) void loadLyrics(next, id, opts.lyricsId, opts.ranges);
}

async function loadLyrics(tr: Track, id: number, lyricsId?: number, ranges?: string): Promise<void> {
  const seq = ++lyricsSeq;
  try {
    let res = lyricsId ? await fetchLyricsById(lyricsId) : await fetchLyrics(tr);
    // A permalink names one version; fetch the search too so the other versions stay listed.
    if (lyricsId && res.lyrics) {
      const search = await fetchLyrics(tr).catch(() => null);
      if (search) {
        const others = [search.lyrics, ...search.candidates]
          .filter((c) => c !== null && c.id !== lyricsId)
          .map((c) => toCandidate(c!));
        res = { lyrics: res.lyrics, candidates: dedupe(others).slice(0, 8) };
      }
    }
    if (id !== session || seq !== lyricsSeq) return;
    applyLyrics(res);
    const st = lyrics.value;
    if (ranges && st.status === "ready") selection.value = decodeRanges(ranges, st.lines.length);
  } catch {
    if (id === session && seq === lyricsSeq) lyrics.value = { status: "error" };
  }
}

function toCandidate(c: Lyrics | LyricsCandidate): LyricsCandidate {
  return {
    id: c.id,
    title: c.title,
    artist: c.artist,
    album: c.album,
    durationSec: c.durationSec,
    synced: c.synced,
  };
}

function dedupe(list: LyricsCandidate[]): LyricsCandidate[] {
  const seen = new Set<number>();
  return list.filter((c) => !seen.has(c.id) && seen.add(c.id));
}

function applyLyrics(res: LyricsResponse, keepCandidates?: LyricsCandidate[]): void {
  const l = res.lyrics;
  batch(() => {
    lyrics.value = {
      status: "ready",
      lines: l?.lines ?? [],
      origin: l ? { kind: "lrclib", entry: toCandidate(l) } : { kind: "none" },
      instrumental: l?.instrumental ?? false,
      candidates: keepCandidates ?? res.candidates,
    };
    selection.value = [];
    anchor.value = null;
    if (edits.value) edits.value = { ...edits.value, lines: null };
  });
  syncUrl("replace");
}

export function retryLyrics(): void {
  const tr = track.value;
  if (!tr) return;
  lyrics.value = { status: "loading" };
  void loadLyrics(tr, session);
}

/** Switches to another lrclib entry; the version being left stays in the list. */
export async function switchLyrics(candidateId: number): Promise<void> {
  const st = lyrics.value;
  if (st.status !== "ready") return;
  const id = session;
  const seq = ++lyricsSeq;
  const remaining = dedupe([
    ...(st.origin.kind === "lrclib" ? [st.origin.entry] : []),
    ...st.candidates.filter((c) => c.id !== candidateId),
  ]);
  try {
    const res = await fetchLyricsById(candidateId);
    if (id === session && seq === lyricsSeq) applyLyrics(res, remaining);
  } catch {
    if (id === session && seq === lyricsSeq) notify(t.lyricsFailed);
  }
}

export function setManualLyrics(text: string): void {
  lyricsSeq++;
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ timeMs: null, text: s }));
  const st = lyrics.value;
  batch(() => {
    lyrics.value = {
      status: "ready",
      lines,
      origin: { kind: "manual" },
      instrumental: false,
      candidates: st.status === "ready" ? st.candidates : [],
    };
    selection.value = [];
    anchor.value = null;
  });
  syncUrl("replace");
}

export function pickLine(index: number, extend: boolean): void {
  batch(() => {
    selection.value = toggleLine(selection.value, index, anchor.value, extend);
    anchor.value = index;
  });
}

export function clearSelection(): void {
  batch(() => {
    selection.value = [];
    anchor.value = null;
  });
}

export function goHome(): void {
  session++;
  batch(() => {
    view.value = { name: "home" };
    track.value = null;
  });
  syncUrl("push");
}

export function goCustom(): void {
  view.value = { name: "custom" };
  syncUrl("push");
}

/** Opens whatever a pasted link points to. */
export async function openLink(url: string, history: "push" | "replace" = "push"): Promise<void> {
  const id = ++session;
  view.value = { name: "opening" };
  homeError.value = null;
  try {
    const tr = await resolveTrack({ url });
    if (id === session) openTrack(tr, { history });
  } catch (err) {
    if (id !== session) return;
    view.value = { name: "home" };
    homeError.value = err instanceof ApiError && err.status === 400 ? linkMessage(err.message) : t.linkFailed;
  }
}

function linkMessage(serverMessage: string): string {
  if (/single track/i.test(serverMessage)) return t.linkNotTrack;
  if (/paste a/i.test(serverMessage)) return t.linkUnknown;
  return t.linkFailed;
}

// ---------------------------------------------------------------- recents

const RECENTS_KEY = "lyricpost:recents";

function loadRecents(): Track[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]") as Track[];
    return Array.isArray(list) ? list.filter((tr) => tr && typeof tr.ref === "string" && isTrackRef(tr.ref)) : [];
  } catch {
    return [];
  }
}

function rememberTrack(tr: Track): void {
  const next = [tr, ...recents.value.filter((r) => r.ref !== tr.ref)].slice(0, 8);
  recents.value = next;
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled: recents just won't persist.
  }
}

export function clearRecents(): void {
  recents.value = [];
  try {
    localStorage.removeItem(RECENTS_KEY);
  } catch {
    // Nothing to clear.
  }
}

// ---------------------------------------------------------------- permalink

/** The shareable URL for the current card, or null when it can't be rebuilt from a URL. */
export const permalink = computed(() => {
  const tr = track.value;
  if (view.value.name !== "song" || !tr?.ref) return null;
  const params = new URLSearchParams({ t: tr.ref });
  const st = lyrics.value;
  if (st.status === "ready" && st.origin.kind === "lrclib") {
    params.set("v", String(st.origin.entry.id));
    if (selection.value.length) params.set("l", encodeRanges(selection.value));
  }
  writeDesign(params, design.value, defaultDesign(tr.platform, tr.accent ?? undefined));
  return `/?${params}`;
});

function currentPath(): string | null {
  // While a link resolves, the address bar still describes what is being opened.
  if (view.value.name === "opening") return null;
  if (view.value.name === "custom") return "/?custom";
  return permalink.value ?? "/";
}

function syncUrl(mode: "push" | "replace" | "none"): void {
  if (mode === "none") return;
  const path = currentPath();
  if (path === null || path === location.pathname + location.search) return;
  if (mode === "push") history.pushState(null, "", path);
  else history.replaceState(null, "", path);
}

// Design and selection tweaks update the URL in place: the first change is written at once
// (so Back never lands on a stale entry), bursts like colour dragging are coalesced.
let urlTimer: ReturnType<typeof setTimeout> | undefined;
let lastUrlWrite = 0;
let urlEffectArmed = false;
effect(() => {
  void permalink.value;
  // The first run happens at import, before restoreFromUrl has read the address bar.
  if (!urlEffectArmed) return void (urlEffectArmed = true);
  // Only tweaks of the song already in the address bar; navigation pushes its own entry.
  const ref = track.peek()?.ref;
  if (!ref || new URLSearchParams(location.search).get("t") !== ref) return;
  clearTimeout(urlTimer);
  const wait = 150 - (Date.now() - lastUrlWrite);
  const write = () => {
    lastUrlWrite = Date.now();
    syncUrl("replace");
  };
  if (wait <= 0) write();
  else urlTimer = setTimeout(write, wait);
});

/** Restores state from the address bar (first load and back/forward). */
export async function restoreFromUrl(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.has("custom")) {
    session++;
    view.value = { name: "custom" };
    return;
  }
  const shared = params.get("url") ?? params.get("text");
  if (shared) {
    const match = shared.match(/https?:\/\/\S+/);
    // Share-target entries are replaced so Back doesn't reopen the song forever.
    if (match) return openLink(match[0], "replace");
  }
  const ref = params.get("t");
  if (!ref || !isTrackRef(ref)) {
    session++;
    view.value = { name: "home" };
    return;
  }
  if (track.value?.ref === ref && view.value.name === "song") return;
  const id = ++session;
  view.value = { name: "opening" };
  try {
    const tr = await resolveTrack({ ref });
    if (id !== session) return;
    const v = Number(params.get("v"));
    openTrack(tr, {
      params,
      ranges: params.get("l") ?? undefined,
      lyricsId: Number.isInteger(v) && v > 0 ? v : undefined,
      history: "none",
    });
  } catch {
    if (id !== session) return;
    view.value = { name: "home" };
    homeError.value = t.linkFailed;
  }
}

addEventListener("popstate", () => {
  // A pending write belongs to the entry we just left.
  clearTimeout(urlTimer);
  void restoreFromUrl();
});
