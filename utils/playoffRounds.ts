export type PlayoffRoundKey =
  | "play_in"
  | "ro16"
  | "quarterfinals"
  | "semifinals"
  | "third_place"
  | "finals"
  | "grand_finals";

export interface PlayoffRoundPreset {
  key: PlayoffRoundKey;
  label: string;
  order: number;
}

export const PLAYOFF_ROUND_PRESETS: readonly PlayoffRoundPreset[] = [
  { key: "play_in", label: "Play-In", order: 1 },
  { key: "ro16", label: "Round of 16", order: 2 },
  { key: "quarterfinals", label: "Quarterfinals", order: 3 },
  { key: "semifinals", label: "Semifinals", order: 4 },
  { key: "third_place", label: "Third Place", order: 5 },
  { key: "finals", label: "Finals", order: 6 },
  { key: "grand_finals", label: "Grand Finals", order: 7 },
] as const;

const PRESET_ORDER_MAP = new Map<PlayoffRoundKey, number>(
  PLAYOFF_ROUND_PRESETS.map((p) => [p.key, p.order])
);

/**
 * Parses a round label or match prefix (e.g. "Semifinals", "Semis1_A_B", "QF", "Grand Finals")
 * into a canonical PlayoffRoundKey for cross-source matching and chronological ordering.
 */
export function parsePlayoffRoundKey(
  label?: string | null
): PlayoffRoundKey | null {
  const raw = (label ?? "").trim().toLowerCase().replace(/_/g, " ");
  if (!raw) return null;

  // Check compound / specific names first before generic "final"
  if (/grand\s*-?\s*final|\bgf\d*\b/.test(raw)) return "grand_finals";
  if (/semi\s*-?\s*final|\bsemis?\d*\b|\bsf\d*\b/.test(raw)) return "semifinals";
  if (/quarter\s*-?\s*final|\bquarters?\d*\b|\bqf\d*\b/.test(raw))
    return "quarterfinals";
  if (/third\s*place|3rd\s*place|\bbronze\b/.test(raw)) return "third_place";
  if (/play\s*-?\s*in|\bpi\d*\b/.test(raw)) return "play_in";
  if (/round\s*of\s*16|\bro16\b/.test(raw)) return "ro16";
  if (/\bfinals?\d*\b|championship/.test(raw)) return "finals";

  return null;
}

export function isPlayoffLabel(label?: string | null): boolean {
  const raw = (label ?? "").trim().replace(/_/g, " ");
  if (!raw) return false;
  if (parsePlayoffRoundKey(raw) !== null) return true;
  return /(playoff|bracket|\bpo\d*\b|\bub\d*\b|\blb\d*\b|winners|losers|\b(?:upper|lower)\s*(?:r\d+|round|sf|qf|final|semi|quarter|bracket))/i.test(
    raw
  );
}

export function getPlayoffRoundOrder(
  label?: string | null,
  fallbackRoundNum?: number | null
): number {
  const key = parsePlayoffRoundKey(label);
  if (key) {
    const order = PRESET_ORDER_MAP.get(key);
    if (order !== undefined) return order * 10;
  }
  return fallbackRoundNum && Number.isFinite(fallbackRoundNum)
    ? fallbackRoundNum
    : 50;
}

export function suggestPlayoffRoundLabel(
  roundNumber: number,
  bracketFormat?: string | null
): string {
  if (bracketFormat === "8-team") {
    if (roundNumber === 1) return "Quarterfinals";
    if (roundNumber === 2) return "Semifinals";
    if (roundNumber === 3) return "Finals";
  } else {
    if (roundNumber === 1) return "Semifinals";
    if (roundNumber === 2) return "Finals";
  }
  return `Playoffs R${roundNumber}`;
}

export function playoffLabelsMatch(
  labelA?: string | null,
  labelB?: string | null
): boolean {
  const keyA = parsePlayoffRoundKey(labelA);
  const keyB = parsePlayoffRoundKey(labelB);
  if (keyA && keyB) return keyA === keyB;
  const normA = (labelA ?? "").trim().toLowerCase();
  const normB = (labelB ?? "").trim().toLowerCase();
  return Boolean(normA && normB && normA === normB);
}
