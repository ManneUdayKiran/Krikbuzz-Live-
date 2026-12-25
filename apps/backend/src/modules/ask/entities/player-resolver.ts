import type { AskSnapshotPlayer, AskSnapshotTeam } from '@krikbuzz/database';

export type PlayerResolutionResult =
  | { status: 'FOUND'; player: AskSnapshotPlayer }
  | { status: 'AMBIGUOUS'; requested: string; candidates: AskSnapshotPlayer[] }
  | { status: 'NOT_FOUND'; requested: string; suggestions: AskSnapshotPlayer[] }
  | { status: 'NONE' };

const VERIFIED_PLAYER_ALIASES: Record<string, string> = {
  sky: 'Suryakumar Yadav',
  surya: 'Suryakumar Yadav',
  hitman: 'Rohit Sharma',
  boom: 'Jasprit Bumrah',
  maxi: 'Glenn Maxwell',
};

function normalizeName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n]!;
}

export function resolvePlayerEntity(
  rawQuery: string | null | undefined,
  players: AskSnapshotPlayer[],
): PlayerResolutionResult {
  if (!rawQuery || rawQuery.trim().length === 0) {
    return { status: 'NONE' };
  }

  const requested = rawQuery.trim();
  const normalized = normalizeName(requested);
  if (!normalized) {
    return { status: 'NONE' };
  }

  // 1. Exact normalized full name
  const exactFull = players.filter((p) => normalizeName(p.name) === normalized);
  if (exactFull.length === 1) {
    return { status: 'FOUND', player: exactFull[0]! };
  }

  // 2. Exact short name
  const exactShort = players.filter((p) => normalizeName(p.shortName) === normalized);
  if (exactShort.length === 1) {
    return { status: 'FOUND', player: exactShort[0]! };
  }

  // 3. Verified curated nickname/alias strictly validated against active playing XI
  const aliasTarget = VERIFIED_PLAYER_ALIASES[normalized];
  if (aliasTarget) {
    const aliasMatch = players.filter((p) => normalizeName(p.name) === normalizeName(aliasTarget));
    if (aliasMatch.length === 1) {
      return { status: 'FOUND', player: aliasMatch[0]! };
    }
  }

  // 4. First-initial + surname (e.g. "V Kohli", "R Sharma")
  const tokens = normalized.split(' ');
  if (tokens.length === 2 && tokens[0]!.length === 1) {
    const initial = tokens[0]!;
    const surname = tokens[1]!;
    const initialMatches = players.filter((p) => {
      const parts = normalizeName(p.name).split(' ');
      const first = parts[0] ?? '';
      const last = parts[parts.length - 1] ?? '';
      return first.startsWith(initial) && last === surname;
    });
    if (initialMatches.length === 1) {
      return { status: 'FOUND', player: initialMatches[0]! };
    }
    if (initialMatches.length > 1) {
      return { status: 'AMBIGUOUS', requested, candidates: initialMatches };
    }
  }

  // 5. Exact unambiguous surname or first name match
  const partMatches = players.filter((p) => {
    const parts = normalizeName(p.name).split(' ');
    return parts.some((part) => part === normalized);
  });
  if (partMatches.length === 1) {
    return { status: 'FOUND', player: partMatches[0]! };
  }
  if (partMatches.length > 1) {
    return { status: 'AMBIGUOUS', requested, candidates: partMatches };
  }

  // 6. Bounded approximate matching for clarification suggestions ONLY (never silent substitution)
  const suggestions = players
    .filter((p) => {
      const parts = normalizeName(p.name).split(' ');
      const minDistance = Math.min(
        levenshtein(normalized, normalizeName(p.name)),
        ...parts.map((part) => levenshtein(normalized, part)),
      );
      return minDistance <= 2;
    })
    .slice(0, 3);

  return {
    status: 'NOT_FOUND',
    requested,
    suggestions,
  };
}

export function checkPlayerTeamPremiseMismatch(params: {
  player: AskSnapshotPlayer;
  team: AskSnapshotTeam | null;
  teams: [AskSnapshotTeam, AskSnapshotTeam];
}): { mismatch: boolean; actualTeam: AskSnapshotTeam } {
  const actualTeam = params.teams.find((t) => t.id === params.player.teamId) ?? params.teams[0];
  if (!params.team) {
    return { mismatch: false, actualTeam };
  }
  return {
    mismatch: params.player.teamId !== params.team.id,
    actualTeam,
  };
}
