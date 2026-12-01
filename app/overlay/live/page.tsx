import { createPublicClient } from "@/utils/supabase/server";
import { loadBroadcastPayload } from "@/utils/broadcastPayloadServer";
import { LiveOverlayClient } from "@/components/broadcast/LiveOverlayClient";
import type { BroadcastChannel } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function LiveOverlayPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const { channel: slugRaw } = await searchParams;
  const slug = slugRaw?.trim();

  if (!slug) {
    return <div className="w-screen h-screen bg-transparent" />;
  }

  const pub = createPublicClient();
  const { data: channelRow } = await pub
    .from("broadcast_channels")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (!channelRow) {
    return <div className="w-screen h-screen bg-transparent" />;
  }

  const channel = channelRow as BroadcastChannel;
  let seasonSlug: string | null = null;
  if (channel.season_id) {
    const { data: sRow } = await pub
      .from("seasons")
      .select("slug")
      .eq("id", channel.season_id)
      .maybeSingle();
    if (sRow?.slug) seasonSlug = String(sRow.slug);
  }

  const initialPayload = await loadBroadcastPayload({
    seasonSlug,
    seasonId: channel.season_id,
    divisionId: channel.division_id,
    teamAId: channel.team_a_id,
    teamBId: channel.team_b_id,
    roundLabel: channel.round_label,
    bestOf: channel.best_of,
  });

  return (
    <LiveOverlayClient
      initialChannel={channel}
      initialPayload={initialPayload}
    />
  );
}
