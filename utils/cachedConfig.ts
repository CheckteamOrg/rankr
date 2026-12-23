import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";

export const loadCachedPublicBrowseMeta = async () =>
  getOrComputeMemory(
    "all",
    {
      namespace: "public-browse-meta",
      ttlMs: 1_800_000,
      maxEntries: 1,
      tags: ["public-stats", "app-settings", "browse-content"],
    },
    async () => {
      const supabase = createPublicClient();
      const [{ data: seasons }, { data: divisions }, { data: editions }] =
        await Promise.all([
          supabase
            .from("seasons")
            .select("*, leagues ( * )")
            .order("created_at", { ascending: false }),
          supabase.from("divisions").select("*").order("name"),
          supabase
            .from("editions")
            .select("*")
            .order("sort_order", { ascending: true }),
        ]);
      return {
        seasons: seasons ?? [],
        divisions: divisions ?? [],
        editions: editions ?? [],
      };
    }
  );

export const loadCachedTeamHubPublicData = async () =>
  getOrComputeMemory(
    "all",
    {
      namespace: "team-hub-public-data",
      ttlMs: 900_000,
      maxEntries: 1,
      tags: ["public-stats", "app-settings"],
    },
    async () => {
      const supabase = createPublicClient();
      const [{ data: seasons }, { data: divisions }, { data: teams }, matchesRes] =
        await Promise.all([
          supabase
            .from("seasons")
            .select("*, leagues ( id, name, short_name, slug, logo_url, theme_key )")
            .order("is_active", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase.from("divisions").select("*").order("name"),
          supabase
            .from("teams")
            .select("*")
            .eq("is_active", true)
            .order("default_order", { ascending: true }),
          supabase
            .from("season_matches")
            .select("*")
            .order("round_number", { ascending: true }),
        ]);
      return {
        seasons: seasons ?? [],
        divisions: divisions ?? [],
        teams: teams ?? [],
        matches: !matchesRes.error ? (matchesRes.data ?? []) : [],
      };
    }
  );

export const loadCachedDivisionThemes = async () =>
  getOrComputeMemory(
    "all",
    {
      namespace: "division-themes",
      ttlMs: 3_600_000,
      maxEntries: 1,
      tags: ["public-stats", "app-settings"],
    },
    async () => {
      const supabase = createPublicClient();
      const { data } = await supabase
        .from("division_themes")
        .select("*")
        .order("name");
      return data ?? [];
    }
  );
