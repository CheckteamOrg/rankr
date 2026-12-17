CREATE OR REPLACE FUNCTION public.get_solo_champ_counts(p_player_keys text[])
RETURNS TABLE (
  player_key text,
  champion_name text,
  team_position text,
  games integer,
  wins integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    r.player_key,
    m->>'championName' AS champion_name,
    COALESCE(NULLIF(UPPER(m->>'teamPosition'), ''), 'UNKNOWN') AS team_position,
    COUNT(*)::integer AS games,
    COUNT(*) FILTER (WHERE (m->>'win')::boolean)::integer AS wins
  FROM public.riot_player_stats r,
       jsonb_array_elements(COALESCE(r.matches, '[]'::jsonb)) AS m
  WHERE r.player_key = ANY(p_player_keys)
    AND m->>'championName' IS NOT NULL
  GROUP BY r.player_key, m->>'championName', COALESCE(NULLIF(UPPER(m->>'teamPosition'), ''), 'UNKNOWN');
$$;

GRANT EXECUTE ON FUNCTION public.get_solo_champ_counts(text[]) TO anon, authenticated, service_role;
