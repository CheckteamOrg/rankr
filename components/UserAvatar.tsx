"use client";

import { useEffect, useRef, useState } from "react";
import { User } from "lucide-react";

export function UserAvatar({
  src,
  backupSrc,
  alt,
  sizeClass = "w-8 h-8",
  roundedClass = "rounded-md",
  borderClass = "border border-white/30",
  iconClass = "w-4 h-4",
  width,
  height,
  loading,
  crossOrigin,
}: {
  src?: string | null;
  backupSrc?: string | null;
  alt: string;
  sizeClass?: string;
  roundedClass?: string;
  borderClass?: string;
  iconClass?: string;
  width?: number;
  height?: number;
  loading?: "lazy" | "eager";
  crossOrigin?: "anonymous" | "use-credentials";
}) {
  const candidates = [src, backupSrc].filter(
    (u, idx, arr): u is string => Boolean(u && arr.indexOf(u) === idx)
  );
  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const activeSrc = candidates[idx] ?? null;

  useEffect(() => {
    setIdx(0);
    setLoaded(false);
  }, [src, backupSrc]);

  useEffect(() => {
    setLoaded(false);
    const img = imgRef.current;
    // Catch 404s or cached loads that completed before React hydrated
    if (img && img.complete) {
      if (img.naturalWidth === 0) {
        setIdx((cur) => cur + 1);
      } else {
        setLoaded(true);
      }
    }
  }, [activeSrc]);

  if (!activeSrc) {
    return (
      <span
        aria-label={alt}
        className={`${sizeClass} ${roundedClass} bg-[#5865f2]/25 border border-[#5865f2]/45 text-[#b5bfff] inline-flex items-center justify-center shrink-0`}
      >
        <User className={iconClass} />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass} ${roundedClass} overflow-hidden`}
    >
      {!loaded && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 bg-[#5865f2]/25 border border-[#5865f2]/45 text-[#b5bfff] inline-flex items-center justify-center ${roundedClass}`}
        >
          <User className={iconClass} />
        </span>
      )}
      <img
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        width={width}
        height={height}
        loading={loading}
        decoding="async"
        crossOrigin={crossOrigin}
        onLoad={() => setLoaded(true)}
        onError={() => setIdx((cur) => cur + 1)}
        className={`w-full h-full object-cover ${borderClass} ${roundedClass} ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
  );
}
