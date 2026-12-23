"use client";

import React, { useEffect, useState } from "react";
import { Pipette } from "lucide-react";
import {
  hexToHsl,
  hexToRgb,
  hslToHex,
  normalizeHex,
  rgbToHex,
  sanitizeHex,
} from "@/utils/colorUtils";

type ColorInputMode = "hex" | "rgb" | "hsl";

interface EyeDropperInstance {
  open: () => Promise<{ sRGBHex: string }>;
}

interface WindowWithEyeDropper extends Window {
  EyeDropper?: new () => EyeDropperInstance;
}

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
  const [mode, setMode] = useState<ColorInputMode>("hex");
  const [hexDraft, setHexDraft] = useState(safeHex);
  const [hasNativeEyeDropper, setHasNativeEyeDropper] = useState(false);

  useEffect(() => {
    setHexDraft(safeHex);
  }, [safeHex]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof (window as WindowWithEyeDropper).EyeDropper === "function"
    ) {
      setHasNativeEyeDropper(true);
    }
  }, []);

  const rgb = hexToRgb(safeHex);
  const hsl = hexToHsl(safeHex);

  async function handleNativeEyeDropper() {
    if (disabled || typeof window === "undefined") return;
    const Ctor = (window as WindowWithEyeDropper).EyeDropper;
    if (!Ctor) return;
    try {
      const dropper = new Ctor();
      const result = await dropper.open();
      const normalized = normalizeHex(result?.sRGBHex);
      if (normalized) onChange(normalized);
    } catch {
      // User cancelled eyedropper
    }
  }

  return (
    <div
      className={`xp-inset p-2.5 space-y-2 border transition-colors ${
        isLogoSamplerTarget
          ? "border-[#f0c020]/70 bg-[#2a2210]/30"
          : "border-white/10"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#f0ede0]">
            {label}
          </div>
          {hint && (
            <div className="text-[10px] text-[#8f948b] truncate">{hint}</div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <div className="inline-flex rounded border border-white/15 bg-black/40 overflow-hidden text-[10px] font-bold shrink-0">
            {(["hex", "rgb", "hsl"] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={disabled}
                onClick={() => setMode(m)}
                className={`px-1.5 py-0.5 uppercase cursor-pointer transition ${
                  mode === m
                    ? "bg-[#c89b3c] text-[#0d140e]"
                    : "text-[#a6a89e] hover:text-white"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {hasNativeEyeDropper && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleNativeEyeDropper()}
              className="xp-btn !px-1.5 !py-1 text-[10px] shrink-0"
              title="Pick any color on screen with browser Eyedropper"
            >
              <Pipette className="w-3 h-3 text-[#f0c020]" />
            </button>
          )}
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
      </div>

      <div className="flex items-center gap-2">
        <label
          className="relative w-9 h-8 rounded border border-white/25 shrink-0 cursor-pointer overflow-hidden shadow-inner"
          style={{ backgroundColor: safeHex }}
          title="Open color spectrum picker"
        >
          <input
            type="color"
            disabled={disabled}
            value={safeHex}
            onChange={(e) => {
              const normalized = normalizeHex(e.target.value);
              if (normalized) onChange(normalized);
            }}
            aria-label={`${label} color spectrum picker`}
            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
          />
        </label>

        {mode === "hex" && (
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
        )}

        {mode === "rgb" && (
          <div className="flex-1 grid grid-cols-3 gap-1.5">
            {(
              [
                ["R", rgb.r, (v: number) => rgbToHex(v, rgb.g, rgb.b)],
                ["G", rgb.g, (v: number) => rgbToHex(rgb.r, v, rgb.b)],
                ["B", rgb.b, (v: number) => rgbToHex(rgb.r, rgb.g, v)],
              ] as const
            ).map(([ch, chVal, updater]) => (
              <label key={ch} className="flex items-center gap-1 text-[10px] text-[#a6a89e]">
                <span className="font-bold w-2.5">{ch}</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  disabled={disabled}
                  value={chVal}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (Number.isFinite(num)) onChange(updater(num));
                  }}
                  className="w-full bg-black/40 border border-white/15 px-1.5 py-0.5 text-[11px] font-mono text-[#f0ede0] focus:outline-none focus:border-[#c89b3c]"
                />
              </label>
            ))}
          </div>
        )}

        {mode === "hsl" && (
          <div className="flex-1 grid grid-cols-3 gap-1.5">
            {(
              [
                ["H", hsl.h, 360, (v: number) => hslToHex(v, hsl.s, hsl.l)],
                ["S", hsl.s, 100, (v: number) => hslToHex(hsl.h, v, hsl.l)],
                ["L", hsl.l, 100, (v: number) => hslToHex(hsl.h, hsl.s, v)],
              ] as const
            ).map(([ch, chVal, maxVal, updater]) => (
              <label key={ch} className="flex items-center gap-1 text-[10px] text-[#a6a89e]">
                <span className="font-bold w-2.5">{ch}</span>
                <input
                  type="number"
                  min={0}
                  max={maxVal}
                  disabled={disabled}
                  value={chVal}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (Number.isFinite(num)) onChange(updater(num));
                  }}
                  className="w-full bg-black/40 border border-white/15 px-1.5 py-0.5 text-[11px] font-mono text-[#f0ede0] focus:outline-none focus:border-[#c89b3c]"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
