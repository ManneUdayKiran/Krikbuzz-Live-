import type { InningsSummaryFacts } from './summary.types.js';
import { selectThreeHighlights } from './highlight-selector.js';

export function buildDeterministicSummary(facts: InningsSummaryFacts): {
  summary: string;
  highlights: [string, string, string];
  candidateIds: [string, string, string];
} {
  let summary: string;
  if (facts.inningsNumber === 1) {
    summary = `${facts.battingTeamName} posted ${facts.runs}/${facts.wickets} in ${facts.overs} overs, setting ${facts.bowlingTeamName} a target of ${facts.runs + 1} runs.`;
  } else if (facts.matchResultDescription) {
    summary = `${facts.battingTeamName} closed on ${facts.runs}/${facts.wickets} in ${facts.overs} overs; ${facts.matchResultDescription}.`;
  } else if (facts.completionReason === 'TARGET_CHASED' && facts.target !== null) {
    summary = `${facts.battingTeamName} reached ${facts.runs}/${facts.wickets} in ${facts.overs} overs to complete the chase of ${facts.target}.`;
  } else {
    summary = `${facts.battingTeamName} finished their second innings on ${facts.runs}/${facts.wickets} after ${facts.overs} overs.`;
  }

  const chosen = selectThreeHighlights(facts);
  return {
    summary,
    highlights: [chosen[0].defaultText, chosen[1].defaultText, chosen[2].defaultText],
    candidateIds: [chosen[0].candidateId, chosen[1].candidateId, chosen[2].candidateId],
  };
}
