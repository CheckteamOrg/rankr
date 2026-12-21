import type { PlayoffBracketMatchSlot } from "@/types/database";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";
import type { PlayoffSeriesMatchup } from "@/utils/leagueStats";

export interface ResolvedBracketSide {
  teamId: string | null;
  name: string;
  logo: string | null;
  seed: number | null;
  wins: number | null;
  won: boolean;
  isPlaceholder?: boolean;
}

export interface ResolvedBracketCard {
  key: string;
  label?: string;
  sideA: ResolvedBracketSide;
  sideB: ResolvedBracketSide;
}

export interface BracketRoundGroup {
  roundLabel: string;
  roundOrder: number;
  cards: ResolvedBracketCard[];
}

export function buildOverlayBracketRounds(
  payload: Pick<
    BroadcastOverlayPayload,
    "playoffBracket" | "playoffSeries" | "standings"
  >
): {
  upperRounds: BracketRoundGroup[];
  lowerRounds: BracketRoundGroup[];
  isDoubleElim: boolean;
} {
  const { playoffBracket, playoffSeries, standings } = payload;
  const isDoubleElim = Boolean(
    playoffBracket?.matches.some((m) => m.bracketSide === "lower")
  );

  if (playoffBracket && playoffBracket.matches.length > 0) {
    const teamLookup = new Map<
      string,
      {
        teamId: string;
        teamName: string;
        logoUrl: string | null;
        seed: number | null;
      }
    >();
    for (const sd of playoffBracket.seeds) {
      teamLookup.set(sd.teamId, {
        teamId: sd.teamId,
        teamName: sd.teamName,
        logoUrl: sd.logoUrl ?? null,
        seed: sd.seed,
      });
    }
    for (const t of standings) {
      const existing = teamLookup.get(t.teamId);
      teamLookup.set(t.teamId, {
        teamId: t.teamId,
        teamName: t.teamName,
        logoUrl: t.logoUrl ?? existing?.logoUrl ?? null,
        seed: existing?.seed ?? t.seed ?? null,
      });
    }

    const matchById = new Map<string, PlayoffBracketMatchSlot>(
      playoffBracket.matches.map((m) => [m.id, m])
    );
    const sidePriority = (s?: "upper" | "lower" | "grand_finals") =>
      s === "lower" ? 1 : s === "grand_finals" ? 2 : 0;
    const sortedSlots = [...playoffBracket.matches].sort(
      (a, b) =>
        sidePriority(a.bracketSide) - sidePriority(b.bracketSide) ||
        a.roundOrder - b.roundOrder
    );

    type ResolvedEntry = {
      teamId: string | null;
      teamName: string;
      logoUrl: string | null;
      seed: number | null;
    };
    const winnerByMatchId = new Map<string, ResolvedEntry>();
    const loserByMatchId = new Map<string, ResolvedEntry>();
    const upperMap = new Map<string, BracketRoundGroup>();
    const lowerMap = new Map<string, BracketRoundGroup>();

    const resolveSide = (
      directTeamId: string | null | undefined,
      directSeed: number | null | undefined,
      sourceMatchId: string | null | undefined,
      loserSourceMatchId: string | null | undefined
    ) => {
      if (directTeamId) {
        const info = teamLookup.get(directTeamId);
        return {
          teamId: directTeamId,
          name: info?.teamName ?? directTeamId,
          logo: info?.logoUrl ?? null,
          seed: directSeed ?? info?.seed ?? null,
          isPlaceholder: false,
        };
      }
      if (sourceMatchId) {
        const prev = winnerByMatchId.get(sourceMatchId);
        if (prev) {
          return {
            teamId: prev.teamId,
            name: prev.teamName,
            logo: prev.logoUrl,
            seed: prev.seed,
            isPlaceholder: false,
          };
        }
        const lbl = matchById.get(sourceMatchId)?.label ?? "Prev Match";
        return {
          teamId: null,
          name: `Winner of ${lbl}`,
          logo: null,
          seed: null,
          isPlaceholder: true,
        };
      }
      if (loserSourceMatchId) {
        const prev = loserByMatchId.get(loserSourceMatchId);
        if (prev) {
          return {
            teamId: prev.teamId,
            name: prev.teamName,
            logo: prev.logoUrl,
            seed: prev.seed,
            isPlaceholder: false,
          };
        }
        const lbl = matchById.get(loserSourceMatchId)?.label ?? "Prev Match";
        return {
          teamId: null,
          name: `Loser of ${lbl}`,
          logo: null,
          seed: null,
          isPlaceholder: true,
        };
      }
      return {
        teamId: null,
        name: "TBD",
        logo: null,
        seed: directSeed ?? null,
        isPlaceholder: true,
      };
    };

    const matchesSide = (
      side: { teamId: string | null; name: string },
      seriesTeamId: string | null,
      seriesTeamName: string
    ) =>
      Boolean(side.teamId && seriesTeamId && side.teamId === seriesTeamId) ||
      side.name.trim().toLowerCase() === seriesTeamName.trim().toLowerCase();

    for (const slot of sortedSlots) {
      const resA = resolveSide(
        slot.teamAId,
        slot.teamASeed,
        slot.sourceMatchA,
        slot.loserSourceMatchA
      );
      const resB = resolveSide(
        slot.teamBId,
        slot.teamBSeed,
        slot.sourceMatchB,
        slot.loserSourceMatchB
      );

      let matched: PlayoffSeriesMatchup | null = null;
      if (!resA.isPlaceholder && !resB.isPlaceholder) {
        matched =
          playoffSeries.find(
            (s) =>
              (matchesSide(resA, s.teamAId, s.teamAName) &&
                matchesSide(resB, s.teamBId, s.teamBName)) ||
              (matchesSide(resA, s.teamBId, s.teamBName) &&
                matchesSide(resB, s.teamAId, s.teamAName))
          ) ?? null;
      }

      let winsA: number | null = null;
      let winsB: number | null = null;
      let wonA = false;
      let wonB = false;

      if (matched) {
        const aIsSeriesA = matchesSide(resA, matched.teamAId, matched.teamAName);
        winsA = aIsSeriesA ? matched.teamAWins : matched.teamBWins;
        winsB = aIsSeriesA ? matched.teamBWins : matched.teamAWins;
        if (matched.winnerTeamName) {
          const wLower = matched.winnerTeamName.trim().toLowerCase();
          wonA = wLower === resA.name.trim().toLowerCase();
          wonB = wLower === resB.name.trim().toLowerCase();
          if (wonA) {
            winnerByMatchId.set(slot.id, {
              teamId: resA.teamId,
              teamName: resA.name,
              logoUrl: resA.logo,
              seed: resA.seed,
            });
            loserByMatchId.set(slot.id, {
              teamId: resB.teamId,
              teamName: resB.name,
              logoUrl: resB.logo,
              seed: resB.seed,
            });
          } else if (wonB) {
            winnerByMatchId.set(slot.id, {
              teamId: resB.teamId,
              teamName: resB.name,
              logoUrl: resB.logo,
              seed: resB.seed,
            });
            loserByMatchId.set(slot.id, {
              teamId: resA.teamId,
              teamName: resA.name,
              logoUrl: resA.logo,
              seed: resA.seed,
            });
          }
        }
      }

      const targetMap = slot.bracketSide === "lower" ? lowerMap : upperMap;
      const bucket = targetMap.get(slot.roundLabel) ?? {
        roundLabel: slot.roundLabel,
        roundOrder: slot.roundOrder,
        cards: [],
      };
      bucket.cards.push({
        key: slot.id,
        label: slot.label,
        sideA: { ...resA, wins: winsA, won: wonA },
        sideB: { ...resB, wins: winsB, won: wonB },
      });
      targetMap.set(slot.roundLabel, bucket);
    }

    return {
      upperRounds: [...upperMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      ),
      lowerRounds: [...lowerMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      ),
      isDoubleElim,
    };
  }

  if (playoffSeries.length > 0) {
    const roundsMap = new Map<string, BracketRoundGroup>();
    for (const m of playoffSeries) {
      const existing = roundsMap.get(m.roundLabel) ?? {
        roundLabel: m.roundLabel,
        roundOrder: m.roundOrder,
        cards: [],
      };
      const aWon =
        m.winnerTeamName?.toLowerCase() === m.teamAName.toLowerCase();
      const bWon =
        m.winnerTeamName?.toLowerCase() === m.teamBName.toLowerCase();
      existing.cards.push({
        key: m.seriesKey,
        label: m.roundLabel,
        sideA: {
          teamId: m.teamAId,
          name: m.teamAName,
          logo: m.teamALogoUrl,
          seed: m.teamASeed,
          wins: m.teamAWins,
          won: aWon,
        },
        sideB: {
          teamId: m.teamBId,
          name: m.teamBName,
          logo: m.teamBLogoUrl,
          seed: m.teamBSeed,
          wins: m.teamBWins,
          won: bWon,
        },
      });
      roundsMap.set(m.roundLabel, existing);
    }
    return {
      upperRounds: [...roundsMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      ),
      lowerRounds: [],
      isDoubleElim: false,
    };
  }

  return { upperRounds: [], lowerRounds: [], isDoubleElim: false };
}
