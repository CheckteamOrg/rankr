"use client";

import React, { useState } from "react";
import { Check, Copy, HelpCircle, Keyboard, Layers, MonitorPlay } from "lucide-react";

interface CasterSetupGuideProps {
  channelUrl?: string | null;
}

export function CasterSetupGuide({ channelUrl }: CasterSetupGuideProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!channelUrl) return;
    await navigator.clipboard.writeText(channelUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      {/* Step 1: OBS Browser Source Settings */}
      <div className="xp-panel p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
          <MonitorPlay className="w-4 h-4" />
          <span>1. Add One Browser Source in OBS</span>
        </div>
        <p className="text-xs text-[#c7c5b8]">
          In OBS Studio, click <strong>+</strong> under <strong>Sources</strong> → choose{" "}
          <strong>Browser</strong>, place it at the <strong>top</strong> of your scene, and use these exact settings:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="xp-inset px-3 py-2 flex items-center justify-between gap-2 sm:col-span-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase text-[#a6a89e] font-bold">URL</div>
              <div className="font-mono text-[11px] text-[#f0c020] truncate">
                {channelUrl || "https://leaguerankr.com/overlay/live?channel=your-channel-slug"}
              </div>
            </div>
            {channelUrl && (
              <button
                type="button"
                onClick={handleCopy}
                className="xp-btn text-[11px] px-2.5 py-1 shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#7cd438]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            )}
          </div>
          <div className="xp-inset px-3 py-2 flex items-center justify-between">
            <span className="text-[#a6a89e]">Width × Height</span>
            <strong className="text-[#f0ede0] font-mono">1920 × 1080</strong>
          </div>
          <div className="xp-inset px-3 py-2 flex items-center justify-between">
            <span className="text-[#a6a89e]">Custom CSS</span>
            <strong className="text-[#f0ede0]">Leave empty</strong>
          </div>
          <div className="xp-inset px-3 py-2 flex items-center justify-between">
            <span className="text-[#a6a89e]">Shutdown source when not visible</span>
            <strong className="text-[#ff857a]">Unchecked (OFF)</strong>
          </div>
          <div className="xp-inset px-3 py-2 flex items-center justify-between">
            <span className="text-[#a6a89e]">Refresh browser when active</span>
            <strong className="text-[#ff857a]">Unchecked (OFF)</strong>
          </div>
        </div>

        <p className="text-[11px] text-[#c7c5b8]">
          <strong>Tip:</strong> After adding the Browser Source, select it in OBS and press{" "}
          <kbd className="px-1.5 py-0.5 rounded bg-black/60 border border-[#c89b3c]/60 font-mono text-[10px] font-bold text-[#f0c020]">
            Ctrl+F
          </kbd>{" "}
          (Fit to Screen) to snap the overlay cleanly to your canvas.
        </p>

        {/* Ultrawide / Non-16:9 Canvas Note */}
        <div className="xp-inset border border-white/10 px-3 py-2.5 space-y-1 text-[11px]">
          <div className="font-extrabold uppercase tracking-wider text-[10px] text-[#93c5fd]">
            Ultrawide &amp; Non-16:9 Canvases
          </div>
          <p className="text-[#c7c5b8] leading-relaxed">
            For standard 16:9 streams (1080p, 1440p, or 4K), keep Width × Height at{" "}
            <strong className="text-[#f0ede0] font-mono">1920 × 1080</strong> and press{" "}
            <strong className="text-[#f0ede0]">Ctrl+F</strong> in OBS. If your OBS Base Canvas is
            ultrawide or non-16:9 (e.g.{" "}
            <span className="font-mono text-[#f0ede0]">3440 × 1440</span>), set the Browser Source
            Width × Height to match your OBS Canvas dimensions instead — the overlay stays centered
            at full height while the <strong>Rankr Background</strong> extends seamlessly edge-to-edge
            across your entire screen.
          </p>
        </div>
      </div>

      {/* Step 2: How Control Deck + ON AIR + HIDE Work */}
      <div className="xp-panel p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
          <Layers className="w-4 h-4" />
          <span>2. How Live Control Works (No Touching OBS)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          <div className="xp-inset p-3 space-y-1">
            <div className="font-extrabold text-[#f0c020]">Your Own Channel</div>
            <p className="text-[#c7c5b8] leading-snug">
              Every channel gets a unique URL. Multiple casters can stream different matches at the exact same time without interfering.
            </p>
          </div>
          <div className="xp-inset p-3 space-y-1">
            <div className="font-extrabold text-[#7cd438]">ON AIR vs. HIDE (0)</div>
            <p className="text-[#c7c5b8] leading-snug">
              Leave the OBS Browser Source enabled on top of your scene. Click a scene in the Control Deck to animate it on screen, or click{" "}
              <strong>HIDE (0)</strong> to fade it to 100% transparent.
            </p>
          </div>
          <div className="xp-inset p-3 space-y-1">
            <div className="font-extrabold text-[#93c5fd]">Second-Monitor Preview</div>
            <p className="text-[#c7c5b8] leading-snug">
              Keep <strong>/broadcast</strong> open on a second monitor. The checkerboard preview shows pixel-for-pixel what viewers see on Twitch.
            </p>
          </div>
        </div>
      </div>

      {/* Step 3: Hotkeys + Troubleshooting */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="xp-panel p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
            <Keyboard className="w-4 h-4" />
            <span>3. Control Deck Hotkeys</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {[
              ["0", "Hide Overlay (Transparent)"],
              ["1", "Overview (Tale of the Tape)"],
              ["2", "All 5 Positional Matchups"],
              ["3", "Draft Intel (Bans & Contested)"],
              ["4", "Division Standings"],
              ["5", "Playoff Bracket"],
              ["Q / W / E / R / T", "Positional Spotlights (Top–Sup)"],
            ].map(([key, desc]) => (
              <div
                key={key}
                className="xp-inset px-2.5 py-1.5 flex items-center justify-between gap-2"
              >
                <kbd className="px-1.5 py-0.5 rounded bg-black/60 border border-[#c89b3c]/60 font-mono text-[11px] font-bold text-[#f0c020]">
                  {key}
                </kbd>
                <span className="text-[11px] text-[#c7c5b8] text-right">{desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="xp-panel p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
            <HelpCircle className="w-4 h-4" />
            <span>4. Quick Troubleshooting</span>
          </div>
          <ul className="space-y-1.5 text-xs text-[#c7c5b8] list-disc pl-4">
            <li>
              <strong>Overlay looks blank?</strong> Check that the Control Deck is not on{" "}
              <strong>HIDE (0)</strong> and both Team A &amp; Team B are selected.
            </li>
            <li>
              <strong>Stale graphics after a deploy?</strong> Right-click the Browser Source in OBS →{" "}
              <strong>Properties</strong> → <strong>Refresh cache of current page</strong>.
            </li>
            <li>
              <strong>Choppy transitions?</strong> In OBS Settings → Advanced, ensure{" "}
              <strong>Enable Browser Source Hardware Acceleration</strong> is checked.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
