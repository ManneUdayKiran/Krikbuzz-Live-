import { describe, expect, it } from 'vitest';
import {
  calculatePredictionPoints,
  computePersonalPredictionStats,
  getPredictionBucket,
  resolvePredictionEligibility,
  validatePredictionTarget,
  type EligibilityOverSnapshot,
  type PredictionEligibilityInput,
} from '../../index.js';

function makeOvers(
  count = 20,
  overrides: Record<number, Partial<EligibilityOverSnapshot>> = {},
): EligibilityOverSnapshot[] {
  return Array.from({ length: count }, (_, idx) => {
    const overNumber = idx + 1;
    return {
      id: `over-${overNumber}`,
      overNumber,
      status: 'UPCOMING',
      startedAt: null,
      totalDeliveries: 0,
      legalBalls: 0,
      ...overrides[overNumber],
    };
  });
}

function makeEligibilityInput(
  overrides: Partial<PredictionEligibilityInput> = {},
): PredictionEligibilityInput {
  return {
    matchStatus: 'LIVE',
    cycleStatus: 'LIVE',
    cycleNumber: 1,
    inningsStatus: 'LIVE',
    inningsNumber: 1,
    oversPerInnings: 20,
    ballsPerOver: 6,
    overs: makeOvers(20),
    ...overrides,
  };
}

describe('Module 7 Pure Prediction Scoring, Bucket, Stats & Eligibility Unit Tests (Sections 40 & 41)', () => {
  describe('Bucket classification (1–9)', () => {
    it('classifies valid over totals and rejects negative or non-integer values', () => {
      expect(getPredictionBucket(0)).toBe('0-5');
      expect(getPredictionBucket(5)).toBe('0-5');
      expect(getPredictionBucket(6)).toBe('6-10');
      expect(getPredictionBucket(10)).toBe('6-10');
      expect(getPredictionBucket(11)).toBe('11+');
      expect(getPredictionBucket(36)).toBe('11+');
      expect(getPredictionBucket(43)).toBe('11+');

      expect(() => getPredictionBucket(-1)).toThrow();
      expect(() => getPredictionBucket(4.5)).toThrow();
      expect(() => getPredictionBucket(Number.NaN)).toThrow();
      expect(() => getPredictionBucket(Number.POSITIVE_INFINITY)).toThrow();
    });
  });

  describe('Scoring matrix (10–18)', () => {
    it('awards exact 10, adjacent 3, and opposite 0 across all 9 matrix combinations', () => {
      expect(calculatePredictionPoints('0-5', '0-5')).toBe(10);
      expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
      expect(calculatePredictionPoints('0-5', '11+')).toBe(0);

      expect(calculatePredictionPoints('6-10', '0-5')).toBe(3);
      expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
      expect(calculatePredictionPoints('6-10', '11+')).toBe(3);

      expect(calculatePredictionPoints('11+', '0-5')).toBe(0);
      expect(calculatePredictionPoints('11+', '6-10')).toBe(3);
      expect(calculatePredictionPoints('11+', '11+')).toBe(10);
    });
  });

  describe('Personal statistics & streaks (19–27)', () => {
    it('computes accuracy, points, and streaks while excluding pending and VOID records', () => {
      const zeroStats = computePersonalPredictionStats([]);
      expect(zeroStats.accuracy).toBeNull();
      expect(zeroStats.totalPoints).toBe(0);

      const t0 = new Date('2026-12-23T00:00:00.000Z');
      const stats = computePersonalPredictionStats([
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 1, createdAt: t0 },
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 2, createdAt: t0 },
        { status: 'SCORED', points: 3, inningsNumber: 1, overNumber: 3, createdAt: t0 }, // breaks exact streak
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 4, createdAt: t0 },
        { status: 'VOID', points: null, inningsNumber: 1, overNumber: 5, createdAt: t0 }, // VOID does NOT break streak
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 6, createdAt: t0 },
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 7, createdAt: t0 },
        { status: 'SUBMITTED', points: null, inningsNumber: 1, overNumber: 8, createdAt: t0 },
        { status: 'SCORED', points: 0, inningsNumber: 1, overNumber: 9, createdAt: t0 }, // breaks streak
        { status: 'SCORED', points: 10, inningsNumber: 1, overNumber: 10, createdAt: t0 },
      ]);

      expect(stats.scoredPredictions).toBe(8);
      expect(stats.correctPredictions).toBe(6);
      expect(stats.adjacentPredictions).toBe(1);
      expect(stats.incorrectPredictions).toBe(1);
      expect(stats.pendingPredictions).toBe(1);
      expect(stats.voidPredictions).toBe(1);
      expect(stats.totalPoints).toBe(63);
      expect(stats.accuracy).toBe(75);
      expect(stats.bestStreak).toBe(3); // overs 4, (void 5), 6, 7
      expect(stats.currentStreak).toBe(1); // over 10
    });
  });

  describe('Prediction window eligibility (Section 41: 1–15)', () => {
    it('opens Over 1 before first ball and Over 2 during/after Over 1, even when first ball is wide/no-ball', () => {
      const beforeFirst = resolvePredictionEligibility(makeEligibilityInput());
      expect(beforeFirst.isOpen).toBe(true);
      expect(beforeFirst.availableOver).toBe(1);

      const over1Wide = resolvePredictionEligibility(
        makeEligibilityInput({
          overs: makeOvers(20, {
            1: {
              status: 'IN_PROGRESS',
              startedAt: new Date(),
              totalDeliveries: 1,
              legalBalls: 0,
            },
          }),
        }),
      );
      expect(over1Wide.isOpen).toBe(true);
      expect(over1Wide.availableOver).toBe(2);

      // Completed over 1 before over 2 starts -> over 2 stays open
      const afterOver1 = resolvePredictionEligibility(
        makeEligibilityInput({
          overs: makeOvers(20, {
            1: { status: 'COMPLETED', startedAt: new Date(), totalDeliveries: 6, legalBalls: 6 },
          }),
        }),
      );
      expect(afterOver1.isOpen).toBe(true);
      expect(afterOver1.availableOver).toBe(2);

      // Locking checks for first delivery (wide or no-ball -> totalDeliveries > 0 or IN_PROGRESS)
      const lockedOver1 = validatePredictionTarget({
        input: makeEligibilityInput({
          overs: makeOvers(20, {
            1: {
              status: 'IN_PROGRESS',
              startedAt: new Date(),
              totalDeliveries: 1,
              legalBalls: 0,
            },
          }),
        }),
        requestedInnings: 1,
        requestedOver: 1,
      });
      expect(lockedOver1.ok).toBe(false);
      if (!lockedOver1.ok) {
        expect(lockedOver1.code).toBe('PREDICTION_LOCKED');
      }
    });

    it('rejects distant future overs, completed/abandoned overs, inactive innings, and stale cycles', () => {
      const input = makeEligibilityInput({
        overs: makeOvers(20, {
          1: { status: 'COMPLETED', startedAt: new Date(), totalDeliveries: 6, legalBalls: 6 },
          2: { status: 'ABANDONED', startedAt: null, totalDeliveries: 0, legalBalls: 0 },
        }),
      });

      const completedRes = validatePredictionTarget({
        input,
        requestedInnings: 1,
        requestedOver: 1,
      });
      expect(completedRes.ok).toBe(false);

      const abandonedRes = validatePredictionTarget({
        input,
        requestedInnings: 1,
        requestedOver: 2,
      });
      expect(abandonedRes.ok).toBe(false);
      if (!abandonedRes.ok) expect(abandonedRes.code).toBe('OVER_ABANDONED');

      const distantFutureRes = validatePredictionTarget({
        input: makeEligibilityInput(),
        requestedInnings: 1,
        requestedOver: 10,
      });
      expect(distantFutureRes.ok).toBe(false);
      if (!distantFutureRes.ok) expect(distantFutureRes.code).toBe('PREDICTION_NOT_AVAILABLE');

      const futureInningsRes = validatePredictionTarget({
        input: makeEligibilityInput({ inningsNumber: 1 }),
        requestedInnings: 2,
        requestedOver: 1,
      });
      expect(futureInningsRes.ok).toBe(false);
      if (!futureInningsRes.ok) expect(futureInningsRes.code).toBe('INVALID_INNINGS_NUMBER');

      const staleCycleRes = validatePredictionTarget({
        input: makeEligibilityInput({ cycleNumber: 2 }),
        requestedInnings: 1,
        requestedOver: 1,
        expectedCycle: 1,
      });
      expect(staleCycleRes.ok).toBe(false);
      if (!staleCycleRes.ok) expect(staleCycleRes.code).toBe('MATCH_CYCLE_CHANGED');
    });

    it('opens Over 20 during Over 19, closes during Over 20, and resets cleanly for Innings 2 and new cycles', () => {
      const duringOver19 = resolvePredictionEligibility(
        makeEligibilityInput({
          overs: makeOvers(20, {
            19: { status: 'IN_PROGRESS', startedAt: new Date(), totalDeliveries: 2, legalBalls: 2 },
          }),
        }),
      );
      expect(duringOver19.isOpen).toBe(true);
      expect(duringOver19.availableOver).toBe(20);

      const duringOver20 = resolvePredictionEligibility(
        makeEligibilityInput({
          overs: makeOvers(20, {
            20: { status: 'IN_PROGRESS', startedAt: new Date(), totalDeliveries: 1, legalBalls: 1 },
          }),
        }),
      );
      expect(duringOver20.isOpen).toBe(false);
      expect(duringOver20.reason).toBe('NO_UPCOMING_OVER');

      const innings2Start = resolvePredictionEligibility(
        makeEligibilityInput({ cycleNumber: 2, inningsNumber: 2 }),
      );
      expect(innings2Start.isOpen).toBe(true);
      expect(innings2Start.availableOver).toBe(1);
    });
  });
});
