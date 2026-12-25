import type { AskStructuredIntent } from '@krikbuzz/shared';
import type { AskContextData, NormalizedQuestion } from '../ask.types.js';

export interface ReferenceResolutionOutcome {
  intent: AskStructuredIntent;
  clarificationNeeded?: {
    message: string;
  };
}

export function resolveFollowUpReferences(params: {
  structuredIntent: AskStructuredIntent;
  normalized: NormalizedQuestion;
  context: AskContextData | null;
  currentCycleNumber: number | null;
}): ReferenceResolutionOutcome {
  const { structuredIntent, normalized, context, currentCycleNumber } = params;
  const resultIntent: AskStructuredIntent = { ...structuredIntent };

  // Invalidate cross-cycle conversational context strictly
  const validContext =
    context && (currentCycleNumber === null || context.cycleNumber === currentCycleNumber)
      ? context
      : null;

  const needsPlayer =
    resultIntent.intent.startsWith('PLAYER_') ||
    resultIntent.intent === 'VERIFY_PLAYER_RUNS' ||
    resultIntent.intent === 'VERIFY_PLAYER_MILESTONE';

  if ((resultIntent.followUp || normalized.hasPronounReference) && !resultIntent.player) {
    if (!validContext) {
      if (needsPlayer || resultIntent.intent === 'CLARIFICATION_REQUIRED') {
        return {
          intent: resultIntent,
          clarificationNeeded: {
            message: 'Which player would you like to know about?',
          },
        };
      }
    } else if (validContext.lastQuestionHadJointLeaders) {
      return {
        intent: resultIntent,
        clarificationNeeded: {
          message:
            'The previous question returned joint leaders. Which player would you like details for?',
        },
      };
    } else if (validContext.lastPlayerName) {
      resultIntent.player = validContext.lastPlayerName;
      resultIntent.followUp = true;
    } else if (needsPlayer || resultIntent.intent === 'CLARIFICATION_REQUIRED') {
      return {
        intent: resultIntent,
        clarificationNeeded: {
          message: 'Which player would you like to know about?',
        },
      };
    }
  }

  if (
    (resultIntent.intent === 'COMPARE_BATTERS' || resultIntent.intent === 'COMPARE_BOWLERS') &&
    (!resultIntent.player || !resultIntent.secondPlayer)
  ) {
    if (
      validContext?.lastPlayerName &&
      validContext.lastSecondPlayerName &&
      normalized.hasPronounReference
    ) {
      resultIntent.player = resultIntent.player ?? validContext.lastPlayerName;
      resultIntent.secondPlayer = resultIntent.secondPlayer ?? validContext.lastSecondPlayerName;
    } else {
      return {
        intent: resultIntent,
        clarificationNeeded: {
          message:
            'Which two players would you like to compare, and should I compare runs, strike rate, wickets, or economy?',
        },
      };
    }
  }

  if (
    (resultIntent.followUp || normalized.hasPronounReference) &&
    resultIntent.innings === null &&
    validContext?.lastInnings
  ) {
    resultIntent.innings = validContext.lastInnings;
  }

  if (
    resultIntent.intent === 'SPECIFIC_OVER' &&
    resultIntent.over === null &&
    validContext?.lastOver
  ) {
    resultIntent.over = validContext.lastOver;
  }

  return { intent: resultIntent };
}
