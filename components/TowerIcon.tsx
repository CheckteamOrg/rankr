import React from "react";

export function TowerIcon({
  className = "w-4 h-4",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 3v4h12V3" />
      <path d="M6 3h2.5v2h2V3h3v2h2V3H18" />
      <path d="M8 7l-1.5 11h11L16 7" />
      <path d="M10.5 18v-3a1.5 1.5 0 0 1 3 0v3" />
      <path d="M4.5 21h15" />
      <path d="M6 18h12v3H6z" />
    </svg>
  );
}
