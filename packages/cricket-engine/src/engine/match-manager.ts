import { MAX_WICKETS_PER_INNINGS } from '../constants/cricket.constants.js';
import type { EngineTeamInfo, MatchResultSummary } from '../types/match-state.types.js';

export function evaluateMatchResult(params: {
  firstBattingTeam: EngineTeamInfo;
  secondBattingTeam: EngineTeamInfo;
  firstInningsRuns: number;
  secondInningsRuns: number;
  secondInningsWickets: number;
}): MatchResultSummary {
  const {
    firstBattingTeam,
    secondBattingTeam,
    firstInningsRuns,
    secondInningsRuns,
    secondInningsWickets,
  } = params;

  if (secondInningsRuns > firstInningsRuns) {
    const wicketsRemaining = Math.max(1, MAX_WICKETS_PER_INNINGS - secondInningsWickets);
    return {
      winnerTeamId: secondBattingTeam.id,
      resultType: 'WIN',
      resultDescription: `${secondBattingTeam.name} won by ${wicketsRemaining} ${wicketsRemaining === 1 ? 'wicket' : 'wickets'}`,
    };
  }

  if (secondInningsRuns < firstInningsRuns) {
    const runMargin = firstInningsRuns - secondInningsRuns;
    return {
      winnerTeamId: firstBattingTeam.id,
      resultType: 'WIN',
      resultDescription: `${firstBattingTeam.name} won by ${runMargin} ${runMargin === 1 ? 'run' : 'runs'}`,
    };
  }

  return {
    winnerTeamId: null,
    resultType: 'TIE',
    resultDescription: 'Match tied',
  };
}
