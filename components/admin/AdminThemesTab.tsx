"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Image as ImageIcon,
  Palette,
  Pipette,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  Division,
  DivisionTheme,
  League,
  Season,
  ThemeScope,
} from "@/types/database";
import { ThemeColorControl } from "@/components/admin/ThemeColorControl";
import { DEFAULT_RANKR_THEME, getThemeGradients } from "@/utils/themes";
import {
  extractPaletteFromImageData,
  getContrastRatio,
  rgbToHex,
  sanitizeHex,
  wcagContrastRating,
} from "@/utils/colorUtils";

type ColorSlot = "primary_color" | "secondary_color" | "accent_text_color";

interface AdminThemesTabProps {
  busy: boolean;
  isSiteAdmin: boolean;
  leagues: League[];
  seasons: Season[];
  divisions: Division[];
  themes: DivisionTheme[];
  setThemes: React.Dispatch<React.SetStateAction<DivisionTheme[]>>;
  onCreateTheme: (draft: {
    league_id: string | null;
    scope: ThemeScope;
    name: string;
    primary_color: string;
    secondary_color: string;
    accent_text_color: string;
    default_logo_url: string | null;
  }) => Promise<string | null>;
  onSaveTheme: (theme: DivisionTheme) => Promise<void>;
  onDeleteTheme: (theme: DivisionTheme) => Promise<void>;
  onThemeLogoUpload: (themeKey: string, file: File) => Promise<string | null>;
}

const DEFAULT_DRAFT = {
  name: "",
  scope: "division" as ThemeScope,
  primary_color: DEFAULT_RANKR_THEME.primary_color,
  secondary_color: DEFAULT_RANKR_THEME.secondary_color,
  accent_text_color: DEFAULT_RANKR_THEME.accent_text_color,
  default_logo_url: null as string | null,
};

export function AdminThemesTab({
  busy,
  isSiteAdmin,
  leagues,
  seasons,
  divisions,
  themes,
  setThemes,
  onCreateTheme,
  onSaveTheme,
  onDeleteTheme,
  onThemeLogoUpload,
}: AdminThemesTabProps) {
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>(
    leagues[0]?.id ?? ""
  );
  const effectiveLeagueId = leagues.some((l) => l.id === selectedLeagueId)
    ? selectedLeagueId
    : leagues[0]?.id ?? "";

  const leagueObj = useMemo(
    () => leagues.find((l) => l.id === effectiveLeagueId) ?? null,
    [leagues, effectiveLeagueId]
  );

  const scopedThemes = useMemo(() => {
    if (!effectiveLeagueId) return themes;
    return themes.filter((t) => {
      if (t.league_id === effectiveLeagueId) return true;
      if (isSiteAdmin && !t.league_id) return true;
      return false;
    });
  }, [themes, effectiveLeagueId, isSiteAdmin]);

  const [activeKey, setActiveKey] = useState<string>("__new__");
  const [newDraft, setNewDraft] = useState(DEFAULT_DRAFT);
  const [activeSlot, setActiveSlot] = useState<ColorSlot>("primary_color");
  const [samplerUrl, setSamplerUrl] = useState<string>("");
  const [localSamplerObjectUrl, setLocalSamplerObjectUrl] = useState<string | null>(
    null
  );
  const [extractedPalette, setExtractedPalette] = useState<string[]>([]);
  const [samplerError, setSamplerError] = useState<string | null>(null);
  const [hoverHex, setHoverHex] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      if (localSamplerObjectUrl) URL.revokeObjectURL(localSamplerObjectUrl);
    };
  }, [localSamplerObjectUrl]);

  // Select first theme in league when switching leagues if current activeKey isn't in scope
  useEffect(() => {
    if (
      activeKey !== "__new__" &&
      !scopedThemes.some((t) => t.key === activeKey)
    ) {
      setActiveKey(scopedThemes[0]?.key ?? "__new__");
    }
  }, [effectiveLeagueId, scopedThemes, activeKey]);

  const activeTheme: DivisionTheme | null = useMemo(() => {
    if (activeKey === "__new__") return null;
    return scopedThemes.find((t) => t.key === activeKey) ?? null;
  }, [activeKey, scopedThemes]);

  const editorTheme: DivisionTheme = useMemo(() => {
    if (activeTheme) return activeTheme;
    return {
      key: "__new__",
      league_id: effectiveLeagueId || null,
      scope: newDraft.scope,
      name: newDraft.name || "Untitled Theme",
      primary_color: sanitizeHex(newDraft.primary_color),
      secondary_color: sanitizeHex(newDraft.secondary_color),
      accent_text_color: sanitizeHex(newDraft.accent_text_color),
      default_logo_url: newDraft.default_logo_url,
    };
  }, [activeTheme, effectiveLeagueId, newDraft]);

  // Collect all logos belonging to this league for quick one-click loading into the Logo Sampler
  const leagueLogoOptions = useMemo(() => {
    const list: { label: string; url: string }[] = [];
    const seen = new Set<string>();
    const add = (label: string, url: string | null | undefined) => {
      const clean = url?.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ label, url: clean });
    };
    if (editorTheme.default_logo_url) {
      add("Theme Logo", editorTheme.default_logo_url);
    }
    if (leagueObj?.logo_url) {
      add(`${leagueObj.short_name || leagueObj.name} Logo`, leagueObj.logo_url);
    }
    const leagueSeasonIds = new Set(
      seasons
        .filter((s) => s.league_id === effectiveLeagueId)
        .map((s) => s.id)
    );
    for (const d of divisions) {
      if (leagueSeasonIds.has(d.season_id) && d.logo_url) {
        add(d.name, d.logo_url);
      }
    }
    return list;
  }, [editorTheme.default_logo_url, leagueObj, seasons, divisions, effectiveLeagueId]);

  const effectiveSamplerUrl =
    samplerUrl ||
    editorTheme.default_logo_url ||
    leagueObj?.logo_url ||
    leagueLogoOptions[0]?.url ||
    "";

  // Draw chosen logo onto the interactive sampler canvas and extract dominant palette
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !effectiveSamplerUrl) {
      setExtractedPalette([]);
      setSamplerError(null);
      return;
    }

    let cancelled = false;
    setSamplerError(null);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const size = 180;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);
      const scale = Math.min((size - 16) / img.width, (size - 16) / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      try {
        const data = ctx.getImageData(0, 0, size, size).data;
        setExtractedPalette(extractPaletteFromImageData(data, 6));
      } catch {
        setExtractedPalette([]);
        setSamplerError(
          "Cross-origin image blocked pixel sampling. Upload a local logo or use a Rankr-hosted logo URL."
        );
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      setExtractedPalette([]);
      setSamplerError("Could not load image for sampling.");
    };
    img.src = effectiveSamplerUrl;

    return () => {
      cancelled = true;
    };
  }, [effectiveSamplerUrl]);

  function updateColor(slot: ColorSlot, hex: string) {
    const clean = sanitizeHex(hex);
    if (activeTheme) {
      setThemes((prev) =>
        prev.map((t) => (t.key === activeTheme.key ? { ...t, [slot]: clean } : t))
      );
    } else {
      setNewDraft((prev) => ({ ...prev, [slot]: clean }));
    }
  }

  function sampleCanvasAtEvent(
    e: React.MouseEvent<HTMLCanvasElement>
  ): string | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    try {
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      if (pixel[3] < 40) return null;
      return rgbToHex(pixel[0], pixel[1], pixel[2]);
    } catch {
      return null;
    }
  }

  function handleLocalSamplerFile(file: File) {
    if (localSamplerObjectUrl) URL.revokeObjectURL(localSamplerObjectUrl);
    const url = URL.createObjectURL(file);
    setLocalSamplerObjectUrl(url);
    setSamplerUrl(url);
  }

  function getUsageLabel(themeKey: string): string {
    const lCount = leagues.filter((l) => l.theme_key === themeKey).length;
    const sCount = seasons.filter((s) => s.theme_key === themeKey).length;
    const dCount = divisions.filter((d) => d.theme_key === themeKey).length;
    const parts: string[] = [];
    if (lCount > 0) parts.push(`${lCount} league${lCount === 1 ? "" : "s"}`);
    if (sCount > 0) parts.push(`${sCount} season${sCount === 1 ? "" : "s"}`);
    if (dCount > 0) parts.push(`${dCount} div${dCount === 1 ? "" : "s"}`);
    return parts.length > 0 ? parts.join(" · ") : "Unused";
  }

  const gradients = getThemeGradients(editorTheme);
  const contrastOnDark = getContrastRatio(
    editorTheme.accent_text_color,
    "#121615"
  );
  const contrastRating = wcagContrastRating(contrastOnDark);
  const previewLogo =
    editorTheme.default_logo_url || leagueObj?.logo_url || null;
  const previewLeagueLabel =
    leagueObj?.short_name || leagueObj?.name || "Rankr League";

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newDraft.name.trim()) return;
    const createdKey = await onCreateTheme({
      league_id: effectiveLeagueId || null,
      scope: newDraft.scope,
      name: newDraft.name.trim(),
      primary_color: sanitizeHex(newDraft.primary_color),
      secondary_color: sanitizeHex(newDraft.secondary_color),
      accent_text_color: sanitizeHex(newDraft.accent_text_color),
      default_logo_url: newDraft.default_logo_url?.trim() || null,
    });
    if (createdKey) {
      setNewDraft(DEFAULT_DRAFT);
      setActiveKey(createdKey);
    }
  }

  return (
    <div className="space-y-4">
      <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#f0c020]" />
          <div>
            <h2 className="font-bold text-xs uppercase text-[#f0c020]">
              Themes Studio
            </h2>
            <p className="text-[11px] text-[#a6a89e]">
              Create and customize color themes for leagues, seasons, and
              divisions. Inheritance cascades{" "}
              <strong className="text-[#f0ede0]">
                Division → Season → League → Rankr Default
              </strong>
              .
            </p>
          </div>
        </div>
        {leagues.length > 1 && (
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-bold uppercase text-[#a6a89e]">
              League
            </label>
            <select
              value={effectiveLeagueId}
              onChange={(e) => {
                setSelectedLeagueId(e.target.value);
                setSamplerUrl("");
              }}
              className="xp-inset px-2 py-1 text-xs font-bold"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.short_name ? `${l.short_name} — ${l.name}` : l.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Theme Library */}
        <div className="lg:col-span-4 xp-panel p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#f0c020]">
              Saved Themes ({scopedThemes.length})
            </h3>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setActiveKey("__new__");
                setSamplerUrl("");
              }}
              className={`xp-btn text-[11px] px-2 py-1 ${
                activeKey === "__new__" ? "xp-btn-primary" : ""
              }`}
            >
              <Plus className="w-3 h-3" />
              <span>New Theme</span>
            </button>
          </div>

          <div className="space-y-3">
            {scopedThemes.length === 0 ? (
              <div className="xp-inset p-3 text-xs text-[#a6a89e]">
                No custom themes for this league yet.
              </div>
            ) : (
              (
                [
                  ["league", "League Themes"],
                  ["season", "Season Themes"],
                  ["division", "Division Themes"],
                ] as const
              ).map(([scopeKey, scopeTitle]) => {
                const items = scopedThemes.filter(
                  (t) => (t.scope ?? "division") === scopeKey
                );
                if (items.length === 0) return null;
                return (
                  <div key={scopeKey} className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                      {scopeTitle} ({items.length})
                    </div>
                    {items.map((th) => {
                      const selected = activeKey === th.key;
                      return (
                        <button
                          key={th.key}
                          type="button"
                          onClick={() => {
                            setActiveKey(th.key);
                            setSamplerUrl(th.default_logo_url ?? "");
                          }}
                          style={{
                            borderLeftWidth: "4px",
                            borderLeftColor: th.primary_color,
                          }}
                          className={`w-full text-left xp-inset p-2 flex items-center gap-2.5 transition cursor-pointer ${
                            selected
                              ? "ring-1 ring-[#f0c020]/70 bg-white/5"
                              : "hover:bg-white/[0.03]"
                          }`}
                        >
                          {th.default_logo_url ? (
                            <img
                              src={th.default_logo_url}
                              alt={th.name}
                              className="w-7 h-7 object-contain shrink-0"
                            />
                          ) : (
                            <div
                              className="w-7 h-7 rounded-xs border border-white/15 shrink-0"
                              style={{
                                background:
                                  getThemeGradients(th).titlebarGradient,
                              }}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-xs font-extrabold truncate"
                              style={{ color: th.accent_text_color }}
                            >
                              {th.name}
                            </div>
                            <div className="text-[10px] text-[#8f948b] truncate">
                              {getUsageLabel(th.key)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{ backgroundColor: th.primary_color }}
                              title={`Primary ${th.primary_color}`}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{ backgroundColor: th.secondary_color }}
                              title={`Secondary ${th.secondary_color}`}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-white/25"
                              style={{ backgroundColor: th.accent_text_color }}
                              title={`Text ${th.accent_text_color}`}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>

          <div className="xp-inset p-2.5 text-[11px] text-[#a6a89e] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#f0ede0]">Rankr Default</span>
              <span className="text-[10px] uppercase text-[#7cd438]">
                Built-in Fallback
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {[
                DEFAULT_RANKR_THEME.primary_color,
                DEFAULT_RANKR_THEME.secondary_color,
                DEFAULT_RANKR_THEME.accent_text_color,
              ].map((hex) => (
                <span
                  key={hex}
                  className="inline-flex items-center gap-1 text-[10px] font-mono"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                  {hex}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Color Studio + Logo Sampler + Live Multi-Surface Previews */}
        <div className="lg:col-span-8 space-y-4">
          <div className="xp-panel p-3.5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <input
                  type="text"
                  value={activeTheme ? activeTheme.name : newDraft.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (activeTheme) {
                      setThemes((prev) =>
                        prev.map((t) =>
                          t.key === activeTheme.key ? { ...t, name: val } : t
                        )
                      );
                    } else {
                      setNewDraft((prev) => ({ ...prev, name: val }));
                    }
                  }}
                  placeholder="Theme Name"
                  className="flex-1 min-w-[140px] xp-inset px-2.5 py-1.5 text-xs font-bold text-[#f0ede0]"
                />
                <select
                  aria-label="Theme scope"
                  value={activeTheme ? activeTheme.scope ?? "division" : newDraft.scope}
                  onChange={(e) => {
                    const scope = e.target.value as ThemeScope;
                    if (activeTheme) {
                      setThemes((prev) =>
                        prev.map((t) =>
                          t.key === activeTheme.key ? { ...t, scope } : t
                        )
                      );
                    } else {
                      setNewDraft((prev) => ({ ...prev, scope }));
                    }
                  }}
                  className="xp-inset px-2 py-1.5 text-xs font-bold text-[#f0ede0] shrink-0"
                >
                  <option value="league">League</option>
                  <option value="season">Season</option>
                  <option value="division">Division</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeTheme ? (
                  <>
                    <button
                      type="button"
                      disabled={busy || !activeTheme.name.trim()}
                      onClick={() => void onSaveTheme(activeTheme)}
                      className="xp-btn xp-btn-primary text-xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Theme</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void onDeleteTheme(activeTheme).then(() => {
                          setActiveKey("__new__");
                        });
                      }}
                      className="xp-btn xp-btn-danger text-xs"
                      title="Delete Theme"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setNewDraft(DEFAULT_DRAFT)}
                      className="xp-btn text-xs"
                      title="Reset draft colors to Rankr Default"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || !newDraft.name.trim()}
                      onClick={(e) => void handleCreateSubmit(e)}
                      className="xp-btn xp-btn-primary text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Theme</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Optional Theme Default Logo */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={
                  activeTheme
                    ? activeTheme.default_logo_url ?? ""
                    : newDraft.default_logo_url ?? ""
                }
                onChange={(e) => {
                  const val = e.target.value || null;
                  if (activeTheme) {
                    setThemes((prev) =>
                      prev.map((t) =>
                        t.key === activeTheme.key
                          ? { ...t, default_logo_url: val }
                          : t
                      )
                    );
                  } else {
                    setNewDraft((prev) => ({ ...prev, default_logo_url: val }));
                  }
                }}
                placeholder="Optional Default Emblem / Logo URL (leave empty to use League/Division logo)"
                className="flex-1 min-w-[200px] xp-inset px-2.5 py-1 text-[11px] text-[#c7c5b8]"
              />
              {activeTheme && (
                <label className="xp-btn text-[11px] px-2.5 py-1 cursor-pointer shrink-0">
                  <Upload className="w-3 h-3" />
                  <span>Upload Logo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void onThemeLogoUpload(activeTheme.key, f).then((url) => {
                        if (url) setSamplerUrl(url);
                      });
                    }}
                  />
                </label>
              )}
            </div>

            {/* 3 Color Pickers */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <ThemeColorControl
                label="Primary"
                hint="Window borders, banner start, pills"
                value={editorTheme.primary_color}
                onChange={(hex) => updateColor("primary_color", hex)}
                isLogoSamplerTarget={activeSlot === "primary_color"}
                onSelectLogoSamplerTarget={() => setActiveSlot("primary_color")}
                disabled={busy}
              />
              <ThemeColorControl
                label="Secondary"
                hint="Gradient end, titlebar accent edge"
                value={editorTheme.secondary_color}
                onChange={(hex) => updateColor("secondary_color", hex)}
                isLogoSamplerTarget={activeSlot === "secondary_color"}
                onSelectLogoSamplerTarget={() => setActiveSlot("secondary_color")}
                disabled={busy}
              />
              <ThemeColorControl
                label="Accent Text"
                hint="Headings, labels, stat highlights"
                value={editorTheme.accent_text_color}
                onChange={(hex) => updateColor("accent_text_color", hex)}
                isLogoSamplerTarget={activeSlot === "accent_text_color"}
                onSelectLogoSamplerTarget={() =>
                  setActiveSlot("accent_text_color")
                }
                disabled={busy}
              />
            </div>

            {/* Interactive Logo Color Sampler & Auto-Palette */}
            <div className="xp-inset p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#f0c020]">
                  <Pipette className="w-3.5 h-3.5" />
                  <span>Logo Eyedropper &amp; Auto-Palette</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {leagueLogoOptions.map((opt) => (
                    <button
                      key={opt.url}
                      type="button"
                      onClick={() => setSamplerUrl(opt.url)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition ${
                        effectiveSamplerUrl === opt.url
                          ? "border-[#f0c020] bg-[#f0c020]/15 text-[#f0c020]"
                          : "border-white/15 bg-black/30 text-[#c7c5b8] hover:border-white/30"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <label className="xp-btn text-[10px] px-2 py-0.5 cursor-pointer">
                    <ImageIcon className="w-3 h-3" />
                    <span>Sample Local Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleLocalSamplerFile(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4 flex flex-col items-center gap-1.5">
                  {effectiveSamplerUrl ? (
                    <canvas
                      ref={canvasRef}
                      onMouseMove={(e) => setHoverHex(sampleCanvasAtEvent(e))}
                      onMouseLeave={() => setHoverHex(null)}
                      onClick={(e) => {
                        const picked = sampleCanvasAtEvent(e);
                        if (picked) updateColor(activeSlot, picked);
                      }}
                      className="w-[150px] h-[150px] rounded border border-white/15 bg-[repeating-conic-gradient(#1f2422_0%_25%,#141816_0%_50%)] bg-[length:16px_16px] cursor-crosshair"
                      title={`Click any pixel to set ${activeSlot.replace("_color", "").replace("_", " ")}`}
                    />
                  ) : (
                    <div className="w-[150px] h-[150px] rounded border border-dashed border-white/15 flex flex-col items-center justify-center text-center p-3 text-[11px] text-[#8f948b]">
                      <ImageIcon className="w-5 h-5 mb-1 opacity-60" />
                      <span>Upload or choose a logo to sample colors</span>
                    </div>
                  )}
                  <div className="h-4 flex items-center gap-1.5 text-[10px] font-mono text-[#c7c5b8]">
                    {hoverHex ? (
                      <>
                        <span
                          className="w-3 h-3 rounded-xs border border-white/30"
                          style={{ backgroundColor: hoverHex }}
                        />
                        <span>{hoverHex.toUpperCase()}</span>
                        <span className="text-[#8f948b]">(click to apply)</span>
                      </>
                    ) : (
                      <span className="text-[#8f948b]">
                        Target:{" "}
                        <strong className="text-[#f0c020]">
                          {activeSlot === "primary_color"
                            ? "Primary"
                            : activeSlot === "secondary_color"
                            ? "Secondary"
                            : "Accent Text"}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-8 space-y-2">
                  <div className="text-[11px] text-[#c7c5b8]">
                    Click directly on the logo canvas or pick an extracted
                    swatch below to assign it to{" "}
                    <strong className="text-[#f0c020]">
                      {activeSlot === "primary_color"
                        ? "Primary"
                        : activeSlot === "secondary_color"
                        ? "Secondary"
                        : "Accent Text"}
                    </strong>
                    .
                  </div>
                  {samplerError && (
                    <div className="text-[11px] text-[#ff857a]">
                      {samplerError}
                    </div>
                  )}
                  {extractedPalette.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {extractedPalette.map((hex) => {
                        const isActiveHex =
                          editorTheme[activeSlot].toLowerCase() ===
                          hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateColor(activeSlot, hex)}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-mono cursor-pointer transition ${
                              isActiveHex
                                ? "border-[#f0c020] bg-[#f0c020]/15 text-white"
                                : "border-white/15 bg-black/40 text-[#d6d3c4] hover:border-white/40"
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-xs border border-white/25 shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                            <span>{hex.toUpperCase()}</span>
                            {isActiveHex && (
                              <Check className="w-3 h-3 text-[#f0c020]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    !samplerError && (
                      <div className="text-[11px] text-[#8f948b]">
                        Extracted logo swatches will appear here once a logo is
                        loaded.
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Multi-Surface Theme Preview */}
          <div className="xp-panel p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#f0c020]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Live Site Preview</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-[#a6a89e]">Accent Text Contrast:</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${
                    contrastRating === "AAA" || contrastRating === "AA"
                      ? "bg-[#173b24] text-[#7cd438] border-[#3a804d]"
                      : contrastRating === "AA Large"
                      ? "bg-[#2a2210] text-[#f0c020] border-[#c89b3c]/60"
                      : "bg-[#451717] text-[#ff857a] border-[#9e3535]"
                  }`}
                >
                  {contrastOnDark.toFixed(1)}:1 ({contrastRating})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Preview 1: RetroWindow + Hero Banner */}
              <div
                className="rounded overflow-hidden border bg-[#121615]"
                style={{ borderColor: editorTheme.primary_color }}
              >
                <div
                  className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-bold text-white border-b"
                  style={{
                    background: gradients.titlebarGradient,
                    borderBottomColor: editorTheme.secondary_color,
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {previewLogo ? (
                      <img
                        src={previewLogo}
                        alt=""
                        className="w-4 h-4 object-contain shrink-0"
                      />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{
                          backgroundColor: editorTheme.accent_text_color,
                        }}
                      />
                    )}
                    <span className="truncate">
                      {previewLeagueLabel} Season — Stats &amp; Standings
                    </span>
                  </div>
                  <span className="text-[9px] uppercase opacity-80">Window</span>
                </div>
                <div
                  className="p-3 border-b border-white/10"
                  style={{ background: gradients.bannerGradient }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                    {previewLeagueLabel} · Season Preview
                  </div>
                  <div
                    className="text-sm font-black tracking-tight mt-0.5"
                    style={{ color: editorTheme.accent_text_color }}
                  >
                    {editorTheme.name || "Custom Theme"}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white border"
                      style={{
                        backgroundColor: `${editorTheme.primary_color}cc`,
                        borderColor: editorTheme.secondary_color,
                      }}
                    >
                      Active Pill
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/40 border border-white/15"
                      style={{ color: editorTheme.accent_text_color }}
                    >
                      Week 4 · Playoffs
                    </span>
                  </div>
                </div>
              </div>

              {/* Preview 2: Standings / Consensus Card */}
              <div className="rounded overflow-hidden border border-white/15 bg-[#121615] flex flex-col">
                <div
                  className="px-3 py-2 flex items-center gap-2 border-b border-white/10"
                  style={{
                    background: `linear-gradient(135deg, ${editorTheme.primary_color}66 0%, #121615 72%)`,
                    borderTopWidth: "3px",
                    borderTopColor: editorTheme.primary_color,
                  }}
                >
                  {previewLogo && (
                    <img
                      src={previewLogo}
                      alt=""
                      className="w-7 h-7 object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div
                      className="text-xs font-extrabold truncate"
                      style={{ color: editorTheme.accent_text_color }}
                    >
                      Consensus Power Ranking
                    </div>
                    <div className="text-[10px] text-[#a6a89e] truncate">
                      {previewLeagueLabel} · Preseason · 14 ballots
                    </div>
                  </div>
                </div>
                <div className="p-2.5 space-y-1.5 text-[11px]">
                  {[
                    { rank: "#1", team: "Top Seed Esports", rec: "6-1" },
                    { rank: "#2", team: "Challenger Five", rec: "5-2" },
                  ].map((row) => (
                    <div
                      key={row.rank}
                      className="flex items-center justify-between px-2 py-1 rounded bg-black/35 border border-white/5"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="font-black tabular-nums"
                          style={{ color: editorTheme.accent_text_color }}
                        >
                          {row.rank}
                        </span>
                        <span className="font-bold text-[#f0ede0]">
                          {row.team}
                        </span>
                      </div>
                      <span
                        className="font-mono text-[10px] font-bold"
                        style={{ color: editorTheme.accent_text_color }}
                      >
                        {row.rec}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
