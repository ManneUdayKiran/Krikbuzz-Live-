import type { AskEvidence } from '@krikbuzz/shared';
import type { ClassificationSource, VerifiedFactPayload } from '../ask.types.js';

export function buildAskEvidence(
  fact: VerifiedFactPayload,
  classificationSource: ClassificationSource,
): AskEvidence {
  const scopeDesc = fact.oversLabel
    ? `${fact.scopeLabel} (through ${fact.oversLabel} overs)`
    : fact.scopeLabel;

  return {
    source: 'Recorded match deliveries',
    cycle: fact.cycle,
    snapshotSeq: fact.snapshotSeq,
    scope: scopeDesc,
    statistic: fact.statisticLabel,
    intent: fact.intent,
    answerType: fact.answerType,
    oversLabel: fact.oversLabel,
    classificationSource,
    updatedAt: fact.updatedAt,
  };
}

export function buildFollowUpSuggestions(fact: VerifiedFactPayload): string[] {
  if (fact.status === 'UNSUPPORTED' || fact.refusalCategory === 'PRIVATE_OR_SECURITY') {
    return [
      'Who is the top scorer?',
      'What is the current score?',
      'Who has taken the most wickets?',
    ];
  }

  if (fact.contextUpdate?.playerName) {
    const player = fact.contextUpdate.playerName;
    return [
      `How many sixes has ${player} hit?`,
      `What is ${player}'s strike rate?`,
      'What happened in the last over?',
    ];
  }

  switch (fact.intent) {
    case 'CURRENT_SCORE':
      return [
        'Who is the top scorer?',
        'What is the current partnership?',
        'What happened in the last over?',
      ];
    case 'TOP_SCORER':
      return [
        'Who has taken the most wickets?',
        'How many sixes have been hit?',
        'What is the current run rate?',
      ];
    case 'RUNS_REQUIRED':
    case 'TARGET':
      return [
        'What is the required run rate?',
        'How many balls are remaining?',
        'Who is the top scorer?',
      ];
    default:
      return [
        'What is the current score?',
        'Who is the top scorer?',
        'What happened in the last over?',
      ];
  }
}
