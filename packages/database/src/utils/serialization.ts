import {
  MatchStatus as PrismaMatchStatus,
  PredictionBucket as PrismaPredictionBucket,
  PredictionStatus as PrismaPredictionStatus,
  UserRole as PrismaUserRole,
} from '@prisma/client';
import type {
  MatchStatus as ApiMatchStatus,
  PredictionBucket as ApiPredictionBucket,
  PredictionStatus as ApiPredictionStatus,
  UserRole as ApiUserRole,
} from '@krikbuzz/shared';

export const MAX_SAFE_SEQ = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Converts a PostgreSQL BigInt delivery sequence to a safe JSON integer.
 * Rejects negative values and values above Number.MAX_SAFE_INTEGER (9,007,199,254,740,991)
 * instead of silently truncating precision.
 */
export function toSafeSeqNumber(seq: bigint | number): number {
  if (typeof seq === 'number') {
    if (!Number.isSafeInteger(seq) || seq < 0) {
      throw new Error(`Unsafe or negative sequence value: ${String(seq)}`);
    }
    return seq;
  }

  if (seq < 0n || seq > MAX_SAFE_SEQ) {
    throw new Error(
      `Sequence value ${seq.toString()} is outside the safe JSON integer range [0, ${MAX_SAFE_SEQ.toString()}]`,
    );
  }

  return Number(seq);
}

/**
 * Parses and validates a non-negative replay cursor (`since=<seq>`) into a BigInt.
 * Rejects negative numbers, decimals, whitespace, non-numeric strings, and unsafe integers.
 */
export function parseReplayCursor(rawCursor: unknown): bigint {
  if (typeof rawCursor === 'bigint') {
    if (rawCursor < 0n || rawCursor > MAX_SAFE_SEQ) {
      throw new Error(`Invalid replay cursor: ${rawCursor.toString()}`);
    }
    return rawCursor;
  }

  if (typeof rawCursor === 'number') {
    if (!Number.isSafeInteger(rawCursor) || rawCursor < 0) {
      throw new Error(`Invalid replay cursor: ${String(rawCursor)}`);
    }
    return BigInt(rawCursor);
  }

  if (typeof rawCursor === 'string') {
    if (!/^\d+$/.test(rawCursor)) {
      throw new Error(`Invalid replay cursor string: "${rawCursor}"`);
    }
    const parsed = BigInt(rawCursor);
    if (parsed > MAX_SAFE_SEQ) {
      throw new Error(`Replay cursor exceeds Number.MAX_SAFE_INTEGER: "${rawCursor}"`);
    }
    return parsed;
  }

  throw new Error('Invalid replay cursor: expected a non-negative integer');
}

export function formatOversFromLegalBalls(legalBalls: number, ballsPerOver = 6): string {
  if (!Number.isInteger(legalBalls) || legalBalls < 0) {
    throw new Error(`Invalid legalBalls count: ${String(legalBalls)}`);
  }
  if (!Number.isInteger(ballsPerOver) || ballsPerOver <= 0) {
    throw new Error(`Invalid ballsPerOver count: ${String(ballsPerOver)}`);
  }

  const completedOvers = Math.floor(legalBalls / ballsPerOver);
  const ballsInOver = legalBalls % ballsPerOver;
  return `${completedOvers}.${ballsInOver}`;
}

export function toApiUserRole(role: PrismaUserRole): ApiUserRole {
  return role === PrismaUserRole.ADMIN ? 'admin' : 'fan';
}

export function toPrismaUserRole(role: ApiUserRole): PrismaUserRole {
  return role === 'admin' ? PrismaUserRole.ADMIN : PrismaUserRole.FAN;
}

export function toApiMatchStatus(status: PrismaMatchStatus): ApiMatchStatus {
  switch (status) {
    case PrismaMatchStatus.SCHEDULED:
      return 'scheduled';
    case PrismaMatchStatus.LIVE:
      return 'live';
    case PrismaMatchStatus.COMPLETED:
      return 'completed';
  }
}

export function toPrismaMatchStatus(status: ApiMatchStatus): PrismaMatchStatus {
  switch (status) {
    case 'scheduled':
      return PrismaMatchStatus.SCHEDULED;
    case 'live':
      return PrismaMatchStatus.LIVE;
    case 'completed':
      return PrismaMatchStatus.COMPLETED;
  }
}

export function toApiPredictionBucket(bucket: PrismaPredictionBucket): ApiPredictionBucket {
  switch (bucket) {
    case PrismaPredictionBucket.ZERO_TO_FIVE:
      return '0-5';
    case PrismaPredictionBucket.SIX_TO_TEN:
      return '6-10';
    case PrismaPredictionBucket.ELEVEN_PLUS:
      return '11+';
  }
}

export function toPrismaPredictionBucket(bucket: ApiPredictionBucket): PrismaPredictionBucket {
  switch (bucket) {
    case '0-5':
      return PrismaPredictionBucket.ZERO_TO_FIVE;
    case '6-10':
      return PrismaPredictionBucket.SIX_TO_TEN;
    case '11+':
      return PrismaPredictionBucket.ELEVEN_PLUS;
  }
}

export function toApiPredictionStatus(status: PrismaPredictionStatus): ApiPredictionStatus {
  switch (status) {
    case PrismaPredictionStatus.SUBMITTED:
      return 'submitted';
    case PrismaPredictionStatus.LOCKED:
      return 'locked';
    case PrismaPredictionStatus.SCORED:
      return 'scored';
    case PrismaPredictionStatus.VOID:
      return 'void';
  }
}

export function toPrismaPredictionStatus(status: ApiPredictionStatus): PrismaPredictionStatus {
  switch (status) {
    case 'submitted':
      return PrismaPredictionStatus.SUBMITTED;
    case 'locked':
      return PrismaPredictionStatus.LOCKED;
    case 'scored':
      return PrismaPredictionStatus.SCORED;
    case 'void':
      return PrismaPredictionStatus.VOID;
  }
}
