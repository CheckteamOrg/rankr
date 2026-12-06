"use client";

import React, { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  LiveOverlayCanvas,
  RANKR_BACKDROP_GRADIENT,
} from "@/components/broadcast/LiveOverlayCanvas";
import type { BroadcastChannel } from "@/types/database";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";

interface LiveOverlayClientProps {
  initialChannel: BroadcastChannel;
  initialPayload: BroadcastOverlayPayload | null;
}

export function LiveOverlayClient({
  initialChannel,
  initialPayload,
}: LiveOverlayClientProps) {
  const [channel, setChannel] = useState<BroadcastChannel>(initialChannel);
  const [payload, setPayload] = useState<BroadcastOverlayPayload | null>(
    initialPayload
  );
  const [scale, setScale] = useState(1);
  const lastPayloadKeyRef = useRef(
    `${initialChannel.season_id ?? ""}:${initialChannel.division_id ?? ""}:${
      initialChannel.team_a_id ?? ""
    }:${initialChannel.team_b_id ?? ""}`
  );

  // Scale 1920x1080 canvas smoothly to any OBS Browser Source viewport
  useEffect(() => {
    function updateScale() {
      const sx = window.innerWidth / 1920;
      const sy = window.innerHeight / 1080;
      setScale(Math.min(sx, sy));
    }
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, []);

  // Re-fetch stats payload only when season/division/teams change
  useEffect(() => {
    const key = `${channel.season_id ?? ""}:${channel.division_id ?? ""}:${
      channel.team_a_id ?? ""
    }:${channel.team_b_id ?? ""}`;
    if (key === lastPayloadKeyRef.current) return;
    lastPayloadKeyRef.current = key;

    let cancelled = false;
    async function refreshPayload() {
      const qs = new URLSearchParams();
      if (channel.season_id) qs.set("seasonId", channel.season_id);
      if (channel.division_id) qs.set("divisionId", channel.division_id);
      if (channel.team_a_id) qs.set("teamAId", channel.team_a_id);
      if (channel.team_b_id) qs.set("teamBId", channel.team_b_id);
      if (channel.round_label) qs.set("roundLabel", channel.round_label);
      if (channel.best_of) qs.set("bestOf", String(channel.best_of));

      const res = await fetch(`/api/broadcast/payload?${qs.toString()}`, {
        cache: "no-store",
      }).catch(() => null);
      if (!res?.ok || cancelled) return;
      const json = (await res.json().catch(() => null)) as
        | BroadcastOverlayPayload
        | null;
      if (json && !cancelled) setPayload(json);
    }
    void refreshPayload();
    return () => {
      cancelled = true;
    };
  }, [
    channel.season_id,
    channel.division_id,
    channel.team_a_id,
    channel.team_b_id,
    channel.round_label,
    channel.best_of,
  ]);

  // Subscribe to Supabase Realtime updates on this channel
  useEffect(() => {
    const supabase = createClient();

    function applyIncomingChannel(incoming: BroadcastChannel) {
      setChannel((prev) => {
        const prevTs = prev.updated_at ? Date.parse(prev.updated_at) : NaN;
        const nextTs = incoming.updated_at ? Date.parse(incoming.updated_at) : NaN;
        if (!Number.isNaN(prevTs) && !Number.isNaN(nextTs) && nextTs < prevTs) {
          return prev;
        }
        return incoming;
      });
    }

    async function resyncChannel() {
      const { data } = await supabase
        .from("broadcast_channels")
        .select("*")
        .eq("id", initialChannel.id)
        .maybeSingle();
      if (data) applyIncomingChannel(data as BroadcastChannel);
    }

    const sub = supabase
      .channel(`rankr-overlay-${initialChannel.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "broadcast_channels",
          filter: `id=eq.${initialChannel.id}`,
        },
        (ev) => {
          if (ev.new) {
            applyIncomingChannel(ev.new as BroadcastChannel);
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void resyncChannel();
        }
      });

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void resyncChannel();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(sub);
    };
  }, [initialChannel.id]);

  const wantsRankrBackdrop =
    channel.active_scene !== "hidden" &&
    channel.scene_config?.backdrop === "rankr";
  const [showBackdrop, setShowBackdrop] = useState(wantsRankrBackdrop);
  const [exitingBackdrop, setExitingBackdrop] = useState(false);

  useEffect(() => {
    if (wantsRankrBackdrop) {
      setShowBackdrop(true);
      setExitingBackdrop(false);
      return;
    }
    if (!showBackdrop) return;
    setExitingBackdrop(true);
    const t = setTimeout(() => {
      setShowBackdrop(false);
      setExitingBackdrop(false);
    }, 270);
    return () => clearTimeout(t);
  }, [wantsRankrBackdrop, showBackdrop]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-transparent cursor-none flex items-center justify-center">
      {showBackdrop && (
        <div
          style={{
            backgroundColor: "#0e1311",
            backgroundImage: RANKR_BACKDROP_GRADIENT,
          }}
          className={`fixed inset-0 pointer-events-none transition-opacity duration-200 ${
            exitingBackdrop ? "opacity-0" : "opacity-100"
          }`}
        />
      )}
      <div
        style={{
          width: 1920,
          height: 1080,
          transform: `scale(${scale})`,
          transformOrigin: "center center",
        }}
        className="relative z-10 shrink-0"
      >
        <LiveOverlayCanvas
          channel={channel}
          payload={payload}
          disableInnerBackdrop
        />
      </div>
    </div>
  );
}
