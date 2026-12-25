import { describe, expect, it, vi } from 'vitest';
import type { BallHistoryRecord, EnginePlayer } from '@krikbuzz/cricket-engine';
import {
  buildDeterministicSummary,
  buildInningsSummaryFacts,
  generateHighlightCandidates,
  GroundedSummaryGenerator,
  selectThreeHighlights,
  SummaryGenerationError,
  validateAndRenderSummary,
  type CompletedInningsSummarySource,
  type SummaryCompletionClient,
} from '../../packages/ai/src/index.js';

function makePlayer(
  id: string,
  teamId: string,
  name: string,
  battingPosition: number,
): EnginePlayer {
  return {
    id,
    teamId,
    name,
    shortName: name.split(' ').slice(-1)[0] ?? name,
    role: battingPosition <= 6 ? 'BATTER' : 'BOWLER',
    bowlingStyle: battingPosition <= 6 ? 'NONE' : 'RIGHT_ARM_FAST',
    battingPosition,
    isCaptain: battingPosition === 1,
    isWicketKeeper: battingPosition === 5,
  };
}

const BATTING_XI: EnginePlayer[] = [
  makePlayer('bat-1', 'ind', 'Rohit Sharma', 1),
  makePlayer('bat-2', 'ind', 'Virat Kohli', 2),
  makePlayer('bat-3', 'ind', 'Shubman Gill', 3),
  makePlayer('bat-4', 'ind', 'Suryakumar Yadav', 4),
];

const BOWLING_XI: EnginePlayer[] = [
  makePlayer('bowl-1', 'aus', 'Mitchell Starc', 8),
  makePlayer('bowl-2', 'aus', 'Pat Cummins', 9),
  makePlayer('bowl-3', 'aus', 'Adam Zampa', 10),
];

function makeBall(overrides: Partial<BallHistoryRecord> & { seq: number }): BallHistoryRecord {
  return {
    overNumber: Math.floor((overrides.seq - 1) / 6) + 1,
    strikerId: 'bat-1',
    nonStrikerId: 'bat-2',
    bowlerId: 'bowl-1',
    dismissedPlayerId: null,
    fielderId: null,
    extraType: 'NONE',
    runsOffBat: 1,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    totalRuns: overrides.runsOffBat ?? 1,
    isLegal: true,
    boundaryType: null,
    isWicket: false,
    wicketType: null,
    creditedToBowler: true,
    inningsRunsAfter: 1,
    inningsWicketsAfter: 0,
    inningsLegalBallsAfter: overrides.seq,
    ...overrides,
  };
}

function makeStandardSource(
  overrides: Partial<CompletedInningsSummarySource> = {},
): CompletedInningsSummarySource {
  const balls: BallHistoryRecord[] = [
    makeBall({
      seq: 1,
      strikerId: 'bat-1',
      nonStrikerId: 'bat-2',
      bowlerId: 'bowl-1',
      runsOffBat: 4,
      boundaryType: 'FOUR',
      totalRuns: 4,
    }),
    makeBall({
      seq: 2,
      strikerId: 'bat-1',
      nonStrikerId: 'bat-2',
      bowlerId: 'bowl-1',
      runsOffBat: 6,
      boundaryType: 'SIX',
      totalRuns: 6,
    }),
    makeBall({
      seq: 3,
      strikerId: 'bat-1',
      nonStrikerId: 'bat-2',
      bowlerId: 'bowl-1',
      runsOffBat: 2,
      totalRuns: 2,
    }),
    makeBall({
      seq: 4,
      strikerId: 'bat-1',
      nonStrikerId: 'bat-2',
      bowlerId: 'bowl-1',
      runsOffBat: 0,
      totalRuns: 0,
      isWicket: true,
      wicketType: 'CAUGHT',
      dismissedPlayerId: 'bat-1',
      fielderId: 'bowl-2',
      creditedToBowler: true,
    }),
    makeBall({
      seq: 5,
      strikerId: 'bat-3',
      nonStrikerId: 'bat-2',
      bowlerId: 'bowl-1',
      runsOffBat: 4,
      boundaryType: 'FOUR',
      totalRuns: 4,
    }),
    makeBall({
      seq: 6,
      strikerId: 'bat-2',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-1',
      runsOffBat: 6,
      boundaryType: 'SIX',
      totalRuns: 6,
    }),
    makeBall({
      seq: 7,
      overNumber: 2,
      strikerId: 'bat-2',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-2',
      runsOffBat: 6,
      boundaryType: 'SIX',
      totalRuns: 6,
    }),
    makeBall({
      seq: 8,
      overNumber: 2,
      strikerId: 'bat-2',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-2',
      runsOffBat: 6,
      boundaryType: 'SIX',
      totalRuns: 6,
    }),
    makeBall({
      seq: 9,
      overNumber: 2,
      strikerId: 'bat-2',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-2',
      runsOffBat: 4,
      boundaryType: 'FOUR',
      totalRuns: 4,
    }),
    makeBall({
      seq: 10,
      overNumber: 2,
      strikerId: 'bat-2',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-2',
      runsOffBat: 0,
      totalRuns: 0,
      isWicket: true,
      wicketType: 'BOWLED',
      dismissedPlayerId: 'bat-2',
      creditedToBowler: true,
    }),
    makeBall({
      seq: 11,
      overNumber: 2,
      strikerId: 'bat-4',
      nonStrikerId: 'bat-3',
      bowlerId: 'bowl-2',
      runsOffBat: 1,
      totalRuns: 1,
    }),
    makeBall({
      seq: 12,
      overNumber: 2,
      strikerId: 'bat-3',
      nonStrikerId: 'bat-4',
      bowlerId: 'bowl-2',
      runsOffBat: 0,
      totalRuns: 0,
      isWicket: true,
      wicketType: 'RUN_OUT',
      dismissedPlayerId: 'bat-3',
      fielderId: 'bowl-3',
      creditedToBowler: false,
    }),
  ];

  return {
    matchId: 'demo',
    oversPerInnings: 20,
    ballsPerOver: 6,
    cycleId: 'cycle-1',
    cycleNumber: 1,
    matchResultType: null,
    matchResultDescription: null,
    inningsId: 'inn-1',
    inningsNumber: 1,
    battingTeamName: 'India',
    battingTeamShortName: 'IND',
    bowlingTeamName: 'Australia',
    bowlingTeamShortName: 'AUS',
    runs: 39,
    wickets: 3,
    legalBalls: 12,
    extras: 0,
    target: null,
    sourceSeq: 12,
    battingXI: BATTING_XI,
    bowlingXI: BOWLING_XI,
    completedOvers: [
      { overNumber: 1, totalRuns: 22, wickets: 1 },
      { overNumber: 2, totalRuns: 17, wickets: 2 },
    ],
    balls,
    ...overrides,
  };
}

describe('Module 11 Unit Tests — Grounded AI Innings Summaries & Highlights (Section 42)', () => {
  it('extracts accurate top scorer, bowler wickets (excluding run-outs), partnership, and powerplay stats', () => {
    const facts = buildInningsSummaryFacts(makeStandardSource());
    expect(facts.topScorers[0]?.name).toBe('Virat Kohli');
    expect(facts.topScorers[0]?.runs).toBe(22);
    // Run-out by Adam Zampa is creditedToBowler: false, so Pat Cummins has 1 and Mitchell Starc has 1
    expect(facts.leadingBowlers).toHaveLength(2);
    expect(facts.leadingBowlers.every((b) => b.wickets === 1)).toBe(true);
    expect(facts.highestCompletedOvers[0]).toEqual({ overNumber: 1, runs: 22, wickets: 1 });
    expect(facts.highestPartnership).not.toBeNull();
    expect(facts.powerplay).not.toBeNull();
  });

  it('always produces strictly 3 distinct factual highlights for standard innings and every cricket edge case', () => {
    // Edge 1: Standard completed innings
    const std = selectThreeHighlights(buildInningsSummaryFacts(makeStandardSource()));
    expect(std).toHaveLength(3);
    expect(new Set(std.map((c) => c.candidateId)).size).toBe(3);

    // Edge 2: 0-run innings (all out for 0)
    const zeroRuns = selectThreeHighlights(
      buildInningsSummaryFacts(
        makeStandardSource({
          runs: 0,
          wickets: 10,
          legalBalls: 10,
          completedOvers: [{ overNumber: 1, totalRuns: 0, wickets: 6 }],
          balls: [
            makeBall({
              seq: 1,
              runsOffBat: 0,
              totalRuns: 0,
              isWicket: true,
              wicketType: 'BOWLED',
              dismissedPlayerId: 'bat-1',
              creditedToBowler: true,
            }),
          ],
        }),
      ),
    );
    expect(zeroRuns).toHaveLength(3);
    expect(new Set(zeroRuns.map((c) => c.candidateId)).size).toBe(3);

    // Edge 3: 0-wicket innings (no leading bowler candidate)
    const noWickets = selectThreeHighlights(
      buildInningsSummaryFacts(
        makeStandardSource({
          wickets: 0,
          balls: [
            makeBall({ seq: 1, runsOffBat: 4, boundaryType: 'FOUR', totalRuns: 4 }),
            makeBall({ seq: 2, runsOffBat: 6, boundaryType: 'SIX', totalRuns: 6 }),
          ],
          runs: 10,
          legalBalls: 2,
          completedOvers: [],
        }),
      ),
    );
    expect(noWickets).toHaveLength(3);
    expect(noWickets.some((c) => c.candidateId === 'LEADING_WICKET_TAKER')).toBe(false);

    // Edge 4: Single-delivery 2nd innings target chase (< 1 over completed)
    const oneBallChase = selectThreeHighlights(
      buildInningsSummaryFacts(
        makeStandardSource({
          inningsId: 'inn-2',
          inningsNumber: 2,
          target: 145,
          runs: 145,
          wickets: 4,
          legalBalls: 1,
          matchResultType: 'WIN',
          matchResultDescription: 'India won by 6 wickets',
          completedOvers: [],
          balls: [
            makeBall({
              seq: 121,
              overNumber: 1,
              runsOffBat: 1,
              totalRuns: 1,
              inningsRunsAfter: 145,
              inningsWicketsAfter: 4,
              inningsLegalBallsAfter: 1,
            }),
          ],
        }),
      ),
    );
    expect(oneBallChase).toHaveLength(3);
    expect(oneBallChase[0]?.candidateId).toBe('SUCCESSFUL_CHASE');

    // Edge 5: Tied top scorers and match tied
    const tiedFacts = buildInningsSummaryFacts(
      makeStandardSource({
        inningsId: 'inn-2-tie',
        inningsNumber: 2,
        target: 151,
        runs: 150,
        wickets: 6,
        legalBalls: 120,
        matchResultType: 'TIE',
        matchResultDescription: 'Match tied on 150 runs',
        balls: [
          makeBall({
            seq: 1,
            strikerId: 'bat-1',
            nonStrikerId: 'bat-2',
            runsOffBat: 6,
            totalRuns: 6,
          }),
          makeBall({
            seq: 2,
            strikerId: 'bat-2',
            nonStrikerId: 'bat-1',
            runsOffBat: 6,
            totalRuns: 6,
          }),
        ],
      }),
    );
    expect(tiedFacts.topScorers.length).toBe(2);
    const tiedHighlights = selectThreeHighlights(tiedFacts);
    expect(tiedHighlights).toHaveLength(3);
    expect(tiedHighlights.some((h) => h.defaultText.includes('joint top scorers'))).toBe(true);
  });

  it('validates structured schema strictly and rejects wrong highlight counts, duplicates, and hallucinations', () => {
    const facts = buildInningsSummaryFacts(makeStandardSource());
    const chosen = selectThreeHighlights(facts);
    const validRaw = {
      summary: '{battingTeam} posted {finalScore} in {overs} overs against {bowlingTeam}.',
      highlights: chosen.map((c) => ({
        candidateId: c.candidateId,
        text: c.defaultText,
      })),
    };

    const rendered = validateAndRenderSummary({
      rawOutput: validRaw,
      facts,
      selectedCandidates: chosen,
    });
    expect(rendered.summary).toContain('India posted 39/3 in 2.0 overs against Australia.');
    expect(rendered.highlights).toHaveLength(3);

    // Rejects 2 highlights instead of 3
    expect(() =>
      validateAndRenderSummary({
        rawOutput: { ...validRaw, highlights: validRaw.highlights.slice(0, 2) },
        facts,
        selectedCandidates: chosen,
      }),
    ).toThrowError(SummaryGenerationError);

    // Rejects duplicate candidateIds
    expect(() =>
      validateAndRenderSummary({
        rawOutput: {
          ...validRaw,
          highlights: [validRaw.highlights[0], validRaw.highlights[0], validRaw.highlights[1]],
        },
        facts,
        selectedCandidates: chosen,
      }),
    ).toThrowError(SummaryGenerationError);

    // Rejects unknown placeholder
    expect(() =>
      validateAndRenderSummary({
        rawOutput: {
          ...validRaw,
          summary: '{battingTeam} scored {imaginaryNumber} runs.',
        },
        facts,
        selectedCandidates: chosen,
      }),
    ).toThrowError(/unknown placeholder|Placeholder/i);

    // Rejects hallucinated numbers not present in candidate facts
    expect(() =>
      validateAndRenderSummary({
        rawOutput: {
          ...validRaw,
          highlights: [
            {
              candidateId: chosen[0].candidateId,
              text: `${chosen[0].defaultText} plus an invented 999 run bonus.`,
            },
            validRaw.highlights[1]!,
            validRaw.highlights[2]!,
          ],
        },
        facts,
        selectedCandidates: chosen,
      }),
    ).toThrowError(/Unauthorized number/);

    // Rejects invented weather/venue/speed claims
    expect(() =>
      validateAndRenderSummary({
        rawOutput: {
          summary: '{battingTeam} posted {finalScore} in heavy rain at the stadium.',
          highlights: validRaw.highlights,
        },
        facts,
        selectedCandidates: chosen,
      }),
    ).toThrowError(/Unsupported summary claim/i);
  });

  it('performs 1 corrective validation retry cleanly and generates deterministic fallback with 3 highlights', async () => {
    const facts = buildInningsSummaryFacts(makeStandardSource());
    const chosen = selectThreeHighlights(facts);
    const generateMock = vi
      .fn<SummaryCompletionClient['createStructuredJsonCompletionWithUsage']>()
      .mockResolvedValueOnce({
        data: {
          summary: '{battingTeam} hit {finalScore} with a fake 145 km/h pitch speed.',
          highlights: chosen.map((c) => ({ candidateId: c.candidateId, text: c.defaultText })),
        },
        inputTokens: 90,
        outputTokens: 55,
        latencyMs: 120,
      })
      .mockResolvedValueOnce({
        data: {
          summary: '{battingTeam} finished at {finalScore} in {overs} overs against {bowlingTeam}.',
          highlights: chosen.map((c) => ({ candidateId: c.candidateId, text: c.defaultText })),
        },
        inputTokens: 95,
        outputTokens: 50,
        latencyMs: 110,
      });

    const generator = new GroundedSummaryGenerator({
      client: { createStructuredJsonCompletionWithUsage: generateMock },
      maxValidationRetries: 1,
    });

    const result = await generator.generate(facts);
    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(result.highlights).toHaveLength(3);
    expect(result.inputTokens).toBe(185);
    expect(result.outputTokens).toBe(105);

    // Deterministic template fallback verification
    const fallback = buildDeterministicSummary(facts);
    expect(fallback.highlights).toHaveLength(3);
    expect(fallback.summary).toContain('India posted 39/3 in 2.0 overs');
    const allCandidates = generateHighlightCandidates(facts);
    expect(allCandidates.length).toBeGreaterThanOrEqual(3);
  });
});
