import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/utils/supabase/server";

export const loadCachedPublicBrowseMeta = unstable_cache(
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
  },
  ["public-browse-meta-v1"],
  { revalidate: 900, tags: ["public-stats", "app-settings", "browse-content"] }
);

export const loadCachedTeamHubPublicData = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    const [{ data: seasons }, { data: divisions }, { data: teams }, matchesRes] =
      await Promise.all([
        supabase
          .from("seasons")
          .select("*, leagues ( id, name, short_name, slug, logo_url )")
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
  },
  ["team-hub-public-data-v1"],
  { revalidate: 300, tags: ["public-stats", "app-settings"] }
);

export const loadCachedDivisionThemes = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("division_themes")
      .select("*")
      .order("name");
    return data ?? [];
  },
  ["division-themes-v1"],
  { revalidate: 1800, tags: ["public-stats", "app-settings"] }
);
