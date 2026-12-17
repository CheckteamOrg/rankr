"use client";

import { useEffect, useState } from "react";

const downscaledCache = new Map<string, string>();
const inflightDownscale = new Map<string, Promise<string | null>>();

function downscaleImageToBlobUrl(
  src: string,
  targetSize: number
): Promise<string | null> {
  const key = `${src}::${targetSize}`;
  const cached = downscaledCache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = inflightDownscale.get(key);
  if (existing) return existing;

  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h || Math.max(w, h) <= targetSize * 1.2) {
          resolve(null);
          return;
        }
        const scale = targetSize / Math.max(w, h);
        const outW = Math.max(1, Math.round(w * scale));
        const outH = Math.max(1, Math.round(h * scale));

        let curCanvas = document.createElement("canvas");
        let curW = w;
        let curH = h;
        curCanvas.width = curW;
        curCanvas.height = curH;
        const initCtx = curCanvas.getContext("2d");
        if (!initCtx) {
          resolve(null);
          return;
        }
        initCtx.imageSmoothingEnabled = true;
        initCtx.imageSmoothingQuality = "high";
        initCtx.drawImage(img, 0, 0, curW, curH);

        while (curW * 0.5 > outW && curH * 0.5 > outH) {
          const nextW = Math.max(outW, Math.round(curW * 0.5));
          const nextH = Math.max(outH, Math.round(curH * 0.5));
          const nextCanvas = document.createElement("canvas");
          nextCanvas.width = nextW;
          nextCanvas.height = nextH;
          const nextCtx = nextCanvas.getContext("2d");
          if (!nextCtx) break;
          nextCtx.imageSmoothingEnabled = true;
          nextCtx.imageSmoothingQuality = "high";
          nextCtx.drawImage(curCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
          curCanvas = nextCanvas;
          curW = nextW;
          curH = nextH;
        }

        const finalCanvas = document.createElement("canvas");
        finalCanvas.width = outW;
        finalCanvas.height = outH;
        const finalCtx = finalCanvas.getContext("2d");
        if (!finalCtx) {
          resolve(null);
          return;
        }
        finalCtx.imageSmoothingEnabled = true;
        finalCtx.imageSmoothingQuality = "high";
        finalCtx.drawImage(curCanvas, 0, 0, curW, curH, 0, 0, outW, outH);

        finalCanvas.toBlob((blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          const url = URL.createObjectURL(blob);
          downscaledCache.set(key, url);
          resolve(url);
        }, "image/png");
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => {
    inflightDownscale.delete(key);
  });

  inflightDownscale.set(key, promise);
  return promise;
}

export function useDownscaledImage(
  src: string | null | undefined,
  targetSize = 84
): string | null {
  const [resolved, setResolved] = useState<string | null>(() => {
    if (!src) return null;
    return downscaledCache.get(`${src}::${targetSize}`) ?? src;
  });

  useEffect(() => {
    if (!src) {
      setResolved(null);
      return;
    }
    const cached = downscaledCache.get(`${src}::${targetSize}`);
    if (cached) {
      setResolved(cached);
      return;
    }
    setResolved(src);
    let cancelled = false;
    void downscaleImageToBlobUrl(src, targetSize).then((blobUrl) => {
      if (!cancelled && blobUrl) {
        setResolved(blobUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src, targetSize]);

  return resolved;
}
