import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/utils/supabase/serverAuth";

export type AdminOrOperatorGuardResult =
  | {
      ok: true;
      auth: ServerAuthContext & { user: NonNullable<ServerAuthContext["user"]> };
      supabase: Awaited<ReturnType<typeof createClient>>;
    }
  | { ok: false; response: NextResponse };

/**
 * Shared route-handler guard enforcing authenticated, non-banned Site Admin
 * or League Operator access.
 */
export async function requireAdminOrOperator(opts?: {
  adminOnly?: boolean;
}): Promise<AdminOrOperatorGuardResult> {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (auth.isBanned) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Account suspended." },
        { status: 403 }
      ),
    };
  }
  if (opts?.adminOnly ? !auth.isAdmin : !auth.isAdmin && !auth.isOperator) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return {
    ok: true,
    auth: auth as ServerAuthContext & {
      user: NonNullable<ServerAuthContext["user"]>;
    },
    supabase,
  };
}

/**
 * Safely parses a JSON request body without silently swallowing malformed payloads.
 * Returns `null` when the body is empty or not valid JSON, logging a debug warning
 * only when the caller explicitly passes a route tag.
 */
export async function parseJsonBody<T>(
  req: Request,
  routeTag?: string
): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch (err) {
    if (routeTag) {
      console.warn(
        `[${routeTag}] invalid JSON body:`,
        err instanceof Error ? err.message : "parse failed"
      );
    }
    return null;
  }
}
