import type { AskSnapshotTeam } from '@krikbuzz/database';

export type TeamResolutionResult =
  | { status: 'FOUND'; team: AskSnapshotTeam }
  | { status: 'NOT_IN_MATCH'; requested: string }
  | { status: 'NONE' };

const TEAM_ALIASES: Record<string, string[]> = {
  IND: ['india', 'ind', 'team india', 'indian team', 'bharat'],
  AUS: ['australia', 'aus', 'team australia', 'australian team', 'aussies'],
};

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveTeamEntity(
  rawTeam: string | null | undefined,
  teams: [AskSnapshotTeam, AskSnapshotTeam],
): TeamResolutionResult {
  if (!rawTeam || rawTeam.trim().length === 0) {
    return { status: 'NONE' };
  }

  const normalized = normalizeToken(rawTeam);
  if (!normalized) {
    return { status: 'NONE' };
  }

  for (const team of teams) {
    const teamNameNorm = normalizeToken(team.name);
    const shortNorm = normalizeToken(team.shortName);
    const countryNorm = normalizeToken(team.countryCode);

    if (normalized === teamNameNorm || normalized === shortNorm || normalized === countryNorm) {
      return { status: 'FOUND', team };
    }

    const aliases = TEAM_ALIASES[team.shortName.toUpperCase()] ?? [];
    if (aliases.includes(normalized)) {
      return { status: 'FOUND', team };
    }
  }

  return { status: 'NOT_IN_MATCH', requested: rawTeam.trim() };
}
