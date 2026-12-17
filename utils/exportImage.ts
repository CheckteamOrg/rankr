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
