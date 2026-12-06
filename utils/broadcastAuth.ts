import crypto from "crypto";
import { cookies } from "next/headers";
import { createClient, createServiceClient } from "@/utils/supabase/server";
import {
  getCasterLeagueIds,
  getServerAuthContext,
  type ServerAuthContext,
} from "@/utils/supabase/serverAuth";

export const BROADCAST_PASS_COOKIE = "rankr_broadcast_pass";
export const BROADCAST_PASS_TTL_HOURS = 24;

export function hashBroadcastPassToken(rawToken: string): string {
  return crypto
    .createHash("sha256")
    .update(rawToken.trim())
    .digest("hex");
}

export function generateBroadcastPassToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const rawToken = `rk_bc_${crypto.randomBytes(24).toString("base64url")}`;
  return {
    rawToken,
    tokenHash: hashBroadcastPassToken(rawToken),
    tokenPrefix: rawToken.slice(0, 12),
  };
}

function getBroadcastPassEncryptionKey(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!secret) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  }
  return crypto
    .createHash("sha256")
    .update(`rankr-broadcast-pass:${secret}`)
    .digest();
}

export function encryptBroadcastPassToken(rawToken: string): string {
  const key = getBroadcastPassEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(rawToken.trim(), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptBroadcastPassToken(
  encrypted: string | null | undefined
): string | null {
  if (!encrypted || typeof encrypted !== "string") return null;
  const parts = encrypted.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const key = getBroadcastPassEncryptionKey();
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export type BroadcastActor =
  | {
      kind: "user";
      userId: string;
      discordId: string | null;
      isAdmin: boolean;
      operatorLeagueIds: string[];
      casterLeagueIds: string[];
      isAllLeagues: boolean;
    }
  | {
      kind: "guest_pass";
      guestPassId: string;
      label: string;
      expiresAt: string;
      leagueId: string | null;
      isAdmin: false;
      operatorLeagueIds: [];
      casterLeagueIds: string[];
      isAllLeagues: boolean;
    };

export interface BroadcastActorResult {
  actor: BroadcastActor | null;
  auth: ServerAuthContext;
  invalidPassCookie: boolean;
}

export async function getBroadcastActor(): Promise<BroadcastActorResult> {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (auth.user) {
    const casterAccess = await getCasterLeagueIds(supabase, auth.discordId, auth);
    if (casterAccess.hasCasterAccess) {
      return {
        actor: {
          kind: "user",
          userId: auth.user.id,
          discordId: auth.discordId,
          isAdmin: auth.isAdmin,
          operatorLeagueIds: auth.operatorLeagueIds,
          casterLeagueIds: casterAccess.leagueIds,
          isAllLeagues: casterAccess.isAllLeagues,
        },
        auth,
        invalidPassCookie: false,
      };
    }
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(BROADCAST_PASS_COOKIE)?.value?.trim();
  if (!rawToken) {
    return { actor: null, auth, invalidPassCookie: false };
  }

  try {
    const service = createServiceClient();
    const tokenHash = hashBroadcastPassToken(rawToken);
    const { data: passRow } = await service
      .from("broadcast_guest_passes")
      .select("id, league_id, label, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (
      !passRow ||
      passRow.revoked_at ||
      new Date(passRow.expires_at).getTime() <= Date.now()
    ) {
      return { actor: null, auth, invalidPassCookie: true };
    }

    const leagueId = passRow.league_id ? String(passRow.league_id) : null;
    return {
      actor: {
        kind: "guest_pass",
        guestPassId: String(passRow.id),
        label: String(passRow.label || "Guest Caster"),
        expiresAt: String(passRow.expires_at),
        leagueId,
        isAdmin: false,
        operatorLeagueIds: [],
        casterLeagueIds: leagueId ? [leagueId] : [],
        isAllLeagues: leagueId === null,
      },
      auth,
      invalidPassCookie: false,
    };
  } catch {
    return { actor: null, auth, invalidPassCookie: true };
  }
}
