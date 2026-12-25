import {
  MatchStatus as PrismaMatchStatus,
  PredictionBucket as PrismaPredictionBucket,
  UserRole as PrismaUserRole,
} from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  MAX_SAFE_SEQ,
  formatOversFromLegalBalls,
  parseReplayCursor,
  toApiMatchStatus,
  toApiPredictionBucket,
  toApiUserRole,
  toPrismaMatchStatus,
  toPrismaPredictionBucket,
  toPrismaUserRole,
  toSafeSeqNumber,
} from './serialization.js';

describe('@krikbuzz/database BigInt serialization and enum helpers', () => {
  it('converts zero, normal, and large safe BigInt sequence values to JSON integers', () => {
    expect(toSafeSeqNumber(0n)).toBe(0);
    expect(toSafeSeqNumber(121n)).toBe(121);
    expect(toSafeSeqNumber(MAX_SAFE_SEQ)).toBe(Number.MAX_SAFE_INTEGER);

    const payload = JSON.stringify({ type: 'ball', seq: toSafeSeqNumber(121n) });
    expect(payload).toBe('{"type":"ball","seq":121}');
    expect((BigInt.prototype as unknown as { toJSON?: unknown }).toJSON).toBeUndefined();
  });

  it('rejects negative and unsafe sequence values above Number.MAX_SAFE_INTEGER', () => {
    expect(() => toSafeSeqNumber(-1n)).toThrow(/outside the safe JSON integer range/);
    expect(() => toSafeSeqNumber(MAX_SAFE_SEQ + 1n)).toThrow(/outside the safe JSON integer range/);
    expect(() => toSafeSeqNumber(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      /Unsafe or negative sequence value/,
    );
    expect(() => toSafeSeqNumber(1.5)).toThrow(/Unsafe or negative sequence value/);
  });

  it('parses valid replay cursors and rejects invalid cursor strings', () => {
    expect(parseReplayCursor('0')).toBe(0n);
    expect(parseReplayCursor('121')).toBe(121n);
    expect(parseReplayCursor(String(Number.MAX_SAFE_INTEGER))).toBe(MAX_SAFE_SEQ);
    expect(parseReplayCursor(42)).toBe(42n);
    expect(parseReplayCursor(42n)).toBe(42n);

    expect(() => parseReplayCursor('-1')).toThrow(/Invalid replay cursor/);
    expect(() => parseReplayCursor('12.5')).toThrow(/Invalid replay cursor/);
    expect(() => parseReplayCursor('abc')).toThrow(/Invalid replay cursor/);
    expect(() => parseReplayCursor(' 12 ')).toThrow(/Invalid replay cursor/);
    expect(() => parseReplayCursor('')).toThrow(/Invalid replay cursor/);
    expect(() => parseReplayCursor('9007199254740992')).toThrow(/MAX_SAFE_INTEGER/);
  });

  it('formats cricket overs accurately from integer legal ball counts', () => {
    expect(formatOversFromLegalBalls(0)).toBe('0.0');
    expect(formatOversFromLegalBalls(1)).toBe('0.1');
    expect(formatOversFromLegalBalls(6)).toBe('1.0');
    expect(formatOversFromLegalBalls(14)).toBe('2.2');
    expect(formatOversFromLegalBalls(120)).toBe('20.0');
  });

  it('maps Prisma enums cleanly to external API strings and back', () => {
    expect(toApiUserRole(PrismaUserRole.FAN)).toBe('fan');
    expect(toApiUserRole(PrismaUserRole.ADMIN)).toBe('admin');
    expect(toPrismaUserRole('fan')).toBe(PrismaUserRole.FAN);
    expect(toPrismaUserRole('admin')).toBe(PrismaUserRole.ADMIN);

    expect(toApiMatchStatus(PrismaMatchStatus.LIVE)).toBe('live');
    expect(toPrismaMatchStatus('scheduled')).toBe(PrismaMatchStatus.SCHEDULED);

    expect(toApiPredictionBucket(PrismaPredictionBucket.ZERO_TO_FIVE)).toBe('0-5');
    expect(toApiPredictionBucket(PrismaPredictionBucket.SIX_TO_TEN)).toBe('6-10');
    expect(toApiPredictionBucket(PrismaPredictionBucket.ELEVEN_PLUS)).toBe('11+');
    expect(toPrismaPredictionBucket('0-5')).toBe(PrismaPredictionBucket.ZERO_TO_FIVE);
    expect(toPrismaPredictionBucket('6-10')).toBe(PrismaPredictionBucket.SIX_TO_TEN);
    expect(toPrismaPredictionBucket('11+')).toBe(PrismaPredictionBucket.ELEVEN_PLUS);
  });
});
