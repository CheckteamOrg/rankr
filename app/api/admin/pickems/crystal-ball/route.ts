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
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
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
  copyFromDivisionId?: string | null;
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

  if (body.copyFromDivisionId) {
    const targetDivId = body.divisionId ?? null;
    const sourceDivId = body.copyFromDivisionId;
    if (sourceDivId === targetDivId) {
      return NextResponse.json(
        { error: "Source and target divisions must be different." },
        { status: 400 }
      );
    }
    let existingQuery = supabase
      .from("crystal_ball_questions")
      .select("id, prompt, stat_metric, sort_order")
      .eq("season_id", access.season.id);
    existingQuery = targetDivId
      ? existingQuery.eq("division_id", targetDivId)
      : existingQuery.is("division_id", null);

    const [sourceRes, existingRes] = await Promise.all([
      supabase
        .from("crystal_ball_questions")
        .select("*")
        .eq("season_id", access.season.id)
        .eq("division_id", sourceDivId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      existingQuery,
    ]);

    if (sourceRes.error) {
      return NextResponse.json(
        { error: "Failed to load source division questions." },
        { status: 500 }
      );
    }

    const existingRows = existingRes.data ?? [];
    const existingPrompts = new Set(
      existingRows.map((r) => String(r.prompt ?? "").trim().toLowerCase())
    );
    const existingMetrics = new Set(
      existingRows
        .map((r) => (r.stat_metric ? String(r.stat_metric) : ""))
        .filter(Boolean)
    );
    const maxSort = existingRows.reduce(
      (max, r) => Math.max(max, Number(r.sort_order) || 0),
      0
    );

    const toCopy = ((sourceRes.data ?? []) as CrystalBallQuestion[]).filter(
      (q) => {
        if (existingPrompts.has(q.prompt.trim().toLowerCase())) return false;
        if (q.stat_metric && existingMetrics.has(q.stat_metric)) return false;
        return true;
      }
    );

    if (toCopy.length === 0) {
      return NextResponse.json({ questions: [], skippedDuplicates: true });
    }

    const rows = toCopy.map((q, idx) => ({
      season_id: access.season.id,
      division_id: targetDivId,
      sort_order: maxSort + idx + 1,
      category: q.category,
      prompt: q.prompt,
      answer_type: q.answer_type,
      stat_metric: q.stat_metric,
      role_filter: q.role_filter,
      points_config: q.points_config,
    }));

    const { data, error } = await supabase
      .from("crystal_ball_questions")
      .insert(rows)
      .select("*");
    if (error) {
      return NextResponse.json(
        { error: "Failed to import questions from division." },
        { status: 500 }
      );
    }

    revalidateTag("pickems-data");
    return NextResponse.json({
      questions: (data ?? []) as CrystalBallQuestion[],
    });
  }

  if (body.applyPreset) {
    if (
      body.applyPreset !== "rankr_preset" &&
      body.applyPreset !== "rankr_no_stats" &&
      body.applyPreset !== "scdl_standard" &&
      body.applyPreset !== "lol_esports_meta"
    ) {
      return NextResponse.json({ error: "Invalid preset." }, { status: 400 });
    }
    const divisionId = body.divisionId ?? null;
    let existingQuery = supabase
      .from("crystal_ball_questions")
      .select("id, prompt, stat_metric, sort_order")
      .eq("season_id", access.season.id);
    existingQuery = divisionId
      ? existingQuery.eq("division_id", divisionId)
      : existingQuery.is("division_id", null);
    const { data: existingRows } = await existingQuery;

    const existingPrompts = new Set(
      (existingRows ?? []).map((r) => String(r.prompt ?? "").trim().toLowerCase())
    );
    const existingMetrics = new Set(
      (existingRows ?? [])
        .map((r) => (r.stat_metric ? String(r.stat_metric) : ""))
        .filter(Boolean)
    );
    const maxSort = (existingRows ?? []).reduce(
      (max, r) => Math.max(max, Number(r.sort_order) || 0),
      0
    );

    const templates = buildCrystalBallPreset(
      body.applyPreset,
      body.teamCount ?? 8
    ).filter((t) => {
      if (existingPrompts.has(t.prompt.trim().toLowerCase())) return false;
      if (t.stat_metric && existingMetrics.has(t.stat_metric)) return false;
      return true;
    });

    if (templates.length === 0) {
      return NextResponse.json({ questions: [], skippedDuplicates: true });
    }

    const rows = templates.map((t, idx) => ({
      season_id: access.season.id,
      division_id: divisionId,
      sort_order: maxSort + idx + 1,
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
  divisionId?: string | null;
  lockAll?: boolean;
  reorderIds?: string[];
  prompt?: string;
  stat_metric?: CrystalBallMetricKey | null;
  role_filter?: "Top" | "Jungle" | "Mid" | "Bot" | "Support" | null;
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

  // Bulk reorder questions in the season
  if (Array.isArray(body.reorderIds) && body.reorderIds.length > 0) {
    const cleanIds = body.reorderIds
      .map((id) => String(id ?? "").trim())
      .filter(Boolean);
    const nowIso = new Date().toISOString();
    const results = await Promise.all(
      cleanIds.map((id, idx) =>
        supabase
          .from("crystal_ball_questions")
          .update({ sort_order: idx + 1, updated_at: nowIso })
          .eq("id", id)
          .eq("season_id", access.season.id)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json(
        { error: "Failed to save question order." },
        { status: 500 }
      );
    }
    revalidateTag("pickems-data");
    return NextResponse.json({ ok: true });
  }

  // Bulk lock/unlock all questions in the season (or active division)
  if (typeof body.lockAll === "boolean") {
    let bulkQuery = supabase
      .from("crystal_ball_questions")
      .update({
        is_locked: body.lockAll,
        updated_at: new Date().toISOString(),
      })
      .eq("season_id", access.season.id);
    if (body.divisionId !== undefined) {
      bulkQuery = body.divisionId
        ? bulkQuery.eq("division_id", body.divisionId)
        : bulkQuery.is("division_id", null);
    }
    const { data, error } = await bulkQuery
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) {
      return NextResponse.json(
        { error: "Failed to update question locks." },
        { status: 500 }
      );
    }
    revalidateTag("pickems-data");
    return NextResponse.json({
      questions: (data ?? []) as CrystalBallQuestion[],
    });
  }

  if (!body.questionId) {
    return NextResponse.json(
      { error: "questionId is required." },
      { status: 400 }
    );
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof body.prompt === "string" && body.prompt.trim()) {
    patch.prompt = body.prompt.trim().slice(0, 180);
  }
  if (body.stat_metric !== undefined) {
    patch.stat_metric = body.stat_metric || null;
  }
  if (body.role_filter !== undefined) {
    patch.role_filter = body.role_filter || null;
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
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const deleteAll = searchParams.get("deleteAll") === "true";
  const preset = searchParams.get("preset")?.trim() ?? "";

  if (!seasonId) {
    return NextResponse.json(
      { error: "seasonId is required." },
      { status: 400 }
    );
  }

  const access = await assertSeasonOperatorAccess(auth, supabase, seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  if (deleteAll) {
    let delQuery = supabase
      .from("crystal_ball_questions")
      .delete()
      .eq("season_id", access.season.id);
    delQuery = divisionId
      ? delQuery.eq("division_id", divisionId)
      : delQuery.is("division_id", null);
    const { error } = await delQuery;
    if (error) {
      return NextResponse.json(
        { error: "Failed to delete questions." },
        { status: 500 }
      );
    }
    revalidateTag("pickems-data");
    return NextResponse.json({ ok: true, deletedAll: true });
  }

  if (
    preset === "rankr_preset" ||
    preset === "rankr_no_stats" ||
    preset === "scdl_standard" ||
    preset === "lol_esports_meta"
  ) {
    const targetTemplates =
      preset === "rankr_preset"
        ? buildCrystalBallPreset("rankr_preset", 8)
        : preset === "rankr_no_stats"
        ? buildCrystalBallPreset("rankr_no_stats", 8)
        : preset === "scdl_standard"
        ? buildCrystalBallPreset("scdl_standard", 8)
        : buildCrystalBallPreset("lol_esports_meta", 8).filter(
            (t) => t.category === "champion_meta"
          );
    const targetMetrics = new Set(
      targetTemplates.map((t) => t.stat_metric).filter(Boolean) as string[]
    );
    const targetPrompts = new Set(
      targetTemplates.map((t) => t.prompt.trim().toLowerCase())
    );

    let listQuery = supabase
      .from("crystal_ball_questions")
      .select("id, prompt, stat_metric")
      .eq("season_id", access.season.id);
    listQuery = divisionId
      ? listQuery.eq("division_id", divisionId)
      : listQuery.is("division_id", null);
    const { data: rows } = await listQuery;

    const idsToDelete = (rows ?? [])
      .filter(
        (r) =>
          (r.stat_metric && targetMetrics.has(String(r.stat_metric))) ||
          targetPrompts.has(String(r.prompt ?? "").trim().toLowerCase())
      )
      .map((r) => String(r.id));

    if (idsToDelete.length > 0) {
      const { error } = await supabase
        .from("crystal_ball_questions")
        .delete()
        .in("id", idsToDelete)
        .eq("season_id", access.season.id);
      if (error) {
        return NextResponse.json(
          { error: "Failed to remove preset questions." },
          { status: 500 }
        );
      }
      revalidateTag("pickems-data");
    }
    return NextResponse.json({ ok: true, deletedIds: idsToDelete });
  }

  if (!questionId) {
    return NextResponse.json(
      { error: "questionId is required." },
      { status: 400 }
    );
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
