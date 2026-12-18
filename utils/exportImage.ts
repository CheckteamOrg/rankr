import type { Options } from "html-to-image/lib/types";

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/**
 * Lazily imports `html-to-image` only when the user exports a PNG,
 * keeping initial page JS bundles small.
 */
export async function exportElementToPng(
  node: HTMLElement,
  options?: Options
): Promise<string> {
  const { toPng } = await import("html-to-image");
  return toPng(node, options);
}

function isWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const ios =
    /iP(hone|ad|od)/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios || (/Safari/.test(ua) && !/Chrome|Chromium|Android/.test(ua));
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export async function exportElementToPngSafe(
  node: HTMLElement,
  options?: Options
): Promise<string> {
  const userFilter = options?.filter;
  const safeFilter = (el: HTMLElement): boolean => {
    if (el instanceof HTMLImageElement) {
      const src = el.getAttribute("src");
      if (!src || src.trim() === "") return false;
      if (!el.complete || el.naturalWidth === 0) return false;
    }
    return userFilter ? userFilter(el) : true;
  };

  try {
    if (isWebKit()) {
      // WebKit often renders the first pass with missing images/fonts; warm caches first.
      try {
        await exportElementToPng(node, {
          ...options,
          filter: safeFilter,
          pixelRatio: 1,
          imagePlaceholder: options?.imagePlaceholder ?? TRANSPARENT_PIXEL,
        });
      } catch {}
    }
    return await exportElementToPng(node, {
      ...options,
      filter: safeFilter,
      cacheBust: true,
      imagePlaceholder: options?.imagePlaceholder ?? TRANSPARENT_PIXEL,
    });
  } catch {
    return await exportElementToPng(node, {
      ...options,
      filter: safeFilter,
      cacheBust: false,
      skipFonts: true,
      imagePlaceholder: options?.imagePlaceholder ?? TRANSPARENT_PIXEL,
    });
  }
}

export async function triggerPngDownload(
  dataUrl: string,
  filename: string
): Promise<void> {
  if (isIOS()) {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    const win = window.open();
    if (win) {
      win.document.title = filename;
      win.document.body.style.cssText = "margin:0;background:#0c1b12";
      const img = win.document.createElement("img");
      img.src = dataUrl;
      img.style.cssText = "width:100%;height:auto;display:block";
      win.document.body.appendChild(img);
      return;
    }
  }
  const link = document.createElement("a");
  link.download = filename;
  let objectUrl: string | null = null;
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
  } catch {
    link.href = dataUrl;
  }
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (objectUrl) {
    setTimeout(() => URL.revokeObjectURL(objectUrl!), 1000);
  }
}
