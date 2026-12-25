import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  createSeededRng,
  generateDeliveryOutcome,
  getMatchPhase,
  MAX_OVERS_PER_BOWLER_T20,
  selectNextBowler,
  type MatchState,
} from '../../index.js';
import { createInitialMatchState, createTestTeams } from './fixtures.js';

function assertInvariant(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Cricket simulation invariant violated: ${message}`);
  }
}

describe('Accelerated Pure Cricket Simulation (100+ Full T20 Cycles)', () => {
  it('simulates 120 full T20 match cycles without violating any cricket invariant', () => {
    const rng = createSeededRng(20261222);
    const { teamA, teamB, indiaXI, ausXI } = createTestTeams();
    let globalSeq = 0;

    for (let cycle = 1; cycle <= 120; cycle += 1) {
      const firstBattingIsA = cycle % 2 === 1;
      let state = createInitialMatchState({
        cycleNumber: cycle,
        battingXI: firstBattingIsA ? indiaXI : ausXI,
        bowlingXI: firstBattingIsA ? ausXI : indiaXI,
        innings: {
          ...createInitialMatchState().innings,
          inningsNumber: 1,
          battingTeamId: firstBattingIsA ? teamA.id : teamB.id,
          battingTeamName: firstBattingIsA ? teamA.name : teamB.name,
          bowlingTeamId: firstBattingIsA ? teamB.id : teamA.id,
          bowlingTeamName: firstBattingIsA ? teamB.name : teamA.name,
          strikerId: (firstBattingIsA ? indiaXI : ausXI)[0]!.id,
          nonStrikerId: (firstBattingIsA ? indiaXI : ausXI)[1]!.id,
          currentBowlerId: (firstBattingIsA ? ausXI : indiaXI)[8]!.id,
        },
      });

      let deliveriesInCycle = 0;
      let firstInningsFinalRuns = 0;
      let matchDone = false;

      while (!matchDone) {
        deliveriesInCycle += 1;
        assertInvariant(deliveriesInCycle < 500, `Infinite loop detected in cycle ${cycle}`);

        const prevScore = state.innings.totalRuns;
        const outcome = generateDeliveryOutcome(state, rng);
        const res = applyDelivery(state, outcome);
        globalSeq += 1;

        assertInvariant(res.nextInnings.totalRuns >= prevScore, 'Score decreased');
        assertInvariant(
          res.nextInnings.wickets >= 0 && res.nextInnings.wickets <= 10,
          'Wickets out of [0, 10]',
        );
        assertInvariant(res.nextInnings.legalBalls <= 120, 'Legal balls exceeded 120');
        assertInvariant(res.nextOver.legalBalls <= 6, 'Over legal balls exceeded 6');
        assertInvariant(
          res.nextInnings.totalDeliveries >= res.nextInnings.legalBalls,
          'Total deliveries less than legal balls',
        );

        const teamExtras =
          res.nextInnings.wides +
          res.nextInnings.noBalls +
          res.nextInnings.byes +
          res.nextInnings.legByes;
        assertInvariant(
          res.nextInnings.totalRuns >= teamExtras,
          'Team runs less than total extras',
        );

        if (!res.inningsCompleted) {
          assertInvariant(
            Boolean(res.nextInnings.strikerId && res.nextInnings.nonStrikerId),
            'Active batters missing',
          );
          assertInvariant(
            res.nextInnings.strikerId !== res.nextInnings.nonStrikerId,
            'Striker equals non-striker',
          );
          assertInvariant(
            !res.nextInnings.dismissedPlayerIds.includes(res.nextInnings.strikerId!) &&
              !res.nextInnings.dismissedPlayerIds.includes(res.nextInnings.nonStrikerId!),
            'Dismissed batter returned to crease',
          );
        }

        for (const oversCount of Object.values(res.nextInnings.bowlerOversCompleted)) {
          assertInvariant(
            oversCount <= MAX_OVERS_PER_BOWLER_T20,
            'Bowler exceeded 4 overs in innings',
          );
        }

        if (res.inningsCompleted && state.innings.inningsNumber === 1) {
          firstInningsFinalRuns = res.nextInnings.totalRuns;
          const secondBatXI = firstBattingIsA ? ausXI : indiaXI;
          const secondBowlXI = firstBattingIsA ? indiaXI : ausXI;
          const secondTeam = firstBattingIsA ? teamB : teamA;
          const firstTeam = firstBattingIsA ? teamA : teamB;

          const openingBowler = selectNextBowler({
            bowlingXI: secondBowlXI,
            bowlerOversCompleted: {},
            lastOverBowlerId: null,
            nextOverNumber: 1,
            oversPerInnings: 20,
            maxOversPerBowler: 4,
            phase: getMatchPhase(0),
          });

          state = {
            ...state,
            battingXI: secondBatXI,
            bowlingXI: secondBowlXI,
            firstInningsRuns: firstInningsFinalRuns,
            innings: {
              inningsNumber: 2,
              battingTeamId: secondTeam.id,
              battingTeamName: secondTeam.name,
              bowlingTeamId: firstTeam.id,
              bowlingTeamName: firstTeam.name,
              status: 'LIVE',
              totalRuns: 0,
              wickets: 0,
              legalBalls: 0,
              totalDeliveries: 0,
              wides: 0,
              noBalls: 0,
              byes: 0,
              legByes: 0,
              target: firstInningsFinalRuns + 1,
              strikerId: secondBatXI[0]!.id,
              nonStrikerId: secondBatXI[1]!.id,
              currentBowlerId: openingBowler,
              nextBatterPosition: 3,
              freeHitPending: false,
              dismissedPlayerIds: [],
              lastCompletedOverBowlerId: null,
              bowlerOversCompleted: {},
            },
            currentOver: {
              overNumber: 1,
              status: 'UPCOMING',
              bowlerId: null,
              totalRuns: 0,
              wickets: 0,
              legalBalls: 0,
              totalDeliveries: 0,
            },
          };
        } else if (res.matchCompleted) {
          expect(res.matchResult).not.toBeNull();
          matchDone = true;
        } else {
          const nextOver: MatchState['currentOver'] = res.overCompleted
            ? {
                overNumber: res.nextOver.overNumber + 1,
                status: 'UPCOMING',
                bowlerId: null,
                totalRuns: 0,
                wickets: 0,
                legalBalls: 0,
                totalDeliveries: 0,
              }
            : res.nextOver;

          state = {
            ...state,
            innings: res.nextInnings,
            currentOver: nextOver,
          };
        }
      }

      expect(deliveriesInCycle).toBeGreaterThan(0);
    }

    expect(globalSeq).toBeGreaterThan(10_000);
  }, 60_000);
});
