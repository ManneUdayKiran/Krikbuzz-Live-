import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  buildInningsScorecard,
  calculateCurrentRunRate,
  calculateEconomy,
  calculateStrikeRate,
  computeBowlingStats,
  computePartnerships,
  formatOvers,
  selectNextBowler,
  type BallHistoryRecord,
} from '../../index.js';
import { createInitialMatchState, createTestTeams, makeOutcome } from './fixtures.js';

describe('Cricket Engine Rules Unit Tests (Section 40: 1–54)', () => {
  describe('Legal deliveries & strike rotation (1–10)', () => {
    it('1–7. handles dot, single, double, triple, four, six and strike rotation accurately', () => {
      let state = createInitialMatchState();

      // 1. Dot ball
      let res = applyDelivery(state, makeOutcome({ runsOffBat: 0 }));
      expect(res.nextInnings.legalBalls).toBe(1);
      expect(res.nextInnings.totalRuns).toBe(0);
      expect(res.nextInnings.strikerId).toBe('ind-1');

      // 2 & 3. Single
      state = { ...state, innings: res.nextInnings, currentOver: res.nextOver };
      res = applyDelivery(state, makeOutcome({ runsOffBat: 1, completedRunningRuns: 1 }));
      expect(res.nextInnings.totalRuns).toBe(1);
      expect(res.nextInnings.strikerId).toBe('ind-2');

      // 4. Double preserves strike
      state = { ...state, innings: res.nextInnings, currentOver: res.nextOver };
      res = applyDelivery(state, makeOutcome({ runsOffBat: 2, completedRunningRuns: 2 }));
      expect(res.nextInnings.totalRuns).toBe(3);
      expect(res.nextInnings.strikerId).toBe('ind-2');

      // 5. Triple rotates strike
      state = { ...state, innings: res.nextInnings, currentOver: res.nextOver };
      res = applyDelivery(state, makeOutcome({ runsOffBat: 3, completedRunningRuns: 3 }));
      expect(res.nextInnings.totalRuns).toBe(6);
      expect(res.nextInnings.strikerId).toBe('ind-1');

      // 6. Four adds 4 without rotating
      state = { ...state, innings: res.nextInnings, currentOver: res.nextOver };
      res = applyDelivery(state, makeOutcome({ runsOffBat: 4, boundaryType: 'FOUR' }));
      expect(res.nextInnings.totalRuns).toBe(10);
      expect(res.nextInnings.strikerId).toBe('ind-1');

      // 7. Six adds 6 without rotating
      state = { ...state, innings: res.nextInnings, currentOver: res.nextOver };
      res = applyDelivery(state, makeOutcome({ runsOffBat: 6, boundaryType: 'SIX' }));
      expect(res.nextInnings.totalRuns).toBe(16);
      expect(res.overCompleted).toBe(true);
      // 8 & 9. 6th legal dot/six swaps ends at over completion
      expect(res.nextInnings.strikerId).toBe('ind-2');
    });

    it('10. single on sixth legal delivery keeps original striker on strike for next over', () => {
      let state = createInitialMatchState();
      for (let i = 0; i < 5; i += 1) {
        const r = applyDelivery(state, makeOutcome({}));
        state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      }
      expect(state.innings.strikerId).toBe('ind-1');
      const r6 = applyDelivery(state, makeOutcome({ runsOffBat: 1, completedRunningRuns: 1 }));
      expect(r6.overCompleted).toBe(true);
      expect(r6.nextInnings.strikerId).toBe('ind-1');
      expect(r6.nextInnings.nonStrikerId).toBe('ind-2');
    });
  });

  describe('Extras: wides, no-balls, byes, leg-byes (11–22)', () => {
    it('11–15. wide rules: +1 extra, no legal ball, multiple wides, no penalty rotation, wide+1 rotates', () => {
      let state = createInitialMatchState();

      // Wide 1
      let r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'WIDE',
          wideRuns: 1,
          isLegal: false,
          shotType: null,
          shotDirection: null,
        }),
      );
      expect(r.nextInnings.totalRuns).toBe(1);
      expect(r.nextInnings.wides).toBe(1);
      expect(r.nextInnings.legalBalls).toBe(0);
      expect(r.nextInnings.strikerId).toBe('ind-1');

      // Wide 2
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'WIDE',
          wideRuns: 1,
          isLegal: false,
          shotType: null,
          shotDirection: null,
        }),
      );
      expect(r.nextInnings.totalRuns).toBe(2);
      expect(r.nextInnings.totalDeliveries).toBe(2);
      expect(r.nextInnings.legalBalls).toBe(0);

      // Wide + 1 completed run rotates strike
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'WIDE',
          wideRuns: 2,
          completedRunningRuns: 1,
          isLegal: false,
          shotType: null,
          shotDirection: null,
        }),
      );
      expect(r.nextInnings.totalRuns).toBe(4);
      expect(r.nextInnings.strikerId).toBe('ind-2');
    });

    it('16–19. no-ball rules: +1 extra, +4 adds 5, +6 adds 7, remains illegal', () => {
      let state = createInitialMatchState();
      let r = applyDelivery(
        state,
        makeOutcome({ extraType: 'NO_BALL', noBallRuns: 1, isLegal: false }),
      );
      expect(r.nextInnings.totalRuns).toBe(1);
      expect(r.nextInnings.noBalls).toBe(1);
      expect(r.nextInnings.legalBalls).toBe(0);

      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'NO_BALL',
          noBallRuns: 1,
          runsOffBat: 4,
          boundaryType: 'FOUR',
          isLegal: false,
        }),
      );
      expect(r.ball.totalRuns).toBe(5);
      expect(r.nextInnings.totalRuns).toBe(6);
      expect(r.nextInnings.legalBalls).toBe(0);

      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'NO_BALL',
          noBallRuns: 1,
          runsOffBat: 6,
          boundaryType: 'SIX',
          isLegal: false,
        }),
      );
      expect(r.ball.totalRuns).toBe(7);
      expect(r.nextInnings.totalRuns).toBe(13);
      expect(r.nextInnings.legalBalls).toBe(0);
    });

    it('20–22. byes & leg-byes: team runs without batter runs, odd rotates, excluded from bowler runs', () => {
      let state = createInitialMatchState();
      const r1 = applyDelivery(
        state,
        makeOutcome({ extraType: 'BYE', byeRuns: 2, completedRunningRuns: 2 }),
      );
      expect(r1.nextInnings.totalRuns).toBe(2);
      expect(r1.nextInnings.byes).toBe(2);
      expect(r1.nextInnings.strikerId).toBe('ind-1');

      state = { ...state, innings: r1.nextInnings, currentOver: r1.nextOver };
      const r2 = applyDelivery(
        state,
        makeOutcome({ extraType: 'LEG_BYE', legByeRuns: 1, completedRunningRuns: 1 }),
      );
      expect(r2.nextInnings.totalRuns).toBe(3);
      expect(r2.nextInnings.legByes).toBe(1);
      expect(r2.nextInnings.strikerId).toBe('ind-2');

      const bowling = computeBowlingStats({
        bowlingXI: state.bowlingXI,
        balls: [
          {
            seq: 1,
            overNumber: 1,
            strikerId: r1.ball.strikerId,
            nonStrikerId: r1.ball.nonStrikerId,
            bowlerId: r1.ball.bowlerId,
            dismissedPlayerId: null,
            fielderId: null,
            extraType: 'BYE',
            runsOffBat: 0,
            wideRuns: 0,
            noBallRuns: 0,
            byeRuns: 2,
            legByeRuns: 0,
            totalRuns: 2,
            isLegal: true,
            boundaryType: null,
            isWicket: false,
            wicketType: null,
            creditedToBowler: false,
            inningsRunsAfter: 2,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 1,
          },
        ],
      });
      expect(bowling[0]?.runsConceded).toBe(0);
    });
  });

  describe('Free hits (23–28)', () => {
    it('23–28. tracks free-hit across wides/no-balls, clears on legal ball, blocks bowled, allows run-out', () => {
      let state = createInitialMatchState();

      // 23. No-ball sets freeHitPending
      let r = applyDelivery(
        state,
        makeOutcome({ extraType: 'NO_BALL', noBallRuns: 1, isLegal: false }),
      );
      expect(r.nextInnings.freeHitPending).toBe(true);

      // 25. Wide preserves freeHitPending
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          extraType: 'WIDE',
          wideRuns: 1,
          isLegal: false,
          shotType: null,
          shotDirection: null,
        }),
      );
      expect(r.ball.isFreeHit).toBe(true);
      expect(r.nextInnings.freeHitPending).toBe(true);

      // 26. Another no-ball preserves freeHitPending
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({ extraType: 'NO_BALL', noBallRuns: 1, isLegal: false }),
      );
      expect(r.ball.isFreeHit).toBe(true);
      expect(r.nextInnings.freeHitPending).toBe(true);

      // 27. Bowled cannot dismiss on free hit
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      expect(() =>
        applyDelivery(
          state,
          makeOutcome({ isWicket: true, wicketType: 'BOWLED', creditedToBowler: true }),
        ),
      ).toThrow(/not allowed on a free hit/);

      // 28 & 24. Run-out is allowed on legal free hit and clears pending status
      r = applyDelivery(
        state,
        makeOutcome({
          isWicket: true,
          wicketType: 'RUN_OUT',
          dismissedEnd: 'striker',
          fielderId: 'aus-8',
          creditedToBowler: false,
        }),
      );
      expect(r.ball.isFreeHit).toBe(true);
      expect(r.nextInnings.freeHitPending).toBe(false);
      expect(r.nextInnings.wickets).toBe(1);
    });
  });

  describe('Wickets & batting order (29–39)', () => {
    it('29–39. handles bowled, caught, LBW, run-out, non-striker run-out, batting order, 10th wicket, and 6th ball wicket', () => {
      let state = createInitialMatchState();

      // 29 & 35. Bowled dismisses striker ind-1 -> ind-3 enters
      let r = applyDelivery(
        state,
        makeOutcome({ isWicket: true, wicketType: 'BOWLED', creditedToBowler: true }),
      );
      expect(r.ball.dismissedPlayerId).toBe('ind-1');
      expect(r.nextInnings.strikerId).toBe('ind-3');
      expect(r.nextInnings.nonStrikerId).toBe('ind-2');
      expect(r.nextInnings.dismissedPlayerIds).toEqual(['ind-1']);

      // 30, 34 & 39. Caught on 6th legal ball keeps surviving batter at original end before over-end swap
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      for (let i = 0; i < 4; i += 1) {
        r = applyDelivery(state, makeOutcome({}));
        state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      }
      r = applyDelivery(
        state,
        makeOutcome({
          isWicket: true,
          wicketType: 'CAUGHT',
          fielderId: 'aus-1',
          creditedToBowler: true,
        }),
      );
      expect(r.overCompleted).toBe(true);
      expect(r.ball.dismissedPlayerId).toBe('ind-3');
      // ind-4 enters at striker end, then over completes -> ind-2 becomes striker for over 2!
      expect(r.nextInnings.strikerId).toBe('ind-2');
      expect(r.nextInnings.nonStrikerId).toBe('ind-4');

      // 31. LBW credits bowler
      state = {
        ...state,
        innings: r.nextInnings,
        currentOver: {
          overNumber: 2,
          status: 'UPCOMING',
          bowlerId: null,
          totalRuns: 0,
          wickets: 0,
          legalBalls: 0,
          totalDeliveries: 0,
        },
      };
      r = applyDelivery(
        state,
        makeOutcome({ isWicket: true, wicketType: 'LBW', creditedToBowler: true }),
      );
      expect(r.ball.creditedToBowler).toBe(true);
      expect(r.nextInnings.strikerId).toBe('ind-5');

      // 32 & 33. Non-striker run-out does not credit bowler
      state = { ...state, innings: r.nextInnings, currentOver: r.nextOver };
      r = applyDelivery(
        state,
        makeOutcome({
          isWicket: true,
          wicketType: 'RUN_OUT',
          dismissedEnd: 'nonStriker',
          fielderId: 'aus-8',
          creditedToBowler: false,
        }),
      );
      expect(r.ball.creditedToBowler).toBe(false);
      expect(r.ball.dismissedPlayerId).toBe('ind-4');
      expect(r.nextInnings.nonStrikerId).toBe('ind-6');

      // 36. Dismissed batters cannot return
      expect(r.nextInnings.dismissedPlayerIds).not.toContain('ind-6');
      expect(r.nextInnings.dismissedPlayerIds).toContain('ind-1');

      // 37 & 38. 10th wicket terminates innings with no new batter
      state = {
        ...state,
        innings: {
          ...r.nextInnings,
          wickets: 9,
          strikerId: 'ind-10',
          nonStrikerId: 'ind-11',
          nextBatterPosition: 12,
          dismissedPlayerIds: [
            'ind-1',
            'ind-2',
            'ind-3',
            'ind-4',
            'ind-5',
            'ind-6',
            'ind-7',
            'ind-8',
            'ind-9',
          ],
        },
      };
      r = applyDelivery(
        state,
        makeOutcome({ isWicket: true, wicketType: 'BOWLED', creditedToBowler: true }),
      );
      expect(r.inningsCompleted).toBe(true);
      expect(r.nextInnings.wickets).toBe(10);
      expect(r.nextInnings.strikerId).toBeNull();
      expect(r.nextInnings.nonStrikerId).toBeNull();
    });
  });

  describe('Bowling allocation (40–44)', () => {
    it('40–44. preserves bowler mid-over, changes on completion, bans consecutive overs and >4 overs across 20 overs', () => {
      const { ausXI } = createTestTeams();
      const oversCompleted: Record<string, number> = {};
      let lastBowler: string | null = null;

      for (let over = 1; over <= 20; over += 1) {
        const phase = over <= 6 ? 'POWERPLAY' : over <= 15 ? 'MIDDLE' : 'DEATH';
        const bowler = selectNextBowler({
          bowlingXI: ausXI,
          bowlerOversCompleted: oversCompleted,
          lastOverBowlerId: lastBowler,
          nextOverNumber: over,
          oversPerInnings: 20,
          maxOversPerBowler: 4,
          phase,
        });
        expect(bowler).not.toBe(lastBowler);
        oversCompleted[bowler] = (oversCompleted[bowler] ?? 0) + 1;
        expect(oversCompleted[bowler]).toBeLessThanOrEqual(4);
        lastBowler = bowler;
      }

      const totalBowled = Object.values(oversCompleted).reduce((a, b) => a + b, 0);
      expect(totalBowled).toBe(20);
    });
  });

  describe('Statistics & Partnerships (45–54)', () => {
    it('45–54. calculates run rates, overs, strike rates, economy, boundaries, and partnerships accurately', () => {
      expect(calculateCurrentRunRate(0, 0)).toBe(0);
      expect(calculateCurrentRunRate(156, 104)).toBe(9);
      expect(formatOvers(104)).toBe('17.2');
      expect(formatOvers(120)).toBe('20.0');
      expect(calculateStrikeRate(65, 42)).toBe(154.76);
      expect(calculateEconomy(28, 24)).toBe(7);

      const { indiaXI, ausXI } = createTestTeams();
      const playerNames = new Map([...indiaXI, ...ausXI].map((p) => [p.id, p.name]));

      const balls: BallHistoryRecord[] = [
        {
          seq: 1,
          overNumber: 1,
          strikerId: 'ind-1',
          nonStrikerId: 'ind-2',
          bowlerId: 'aus-9',
          dismissedPlayerId: null,
          fielderId: null,
          extraType: 'NONE',
          runsOffBat: 4,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 4,
          isLegal: true,
          boundaryType: null, // 4 runs completed by running, NOT an actual boundary
          isWicket: false,
          wicketType: null,
          creditedToBowler: false,
          inningsRunsAfter: 4,
          inningsWicketsAfter: 0,
          inningsLegalBallsAfter: 1,
        },
        {
          seq: 2,
          overNumber: 1,
          strikerId: 'ind-1',
          nonStrikerId: 'ind-2',
          bowlerId: 'aus-9',
          dismissedPlayerId: null,
          fielderId: null,
          extraType: 'WIDE',
          runsOffBat: 0,
          wideRuns: 1,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 1,
          isLegal: false,
          boundaryType: null,
          isWicket: false,
          wicketType: null,
          creditedToBowler: false,
          inningsRunsAfter: 5,
          inningsWicketsAfter: 0,
          inningsLegalBallsAfter: 1,
        },
        {
          seq: 3,
          overNumber: 2,
          strikerId: 'ind-1',
          nonStrikerId: 'ind-2',
          bowlerId: 'aus-8',
          dismissedPlayerId: 'ind-1',
          fielderId: null,
          extraType: 'NONE',
          runsOffBat: 0,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 0,
          isLegal: true,
          boundaryType: null,
          isWicket: true,
          wicketType: 'BOWLED',
          creditedToBowler: true,
          inningsRunsAfter: 5,
          inningsWicketsAfter: 1,
          inningsLegalBallsAfter: 2,
        },
      ];

      const scorecard = buildInningsScorecard({
        inningsNumber: 1,
        teamName: 'India',
        teamShortName: 'IND',
        totalRuns: 5,
        wickets: 1,
        legalBalls: 2,
        wides: 1,
        noBalls: 0,
        byes: 0,
        legByes: 0,
        battingXI: indiaXI,
        bowlingXI: ausXI,
        currentStrikerId: 'ind-3',
        currentNonStrikerId: 'ind-2',
        balls,
      });

      const rohit = scorecard.batting.find((b) => b.playerId === 'ind-1')!;
      expect(rohit.runs).toBe(4);
      expect(rohit.fours).toBe(0); // Actual boundary metadata respected
      expect(rohit.ballsFaced).toBe(2); // Wide excluded

      const partnerships = computePartnerships(balls, playerNames, 'ind-3', 'ind-2');
      expect(partnerships.completedPartnerships[0]?.runs).toBe(5);
      expect(partnerships.completedPartnerships[0]?.extras).toBe(1);
      expect(partnerships.currentPartnership?.runs).toBe(0);
    });
  });
});
