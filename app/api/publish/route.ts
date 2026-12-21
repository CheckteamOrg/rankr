import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { getRequestOrigin } from "@/utils/auth-allowlist";
import { handleBlogPublish } from "@/utils/publish/blog";
import {
  handlePublishDelete,
  handlePublishPatch,
} from "@/utils/publish/mutations";
import { handleOverlaysPublish } from "@/utils/publish/overlays";
import type { PublishRequestBody } from "@/utils/publish/permissions";
import { handleRankingOrTierPublish } from "@/utils/publish/rankings";
import { createClient, tryCreateServiceClient } from "@/utils/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminDb = tryCreateServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server publish configuration is incomplete." },
      { status: 500 }
    );
  }

  const body = await parseJsonBody<PublishRequestBody>(request, "publish/post");
  if (!body || !("kind" in body)) {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const origin = getRequestOrigin(request);
  const now = new Date().toISOString();

  if (body.kind === "overlays") {
    return handleOverlaysPublish({
      adminDb,
      userId: user.id,
      origin,
      now,
      body,
    });
  }

  if (body.kind === "blog") {
    return handleBlogPublish({
      adminDb,
      userId: user.id,
      origin,
      now,
      body,
    });
  }

  return handleRankingOrTierPublish({
    adminDb,
    userId: user.id,
    origin,
    now,
    body,
  });
}

export async function DELETE(request: Request) {
  return handlePublishDelete(request);
}

export async function PATCH(request: Request) {
  return handlePublishPatch(request);
}
