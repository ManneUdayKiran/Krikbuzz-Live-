import type {
  AskMatchSnapshot,
  AskSnapshotBall,
  AskSnapshotInnings,
  AskSnapshotOver,
  AskSnapshotPlayer,
  AskSnapshotTeam,
} from '@krikbuzz/database';

export const TEAM_INDIA: AskSnapshotTeam = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'India',
  shortName: 'IND',
  countryCode: 'IN',
  primaryColor: '#1D4ED8',
  secondaryColor: '#F59E0B',
};

export const TEAM_AUSTRALIA: AskSnapshotTeam = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Australia',
  shortName: 'AUS',
  countryCode: 'AU',
  primaryColor: '#FACC15',
  secondaryColor: '#16A34A',
};

export const FIXTURE_PLAYERS: AskSnapshotPlayer[] = [
  {
    id: 'p-rohit',
    teamId: TEAM_INDIA.id,
    name: 'Rohit Sharma',
    shortName: 'R Sharma',
    role: 'BATTER',
    bowlingStyle: 'OFF_SPIN',
    battingPosition: 1,
    isCaptain: true,
    isWicketKeeper: false,
  },
  {
    id: 'p-gill',
    teamId: TEAM_INDIA.id,
    name: 'Shubman Gill',
    shortName: 'S Gill',
    role: 'BATTER',
    bowlingStyle: 'NONE',
    battingPosition: 2,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-kohli',
    teamId: TEAM_INDIA.id,
    name: 'Virat Kohli',
    shortName: 'V Kohli',
    role: 'BATTER',
    bowlingStyle: 'RIGHT_ARM_MEDIUM',
    battingPosition: 3,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-sky',
    teamId: TEAM_INDIA.id,
    name: 'Suryakumar Yadav',
    shortName: 'S Yadav',
    role: 'BATTER',
    bowlingStyle: 'NONE',
    battingPosition: 4,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-pandya',
    teamId: TEAM_INDIA.id,
    name: 'Hardik Pandya',
    shortName: 'H Pandya',
    role: 'ALL_ROUNDER',
    bowlingStyle: 'RIGHT_ARM_MEDIUM',
    battingPosition: 5,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-bumrah',
    teamId: TEAM_INDIA.id,
    name: 'Jasprit Bumrah',
    shortName: 'J Bumrah',
    role: 'BOWLER',
    bowlingStyle: 'RIGHT_ARM_FAST',
    battingPosition: 6,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-head',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Travis Head',
    shortName: 'T Head',
    role: 'BATTER',
    bowlingStyle: 'OFF_SPIN',
    battingPosition: 1,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-marsh',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Mitchell Marsh',
    shortName: 'M Marsh',
    role: 'ALL_ROUNDER',
    bowlingStyle: 'RIGHT_ARM_MEDIUM',
    battingPosition: 2,
    isCaptain: true,
    isWicketKeeper: false,
  },
  {
    id: 'p-maxwell',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Glenn Maxwell',
    shortName: 'G Maxwell',
    role: 'ALL_ROUNDER',
    bowlingStyle: 'OFF_SPIN',
    battingPosition: 3,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-cummins',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Pat Cummins',
    shortName: 'P Cummins',
    role: 'BOWLER',
    bowlingStyle: 'RIGHT_ARM_FAST',
    battingPosition: 4,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-starc',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Mitchell Starc',
    shortName: 'M Starc',
    role: 'BOWLER',
    bowlingStyle: 'LEFT_ARM_FAST',
    battingPosition: 5,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'p-zampa',
    teamId: TEAM_AUSTRALIA.id,
    name: 'Adam Zampa',
    shortName: 'A Zampa',
    role: 'BOWLER',
    bowlingStyle: 'LEG_SPIN',
    battingPosition: 6,
    isCaptain: false,
    isWicketKeeper: false,
  },
];

function makeBall(
  partial: Partial<AskSnapshotBall> &
    Pick<
      AskSnapshotBall,
      | 'seq'
      | 'inningsId'
      | 'overId'
      | 'overNumber'
      | 'deliveryNumber'
      | 'strikerId'
      | 'nonStrikerId'
      | 'bowlerId'
      | 'totalRuns'
      | 'inningsRunsAfter'
      | 'inningsWicketsAfter'
      | 'inningsLegalBallsAfter'
    >,
): AskSnapshotBall {
  return {
    id: `ball-${partial.seq}`,
    legalBallNumber: partial.isLegal === false ? null : partial.deliveryNumber,
    dismissedPlayerId: null,
    fielderId: null,
    extraType: 'NONE',
    runsOffBat: partial.runsOffBat ?? partial.totalRuns,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    isLegal: true,
    isFreeHit: false,
    completedRunningRuns: 0,
    boundaryType: null,
    matchPhase: partial.overNumber <= 6 ? 'POWERPLAY' : 'MIDDLE',
    isWicket: false,
    wicketType: null,
    creditedToBowler: false,
    createdAt: new Date('2026-12-23T10:00:00.000Z'),
    ...partial,
  };
}

/**
 * Builds a deterministic, internally consistent cricket fixture:
 * - Innings 1 (India): 7 completed overs, 58/2, extras & run-out & caught, Powerplay = 46/1
 * - Innings 2 (Australia, LIVE): chasing target 59, 44/1 in 5.2 overs (partial over 6 + wide at start)
 */
export function buildDeterministicAskSnapshot(
  overrides?: Partial<AskMatchSnapshot>,
): AskMatchSnapshot {
  const inn1Id = 'inn-1';
  const inn2Id = 'inn-2';

  const inn1Overs: AskSnapshotOver[] = [];
  const inn1Balls: AskSnapshotBall[] = [];

  // Over 1 (Starc to Rohit & Gill): 0, 4, 1, 6, 0, W (Caught Rohit by Maxwell) = 11 runs, 1 wkt
  const o1Specs = [
    { runs: 0, offBat: 0, striker: 'p-rohit', nonStriker: 'p-gill', bType: null, wkt: false },
    {
      runs: 4,
      offBat: 4,
      striker: 'p-rohit',
      nonStriker: 'p-gill',
      bType: 'FOUR' as const,
      wkt: false,
    },
    { runs: 1, offBat: 1, striker: 'p-rohit', nonStriker: 'p-gill', bType: null, wkt: false },
    {
      runs: 6,
      offBat: 6,
      striker: 'p-gill',
      nonStriker: 'p-rohit',
      bType: 'SIX' as const,
      wkt: false,
    },
    { runs: 0, offBat: 0, striker: 'p-gill', nonStriker: 'p-rohit', bType: null, wkt: false },
    { runs: 0, offBat: 0, striker: 'p-gill', nonStriker: 'p-rohit', bType: null, wkt: true },
  ];

  let seq = 1;
  let r1 = 0;
  let w1 = 0;
  let lb1 = 0;

  inn1Overs.push({
    id: 'inn1-o1',
    inningsId: inn1Id,
    overNumber: 1,
    status: 'COMPLETED',
    bowlerId: 'p-starc',
    totalRuns: 11,
    wickets: 1,
    legalBalls: 6,
    totalDeliveries: 6,
    startedAt: new Date('2026-12-23T09:50:00Z'),
    completedAt: new Date('2026-12-23T09:52:00Z'),
  });

  o1Specs.forEach((s, idx) => {
    r1 += s.runs;
    lb1 += 1;
    if (s.wkt) w1 += 1;
    inn1Balls.push(
      makeBall({
        seq: seq++,
        inningsId: inn1Id,
        overId: 'inn1-o1',
        overNumber: 1,
        deliveryNumber: idx + 1,
        strikerId: s.striker,
        nonStrikerId: s.nonStriker,
        bowlerId: 'p-starc',
        runsOffBat: s.offBat,
        totalRuns: s.runs,
        boundaryType: s.bType,
        isWicket: s.wkt,
        wicketType: s.wkt ? 'CAUGHT' : null,
        dismissedPlayerId: s.wkt ? 'p-gill' : null,
        fielderId: s.wkt ? 'p-maxwell' : null,
        creditedToBowler: s.wkt,
        inningsRunsAfter: r1,
        inningsWicketsAfter: w1,
        inningsLegalBallsAfter: lb1,
      }),
    );
  });

  // Overs 2..6 (Cummins alternates with Starc; Kohli arrives & dominates)
  for (let oNum = 2; oNum <= 6; oNum++) {
    const bowlerId = oNum % 2 === 0 ? 'p-cummins' : 'p-starc';
    const overId = `inn1-o${oNum}`;
    const isOver4 = oNum === 4; // Wide + 6 runs in over 4 (highest over = 15 runs with 2 wides)
    let overRuns = 0;
    let deliveryNum = 1;

    if (isOver4) {
      // Wide delivery (2 wide runs) -> does NOT increment legalBalls
      r1 += 2;
      overRuns += 2;
      inn1Balls.push(
        makeBall({
          seq: seq++,
          inningsId: inn1Id,
          overId,
          overNumber: oNum,
          deliveryNumber: deliveryNum++,
          strikerId: 'p-kohli',
          nonStrikerId: 'p-rohit',
          bowlerId,
          extraType: 'WIDE',
          runsOffBat: 0,
          wideRuns: 2,
          totalRuns: 2,
          isLegal: false,
          inningsRunsAfter: r1,
          inningsWicketsAfter: w1,
          inningsLegalBallsAfter: lb1,
        }),
      );
    }

    for (let ballIdx = 1; ballIdx <= 6; ballIdx++) {
      const batRuns =
        isOver4 && ballIdx <= 2
          ? 6
          : oNum === 2 && ballIdx === 1
            ? 1
            : oNum === 6 && ballIdx === 6
              ? 4
              : 1;
      const bType = batRuns === 6 ? 'SIX' : batRuns === 4 ? 'FOUR' : null;
      r1 += batRuns;
      lb1 += 1;
      overRuns += batRuns;
      inn1Balls.push(
        makeBall({
          seq: seq++,
          inningsId: inn1Id,
          overId,
          overNumber: oNum,
          deliveryNumber: deliveryNum++,
          strikerId: 'p-kohli',
          nonStrikerId: 'p-rohit',
          bowlerId,
          runsOffBat: batRuns,
          totalRuns: batRuns,
          boundaryType: bType,
          inningsRunsAfter: r1,
          inningsWicketsAfter: w1,
          inningsLegalBallsAfter: lb1,
        }),
      );
    }

    inn1Overs.push({
      id: overId,
      inningsId: inn1Id,
      overNumber: oNum,
      status: 'COMPLETED',
      bowlerId,
      totalRuns: overRuns,
      wickets: 0,
      legalBalls: 6,
      totalDeliveries: deliveryNum - 1,
      startedAt: new Date('2026-12-23T09:53:00Z'),
      completedAt: new Date('2026-12-23T09:54:00Z'),
    });
  }

  // Over 7: Zampa bowls; NB + 4 by Kohli, then RUN_OUT of Rohit (not credited to Zampa!), total = 8 runs
  const o7StartSeq = seq;
  void o7StartSeq;
  inn1Overs.push({
    id: 'inn1-o7',
    inningsId: inn1Id,
    overNumber: 7,
    status: 'COMPLETED',
    bowlerId: 'p-zampa',
    totalRuns: 8,
    wickets: 1,
    legalBalls: 6,
    totalDeliveries: 7,
    startedAt: new Date('2026-12-23T09:55:00Z'),
    completedAt: new Date('2026-12-23T09:56:00Z'),
  });
  // Ball 7.1: NO_BALL + 4 off bat = 5 total
  r1 += 5;
  inn1Balls.push(
    makeBall({
      seq: seq++,
      inningsId: inn1Id,
      overId: 'inn1-o7',
      overNumber: 7,
      deliveryNumber: 1,
      strikerId: 'p-kohli',
      nonStrikerId: 'p-rohit',
      bowlerId: 'p-zampa',
      extraType: 'NO_BALL',
      runsOffBat: 4,
      noBallRuns: 1,
      totalRuns: 5,
      isLegal: false,
      boundaryType: 'FOUR',
      matchPhase: 'MIDDLE',
      inningsRunsAfter: r1,
      inningsWicketsAfter: w1,
      inningsLegalBallsAfter: lb1,
    }),
  );
  // 5 dot balls + 1 leg bye (2) + run out Rohit on last ball
  for (let i = 1; i <= 5; i++) {
    const legBye = i === 1 ? 2 : 0;
    r1 += legBye;
    lb1 += 1;
    inn1Balls.push(
      makeBall({
        seq: seq++,
        inningsId: inn1Id,
        overId: 'inn1-o7',
        overNumber: 7,
        deliveryNumber: i + 1,
        strikerId: 'p-kohli',
        nonStrikerId: 'p-rohit',
        bowlerId: 'p-zampa',
        extraType: legBye > 0 ? 'LEG_BYE' : 'NONE',
        runsOffBat: 0,
        legByeRuns: legBye,
        totalRuns: legBye,
        matchPhase: 'MIDDLE',
        inningsRunsAfter: r1,
        inningsWicketsAfter: w1,
        inningsLegalBallsAfter: lb1,
      }),
    );
  }
  r1 += 1;
  lb1 += 1;
  w1 += 1;
  inn1Balls.push(
    makeBall({
      seq: seq++,
      inningsId: inn1Id,
      overId: 'inn1-o7',
      overNumber: 7,
      deliveryNumber: 7,
      strikerId: 'p-rohit',
      nonStrikerId: 'p-kohli',
      bowlerId: 'p-zampa',
      runsOffBat: 1,
      totalRuns: 1,
      isWicket: true,
      wicketType: 'RUN_OUT',
      dismissedPlayerId: 'p-rohit',
      fielderId: 'p-cummins',
      creditedToBowler: false, // Run-out NOT credited to bowler!
      matchPhase: 'MIDDLE',
      inningsRunsAfter: r1,
      inningsWicketsAfter: w1,
      inningsLegalBallsAfter: lb1,
    }),
  );

  // Innings 2: Australia chasing r1 + 1; completed 1 over (6 runs, 1 wkt by Bumrah) + partial over 2 starting with a WIDE!
  const target = r1 + 1;
  const inn2Overs: AskSnapshotOver[] = [
    {
      id: 'inn2-o1',
      inningsId: inn2Id,
      overNumber: 1,
      status: 'COMPLETED',
      bowlerId: 'p-bumrah',
      totalRuns: 6,
      wickets: 1,
      legalBalls: 6,
      totalDeliveries: 6,
      startedAt: new Date('2026-12-23T09:58:00Z'),
      completedAt: new Date('2026-12-23T09:59:00Z'),
    },
    {
      id: 'inn2-o2',
      inningsId: inn2Id,
      overNumber: 2,
      status: 'IN_PROGRESS',
      bowlerId: 'p-pandya',
      totalRuns: 5,
      wickets: 0,
      legalBalls: 1,
      totalDeliveries: 2,
      startedAt: new Date('2026-12-23T10:00:00Z'),
      completedAt: null,
    },
  ];

  const inn2Balls: AskSnapshotBall[] = [];
  let r2 = 0;
  let w2 = 0;
  let lb2 = 0;
  const inn2O1Runs = [1, 4, 0, 0, 1, 0];
  inn2O1Runs.forEach((run, i) => {
    r2 += run;
    lb2 += 1;
    const isWkt = i === 5;
    if (isWkt) w2 += 1;
    inn2Balls.push(
      makeBall({
        seq: seq++,
        inningsId: inn2Id,
        overId: 'inn2-o1',
        overNumber: 1,
        deliveryNumber: i + 1,
        strikerId: 'p-head',
        nonStrikerId: 'p-marsh',
        bowlerId: 'p-bumrah',
        runsOffBat: run,
        totalRuns: run,
        boundaryType: run === 4 ? 'FOUR' : null,
        isWicket: isWkt,
        wicketType: isWkt ? 'BOWLED' : null,
        dismissedPlayerId: isWkt ? 'p-head' : null,
        creditedToBowler: isWkt,
        inningsRunsAfter: r2,
        inningsWicketsAfter: w2,
        inningsLegalBallsAfter: lb2,
      }),
    );
  });

  // Over 2.0->2.1: first ball is a WIDE (tests that score after 1 completed over remains over 1 total=6, NOT 7!)
  r2 += 1;
  inn2Balls.push(
    makeBall({
      seq: seq++,
      inningsId: inn2Id,
      overId: 'inn2-o2',
      overNumber: 2,
      deliveryNumber: 1,
      strikerId: 'p-maxwell',
      nonStrikerId: 'p-marsh',
      bowlerId: 'p-pandya',
      extraType: 'WIDE',
      runsOffBat: 0,
      wideRuns: 1,
      totalRuns: 1,
      isLegal: false,
      inningsRunsAfter: r2,
      inningsWicketsAfter: w2,
      inningsLegalBallsAfter: lb2,
    }),
  );
  // Over 2.1 legal four
  r2 += 4;
  lb2 += 1;
  inn2Balls.push(
    makeBall({
      seq: seq++,
      inningsId: inn2Id,
      overId: 'inn2-o2',
      overNumber: 2,
      deliveryNumber: 2,
      strikerId: 'p-maxwell',
      nonStrikerId: 'p-marsh',
      bowlerId: 'p-pandya',
      runsOffBat: 4,
      totalRuns: 4,
      boundaryType: 'FOUR',
      inningsRunsAfter: r2,
      inningsWicketsAfter: w2,
      inningsLegalBallsAfter: lb2,
    }),
  );

  const innings1: AskSnapshotInnings = {
    id: inn1Id,
    inningsNumber: 1,
    battingTeamId: TEAM_INDIA.id,
    bowlingTeamId: TEAM_AUSTRALIA.id,
    status: 'COMPLETED',
    totalRuns: r1,
    wickets: w1,
    legalBalls: lb1,
    totalDeliveries: inn1Balls.length,
    wides: 2,
    noBalls: 1,
    byes: 0,
    legByes: 2,
    target: null,
    strikerId: 'p-kohli',
    nonStrikerId: null,
    currentBowlerId: 'p-zampa',
    freeHitPending: false,
    overs: inn1Overs,
    balls: inn1Balls,
  };

  const innings2: AskSnapshotInnings = {
    id: inn2Id,
    inningsNumber: 2,
    battingTeamId: TEAM_AUSTRALIA.id,
    bowlingTeamId: TEAM_INDIA.id,
    status: 'LIVE',
    totalRuns: r2,
    wickets: w2,
    legalBalls: lb2,
    totalDeliveries: inn2Balls.length,
    wides: 1,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    target,
    strikerId: 'p-maxwell',
    nonStrikerId: 'p-marsh',
    currentBowlerId: 'p-pandya',
    freeHitPending: false,
    overs: inn2Overs,
    balls: inn2Balls,
  };

  return {
    matchId: 'demo',
    title: 'India vs Australia',
    format: 'T20',
    status: 'LIVE',
    oversPerInnings: 20,
    ballsPerOver: 6,
    currentSeq: seq - 1,
    updatedAt: new Date('2026-12-23T10:00:05.000Z'),
    teamA: TEAM_INDIA,
    teamB: TEAM_AUSTRALIA,
    cycle: {
      id: 'cycle-2',
      cycleNumber: 2,
      status: 'LIVE',
      currentInningsNumber: 2,
      firstBattingTeamId: TEAM_INDIA.id,
      winnerTeamId: null,
      resultType: null,
      resultDescription: null,
      startSeq: 1,
      endSeq: null,
      players: FIXTURE_PLAYERS,
      innings: [innings1, innings2],
    },
    previousCompletedCycle: {
      id: 'cycle-1',
      cycleNumber: 1,
      winnerTeamId: TEAM_INDIA.id,
      resultType: 'WIN',
      resultDescription: 'India won by 14 runs',
    },
    ...overrides,
  };
}
