import { redirect } from "next/navigation";
import { safeDecodeParam } from "@/utils/ogFonts";
import { runbackHref, teamRunbackHref } from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

export default async function LegacyTeamRunbackRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const [{ teamId }, sp] = await Promise.all([params, searchParams]);
  const decoded = safeDecodeParam(teamId)?.trim();
  if (!decoded) {
    redirect(runbackHref(sp.season));
  }
  redirect(teamRunbackHref(decoded, sp.season));
}
