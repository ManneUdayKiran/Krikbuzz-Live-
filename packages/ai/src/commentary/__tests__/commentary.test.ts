import { describe, expect, it, vi } from 'vitest';
import {
  AiServiceError,
  buildCommentaryFacts,
  classifyDeliveryOutcome,
  CommentaryGenerationError,
  generateFallbackCommentary,
  GroundedCommentaryGenerator,
  validateAndRenderCommentary,
  type CommentaryFactsSourceInput,
} from '@krikbuzz/ai';

function baseBall(overrides: Partial<CommentaryFactsSourceInput> = {}): CommentaryFactsSourceInput {
  return {
    id: 'ball-uuid-121',
    matchId: 'demo',
    seq: 121,
    cycle: 1,
    innings: 1,
    overNumber: 18,
    overLabel: '17.2',
    batsman: 'Hardik Pandya',
    nonStriker: 'Ravindra Jadeja',
    bowler: 'Mitchell Starc',
    runsOffBat: 0,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    totalRuns: 0,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    creditedToBowler: false,
    isFreeHit: false,
    completedRunningRuns: 0,
    shotType: null,
    shotDirection: null,
    boundaryType: null,
    inningsRunsAfter: 150,
    inningsWicketsAfter: 4,
    inningsLegalBallsAfter: 104,
    ...overrides,
  };
}

describe('Module 9 Delivery Facts Extraction & Classification (Section 33)', () => {
  it('extracts exact historical players, snapshot score, BigInt seq, and distinguishes boundary vs running 4 and compound outcomes', () => {
    const facts = buildCommentaryFacts(
      baseBall({
        seq: 121n,
        runsOffBat: 4,
        boundaryType: 'FOUR',
        totalRuns: 4,
        shotType: 'Cover drive',
        shotDirection: 'Cover',
      }),
    );

    expect(facts.seq).toBe(121);
    expect(facts.batsman).toBe('Hardik Pandya');
    expect(facts.nonStriker).toBe('Ravindra Jadeja');
    expect(facts.bowler).toBe('Mitchell Starc');
    expect(facts.inningsRunsAfter).toBe(150);
    expect(facts.shotType).toBe('Cover drive');
    expect(facts.shotDirection).toBe('Cover');
    expect(facts.classifications).toEqual(['FOUR']);

    // Non-boundary 4 completed running runs is NOT classified as boundary FOUR
    const runningFour = classifyDeliveryOutcome(
      baseBall({ runsOffBat: 4, totalRuns: 4, boundaryType: null }),
    );
    expect(runningFour).not.toContain('FOUR');

    // No-ball + 4 preserves both components
    const nbFour = classifyDeliveryOutcome(
      baseBall({
        noBallRuns: 1,
        runsOffBat: 4,
        totalRuns: 5,
        boundaryType: 'FOUR',
        isLegal: false,
      }),
    );
    expect(nbFour).toEqual(['COMPOUND_DELIVERY', 'NO_BALL', 'FOUR']);

    // Caught dismissal preserves fielder & null shot metadata stays null
    const caughtFacts = buildCommentaryFacts(
      baseBall({
        bowler: 'Pat Cummins',
        isWicket: true,
        wicketType: 'CAUGHT',
        dismissedPlayer: 'Hardik Pandya',
        fielder: 'Glenn Maxwell',
        creditedToBowler: true,
      }),
    );
    expect(caughtFacts.fielder).toBe('Glenn Maxwell');
    expect(caughtFacts.shotType).toBeNull();
    expect(caughtFacts.shotDirection).toBeNull();
  });
});

describe('Module 9 AI Output Validation & Hallucination Prevention (Section 34)', () => {
  it('accepts valid grounded templates with placeholders and ordinary literal facts across outcomes', () => {
    const sixFacts = buildCommentaryFacts(
      baseBall({
        runsOffBat: 6,
        boundaryType: 'SIX',
        totalRuns: 6,
        shotType: 'Lofted drive',
        shotDirection: 'Long-on',
      }),
    );
    const rendered = validateAndRenderCommentary({
      rawOutput: { commentary: 'SIX! {batsman} sends {bowler} over {shotDirection}.' },
      facts: sixFacts,
    });
    expect(rendered).toBe('SIX! Hardik Pandya sends Mitchell Starc over long-on.');

    const runOutFacts = buildCommentaryFacts(
      baseBall({
        isWicket: true,
        wicketType: 'RUN_OUT',
        dismissedPlayer: 'Shubman Gill',
        batsman: 'Shubman Gill',
        fielder: 'Glenn Maxwell',
        creditedToBowler: false,
      }),
    );
    expect(
      validateAndRenderCommentary({
        rawOutput: { commentary: 'RUN OUT! {dismissedPlayer} is dismissed by {fielder}.' },
        facts: runOutFacts,
      }),
    ).toBe('RUN OUT! Shubman Gill is dismissed by Glenn Maxwell.');

    const nbFourFacts = buildCommentaryFacts(
      baseBall({
        noBallRuns: 1,
        runsOffBat: 4,
        boundaryType: 'FOUR',
        totalRuns: 5,
        isLegal: false,
      }),
    );
    expect(
      validateAndRenderCommentary({
        rawOutput: { commentary: 'NO-BALL! {batsman} adds a boundary too, five runs added.' },
        facts: nbFourFacts,
      }),
    ).toContain('Hardik Pandya');
  });

  it('rejects schema defects, unsupported claims, invented names/shots/speeds/milestones, and factual contradictions', () => {
    const dotFacts = buildCommentaryFacts(baseBall({ totalRuns: 0, runsOffBat: 0 }));
    const sixNoMeta = buildCommentaryFacts(
      baseBall({
        runsOffBat: 6,
        boundaryType: 'SIX',
        totalRuns: 6,
        shotDirection: null,
        shotType: null,
      }),
    );
    const caughtFacts = buildCommentaryFacts(
      baseBall({
        isWicket: true,
        wicketType: 'CAUGHT',
        dismissedPlayer: 'Hardik Pandya',
        fielder: 'Glenn Maxwell',
        bowler: 'Pat Cummins',
      }),
    );

    const rejectCases: Array<{ facts: ReturnType<typeof buildCommentaryFacts>; raw: unknown }> = [
      { facts: dotFacts, raw: { commentary: '' } },
      { facts: dotFacts, raw: { commentary: 'Line 1\nLine 2' } },
      { facts: dotFacts, raw: { commentary: '<b>Starc bowls</b>', extra: true } },
      { facts: dotFacts, raw: { commentary: 'Starc to Pandya https://spam.example.com' } },
      { facts: dotFacts, raw: { commentary: 'A '.repeat(120) } },
      { facts: dotFacts, raw: { commentary: 'Jasprit Bumrah bowls to Hardik Pandya, no run.' } },
      { facts: dotFacts, raw: { commentary: 'Pandya takes a single off Starc.' } },
      { facts: dotFacts, raw: { commentary: 'OUT! Hardik Pandya is bowled by Starc.' } },
      { facts: dotFacts, raw: { commentary: 'Starc bowls at 148 mph to Pandya, no run.' } },
      { facts: dotFacts, raw: { commentary: 'Pandya celebrates a century off Starc!' } },
      { facts: dotFacts, raw: { commentary: 'Match-winning delivery from Starc!' } },
      { facts: dotFacts, raw: { commentary: '{unknownPlaceholder} bowls well.' } },
      { facts: dotFacts, raw: { commentary: 'Caught by {fielder} off Starc.' } },
      { facts: sixNoMeta, raw: { commentary: 'SIX! {batsman} launches it over {shotDirection}.' } },
      { facts: sixNoMeta, raw: { commentary: 'SIX! Hardik Pandya launches it over long-on.' } },
      { facts: sixNoMeta, raw: { commentary: 'FOUR! Hardik Pandya hits a boundary.' } },
      { facts: caughtFacts, raw: { commentary: 'OUT! Cummins clean bowled Pandya!' } },
      {
        facts: buildCommentaryFacts(baseBall({ runsOffBat: 1, totalRuns: 1 })),
        raw: { commentary: 'Hardik Pandya picks up two runs off Mitchell Starc.' },
      },
      {
        facts: buildCommentaryFacts(
          baseBall({ shotType: 'Pull', runsOffBat: 4, boundaryType: 'FOUR', totalRuns: 4 }),
        ),
        raw: { commentary: 'FOUR! Pandya plays a cover drive for four.' },
      },
    ];

    for (const testCase of rejectCases) {
      expect(() =>
        validateAndRenderCommentary({
          rawOutput: testCase.raw,
          facts: testCase.facts,
        }),
      ).toThrow(CommentaryGenerationError);
    }
  });

  it('performs one bounded corrective retry on validation failure and maps provider outages safely', async () => {
    const facts = buildCommentaryFacts(baseBall({ runsOffBat: 0, totalRuns: 0 }));
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { commentary: 'Pandya smashes a six! 🔥' }, // invalid on dot + emoji
        inputTokens: 40,
        outputTokens: 12,
        latencyMs: 50,
      })
      .mockResolvedValueOnce({
        data: { commentary: '{bowler} to {batsman}, no run from this delivery.' },
        inputTokens: 45,
        outputTokens: 15,
        latencyMs: 60,
      });

    const generator = new GroundedCommentaryGenerator({
      apiKey: 'test-key',
      maxValidationRetries: 1,
      clientFactory: () => ({ createStructuredJsonCompletionWithUsage: createMock }),
    });

    const res = await generator.generate(facts);
    expect(res.commentary).toBe('Mitchell Starc to Hardik Pandya, no run from this delivery.');
    expect(res.validationRetries).toBe(1);
    expect(res.inputTokens).toBe(85);
    expect(createMock).toHaveBeenCalledTimes(2);

    const failGenerator = new GroundedCommentaryGenerator({
      apiKey: 'test-key',
      clientFactory: () => ({
        createStructuredJsonCompletionWithUsage: async () => {
          throw new AiServiceError({ code: 'TIMEOUT', message: 'Timed out', isRetryable: true });
        },
      }),
    });
    await expect(failGenerator.generate(facts)).rejects.toMatchObject({
      code: 'PROVIDER_TIMEOUT',
      isRetryable: true,
    });
  });
});

describe('Module 9 Deterministic Fallback Commentary Tests (Section 35)', () => {
  it('generates accurate single-line verified fallback commentary for every cricket outcome category', () => {
    const cases: CommentaryFactsSourceInput[] = [
      baseBall({ totalRuns: 0, runsOffBat: 0 }),
      baseBall({ totalRuns: 1, runsOffBat: 1 }),
      baseBall({ totalRuns: 2, runsOffBat: 2 }),
      baseBall({ totalRuns: 3, runsOffBat: 3 }),
      baseBall({ totalRuns: 4, runsOffBat: 4, boundaryType: 'FOUR' }),
      baseBall({ totalRuns: 6, runsOffBat: 6, boundaryType: 'SIX' }),
      baseBall({ wideRuns: 1, totalRuns: 1, isLegal: false }),
      baseBall({ noBallRuns: 1, totalRuns: 1, isLegal: false }),
      baseBall({ byeRuns: 2, totalRuns: 2 }),
      baseBall({ legByeRuns: 1, totalRuns: 1 }),
      baseBall({ isWicket: true, wicketType: 'BOWLED', dismissedPlayer: 'Hardik Pandya' }),
      baseBall({
        isWicket: true,
        wicketType: 'CAUGHT',
        dismissedPlayer: 'Hardik Pandya',
        fielder: 'Maxwell',
      }),
      baseBall({ isWicket: true, wicketType: 'LBW', dismissedPlayer: 'Hardik Pandya' }),
      baseBall({
        isWicket: true,
        wicketType: 'RUN_OUT',
        dismissedPlayer: 'Hardik Pandya',
        completedRunningRuns: 1,
      }),
      baseBall({
        isWicket: true,
        wicketType: 'STUMPED',
        dismissedPlayer: 'Hardik Pandya',
        fielder: 'Inglis',
      }),
      baseBall({ isWicket: true, wicketType: 'HIT_WICKET', dismissedPlayer: 'Hardik Pandya' }),
      baseBall({
        noBallRuns: 1,
        runsOffBat: 4,
        boundaryType: 'FOUR',
        totalRuns: 5,
        isLegal: false,
      }),
      baseBall({
        noBallRuns: 1,
        runsOffBat: 6,
        boundaryType: 'SIX',
        totalRuns: 7,
        isLegal: false,
      }),
      baseBall({ isFreeHit: true, runsOffBat: 4, boundaryType: 'FOUR', totalRuns: 4 }),
    ];

    for (const c of cases) {
      const line = generateFallbackCommentary(buildCommentaryFacts(c));
      expect(line.length).toBeGreaterThan(5);
      expect(line).not.toContain('\n');
      expect(line).not.toMatch(/\{.*\}/);
    }
  });
});
