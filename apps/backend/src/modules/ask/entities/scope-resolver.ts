import type { AskScope, AskStructuredIntent } from '@krikbuzz/shared';
import type { AskMatchSnapshot, AskSnapshotInnings, AskSnapshotTeam } from '@krikbuzz/database';

export interface ResolvedMatchScope {
  targetCycleScope: 'CURRENT_CYCLE' | 'PREVIOUS_CYCLE';
  effectiveScope: AskScope;
  scopeLabel: string;
  selectedInnings: AskSnapshotInnings | null;
  cycleInnings: AskSnapshotInnings[];
  unavailableReason?: string;
}

export function resolveMatchScope(params: {
  snapshot: AskMatchSnapshot;
  structuredIntent: AskStructuredIntent;
  resolvedTeam: AskSnapshotTeam | null;
}): ResolvedMatchScope {
  const { snapshot, structuredIntent, resolvedTeam } = params;
  const cycle = snapshot.cycle;

  if (
    structuredIntent.scope === 'PREVIOUS_MATCH' ||
    structuredIntent.intent === 'PREVIOUS_MATCH_RESULT'
  ) {
    return {
      targetCycleScope: 'PREVIOUS_CYCLE',
      effectiveScope: 'PREVIOUS_MATCH',
      scopeLabel: cycle ? `Previous match (Cycle #${cycle.cycleNumber})` : 'Previous match',
      selectedInnings: cycle?.innings[cycle.innings.length - 1] ?? null,
      cycleInnings: cycle?.innings ?? [],
    };
  }

  const allInnings = cycle?.innings ?? [];
  const firstInnings = allInnings.find((i) => i.inningsNumber === 1) ?? null;
  const secondInnings = allInnings.find((i) => i.inningsNumber === 2) ?? null;
  const activeInnings =
    allInnings.find((i) => i.status === 'LIVE') ??
    (cycle ? allInnings.find((i) => i.inningsNumber === cycle.currentInningsNumber) : undefined) ??
    allInnings[allInnings.length - 1] ??
    null;

  if (structuredIntent.innings === 1 || structuredIntent.scope === 'FIRST_INNINGS') {
    return {
      targetCycleScope: 'CURRENT_CYCLE',
      effectiveScope: 'FIRST_INNINGS',
      scopeLabel: '1st innings (current match)',
      selectedInnings: firstInnings,
      cycleInnings: allInnings,
      unavailableReason: !firstInnings ? 'The 1st innings has not started yet.' : undefined,
    };
  }

  if (structuredIntent.innings === 2 || structuredIntent.scope === 'SECOND_INNINGS') {
    return {
      targetCycleScope: 'CURRENT_CYCLE',
      effectiveScope: 'SECOND_INNINGS',
      scopeLabel: '2nd innings (current match)',
      selectedInnings: secondInnings,
      cycleInnings: allInnings,
      unavailableReason:
        !secondInnings || secondInnings.status === 'NOT_STARTED'
          ? 'The 2nd innings has not started yet.'
          : undefined,
    };
  }

  if (resolvedTeam) {
    const teamBattingInnings = allInnings.find((i) => i.battingTeamId === resolvedTeam.id) ?? null;
    const teamScopedIntents = new Set([
      'CURRENT_SCORE',
      'VERIFY_TEAM_SCORE',
      'POWERPLAY_SCORE',
      'SCORE_AFTER_OVERS',
      'OVERS_COMPLETED',
      'CURRENT_RUN_RATE',
      'TOTAL_BOUNDARIES',
      'TOTAL_FOURS',
      'TOTAL_SIXES',
      'TOTAL_EXTRAS',
      'EXTRAS_BREAKDOWN',
      'TOTAL_WIDES',
      'TOTAL_NO_BALLS',
      'TOTAL_DOT_BALLS',
      'FALL_OF_WICKETS',
    ]);
    if (teamScopedIntents.has(structuredIntent.intent)) {
      if (!teamBattingInnings || teamBattingInnings.status === 'NOT_STARTED') {
        return {
          targetCycleScope: 'CURRENT_CYCLE',
          effectiveScope: 'CURRENT_MATCH',
          scopeLabel: `${resolvedTeam.name} innings`,
          selectedInnings: teamBattingInnings,
          cycleInnings: allInnings,
          unavailableReason: `${resolvedTeam.name} have not batted yet in this match.`,
        };
      }
      return {
        targetCycleScope: 'CURRENT_CYCLE',
        effectiveScope: teamBattingInnings.inningsNumber === 1 ? 'FIRST_INNINGS' : 'SECOND_INNINGS',
        scopeLabel: `${resolvedTeam.name} innings (${teamBattingInnings.inningsNumber === 1 ? '1st' : '2nd'} innings)`,
        selectedInnings: teamBattingInnings,
        cycleInnings: allInnings,
      };
    }
  }

  if (structuredIntent.scope === 'CURRENT_INNINGS') {
    return {
      targetCycleScope: 'CURRENT_CYCLE',
      effectiveScope: 'CURRENT_INNINGS',
      scopeLabel: activeInnings
        ? `Current innings (${activeInnings.inningsNumber === 1 ? '1st' : '2nd'} innings)`
        : 'Current innings',
      selectedInnings: activeInnings,
      cycleInnings: allInnings,
    };
  }

  if (structuredIntent.scope === 'SPECIFIC_OVER' || structuredIntent.intent === 'SPECIFIC_OVER') {
    return {
      targetCycleScope: 'CURRENT_CYCLE',
      effectiveScope: 'SPECIFIC_OVER',
      scopeLabel: activeInnings
        ? `Over ${structuredIntent.over ?? ''} (${activeInnings.inningsNumber === 1 ? '1st' : '2nd'} innings)`
        : 'Selected over',
      selectedInnings: activeInnings,
      cycleInnings: allInnings,
    };
  }

  return {
    targetCycleScope: 'CURRENT_CYCLE',
    effectiveScope: 'CURRENT_MATCH',
    scopeLabel: cycle ? `Current match (Cycle #${cycle.cycleNumber})` : 'Current match',
    selectedInnings: activeInnings,
    cycleInnings: allInnings,
  };
}
