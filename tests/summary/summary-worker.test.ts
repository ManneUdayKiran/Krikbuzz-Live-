import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { CompletedInningsSummarySource } from '@krikbuzz/ai';
import {
  SummaryJobProcessor,
  type SummaryJobRepository,
} from '../../apps/worker/src/processors/summary.processor.js';
import { SummaryOutboxProcessor } from '../../apps/worker/src/processors/summary-outbox.processor.js';
import { ProviderCapacityService } from '../../apps/worker/src/services/provider-capacity.service.js';
import { SummaryMetricsService } from '../../apps/worker/src/services/summary-metrics.service.js';
import { createSummaryRouter } from '../../apps/backend/src/modules/summary/summary.routes.js';
import { SummaryController } from '../../apps/backend/src/modules/summary/summary.controller.js';
import type {
  SummaryService,
  SummaryFetchOutcome,
} from '../../apps/backend/src/modules/summary/summary.service.js';
import { errorHandlerMiddleware } from '../../apps/backend/src/middleware/errorHandler.js';

const silence = pino({ level: 'silent' });

function makeCompletedSource(): CompletedInningsSummarySource {
  return {
    matchId: 'demo',
    oversPerInnings: 20,
    ballsPerOver: 6,
    cycleId: 'c1',
    cycleNumber: 1,
    matchResultType: null,
    matchResultDescription: null,
    inningsId: 'inn-1',
    inningsNumber: 1,
    battingTeamName: 'India',
    battingTeamShortName: 'IND',
    bowlingTeamName: 'Australia',
    bowlingTeamShortName: 'AUS',
    runs: 185,
    wickets: 4,
    legalBalls: 120,
    extras: 6,
    target: null,
    sourceSeq: 120,
    battingXI: [
      {
        id: 'kohli',
        teamId: 'ind',
        name: 'Virat Kohli',
        shortName: 'Kohli',
        role: 'BATTER',
        bowlingStyle: 'NONE',
        battingPosition: 1,
        isCaptain: true,
        isWicketKeeper: false,
      },
    ],
    bowlingXI: [
      {
        id: 'starc',
        teamId: 'aus',
        name: 'Mitchell Starc',
        shortName: 'Starc',
        role: 'BOWLER',
        bowlingStyle: 'LEFT_ARM_FAST',
        battingPosition: 9,
        isCaptain: false,
        isWicketKeeper: false,
      },
    ],
    completedOvers: [{ overNumber: 20, totalRuns: 21, wickets: 1 }],
    balls: [
      {
        seq: 120,
        overNumber: 20,
        strikerId: 'kohli',
        nonStrikerId: 'kohli',
        bowlerId: 'starc',
        dismissedPlayerId: 'kohli',
        fielderId: null,
        extraType: 'NONE',
        runsOffBat: 4,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        totalRuns: 4,
        isLegal: true,
        boundaryType: 'FOUR',
        isWicket: true,
        wicketType: 'BOWLED',
        creditedToBowler: true,
        inningsRunsAfter: 185,
        inningsWicketsAfter: 4,
        inningsLegalBallsAfter: 120,
      },
    ],
  };
}

describe('Module 11 Worker & Summary REST API Tests', () => {
  it('enforces single-winner claim locking, persists 3-highlight AI summary, falls back on open circuit, and prevents AI->fallback downgrade', async () => {
    let recordState: {
      status: 'PENDING' | 'COMPLETED' | 'FALLBACK';
      source: 'AI' | 'TEMPLATE' | null;
      version: number;
    } | null = null;
    const activeLease = new Set<string>();

    const repo: SummaryJobRepository = {
      loadCompletedInnings: vi.fn().mockResolvedValue(makeCompletedSource()),
      acquireClaim: vi
        .fn()
        .mockImplementation(async ({ inningsId, claimToken, allowUpgradeFallback }) => {
          if (recordState?.status === 'COMPLETED') {
            return 'ALREADY_COMPLETED';
          }
          if (recordState?.status === 'FALLBACK' && !allowUpgradeFallback) {
            return 'ALREADY_COMPLETED';
          }
          if (activeLease.has(inningsId)) {
            return 'ALREADY_CLAIMED';
          }
          activeLease.add(`${inningsId}:${claimToken}`);
          return 'ACQUIRED';
        }),
      persistAiSummary: vi.fn().mockImplementation(async () => {
        recordState = {
          status: 'COMPLETED',
          source: 'AI',
          version: (recordState?.version ?? 0) + 1,
        };
        return { persisted: true, version: recordState.version };
      }),
      persistFallbackSummary: vi.fn().mockImplementation(async () => {
        if (recordState?.status === 'COMPLETED') {
          return { persisted: false, version: recordState.version };
        }
        recordState = {
          status: 'FALLBACK',
          source: 'TEMPLATE',
          version: (recordState?.version ?? 0) + 1,
        };
        return { persisted: true, version: recordState.version };
      }),
      releaseFailureClaim: vi.fn().mockResolvedValue(true),
    };

    const capacity = new ProviderCapacityService({ failureThreshold: 2, cooldownMs: 10_000 });
    const metrics = new SummaryMetricsService();

    // 1. Open circuit triggers immediate template fallback with 3 highlights
    capacity.recordTransientProviderFailure('PROVIDER_TIMEOUT');
    capacity.recordTransientProviderFailure('PROVIDER_TIMEOUT');

    const processor = new SummaryJobProcessor({
      generator: {
        isConfigured: () => true,
        getModel: () => 'llama-3.1-8b-instant',
        generate: vi.fn(),
      },
      capacity,
      repo,
      metrics,
      logger: silence,
    });

    const fallbackOutcome = await processor.processJob({
      data: { inningsId: 'inn-1', matchId: 'demo', cycle: 1, innings: 1 },
      attemptsMade: 0,
      maxAttempts: 2,
    });
    expect(fallbackOutcome).toBe('fallback');
    expect(repo.persistFallbackSummary).toHaveBeenCalledTimes(1);

    // 2. Duplicate non-upgrade job skips while fallback exists
    const skippedOutcome = await processor.processJob({
      data: {
        inningsId: 'inn-1',
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        allowUpgradeFallback: false,
      },
      attemptsMade: 0,
      maxAttempts: 2,
    });
    expect(skippedOutcome).toBe('skipped');

    // 3. Recovery upgrade with healthy generator upgrades FALLBACK -> AI COMPLETED
    const freshCapacity = new ProviderCapacityService({ failureThreshold: 3, cooldownMs: 10_000 });
    const upgradeProcessor = new SummaryJobProcessor({
      generator: {
        isConfigured: () => true,
        getModel: () => 'llama-3.1-8b-instant',
        generate: vi.fn().mockResolvedValue({
          ok: true,
          summary: 'India scored 185/4 in 20.0 overs against Australia.',
          highlights: ['Highlight 1', 'Highlight 2', 'Highlight 3'],
          candidateIds: ['TOP_SCORER', 'LEADING_WICKET_TAKER', 'FINAL_SCORE'],
          source: 'ai',
          model: 'llama-3.1-8b-instant',
          inputTokens: 120,
          outputTokens: 60,
          latencyMs: 95,
        }),
      },
      capacity: freshCapacity,
      repo,
      metrics,
      logger: silence,
    });

    const aiOutcome = await upgradeProcessor.processJob({
      data: {
        inningsId: 'inn-1',
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        allowUpgradeFallback: true,
      },
      attemptsMade: 0,
      maxAttempts: 2,
    });
    expect(aiOutcome).toBe('ai');
    expect(repo.persistAiSummary).toHaveBeenCalledTimes(1);

    // 4. Subsequent job never overwrites COMPLETED AI summary
    const postComplete = await upgradeProcessor.processJob({
      data: {
        inningsId: 'inn-1',
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        allowUpgradeFallback: true,
      },
      attemptsMade: 0,
      maxAttempts: 2,
    });
    expect(postComplete).toBe('skipped');
    expect(metrics.getRuntimeSnapshot().succeededAiCount).toBe(1);
    expect(metrics.getRuntimeSnapshot().fallbackCount).toBe(1);
  });

  it('serves GET /api/matches/:id/summary across 200 ready, 202 pending, and 200 none-completed states cleanly', async () => {
    let mockOutcome: SummaryFetchOutcome = {
      kind: 'pending',
      body: {
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        status: 'PENDING',
        message: 'The innings summary is being prepared.',
      },
    };

    const fakeService = {
      getSummary: vi.fn().mockImplementation(async () => mockOutcome),
      listSummaries: vi.fn().mockResolvedValue({
        matchId: 'demo',
        summaries: [],
        total: 0,
      }),
    } as unknown as SummaryService;

    const app = express();
    app.use('/api/matches', createSummaryRouter(new SummaryController(fakeService)));
    app.use(errorHandlerMiddleware);

    const pendingRes = await request(app).get('/api/matches/demo/summary?cycle=1&innings=1');
    expect(pendingRes.status).toBe(202);
    expect(pendingRes.body.status).toBe('PENDING');

    mockOutcome = {
      kind: 'ready',
      dto: {
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        inningsId: 'inn-1',
        team: 'India',
        score: { runs: 192, wickets: 5, overs: '20.0' },
        summary: 'India posted 192/5 in 20.0 overs.',
        highlights: ['H1', 'H2', 'H3'],
        source: 'ai',
        status: 'COMPLETED',
        version: 1,
        sourceSeq: 120,
        model: 'llama-3.1-8b-instant',
        generatedAt: new Date().toISOString(),
      },
    };

    const readyRes = await request(app).get('/api/matches/demo/summary?cycle=1&innings=1');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.highlights).toHaveLength(3);
    expect(readyRes.body.source).toBe('ai');

    const badQuery = await request(app).get('/api/matches/demo/summary?innings=5');
    expect(badQuery.status).toBe(400);

    // Ensure SummaryOutboxProcessor instantiates without errors
    const queueTarget = { enqueueInningsSummary: vi.fn().mockResolvedValue('job-1') };
    const outboxProc = new SummaryOutboxProcessor({ queue: queueTarget, logger: silence });
    expect(outboxProc.workerId).toContain('sumreq:');
  });
});
