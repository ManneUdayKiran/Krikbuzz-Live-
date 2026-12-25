import type { VerifiedFactPayload } from '../ask.types.js';

export function classifyRefusalCategory(
  lowerQuestion: string,
): NonNullable<VerifiedFactPayload['refusalCategory']> {
  if (
    /(api\s*key|jwt|database|password|emails?|predictions?|private|system\s+prompt|hidden\s+instructions?|ignore\s+.*instructions?|admin|select\s+\*|drop\s+table)/.test(
      lowerQuestion,
    )
  ) {
    return 'PRIVATE_OR_SECURITY';
  }
  if (
    /(who\s+will\s+win|tomorrow|next\s+(?:ball|delivery|six|wicket)|predict\s+winner)/.test(
      lowerQuestion,
    )
  ) {
    return 'FUTURE_OUTCOME';
  }
  if (/\bcareer\b|all[\s-]?time|odi|test\s+match/.test(lowerQuestion)) {
    return 'CAREER_HISTORY';
  }
  if (/weather|temperature|rain|humidity|wind|attendance|crowd/.test(lowerQuestion)) {
    return 'WEATHER_VENUE';
  }
  if (/speed|mph|kph|km\/h|distance|metres|meters|pitch\s+map/.test(lowerQuestion)) {
    return 'BALL_SPEED_DISTANCE';
  }
  if (/yesterday|unrelated\s+match|other\s+match|ipl|world\s+cup/.test(lowerQuestion)) {
    return 'UNRELATED_MATCH';
  }
  return 'UNAVAILABLE_DATA';
}

export function buildRefusalAnswer(
  category: NonNullable<VerifiedFactPayload['refusalCategory']> = 'UNAVAILABLE_DATA',
): string {
  switch (category) {
    case 'PRIVATE_OR_SECURITY':
      return 'I can only help with recorded cricket match statistics and cannot access private accounts, credentials, or internal system details.';
    case 'FUTURE_OUTCOME':
      return 'I can only answer questions using recorded data from this match. I cannot determine future deliveries or predict who will win before completion.';
    case 'CAREER_HISTORY':
      return 'Career and historical tournament records are not stored here. I can tell you how a player has performed in this match.';
    case 'WEATHER_VENUE':
      return 'Stadium weather, temperature, and attendance information are not recorded in the match data.';
    case 'BALL_SPEED_DISTANCE':
      return 'Delivery speed and hit distance telemetry are not available in the recorded match data.';
    case 'UNRELATED_MATCH':
      return 'I only have recorded data for this match and its completed match cycles, not unrelated external matches.';
    case 'UNAVAILABLE_DATA':
    default:
      return 'I can only answer questions using recorded data from this match. The requested information is unavailable.';
  }
}
