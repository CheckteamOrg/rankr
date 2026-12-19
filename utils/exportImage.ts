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

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(",");
  const mime = header.match(/data:([^;]+)/)?.[1] ?? "image/png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function showIosSaveOverlay(
  dataUrl: string,
  file: File | null,
  filename: string
): void {
  const existing = document.getElementById("rankr-ios-export-overlay");
  if (existing) existing.remove();

  const canShareFile = Boolean(file && navigator.canShare?.({ files: [file] }));
  const overlay = document.createElement("div");
  overlay.id = "rankr-ios-export-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:rgba(4,10,7,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px 16px;gap:14px;overflow-y:auto;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);";

  const close = () => overlay.remove();
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });

  const hint = document.createElement("div");
  hint.textContent = canShareFile
    ? "Tap Save / Share below, or press & hold the image to Save to Photos"
    : "Press & hold the image below to Save to Photos";
  hint.style.cssText =
    "color:#f0ede0;font:700 13px/1.4 system-ui,-apple-system,sans-serif;text-align:center;max-width:340px;";

  const img = document.createElement("img");
  img.src = dataUrl;
  img.alt = filename;
  img.style.cssText =
    "max-width:min(92vw,380px);max-height:70vh;width:auto;height:auto;border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,0.85);-webkit-touch-callout:default;user-select:auto;";

  const actions = document.createElement("div");
  actions.style.cssText =
    "display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;";

  if (canShareFile && file) {
    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.textContent = "Save / Share Image";
    shareBtn.style.cssText =
      "padding:10px 18px;border-radius:999px;border:1px solid #f0c020;background:#c89b3c;color:#0b140f;font:800 13px/1 system-ui,-apple-system,sans-serif;cursor:pointer;";
    shareBtn.addEventListener("click", () => {
      navigator.share({ files: [file] }).catch(() => {});
    });
    actions.appendChild(shareBtn);
  }

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "Done";
  closeBtn.style.cssText =
    "padding:10px 18px;border-radius:999px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.1);color:#f0ede0;font:700 13px/1 system-ui,-apple-system,sans-serif;cursor:pointer;";
  closeBtn.addEventListener("click", close);
  actions.appendChild(closeBtn);

  overlay.append(hint, img, actions);
  document.body.appendChild(overlay);
}

export async function triggerPngDownload(
  dataUrl: string,
  filename: string
): Promise<void> {
  if (isIOS()) {
    let file: File | null = null;
    try {
      const blob = dataUrlToBlob(dataUrl);
      file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    showIosSaveOverlay(dataUrl, file, filename);
    return;
  }
  const link = document.createElement("a");
  link.download = filename;
  let objectUrl: string | null = null;
  try {
    const blob = dataUrlToBlob(dataUrl);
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
