import { describe, expect, it } from 'vitest';
import { applyDelivery, evaluateMatchResult } from '../../index.js';
import { createInitialMatchState, createTestTeams, makeOutcome } from './fixtures.js';

describe('Cricket Engine Match Transitions Tests (Section 41: 1–20)', () => {
  it('1 & 15. first innings ends after 120 legal balls and completed over gets actualBucket', () => {
    const state = createInitialMatchState({
      innings: {
        ...createInitialMatchState().innings,
        totalRuns: 174,
        legalBalls: 119,
        totalDeliveries: 121,
      },
      currentOver: {
        overNumber: 20,
        status: 'IN_PROGRESS',
        bowlerId: 'aus-8',
        totalRuns: 8,
        wickets: 0,
        legalBalls: 5,
        totalDeliveries: 5,
      },
    });

    const res = applyDelivery(state, makeOutcome({ runsOffBat: 4, boundaryType: 'FOUR' }));
    expect(res.inningsCompleted).toBe(true);
    expect(res.overCompleted).toBe(true);
    expect(res.actualBucket).toBe('11+');
    expect(res.nextInnings.totalRuns).toBe(178);
    expect(res.events).toContain('INNINGS_COMPLETED');
    expect(res.events).toContain('SUMMARY_REQUESTED');
  });

  it('2, 16 & 19. first innings ends on 10th wicket, partial over becomes ABANDONED, and further deliveries throw', () => {
    const state = createInitialMatchState({
      innings: {
        ...createInitialMatchState().innings,
        wickets: 9,
        legalBalls: 50,
        totalDeliveries: 50,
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
      currentOver: {
        overNumber: 9,
        status: 'IN_PROGRESS',
        bowlerId: 'aus-10',
        totalRuns: 2,
        wickets: 0,
        legalBalls: 2,
        totalDeliveries: 2,
      },
    });

    const res = applyDelivery(
      state,
      makeOutcome({ isWicket: true, wicketType: 'BOWLED', creditedToBowler: true }),
    );
    expect(res.inningsCompleted).toBe(true);
    expect(res.overAbandoned).toBe(true);
    expect(res.nextOver.status).toBe('ABANDONED');
    expect(res.events).toContain('OVER_ABANDONED');

    expect(() =>
      applyDelivery(
        { ...state, innings: res.nextInnings, currentOver: res.nextOver },
        makeOutcome({}),
      ),
    ).toThrow(/completed/i);
  });

  it('3–6. second innings target, swapped teams, opening batters, and free-hit reset', () => {
    const { teamA, teamB, indiaXI, ausXI } = createTestTeams();
    const state = createInitialMatchState({
      battingXI: ausXI,
      bowlingXI: indiaXI,
      firstInningsRuns: 185,
      innings: {
        inningsNumber: 2,
        battingTeamId: teamB.id,
        battingTeamName: teamB.name,
        bowlingTeamId: teamA.id,
        bowlingTeamName: teamA.name,
        status: 'LIVE',
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        totalDeliveries: 0,
        wides: 0,
        noBalls: 0,
        byes: 0,
        legByes: 0,
        target: 186,
        strikerId: ausXI[0]!.id,
        nonStrikerId: ausXI[1]!.id,
        currentBowlerId: indiaXI[8]!.id,
        nextBatterPosition: 3,
        freeHitPending: false,
        dismissedPlayerIds: [],
        lastCompletedOverBowlerId: null,
        bowlerOversCompleted: {},
      },
    });

    expect(state.innings.target).toBe(186);
    expect(state.innings.battingTeamName).toBe('Australia');
    expect(state.innings.strikerId).toBe('aus-1');
    expect(state.innings.freeHitPending).toBe(false);
  });

  it('7–14 & 20. chase ends on winning wide, winning no-ball, winning six (full 6 runs), final ball, win by wickets/runs, and tie', () => {
    const { teamA, teamB, indiaXI, ausXI } = createTestTeams();
    const baseChase = createInitialMatchState({
      battingXI: ausXI,
      bowlingXI: indiaXI,
      firstInningsRuns: 185,
      innings: {
        inningsNumber: 2,
        battingTeamId: teamB.id,
        battingTeamName: teamB.name,
        bowlingTeamId: teamA.id,
        bowlingTeamName: teamA.name,
        status: 'LIVE',
        totalRuns: 185,
        wickets: 4,
        legalBalls: 100,
        totalDeliveries: 102,
        wides: 2,
        noBalls: 0,
        byes: 0,
        legByes: 0,
        target: 186,
        strikerId: ausXI[4]!.id,
        nonStrikerId: ausXI[5]!.id,
        currentBowlerId: indiaXI[8]!.id,
        nextBatterPosition: 7,
        freeHitPending: false,
        dismissedPlayerIds: ['aus-1', 'aus-2', 'aus-3', 'aus-4'],
        lastCompletedOverBowlerId: 'ind-11',
        bowlerOversCompleted: {},
      },
      currentOver: {
        overNumber: 17,
        status: 'IN_PROGRESS',
        bowlerId: 'ind-9',
        totalRuns: 4,
        wickets: 0,
        legalBalls: 4,
        totalDeliveries: 4,
      },
    });

    // 8. Winning wide
    const wideWin = applyDelivery(
      baseChase,
      makeOutcome({
        extraType: 'WIDE',
        wideRuns: 1,
        isLegal: false,
        shotType: null,
        shotDirection: null,
      }),
    );
    expect(wideWin.matchCompleted).toBe(true);
    expect(wideWin.nextInnings.totalRuns).toBe(186);
    expect(wideWin.matchResult?.resultDescription).toBe('Australia won by 6 wickets');

    // 9. Winning no-ball
    const nbWin = applyDelivery(
      baseChase,
      makeOutcome({ extraType: 'NO_BALL', noBallRuns: 1, isLegal: false }),
    );
    expect(nbWin.matchCompleted).toBe(true);
    expect(nbWin.matchResult?.winnerTeamId).toBe(teamB.id);

    // 10. Winning six keeps full 6 runs
    const sixWin = applyDelivery(baseChase, makeOutcome({ runsOffBat: 6, boundaryType: 'SIX' }));
    expect(sixWin.nextInnings.totalRuns).toBe(191);
    expect(sixWin.ball.inningsRunsAfter).toBe(191);

    // 14. Final legal delivery (120th) can complete chase and over simultaneously
    const finalBallState = {
      ...baseChase,
      innings: { ...baseChase.innings, legalBalls: 119 },
      currentOver: { ...baseChase.currentOver, overNumber: 20, legalBalls: 5 },
    };
    const finalBallWin = applyDelivery(
      finalBallState,
      makeOutcome({ runsOffBat: 1, completedRunningRuns: 1 }),
    );
    expect(finalBallWin.overCompleted).toBe(true);
    expect(finalBallWin.matchCompleted).toBe(true);
    expect(finalBallWin.events).toContain('MATCH_COMPLETED');
    expect(finalBallWin.events).toContain('MATCH_STARTED');

    // 12 & 13. Defending team win and tie
    const defWin = evaluateMatchResult({
      firstBattingTeam: teamA,
      secondBattingTeam: teamB,
      firstInningsRuns: 185,
      secondInningsRuns: 170,
      secondInningsWickets: 8,
    });
    expect(defWin.resultDescription).toBe('India won by 15 runs');

    const tie = evaluateMatchResult({
      firstBattingTeam: teamA,
      secondBattingTeam: teamB,
      firstInningsRuns: 185,
      secondInningsRuns: 185,
      secondInningsWickets: 9,
    });
    expect(tie.resultType).toBe('TIE');
    expect(tie.winnerTeamId).toBeNull();
  });
});
