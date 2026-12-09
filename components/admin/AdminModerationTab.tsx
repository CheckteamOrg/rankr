"use client";

import React from "react";
import Link from "next/link";
import { ExternalLink, X } from "lucide-react";
import type { AdminRankingItem } from "@/utils/adminRankingActions";
import { BUILTIN_SAFE_WORDS } from "@/utils/contentModeration";
import type { League, Profile } from "@/types/database";

export interface ModerationEventRow {
  id: string;
  user_id: string | null;
  league_id?: string | null;
  content_type: "ranking" | "tierlist" | "blog";
  content_id: string | null;
  action: "blocked" | "auto_unpublished" | "flagged" | "media_review";
  categories: string[];
  field_names: string[];
  matched_terms: string[];
  title_snapshot: string | null;
  resolved: boolean;
  resolved_at: string | null;
  created_at: string;
}

export interface ModerationRuleRow {
  id: string;
  term: string;
  rule_type: "allow" | "block" | "flag";
}

interface AdminModerationTabProps {
  busy: boolean;
  isSiteAdmin: boolean;
  leagues: League[];
  profiles: Profile[];
  publishedBallots: AdminRankingItem[];
  existingBlogIds: Set<string>;
  moderationRules: ModerationRuleRow[];
  moderationRulesError: string | null;
  moderationEvents: ModerationEventRow[];
  moderationLoading: boolean;
  moderationError: string | null;
  newRuleType: "allow" | "block" | "flag";
  setNewRuleType: (v: "allow" | "block" | "flag") => void;
  newRuleTerm: string;
  setNewRuleTerm: (v: string) => void;
  onAddModerationRule: (e: React.FormEvent) => void;
  onDeleteModerationRule: (ruleId: string) => void;
  onLoadModerationEvents: () => void;
  onToggleModerationResolved: (id: string, resolved: boolean) => void;
  onDeleteModerationEvent: (id: string, label: string) => void;
  onModerateContent: (
    ev: ModerationEventRow,
    action: "unpublish" | "delete"
  ) => void;
}

export function AdminModerationTab({
  busy,
  isSiteAdmin,
  leagues,
  profiles,
  publishedBallots,
  existingBlogIds,
  moderationRules,
  moderationRulesError,
  moderationEvents,
  moderationLoading,
  moderationError,
  newRuleType,
  setNewRuleType,
  newRuleTerm,
  setNewRuleTerm,
  onAddModerationRule,
  onDeleteModerationRule,
  onLoadModerationEvents,
  onToggleModerationResolved,
  onDeleteModerationEvent,
  onModerateContent,
}: AdminModerationTabProps) {
  return (
    <div className="space-y-4">
      {isSiteAdmin && (
        <>
          {/* Custom Moderation Rules (Allowlist / Block / Flag) */}
          <div className="xp-panel p-3 space-y-2.5">
            <h2 className="font-bold text-xs uppercase text-[#f0c020]">
              Custom Moderation Rules ({moderationRules.length})
            </h2>
            {moderationRulesError ? (
              <div className="xp-inset p-3 text-xs text-[#a6a89e]">
                Run migration{" "}
                <code className="text-[#f0c020]">029_moderation_rules.sql</code>{" "}
                in Supabase to manage custom allowlist/block/flag rules here.
              </div>
            ) : (
              <>
                <form
                  onSubmit={onAddModerationRule}
                  className="flex flex-wrap items-center gap-2"
                >
                  <select
                    value={newRuleType}
                    onChange={(e) =>
                      setNewRuleType(
                        e.target.value as "allow" | "block" | "flag"
                      )
                    }
                    className="xp-inset px-2 py-1 text-xs"
                  >
                    <option value="allow">Allowlist (Safe)</option>
                    <option value="block">Block (Hard)</option>
                    <option value="flag">Flag (Soft Alert)</option>
                  </select>
                  <input
                    type="text"
                    value={newRuleTerm}
                    onChange={(e) => setNewRuleTerm(e.target.value)}
                    placeholder="Word or phrase (e.g. player IGN or custom term)..."
                    className="xp-inset px-2.5 py-1 text-xs flex-1 min-w-[200px]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !newRuleTerm.trim()}
                    className="xp-btn xp-btn-primary text-xs"
                  >
                    + Add Rule
                  </button>
                </form>

                {(() => {
                  const customAllow = moderationRules
                    .filter((r) => r.rule_type === "allow")
                    .map((r) => ({ id: r.id, term: r.term, builtIn: false }));
                  const builtInAllow = Array.from(BUILTIN_SAFE_WORDS).map(
                    (w) => ({ id: `builtin:${w}`, term: w, builtIn: true })
                  );
                  const allowList = [...customAllow, ...builtInAllow].sort(
                    (a, b) => a.term.localeCompare(b.term)
                  );
                  const blockList = moderationRules
                    .filter((r) => r.rule_type === "block")
                    .sort((a, b) => a.term.localeCompare(b.term));
                  const flagList = moderationRules
                    .filter((r) => r.rule_type === "flag")
                    .sort((a, b) => a.term.localeCompare(b.term));

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                      {/* Allowlist */}
                      <div className="xp-inset p-2 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7cd438]">
                          Allowlist ({allowList.length})
                        </div>
                        <div className="max-h-[160px] overflow-y-auto divide-y divide-white/5 pr-1">
                          {allowList.map((item) => (
                            <div
                              key={item.id}
                              className="py-1 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-[#e8e5d8] truncate">
                                {item.term}
                              </span>
                              {item.builtIn ? (
                                <span className="text-[9px] uppercase text-[#6e7268] shrink-0">
                                  built-in
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onDeleteModerationRule(item.id)}
                                  className="text-[#a6a89e] hover:text-[#ff857a] shrink-0 cursor-pointer"
                                  title="Delete rule"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Block */}
                      <div className="xp-inset p-2 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#ff857a]">
                          Block ({blockList.length})
                        </div>
                        <div className="max-h-[160px] overflow-y-auto divide-y divide-white/5 pr-1">
                          {blockList.length === 0 ? (
                            <div className="py-2 text-[11px] text-[#6e7268]">
                              No custom block rules
                            </div>
                          ) : (
                            blockList.map((rule) => (
                              <div
                                key={rule.id}
                                className="py-1 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-[#e8e5d8] truncate">
                                  {rule.term}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onDeleteModerationRule(rule.id)}
                                  className="text-[#a6a89e] hover:text-[#ff857a] shrink-0 cursor-pointer"
                                  title="Delete rule"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {/* Flag */}
                      <div className="xp-inset p-2 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020]">
                          Flag ({flagList.length})
                        </div>
                        <div className="max-h-[160px] overflow-y-auto divide-y divide-white/5 pr-1">
                          {flagList.length === 0 ? (
                            <div className="py-2 text-[11px] text-[#6e7268]">
                              No custom flag rules
                            </div>
                          ) : (
                            flagList.map((rule) => (
                              <div
                                key={rule.id}
                                className="py-1 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-[#e8e5d8] truncate">
                                  {rule.term}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onDeleteModerationRule(rule.id)}
                                  className="text-[#a6a89e] hover:text-[#ff857a] shrink-0 cursor-pointer"
                                  title="Delete rule"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </>
      )}

      {/* Moderation Alerts Log (Site Admins see all; League Operators see their league's alerts) */}
      <div className="xp-panel p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            Moderation Alerts Log ({moderationEvents.length})
            {!isSiteAdmin && (
              <span className="ml-1.5 text-[10px] font-normal text-[#a6a89e] normal-case">
                (filtered to your assigned league
                {leagues.length === 1 ? "" : "s"})
              </span>
            )}
          </h2>
          <button
            type="button"
            disabled={moderationLoading}
            onClick={onLoadModerationEvents}
            className="xp-btn text-[11px] px-2.5 py-1"
          >
            {moderationLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        {moderationError ? (
          <div className="xp-inset p-3 text-xs text-[#a6a89e]">
            Run migrations{" "}
            <code className="text-[#f0c020]">028_moderation_events.sql</code>{" "}
            and{" "}
            <code className="text-[#f0c020]">
              040_moderation_events_league_scope.sql
            </code>{" "}
            in Supabase to enable the Moderation Alerts Log.
          </div>
        ) : moderationEvents.length === 0 ? (
          <div className="xp-inset p-3 text-xs text-[#a6a89e]">
            {moderationLoading
              ? "Loading moderation events..."
              : "No moderation events recorded yet."}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
            {moderationEvents.map((ev) => {
              const authorProfile = ev.user_id
                ? profiles.find((p) => p.id === ev.user_id)
                : null;
              const matchedLeague = ev.league_id
                ? leagues.find((l) => l.id === ev.league_id)
                : null;
              const contentExists =
                Boolean(ev.content_id) &&
                ev.action !== "blocked" &&
                ev.action !== "auto_unpublished" &&
                (ev.content_type === "blog"
                  ? existingBlogIds.has(ev.content_id!)
                  : publishedBallots.some((b) => b.id === ev.content_id));
              const contentHref = contentExists
                ? ev.content_type === "blog"
                  ? `/blog/${ev.content_id}`
                  : ev.content_type === "tierlist"
                  ? `/tierlist/${ev.content_id}`
                  : `/rankings/${ev.content_id}`
                : null;
              const badgeStyle =
                ev.action === "blocked" || ev.action === "auto_unpublished"
                  ? "bg-[#3d1414] border-[#ff857a]/60 text-[#ff857a]"
                  : ev.action === "flagged"
                  ? "bg-[#3d2e12] border-[#f0c020]/60 text-[#f0c020]"
                  : "bg-[#11241a] border-[#2f6343] text-[#7cd438]";
              const actionLabel =
                ev.action === "auto_unpublished"
                  ? "Auto-Unpublished"
                  : ev.action === "media_review"
                  ? "Media Review"
                  : ev.action === "blocked"
                  ? "Blocked"
                  : "Flagged";
              return (
                <div
                  key={ev.id}
                  className={`xp-inset p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    ev.resolved ? "opacity-55" : ""
                  }`}
                >
                  <div className="min-w-0 space-y-0.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${badgeStyle}`}
                      >
                        {actionLabel}
                      </span>
                      {matchedLeague && (
                        <span className="px-1.5 py-0.5 rounded border border-[#c89b3c]/40 bg-[#2a2210] text-[10px] font-bold text-[#f0c020]">
                          {matchedLeague.short_name || matchedLeague.name}
                        </span>
                      )}
                      <span className="font-bold text-[#f0ede0] truncate">
                        {ev.title_snapshot || `Untitled ${ev.content_type}`}
                      </span>
                      <span className="text-[11px] text-[#a6a89e]">
                        by{" "}
                        <strong className="text-[#d6d3c4]">
                          {authorProfile?.username ?? "Unknown"}
                        </strong>
                      </span>
                      <span className="text-[10px] text-[#8e9286]">
                        &bull; {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                    {(() => {
                      const displayTerms = ev.matched_terms.filter(
                        (t) => !t.startsWith("excerpt:")
                      );
                      const excerpts = ev.matched_terms
                        .filter((t) => t.startsWith("excerpt:"))
                        .map((t) => t.slice("excerpt:".length).trim())
                        .filter(Boolean);
                      return (
                        <>
                          <div className="text-[11px] text-[#a6a89e] flex flex-wrap gap-x-3 gap-y-0.5">
                            {ev.field_names.length > 0 && (
                              <span>Fields: {ev.field_names.join(", ")}</span>
                            )}
                            {ev.categories.length > 0 && (
                              <span>
                                Categories: {ev.categories.join(", ")}
                              </span>
                            )}
                            {displayTerms.length > 0 && (
                              <span className="text-[#ff857a]">
                                Terms: {displayTerms.join(", ")}
                              </span>
                            )}
                          </div>
                          {excerpts.length > 0 && (
                            <div className="text-[11px] text-[#d6d3c4] italic break-words">
                              Excerpt: {excerpts.join(" • ")}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {contentHref && (
                      <Link
                        href={contentHref}
                        prefetch={false}
                        className="xp-btn text-[11px] px-2 py-1"
                        title="Open published content"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                    {contentExists && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onModerateContent(ev, "unpublish")}
                          className="xp-btn text-[11px] px-2 py-1 text-[#f0c020] border-[#c89b3c]/50"
                          title="Revert published content back to draft and resolve alert"
                        >
                          Unpublish
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onModerateContent(ev, "delete")}
                          className="xp-btn xp-btn-danger text-[11px] px-2 py-1"
                          title="Permanently delete content and resolve alert"
                        >
                          Delete Post
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onToggleModerationResolved(ev.id, ev.resolved)
                      }
                      className={`xp-btn text-[11px] px-2.5 py-1 ${
                        ev.resolved ? "" : "xp-btn-primary"
                      }`}
                    >
                      {ev.resolved ? "Reopen" : "Resolve"}
                    </button>
                    {(ev.action === "blocked" ||
                      ev.action === "auto_unpublished" ||
                      ev.resolved ||
                      !ev.content_id ||
                      ((ev.content_type === "ranking" ||
                        ev.content_type === "tierlist") &&
                        !publishedBallots.some(
                          (b) => b.id === ev.content_id
                        )) ||
                      (ev.content_type === "blog" &&
                        !existingBlogIds.has(ev.content_id))) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onDeleteModerationEvent(
                            ev.id,
                            ev.title_snapshot || ev.content_type
                          )
                        }
                        className="xp-btn text-[11px] px-2 py-1 text-[#a6a89e] hover:text-white"
                        title="Dismiss and remove alert from log (does not delete post)"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear Alert</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
