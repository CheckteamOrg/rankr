import { redirect } from "next/navigation";
import { safeDecodeParam } from "@/utils/ogFonts";
import { playerRunbackHref, runbackHref } from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

export default async function LegacyPlayerRunbackRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const [{ playerKey }, sp] = await Promise.all([params, searchParams]);
  const decoded = safeDecodeParam(playerKey)?.trim();
  if (!decoded) {
    redirect(runbackHref(sp.season));
  }
  redirect(playerRunbackHref(decoded, sp.season));
}
