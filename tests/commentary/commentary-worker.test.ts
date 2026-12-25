import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { ClaimedOutboxEvent } from '@krikbuzz/database';
import type { AuthoritativeBallRecord } from '@krikbuzz/database';
import { CommentaryGenerationError } from '@krikbuzz/ai';
import { createApp } from '../../apps/backend/src/app.js';
import { CommentaryController } from '../../apps/backend/src/modules/commentary/commentary.controller.js';
import { createCommentaryRouter } from '../../apps/backend/src/modules/commentary/commentary.routes.js';
import { CommentaryService } from '../../apps/backend/src/modules/commentary/commentary.service.js';
import { CommentaryOutboxProcessor } from '../../apps/worker/src/processors/commentary-outbox.processor.js';
import {
  CommentaryJobProcessor,
  type CommentaryProcessorStore,
} from '../../apps/worker/src/processors/commentary.processor.js';
import { buildCommentaryBullJobId } from '../../apps/worker/src/queues/commentary.queue.js';
import { CommentaryMetricsService } from '../../apps/worker/src/services/commentary-metrics.service.js';
import { ProviderCapacityService } from '../../apps/worker/src/services/provider-capacity.service.js';

function makeAuthBall(overrides: Partial<AuthoritativeBallRecord> = {}): AuthoritativeBallRecord {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000121',
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    overNumber: 18,
    ballsPerOver: 6,
    overLabel: '17.2',
    seq: 121,
    deliveryNumber: 2,
    legalBallNumber: 2,
    batsman: 'Hardik Pandya',
    nonStriker: 'Ravindra Jadeja',
    bowler: 'Mitchell Starc',
    dismissedPlayer: null,
    fielder: null,
    extraType: 'NONE',
    runsOffBat: 6,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    totalRuns: 6,
    isLegal: true,
    isFreeHit: false,
    completedRunningRuns: 0,
    boundaryType: 'SIX',
    matchPhase: 'DEATH',
    isWicket: false,
    wicketType: null,
    creditedToBowler: false,
    inningsRunsAfter: 156,
    inningsWicketsAfter: 4,
    inningsLegalBallsAfter: 104,
    shotType: 'Lofted drive',
    shotDirection: 'Long-on',
    commentary: null,
    commentaryStatus: 'PENDING',
    commentarySource: null,
    commentaryVersion: 0,
    commentaryAttempts: 0,
    occurredAt: new Date(Date.now() - 1000),
    ...overrides,
  };
}

describe('Module 9 Worker Processors, Circuit Breaker, Queue IDs & REST Contract Tests', () => {
  const silentLogger = pino({ level: 'silent' });

  it('builds colon-free BullMQ job IDs and claims COMMENTARY_REQUESTED outbox safely', async () => {
    expect(buildCommentaryBullJobId('ball-123')).toBe('commentary-ball-123');
    expect(buildCommentaryBullJobId('ball-123')).not.toContain(':');
    expect(buildCommentaryBullJobId('ball-123', 2)).toBe('commentary-ball-123-v2');

    const enqueued: unknown[] = [];
    const publishedIds: string[] = [];

    const outboxProc = new CommentaryOutboxProcessor({
      logger: silentLogger,
      metrics: new CommentaryMetricsService(),
      queue: {
        enqueueDelivery: async (job) => {
          enqueued.push(job);
          return `commentary-${job.ballId}`;
        },
      },
      store: {
        claimRequested: async (): Promise<ClaimedOutboxEvent[]> => [
          {
            id: 'outbox-1',
            matchId: 'demo',
            eventType: 'COMMENTARY_REQUESTED',
            aggregateId: 'ball-uuid-1',
            idempotencyKey: 'demo:121:COMMENTARY_REQUESTED',
            seq: 121n,
            payload: { matchId: 'demo', ballId: 'ball-uuid-1', seq: 121 },
            attempts: 1,
            createdAt: new Date(),
          },
        ],
        claimGenerated: async () => [],
        markPublished: async (id) => {
          publishedIds.push(id);
          return true;
        },
        scheduleRetry: async () => true,
      },
    });

    const count = await outboxProc.enqueueBatchOnce();
    expect(count).toBe(1);
    expect(enqueued).toEqual([{ ballId: 'ball-uuid-1', matchId: 'demo', seq: 121, priority: 1 }]);
    expect(publishedIds).toEqual(['outbox-1']);
  });

  it('handles AI success, skips COMPLETED balls cleanly, retries transient failures, and applies TEMPLATE fallback without overwriting AI', async () => {
    let ball = makeAuthBall();
    const outboxEvents: Array<{ source: string; version: number }> = [];

    const store: CommentaryProcessorStore = {
      loadBall: async () => ball,
      acquireClaim: async () => ball.commentaryStatus !== 'COMPLETED',
      persistAiSuccess: async (p) => {
        if (ball.commentaryStatus === 'COMPLETED') {
          return { persisted: false, version: ball.commentaryVersion, seq: null };
        }
        ball = {
          ...ball,
          commentary: p.commentary,
          commentaryStatus: 'COMPLETED',
          commentarySource: 'ai',
          commentaryVersion: ball.commentaryVersion + 1,
        };
        outboxEvents.push({ source: 'ai', version: ball.commentaryVersion });
        return { persisted: true, version: ball.commentaryVersion, seq: ball.seq };
      },
      persistFallback: async (p) => {
        if (ball.commentaryStatus === 'COMPLETED') {
          return { persisted: false, version: ball.commentaryVersion, seq: null };
        }
        ball = {
          ...ball,
          commentary: p.commentary,
          commentaryStatus: 'FALLBACK',
          commentarySource: 'template',
          commentaryVersion: ball.commentaryVersion + 1,
        };
        outboxEvents.push({ source: 'template', version: ball.commentaryVersion });
        return { persisted: true, version: ball.commentaryVersion, seq: ball.seq };
      },
      releaseRetryableFailure: async () => {},
    };

    const capacity = new ProviderCapacityService({ failureThreshold: 2, cooldownMs: 5000 });
    const metrics = new CommentaryMetricsService();

    // First simulate transient timeout on attempt 0 -> retryable throw; final attempt -> fallback
    const failProc = new CommentaryJobProcessor({
      store,
      capacity,
      metrics,
      logger: silentLogger,
      generator: {
        generate: async () => {
          throw new CommentaryGenerationError({
            code: 'PROVIDER_TIMEOUT',
            message: 'Timeout',
            isRetryable: true,
          });
        },
      },
    });

    await expect(
      failProc.processDeliveryJob({
        data: { ballId: ball.id, matchId: 'demo', seq: 121 },
        attemptsMade: 0,
        maxAttempts: 2,
      }),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);

    const fbRes = await failProc.processDeliveryJob({
      data: { ballId: ball.id, matchId: 'demo', seq: 121 },
      attemptsMade: 1,
      maxAttempts: 2,
    });
    expect(fbRes.outcome).toBe('fallback_applied');
    expect(ball.commentaryStatus).toBe('FALLBACK');
    expect(ball.commentarySource).toBe('template');
    expect(capacity.getCircuitState()).toBe('OPEN');

    // Once circuit cools down and recovers, AI v2 upgrades FALLBACK v1
    const recoverCapacity = new ProviderCapacityService();
    const okProc = new CommentaryJobProcessor({
      store,
      capacity: recoverCapacity,
      metrics,
      logger: silentLogger,
      generator: {
        generate: async () => ({
          ok: true,
          commentary: 'SIX! Hardik Pandya sends Mitchell Starc over long-on.',
          source: 'ai',
          model: 'llama-3.1-8b-instant',
          inputTokens: 50,
          outputTokens: 14,
          latencyMs: 90,
          validationRetries: 0,
        }),
      },
    });

    const upgradeRes = await okProc.processDeliveryJob({
      data: { ballId: ball.id, matchId: 'demo', seq: 121, allowFallbackUpgrade: true },
      attemptsMade: 0,
      maxAttempts: 3,
    });
    expect(upgradeRes.outcome).toBe('completed_ai');
    expect(upgradeRes.version).toBe(2);
    expect(ball.commentaryStatus).toBe('COMPLETED');
    expect(ball.commentarySource).toBe('ai');

    // Subsequent duplicate job must skip cleanly
    const dupRes = await okProc.processDeliveryJob({
      data: { ballId: ball.id, matchId: 'demo', seq: 121 },
      attemptsMade: 0,
      maxAttempts: 3,
    });
    expect(dupRes.outcome).toBe('already_completed');
  });

  it('validates GET /api/matches/:id/commentary range bounds and returns commentaries without LLM calls', async () => {
    const svc = new CommentaryService({
      findCommentariesInRange: vi.fn(async ({ matchId, fromSeq, toSeq }) => {
        if (matchId !== 'demo') return { matchExists: false, items: [] };
        return {
          matchExists: true,
          items: [
            {
              seq: fromSeq,
              matchId: 'demo',
              cycle: 1,
              innings: 1,
              text: `Commentary for seq ${fromSeq}..${toSeq}`,
              version: 1,
              source: 'ai' as const,
              status: 'COMPLETED' as const,
              model: 'llama-3.1-8b-instant',
              generatedAt: new Date().toISOString(),
            },
          ],
        };
      }),
    });

    const app = createApp({
      commentaryRouter: createCommentaryRouter(new CommentaryController(svc)),
    });

    const ok = await request(app).get('/api/matches/demo/commentary?fromSeq=100&toSeq=150');
    expect(ok.status).toBe(200);
    expect(ok.body.commentaries).toHaveLength(1);

    const inverted = await request(app).get('/api/matches/demo/commentary?fromSeq=50&toSeq=40');
    expect(inverted.status).toBe(400);

    const tooLarge = await request(app).get('/api/matches/demo/commentary?fromSeq=1&toSeq=250');
    expect(tooLarge.status).toBe(400);

    const missing = await request(app).get('/api/matches/unknown/commentary?fromSeq=1&toSeq=10');
    expect(missing.status).toBe(404);
  });
});
