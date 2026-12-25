import {
  buildDeterministicSummary,
  buildInningsSummaryFacts,
  GroundedSummaryGenerator,
  loadAiConfigFromEnv,
  type CompletedInningsSummarySource,
} from '@krikbuzz/ai';
import type { BallHistoryRecord, EnginePlayer } from '@krikbuzz/cricket-engine';

const XIS: EnginePlayer[] = [
  {
    id: 'ind-1',
    teamId: 'ind',
    name: 'Virat Kohli',
    shortName: 'V Kohli',
    role: 'BATTER',
    bowlingStyle: 'RIGHT_ARM_MEDIUM',
    battingPosition: 1,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'ind-2',
    teamId: 'ind',
    name: 'Rohit Sharma',
    shortName: 'R Sharma',
    role: 'BATTER',
    bowlingStyle: 'OFF_SPIN',
    battingPosition: 2,
    isCaptain: true,
    isWicketKeeper: false,
  },
  {
    id: 'aus-1',
    teamId: 'aus',
    name: 'Mitchell Starc',
    shortName: 'M Starc',
    role: 'BOWLER',
    bowlingStyle: 'LEFT_ARM_FAST',
    battingPosition: 1,
    isCaptain: false,
    isWicketKeeper: false,
  },
  {
    id: 'aus-2',
    teamId: 'aus',
    name: 'Pat Cummins',
    shortName: 'P Cummins',
    role: 'BOWLER',
    bowlingStyle: 'RIGHT_ARM_FAST',
    battingPosition: 2,
    isCaptain: true,
    isWicketKeeper: false,
  },
];

const SCENARIOS: Array<{ name: string; source: CompletedInningsSummarySource }> = [
  {
    name: '20-over completed innings',
    source: {
      matchId: 'eval',
      oversPerInnings: 20,
      ballsPerOver: 6,
      cycleId: 'c1',
      cycleNumber: 1,
      matchResultType: null,
      matchResultDescription: null,
      inningsId: '00000000-0000-4000-8000-000000000001',
      inningsNumber: 1,
      battingTeamName: 'India',
      battingTeamShortName: 'IND',
      bowlingTeamName: 'Australia',
      bowlingTeamShortName: 'AUS',
      runs: 18,
      wickets: 1,
      legalBalls: 120,
      extras: 1,
      target: null,
      sourceSeq: 50,
      battingXI: XIS.slice(0, 2),
      bowlingXI: XIS.slice(2, 4),
      completedOvers: [{ overNumber: 18, totalRuns: 12, wickets: 1 }],
      balls: [
        {
          seq: 49,
          overNumber: 18,
          strikerId: 'ind-1',
          nonStrikerId: 'ind-2',
          bowlerId: 'aus-1',
          dismissedPlayerId: null,
          fielderId: null,
          extraType: 'NONE',
          runsOffBat: 6,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 6,
          isLegal: true,
          boundaryType: 'SIX',
          isWicket: false,
          wicketType: null,
          creditedToBowler: false,
          inningsRunsAfter: 12,
          inningsWicketsAfter: 0,
          inningsLegalBallsAfter: 119,
        } as BallHistoryRecord,
        {
          seq: 50,
          overNumber: 18,
          strikerId: 'ind-2',
          nonStrikerId: 'ind-1',
          bowlerId: 'aus-1',
          dismissedPlayerId: 'ind-2',
          fielderId: null,
          extraType: 'NONE',
          runsOffBat: 6,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 6,
          isLegal: true,
          boundaryType: 'SIX',
          isWicket: true,
          wicketType: 'BOWLED',
          creditedToBowler: true,
          inningsRunsAfter: 18,
          inningsWicketsAfter: 1,
          inningsLegalBallsAfter: 120,
        } as BallHistoryRecord,
      ],
    },
  },
  {
    name: '1-delivery winning chase',
    source: {
      matchId: 'eval',
      oversPerInnings: 20,
      ballsPerOver: 6,
      cycleId: 'c1',
      cycleNumber: 1,
      matchResultType: 'WIN',
      matchResultDescription: 'Australia won by 10 wickets',
      inningsId: '00000000-0000-4000-8000-000000000002',
      inningsNumber: 2,
      battingTeamName: 'Australia',
      battingTeamShortName: 'AUS',
      bowlingTeamName: 'India',
      bowlingTeamShortName: 'IND',
      runs: 6,
      wickets: 0,
      legalBalls: 1,
      extras: 0,
      target: 5,
      sourceSeq: 51,
      battingXI: XIS.slice(2, 4),
      bowlingXI: XIS.slice(0, 2),
      completedOvers: [],
      balls: [
        {
          seq: 51,
          overNumber: 1,
          strikerId: 'aus-1',
          nonStrikerId: 'aus-2',
          bowlerId: 'ind-1',
          dismissedPlayerId: null,
          fielderId: null,
          extraType: 'NONE',
          runsOffBat: 6,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          totalRuns: 6,
          isLegal: true,
          boundaryType: 'SIX',
          isWicket: false,
          wicketType: null,
          creditedToBowler: false,
          inningsRunsAfter: 6,
          inningsWicketsAfter: 0,
          inningsLegalBallsAfter: 1,
        } as BallHistoryRecord,
      ],
    },
  },
];

async function main() {
  const aiCfg = loadAiConfigFromEnv();
  if (!aiCfg.apiKey) {
    console.log(
      'SKIPPED: GROQ_API_KEY is not configured. Live Groq Innings Summary evaluation requires a valid server API key.',
    );
    return;
  }

  const generator = new GroundedSummaryGenerator({
    apiKey: aiCfg.apiKey,
    model: aiCfg.summaryModel,
    timeoutMs: 8000,
  });

  let aiSuccess = 0;
  let fallbacks = 0;
  const latencies: number[] = [];

  for (const s of SCENARIOS) {
    const facts = buildInningsSummaryFacts(s.source);
    try {
      const result = await generator.generate(facts);
      aiSuccess += 1;
      latencies.push(result.latencyMs);
      console.log(JSON.stringify({ scenario: s.name, source: 'ai', result }, null, 2));
    } catch (err) {
      fallbacks += 1;
      const fb = buildDeterministicSummary(facts);
      console.log(
        JSON.stringify({
          scenario: s.name,
          source: 'fallback',
          error: err instanceof Error ? err.message : String(err),
          fallback: fb,
        }),
      );
    }
  }

  console.log(JSON.stringify({ scenarios: SCENARIOS.length, aiSuccess, fallbacks, latencies }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
