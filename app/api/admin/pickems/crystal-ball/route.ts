import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type {
  CrystalBallAnswerType,
  CrystalBallCategory,
  CrystalBallManualAnswer,
  CrystalBallMetricKey,
  CrystalBallPointsConfig,
  CrystalBallQuestion,
} from "@/types/database";
import { parseJsonBody, requireAdminOrOperator } from "@/utils/apiAuth";
import { assertSeasonOperatorAccess } from "@/utils/supabase/serverAuth";
import {
  buildCrystalBallPreset,
  type CrystalBallPresetKey,
} from "@/utils/pickemsCrystalBall";

export async function GET(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const { searchParams } = new URL(req.url);
  const seasonId = searchParams.get("seasonId")?.trim() ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;

  const access = await assertSeasonOperatorAccess(auth, supabase, seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let query = supabase
    .from("crystal_ball_questions")
    .select("*")
    .eq("season_id", access.season.id)
    .order("sort_order", { ascending: true });
  if (divisionId) {
    query = query.eq("division_id", divisionId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Failed to load Crystal Ball questions." },
      { status: 500 }
    );
  }
  return NextResponse.json({ questions: (data ?? []) as CrystalBallQuestion[] });
}

interface PostCrystalBallBody {
  seasonId?: string;
  divisionId?: string | null;
  applyPreset?: CrystalBallPresetKey;
  teamCount?: number;
  question?: {
    category: CrystalBallCategory;
    prompt: string;
    answer_type: CrystalBallAnswerType;
    stat_metric?: CrystalBallMetricKey | null;
    role_filter?: "Top" | "Jungle" | "Mid" | "Bot" | "Support" | null;
    points_config?: CrystalBallPointsConfig;
    sort_order?: number;
  };
}

export async function POST(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const body = await parseJsonBody<PostCrystalBallBody>(
    req,
    "api/admin/pickems/crystal-ball"
  );
  if (!body?.seasonId) {
    return NextResponse.json(
      { error: "seasonId is required." },
      { status: 400 }
    );
  }

  const access = await assertSeasonOperatorAccess(auth, supabase, body.seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  if (body.applyPreset) {
    if (
      body.applyPreset !== "scdl_standard" &&
      body.applyPreset !== "lol_esports_meta"
    ) {
      return NextResponse.json({ error: "Invalid preset." }, { status: 400 });
    }
    const templates = buildCrystalBallPreset(
      body.applyPreset,
      body.teamCount ?? 8
    );
    const rows = templates.map((t, idx) => ({
      season_id: access.season.id,
      division_id: body.divisionId ?? null,
      sort_order: idx + 1,
      category: t.category,
      prompt: t.prompt,
      answer_type: t.answer_type,
      stat_metric: t.stat_metric,
      role_filter: t.role_filter,
      points_config: t.points_config,
    }));

    const { data, error } = await supabase
      .from("crystal_ball_questions")
      .insert(rows)
      .select("*");
    if (error) {
      return NextResponse.json(
        { error: "Failed to create preset questions." },
        { status: 500 }
      );
    }

    revalidateTag("pickems-data");
    return NextResponse.json({
      questions: (data ?? []) as CrystalBallQuestion[],
    });
  }

  if (!body.question?.prompt?.trim()) {
    return NextResponse.json(
      { error: "question.prompt is required." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("crystal_ball_questions")
    .insert({
      season_id: access.season.id,
      division_id: body.divisionId ?? null,
      sort_order: body.question.sort_order ?? 99,
      category: body.question.category,
      prompt: body.question.prompt.trim().slice(0, 180),
      answer_type: body.question.answer_type,
      stat_metric: body.question.stat_metric ?? null,
      role_filter: body.question.role_filter ?? null,
      points_config: body.question.points_config ?? { exact: 2 },
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to add question." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");
  return NextResponse.json({ question: data as CrystalBallQuestion });
}

interface PutCrystalBallBody {
  seasonId?: string;
  questionId?: string;
  prompt?: string;
  manual_answer?: CrystalBallManualAnswer | null;
  is_locked?: boolean;
  points_config?: CrystalBallPointsConfig;
  sort_order?: number;
}

export async function PUT(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const body = await parseJsonBody<PutCrystalBallBody>(
    req,
    "api/admin/pickems/crystal-ball"
  );
  if (!body?.seasonId || !body?.questionId) {
    return NextResponse.json(
      { error: "seasonId and questionId are required." },
      { status: 400 }
    );
  }

  const access = await assertSeasonOperatorAccess(auth, supabase, body.seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof body.prompt === "string" && body.prompt.trim()) {
    patch.prompt = body.prompt.trim().slice(0, 180);
  }
  if (body.manual_answer !== undefined) {
    patch.manual_answer = body.manual_answer;
  }
  if (typeof body.is_locked === "boolean") {
    patch.is_locked = body.is_locked;
  }
  if (body.points_config !== undefined) {
    patch.points_config = body.points_config;
  }
  if (typeof body.sort_order === "number") {
    patch.sort_order = body.sort_order;
  }

  const { data, error } = await supabase
    .from("crystal_ball_questions")
    .update(patch)
    .eq("id", body.questionId)
    .eq("season_id", access.season.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to update question." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");
  return NextResponse.json({ question: data as CrystalBallQuestion });
}

export async function DELETE(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const { searchParams } = new URL(req.url);
  const seasonId = searchParams.get("seasonId")?.trim() ?? "";
  const questionId = searchParams.get("questionId")?.trim() ?? "";
  if (!seasonId || !questionId) {
    return NextResponse.json(
      { error: "seasonId and questionId are required." },
      { status: 400 }
    );
  }

  const access = await assertSeasonOperatorAccess(auth, supabase, seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { error } = await supabase
    .from("crystal_ball_questions")
    .delete()
    .eq("id", questionId)
    .eq("season_id", access.season.id);

  if (error) {
    return NextResponse.json(
      { error: "Failed to delete question." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");
  return NextResponse.json({ ok: true });
}
