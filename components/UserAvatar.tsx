"use client";

import { useEffect, useState } from "react";
import { User } from "lucide-react";

export function UserAvatar({
  src,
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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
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
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
      crossOrigin={crossOrigin}
      onError={() => setFailed(true)}
      className={`${sizeClass} ${roundedClass} object-cover ${borderClass} shrink-0`}
    />
  );
}
