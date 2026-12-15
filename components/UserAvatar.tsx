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
  const imgRef = useRef<HTMLImageElement | null>(null);
  const activeSrc = candidates[idx] ?? null;

  useEffect(() => {
    setIdx(0);
  }, [src, backupSrc]);

  useEffect(() => {
    const img = imgRef.current;
    // Catch 404s that completed before React hydrated and attached onError
    if (img && img.complete && img.naturalWidth === 0) {
      setIdx((cur) => cur + 1);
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
    <img
      ref={imgRef}
      src={activeSrc}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
      crossOrigin={crossOrigin}
      onError={() => setIdx((cur) => cur + 1)}
      className={`${sizeClass} ${roundedClass} object-cover ${borderClass} shrink-0`}
    />
  );
}
