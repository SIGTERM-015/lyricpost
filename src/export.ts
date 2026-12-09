import { domToBlob } from "modern-screenshot";

/** Every export is 1080 px wide, whatever the on-screen size of the frame. */
const TARGET_WIDTH = 1080;

export async function renderPng(frame: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  // offsetWidth/Height ignore the preview's scale transform; the library would otherwise
  // size the canvas from the transformed (smaller) box and crop the render.
  const width = frame.offsetWidth;
  const height = frame.offsetHeight;
  const blob = await domToBlob(frame, {
    width,
    height,
    scale: TARGET_WIDTH / width,
    type: "image/png",
    // The on-screen preview is scaled with a transform on the parent; the frame itself is not.
    style: { transform: "none", margin: "0" },
    fetch: { requestInit: { mode: "cors", cache: "force-cache" } },
  });
  if (!blob) throw new Error("empty render");
  return blob;
}

export function fileName(artist: string, title: string): string {
  const base = [artist, title].filter(Boolean).join(" - ") || "lyricpost";
  return `${base.replace(/[\\/:*?"<>|]+/g, "").slice(0, 80)}.png`;
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const canCopyImage = typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

/** Passes the pending blob straight to ClipboardItem so Safari keeps the user gesture. */
export function copyPng(pending: Promise<Blob>): Promise<void> {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": pending })]);
}

export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}
