import { NextResponse } from "next/server";
import { createServiceClient } from "@/utils/supabase/server";
import {
  BROADCAST_PASS_COOKIE,
  hashBroadcastPassToken,
} from "@/utils/broadcastAuth";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const rawToken = decodeURIComponent(token ?? "").trim();
  const origin = new URL(request.url).origin;

  const expiredRedirect = () => {
    const res = NextResponse.redirect(`${origin}/broadcast?pass=expired`, 302);
    res.cookies.set(BROADCAST_PASS_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (!rawToken || rawToken.length < 16) {
    return expiredRedirect();
  }

  try {
    const service = createServiceClient();
    const tokenHash = hashBroadcastPassToken(rawToken);
    const { data: passRow } = await service
      .from("broadcast_guest_passes")
      .select("id, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (
      !passRow ||
      passRow.revoked_at ||
      new Date(passRow.expires_at).getTime() <= Date.now()
    ) {
      return expiredRedirect();
    }

    await service
      .from("broadcast_guest_passes")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", passRow.id);

    const res = NextResponse.redirect(`${origin}/broadcast`, 302);
    res.cookies.set(BROADCAST_PASS_COOKIE, rawToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(passRow.expires_at),
    });
    return res;
  } catch {
    return expiredRedirect();
  }
}
