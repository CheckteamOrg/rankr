"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ClipboardPaste, Copy, X } from "lucide-react";
import { getChampionIconUrl } from "@/utils/riotApi";

const DRAFTER_EXTRACTOR_SNIPPET = `(() => {
  const vw = window.innerWidth;
  const pickChamp = (img) => {
    const src = img.getAttribute("src") || "";
    const alt = (img.getAttribute("alt") || "").trim();
    const m = src.match(/\\/(?:champion|splash|centered|tiles)\\/([A-Za-z0-9]+?)(?:_\\d+)?\\.(?:png|jpg|webp)/i);
    return (m && m[1]) || alt || "";
  };
  const imgs = [...document.querySelectorAll("img")].map((img) => ({
    img, r: img.getBoundingClientRect(), champ: pickChamp(img)
  })).filter((x) => x.champ && x.r.width >= 20 && x.r.height >= 20);
  const picks = imgs.filter((x) => x.r.width >= 100 && (x.r.left < vw * 0.25 || x.r.right > vw * 0.75));
  const bans = imgs.filter((x) => x.r.width >= 24 && x.r.width < 95 && x.r.top > window.innerHeight * 0.65);
  const bluePicks = picks.filter((x) => x.r.left < vw / 2).sort((a, b) => a.r.top - b.r.top).map((x) => x.champ).slice(0, 5);
  const redPicks = picks.filter((x) => x.r.left >= vw / 2).sort((a, b) => a.r.top - b.r.top).map((x) => x.champ).slice(0, 5);
  const blueBans = bans.filter((x) => x.r.left < vw / 2).sort((a, b) => a.r.left - b.r.left).map((x) => x.champ).slice(0, 5);
  const redBans = bans.filter((x) => x.r.left >= vw / 2).sort((a, b) => a.r.left - b.r.left).map((x) => x.champ).slice(0, 5);
  const sideNodes = [...document.querySelectorAll("*")].filter((el) => el.children.length === 0 && /^(blue|red) side$/i.test((el.textContent || "").trim()));
  const findTeam = (re) => {
    const node = sideNodes.find((el) => re.test((el.textContent || "").trim()));
    return node?.previousElementSibling?.textContent?.trim() || "";
  };
  const out = JSON.stringify({ blueTeam: findTeam(/^blue/i), redTeam: findTeam(/^red/i), blueBans, redBans, bluePicks, redPicks, sourceUrl: location.href });
  if (typeof copy === "function") copy(out);
  else if (navigator.clipboard) navigator.clipboard.writeText(out).catch(() => {});
  console.log("RANKR_DRAFT_JSON:", out);
  return out;
})();`;

interface DdChampion {
  id: string;
  name: string;
}

interface ChampionMultiInputProps {
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  allChampions: DdChampion[];
  ddVersion: string;
  max?: number;
}

function ChampionMultiInput({
  label,
  value,
  onChange,
  allChampions,
  ddVersion,
  max = 5,
}: ChampionMultiInputProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [menuRect, setMenuRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    function updatePos() {
      if (!wrapRef.current) return;
      const r = wrapRef.current.getBoundingClientRect();
      setMenuRect({ top: r.bottom + 4, left: r.left, width: r.width });
    }
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, value.length]);

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allChampions) map.set(c.id, c.name);
    return map;
  }, [allChampions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedSet = new Set(value);
    const pool = allChampions.filter((c) => !selectedSet.has(c.id));
    if (!q) return pool.slice(0, 12);
    return pool
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [allChampions, query, value]);

  function addChampion(champ: DdChampion) {
    if (value.length >= max || value.includes(champ.id)) return;
    onChange([...value, champ.id]);
    setQuery("");
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative">
      <div className="xp-inset px-1.5 py-1 min-h-[30px] flex flex-wrap items-center gap-1">
        {value.map((id) => (
          <span
            key={id}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#232b27] border border-white/15 text-[11px] text-[#f0ede0]"
          >
            <img
              src={getChampionIconUrl(id, ddVersion)}
              alt={id}
              className="w-3.5 h-3.5 rounded-xs object-cover"
            />
            <span>{nameById.get(id) ?? id}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== id))}
              className="text-[#a6a89e] hover:text-[#ff857a] cursor-pointer"
              aria-label={`Remove ${id}`}
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </span>
        ))}
        {value.length < max && (
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered.length > 0) {
                e.preventDefault();
                addChampion(filtered[0]);
              } else if (
                e.key === "Backspace" &&
                !query &&
                value.length > 0
              ) {
                onChange(value.slice(0, -1));
              }
            }}
            placeholder={value.length === 0 ? label : "Add..."}
            className="flex-1 min-w-[70px] bg-transparent text-xs text-[#f0ede0] focus:outline-none placeholder:text-[#8e9286]"
          />
        )}
      </div>

      {open &&
        filtered.length > 0 &&
        value.length < max &&
        menuRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuRect.top,
              left: menuRect.left,
              width: menuRect.width,
            }}
            className="z-50 max-h-48 overflow-y-auto rounded border border-[#c89b3c]/60 bg-[#141816] shadow-2xl divide-y divide-white/5"
          >
            {filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => addChampion(c)}
                className="w-full px-2 py-1.5 flex items-center gap-2 text-left text-xs text-[#f0ede0] hover:bg-[#2a2210] cursor-pointer"
              >
                <img
                  src={getChampionIconUrl(c.id, ddVersion)}
                  alt={c.name}
                  className="w-4 h-4 rounded-xs object-cover shrink-0"
                />
                <span className="font-semibold">{c.name}</span>
                {c.id !== c.name && (
                  <span className="text-[10px] text-[#8e9286] ml-auto">
                    {c.id}
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

interface MatchDraftFormProps {
  seasonId: string | null;
  ddVersion: string;
  onSaved: () => void;
  onError: (msg: string) => void;
}

export function MatchDraftForm({
  seasonId,
  ddVersion,
  onSaved,
  onError,
}: MatchDraftFormProps) {
  const [allChampions, setAllChampions] = useState<DdChampion[]>([]);
  const [blueTeam, setBlueTeam] = useState("");
  const [redTeam, setRedTeam] = useState("");
  const [gameId, setGameId] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [blueBans, setBlueBans] = useState<string[]>([]);
  const [redBans, setRedBans] = useState<string[]>([]);
  const [bluePicks, setBluePicks] = useState<string[]>([]);
  const [redPicks, setRedPicks] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [copiedExtractor, setCopiedExtractor] = useState(false);
  const [pasteJson, setPasteJson] = useState("");
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const champLookup = useMemo(() => {
    const map = new Map<string, string>();
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const c of allChampions) {
      map.set(clean(c.id), c.id);
      map.set(clean(c.name), c.id);
    }
    map.set("wukong", "MonkeyKing");
    map.set("monkeyking", "MonkeyKing");
    map.set("renata", "Renata");
    map.set("renataglasc", "Renata");
    map.set("nunuwillump", "Nunu");
    return map;
  }, [allChampions]);

  const normalizeList = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => {
        const s = String(item ?? "").trim();
        if (!s || /^(nothing|none|no\s*ban|-|—|n\/a)$/i.test(s)) return "";
        const key = s.toLowerCase().replace(/[^a-z0-9]/g, "");
        return champLookup.get(key) ?? s;
      })
      .filter(Boolean)
      .slice(0, 5);
  };

  function handleCopyExtractor() {
    navigator.clipboard?.writeText(DRAFTER_EXTRACTOR_SNIPPET).catch(() => {});
    setCopiedExtractor(true);
    setTimeout(() => setCopiedExtractor(false), 2000);
  }

  function handleApplyPastedJson() {
    setPasteFeedback(null);
    const trimmed = pasteJson.trim();
    if (!trimmed) return;
    try {
      const cleaned = trimmed.replace(/^RANKR_DRAFT_JSON:\s*/i, "");
      const parsed = JSON.parse(cleaned) as {
        blueTeam?: string;
        redTeam?: string;
        blueBans?: unknown;
        redBans?: unknown;
        bluePicks?: unknown;
        redPicks?: unknown;
        sourceUrl?: string;
      };
      if (parsed.blueTeam) setBlueTeam(String(parsed.blueTeam).trim());
      if (parsed.redTeam) setRedTeam(String(parsed.redTeam).trim());
      if (parsed.sourceUrl) setSourceUrl(String(parsed.sourceUrl).trim());
      if (Array.isArray(parsed.blueBans)) setBlueBans(normalizeList(parsed.blueBans));
      if (Array.isArray(parsed.redBans)) setRedBans(normalizeList(parsed.redBans));
      if (Array.isArray(parsed.bluePicks)) setBluePicks(normalizeList(parsed.bluePicks));
      if (Array.isArray(parsed.redPicks)) setRedPicks(normalizeList(parsed.redPicks));
      setPasteJson("");
      setPasteFeedback("Auto-filled from JSON — enter Game ID and verify before saving.");
    } catch {
      setPasteFeedback("Invalid JSON — copy the output from the drafter.lol extractor snippet.");
    }
  }

  const integrityErrors = useMemo(() => {
    const errs: string[] = [];
    const allBans = [...blueBans, ...redBans];
    const allPicks = [...bluePicks, ...redPicks];
    const banSet = new Set<string>();
    const dupBans: string[] = [];
    for (const b of allBans) {
      if (banSet.has(b)) dupBans.push(b);
      else banSet.add(b);
    }
    const pickSet = new Set<string>();
    const dupPicks: string[] = [];
    for (const p of allPicks) {
      if (pickSet.has(p)) dupPicks.push(p);
      else pickSet.add(p);
    }
    const overlap = allBans.filter((b) => pickSet.has(b));
    if (overlap.length > 0)
      errs.push(`Banned & picked in same game: ${overlap.join(", ")}`);
    if (dupBans.length > 0) errs.push(`Duplicate ban(s): ${dupBans.join(", ")}`);
    if (dupPicks.length > 0) errs.push(`Duplicate pick(s): ${dupPicks.join(", ")}`);
    return errs;
  }, [blueBans, redBans, bluePicks, redPicks]);

  useEffect(() => {
    let cancelled = false;
    fetch(
      `https://ddragon.leagueoflegends.com/cdn/${ddVersion}/data/en_US/champion.json`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json?.data || cancelled) return;
        const list = (
          Object.values(json.data) as { id: string; name: string }[]
        )
          .map((c) => ({ id: c.id, name: c.name }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setAllChampions(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ddVersion]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/scdl-sheet-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: gameId.trim(),
          seasonId,
          blueTeam: blueTeam.trim(),
          redTeam: redTeam.trim(),
          blueBans,
          redBans,
          bluePicks,
          redPicks,
          sourceUrl: sourceUrl.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json.error || "Failed to save draft");
      } else {
        setGameId("");
        setBlueTeam("");
        setRedTeam("");
        setSourceUrl("");
        setBlueBans([]);
        setRedBans([]);
        setBluePicks([]);
        setRedPicks([]);
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="xp-inset p-2.5 text-xs">
      <summary className="cursor-pointer font-bold text-[#f0c020] select-none">
        + Add / Update Match Draft (public.match_drafts)
      </summary>

      {/* Zero-bot-check drafter.lol DOM extractor + JSON paste */}
      <div className="mt-2.5 p-2 rounded bg-black/35 border border-white/10 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#c7c5b8]">
            Quick Import from drafter.lol (runs in your browser — no bot-check):
          </span>
          <button
            type="button"
            onClick={handleCopyExtractor}
            className="xp-btn text-[11px] !px-2 !py-0.5"
            title="Open the drafter.lol link in Chrome, open DevTools Console, paste & press Enter, then paste the copied JSON below"
          >
            {copiedExtractor ? (
              <>
                <Check className="w-3 h-3 text-[#7cd438]" />
                <span>Copied Script!</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Extractor Script</span>
              </>
            )}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={pasteJson}
            onChange={(e) => setPasteJson(e.target.value)}
            placeholder='Paste extractor JSON here ({"blueTeam":...})'
            className="flex-1 min-w-[200px] xp-inset px-2 py-1 text-[11px]"
          />
          <button
            type="button"
            onClick={handleApplyPastedJson}
            disabled={!pasteJson.trim()}
            className="xp-btn text-[11px] !px-2.5 !py-1 disabled:opacity-50"
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>Auto-Fill</span>
          </button>
        </div>
        {pasteFeedback && (
          <div className="text-[11px] text-[#f0c020]">{pasteFeedback}</div>
        )}
      </div>

      {integrityErrors.length > 0 && (
        <div className="mt-2 p-2 rounded bg-[#451717] border border-[#9e3535] text-[11px] text-[#ff857a] font-bold flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{integrityErrors.join(" • ")}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5"
      >
        {/* Row 1: Blue Team (left), Red Team (middle), Game ID (right) */}
        <input
          name="blueTeam"
          required
          value={blueTeam}
          onChange={(e) => setBlueTeam(e.target.value)}
          placeholder="Blue Team Name"
          className="xp-inset px-2 py-1 text-xs"
        />
        <input
          name="redTeam"
          required
          value={redTeam}
          onChange={(e) => setRedTeam(e.target.value)}
          placeholder="Red Team Name"
          className="xp-inset px-2 py-1 text-xs"
        />
        <input
          name="gameId"
          required
          value={gameId}
          onChange={(e) => setGameId(e.target.value)}
          placeholder="Game ID (e.g. 5680632994)"
          className="xp-inset px-2 py-1 text-xs"
        />

        {/* Row 2: Blue Bans (left), Red Bans (middle), Draft URL (right) */}
        <ChampionMultiInput
          label="Blue Bans (B1-B5)"
          value={blueBans}
          onChange={setBlueBans}
          allChampions={allChampions}
          ddVersion={ddVersion}
        />
        <ChampionMultiInput
          label="Red Bans (R1-R5)"
          value={redBans}
          onChange={setRedBans}
          allChampions={allChampions}
          ddVersion={ddVersion}
        />
        <input
          name="sourceUrl"
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          placeholder="Draft URL (optional)"
          className="xp-inset px-2 py-1 text-xs"
        />

        {/* Row 3: Blue Picks (left), Red Picks (middle), Save button (right) */}
        <ChampionMultiInput
          label="Blue Picks (B1-B5 in order)"
          value={bluePicks}
          onChange={setBluePicks}
          allChampions={allChampions}
          ddVersion={ddVersion}
        />
        <ChampionMultiInput
          label="Red Picks (R1-R5 in order)"
          value={redPicks}
          onChange={setRedPicks}
          allChampions={allChampions}
          ddVersion={ddVersion}
        />
        <button
          type="submit"
          disabled={saving || integrityErrors.length > 0}
          className="xp-btn xp-btn-primary text-xs justify-center disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Draft to DB"}
        </button>
      </form>
    </details>
  );
}
