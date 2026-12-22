"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface HorizontalScrollContainerProps {
  children: React.ReactNode;
  className?: string;
  scrollStep?: number;
  hintLabel?: string;
}

export function HorizontalScrollContainer({
  children,
  className = "overflow-x-auto pb-2",
  scrollStep = 340,
  hintLabel = "Scroll right",
}: HorizontalScrollContainerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 10);
    setCanScrollRight(maxScroll > 10 && el.scrollLeft < maxScroll - 10);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollState();

    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => updateScrollState());
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
    }
    window.addEventListener("resize", updateScrollState);

    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState]);

  const scrollByDelta = (delta: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className="space-y-1.5">
      {hasOverflow && (
        <div
          data-testid="horizontal-scroll-cue"
          className="flex items-center justify-end gap-1.5"
        >
          <button
            type="button"
            onClick={() => scrollByDelta(-scrollStep)}
            disabled={!canScrollLeft}
            aria-label="Scroll left"
            className="xp-btn !px-1.5 !py-0.5 !text-[10px] disabled:opacity-35 disabled:cursor-default"
          >
            <ChevronLeft className="w-3 h-3 text-[#c89b3c] shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => scrollByDelta(scrollStep)}
            disabled={!canScrollRight}
            aria-label="Scroll right for more"
            className="xp-btn !px-2 !py-0.5 !text-[10px] text-[#c7c5b8] disabled:opacity-35 disabled:cursor-default"
          >
            <span>{hintLabel}</span>
            <ChevronRight className="w-3 h-3 text-[#f0c020] shrink-0" />
          </button>
        </div>
      )}

      <div className="relative">
        <div ref={scrollerRef} className={className}>
          {children}
        </div>

        {canScrollLeft && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-[#121615]/75 to-transparent"
          />
        )}
        {canScrollRight && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-[#121615]/75 to-transparent"
          />
        )}
      </div>
    </div>
  );
}
