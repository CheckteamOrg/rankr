"use client";

import React, { useEffect, useState } from "react";
import { normalizeHex, sanitizeHex } from "@/utils/colorUtils";

interface ThemeColorControlProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (nextHex: string) => void;
  isLogoSamplerTarget?: boolean;
  onSelectLogoSamplerTarget?: () => void;
  disabled?: boolean;
}

export function ThemeColorControl({
  label,
  hint,
  value,
  onChange,
  isLogoSamplerTarget = false,
  onSelectLogoSamplerTarget,
  disabled = false,
}: ThemeColorControlProps) {
  const safeHex = sanitizeHex(value);
  const [hexDraft, setHexDraft] = useState(safeHex);

  useEffect(() => {
    setHexDraft(safeHex);
  }, [safeHex]);

  return (
    <div
      className={`xp-inset p-2.5 flex flex-col justify-between gap-2 border transition-colors ${
        isLogoSamplerTarget
          ? "border-[#f0c020]/70 bg-[#2a2210]/30"
          : "border-white/10"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#f0ede0]">
            {label}
          </div>
          {hint && (
            <div className="text-[10px] text-[#8f948b] truncate">{hint}</div>
          )}
        </div>

        {onSelectLogoSamplerTarget && (
          <button
            type="button"
            disabled={disabled}
            onClick={onSelectLogoSamplerTarget}
            className={`xp-btn !px-1.5 !py-0.5 text-[10px] whitespace-nowrap shrink-0 ${
              isLogoSamplerTarget ? "xp-btn-gold" : ""
            }`}
            title="Target this slot when clicking colors in the Logo Sampler"
          >
            <span>{isLogoSamplerTarget ? "Sampling" : "From Logo"}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 mt-auto">
        <label
          className="relative w-9 h-8 rounded border border-white/25 shrink-0 cursor-pointer overflow-hidden shadow-inner"
          style={{ backgroundColor: safeHex }}
          title="Open color picker (spectrum, RGB/HSL/HEX, eyedropper)"
        >
          <input
            type="color"
            disabled={disabled}
            value={safeHex}
            onChange={(e) => {
              const normalized = normalizeHex(e.target.value);
              if (normalized) onChange(normalized);
            }}
            aria-label={`${label} color picker`}
            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
          />
        </label>

        <input
          type="text"
          disabled={disabled}
          value={hexDraft}
          onChange={(e) => {
            const next = e.target.value;
            setHexDraft(next);
            const normalized = normalizeHex(next);
            if (normalized) onChange(normalized);
          }}
          onBlur={() => setHexDraft(safeHex)}
          placeholder="#1b4332"
          aria-label={`${label} hex color`}
          className="flex-1 min-w-0 bg-black/40 border border-white/15 px-2 py-1 text-xs font-mono uppercase text-[#f0ede0] focus:outline-none focus:border-[#c89b3c]"
        />
      </div>
    </div>
  );
}
