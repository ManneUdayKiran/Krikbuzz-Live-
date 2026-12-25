import type { VerifiedFactPayload } from '../ask.types.js';

export function isVerifiedFactSuccess(fact: VerifiedFactPayload): boolean {
  return fact.status === 'SUCCESS';
}

export function buildFactCacheSignature(fact: VerifiedFactPayload): string {
  return `${fact.matchId}:c${fact.cycle}:s${fact.snapshotSeq}:${fact.intent}:${fact.scope}`;
}
