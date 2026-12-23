"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { LEAGUE_ROLES } from "@/utils/roles";
import { Plus, Upload } from "lucide-react";

interface BulkTeamRosterImporterProps {
  seasonId: string;
  divisionId: string | null;
  existingTeamCount: number;
  busy: boolean;
  onRevalidate: () => void;
  onRefresh: () => Promise<void>;
  onStatusMsg: (msg: string) => void;
}

export function BulkTeamRosterImporter({
  seasonId,
  divisionId,
  existingTeamCount,
  busy,
  onRevalidate,
  onRefresh,
  onStatusMsg,
}: BulkTeamRosterImporterProps) {
  const supabase = createClient();
  const [rawText, setRawText] = useState("");
  const [importing, setImporting] = useState(false);

  const parsedTeams = useMemo(() => {
    return rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.includes("\t")
          ? line.split("\t")
          : line.split(",");
        const clean = parts.map((p) => p.trim());
        const name = clean[0] ?? "";
        const players = clean.slice(1, 6);
        return { name, players };
      })
      .filter((t) => Boolean(t.name));
  }, [rawText]);

  async function handleImport() {
    if (!seasonId || parsedTeams.length === 0) return;
    setImporting(true);
    const rows = parsedTeams.map((t, idx) => ({
      season_id: seasonId,
      division_id: divisionId || null,
      name: t.name,
      captain: t.players[0] ? t.players[0].split("#")[0].trim() : null,
      roster: LEAGUE_ROLES.map((r, rIdx) => ({
        role: r.key,
        name: t.players[rIdx] || `Player ${rIdx + 1}`,
        is_captain: rIdx === 0,
      })),
      default_order: existingTeamCount + idx + 1,
      is_active: true,
    }));

    const { error } = await supabase.from("teams").insert(rows);
    if (error) {
      onStatusMsg(`Error importing teams: ${error.message}`);
    } else {
      setRawText("");
      onStatusMsg(
        divisionId
          ? `Imported ${rows.length} teams into division.`
          : `Imported ${rows.length} teams into season.`
      );
      onRevalidate();
      await onRefresh();
    }
    setImporting(false);
  }

  return (
    <details className="xp-panel p-3 text-xs">
      <summary className="cursor-pointer font-extrabold uppercase tracking-wider text-[#f0c020] select-none flex items-center gap-2">
        <Plus className="w-3.5 h-3.5" />
        <span>Bulk Import Teams &amp; Rosters (CSV / Paste)</span>
      </summary>
      <div className="pt-3 space-y-2.5">
        <p className="text-[11px] text-[#a6a89e]">
          Paste one team per line: <code>Team Name, Top, Jungle, Mid, Bot, Support</code>
        </p>
        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={"Checkmates, Beniona#NA1, Jungle#NA1, Mid#NA1, Zafa#NA1, Supp#NA1"}
          className="w-full xp-inset p-2 text-xs font-mono"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#c7c5b8]">
            {parsedTeams.length} teams ready to import
          </span>
          <button
            type="button"
            disabled={busy || importing || parsedTeams.length === 0}
            onClick={handleImport}
            className="xp-btn xp-btn-primary text-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importing ? "Importing..." : `Import ${parsedTeams.length} Teams`}</span>
          </button>
        </div>
      </div>
    </details>
  );
}

