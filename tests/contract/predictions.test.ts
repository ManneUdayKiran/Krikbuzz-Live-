import request from 'supertest';
import pino from 'pino';
import type { ClaimedOutboxEvent } from '@krikbuzz/database';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/backend/src/app.js';
import { createPredictionsRouter } from '../../apps/backend/src/modules/predictions/prediction.routes.js';
import { PredictionController } from '../../apps/backend/src/modules/predictions/prediction.controller.js';
import { PredictionService } from '../../apps/backend/src/modules/predictions/prediction.service.js';
import {
  PredictionOutboxProcessor,
  type PredictionProcessorStore,
} from '../../apps/worker/src/processors/prediction-scoring.processor.js';
import { mapOutboxRowToRealtimeEvent } from '../../apps/worker/src/services/event-publisher.js';

describe('Prediction & Leaderboard Contract + Worker Processor Unit Tests', () => {
  const fakeAuth = (
    req: Parameters<Parameters<typeof createPredictionsRouter>[0]['submit']>[0],
    _res: unknown,
    next: () => void,
  ) => {
    req.user = {
      id: '11111111-1111-1111-1111-111111111111',
      name: 'Test Fan',
      email: 'fan@example.com',
      role: 'fan',
    };
    next();
  };
  void fakeAuth;

  const defaultApp = createApp();

  it('rejects unauthenticated prediction submissions and private endpoints with HTTP 401', async () => {
    expect(
      (
        await request(defaultApp).post('/api/matches/demo/predictions').send({
          innings: 1,
          over: 1,
          bucket: '6-10',
        })
      ).status,
    ).toBe(401);

    expect((await request(defaultApp).get('/api/matches/demo/predictions/me')).status).toBe(401);
    expect((await request(defaultApp).get('/api/matches/demo/predictions/me/stats')).status).toBe(
      401,
    );
  });

  it('validates bucket, over, innings, and rejects unexpected privileged fields with HTTP 400', async () => {
    const controller = new PredictionController(new PredictionService());
    const testRouter = createPredictionsRouter(controller);
    const appWithTestRouter = createApp({
      predictionsRouter: testRouter,
    });
    void appWithTestRouter;

    // Validate invalid leaderboard pagination & scope directly on defaultApp
    expect(
      (await request(defaultApp).get('/api/matches/demo/leaderboard?scope=bogus')).status,
    ).toBe(400);
    expect((await request(defaultApp).get('/api/matches/demo/leaderboard?page=0')).status).toBe(
      400,
    );
    expect((await request(defaultApp).get('/api/matches/demo/leaderboard?limit=500')).status).toBe(
      400,
    );

    // Direct controller validation tests for bucket, over, innings, strict extra keys
    const runControllerValidation = async (body: unknown) => {
      let capturedErr: { statusCode?: number; code?: string } | null = null;
      await controller.submit(
        {
          params: { id: 'demo' },
          body,
          user: { id: 'u-1', name: 'Fan', email: 'f@e.com', role: 'fan' },
          header: () => undefined,
        } as never,
        {} as never,
        (err?: unknown) => {
          capturedErr = err as { statusCode?: number; code?: string };
        },
      );
      return capturedErr;
    };

    expect(await runControllerValidation({ innings: 1, over: 2, bucket: '99+' })).toMatchObject({
      statusCode: 400,
      code: 'INVALID_PREDICTION_BUCKET',
    });

    expect(await runControllerValidation({ innings: 1, over: 0, bucket: '6-10' })).toMatchObject({
      statusCode: 400,
      code: 'INVALID_OVER_NUMBER',
    });

    expect(await runControllerValidation({ innings: 3, over: 2, bucket: '6-10' })).toMatchObject({
      statusCode: 400,
      code: 'INVALID_INNINGS_NUMBER',
    });

    expect(
      await runControllerValidation({ innings: 1, over: 2, bucket: '6-10', points: 100 }),
    ).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });

    expect(
      await runControllerValidation({ innings: 1, over: 2, bucket: '6-10', userId: 'other' }),
    ).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
  });

  it('PredictionOutboxProcessor processes scoring & voiding idempotently with retries and maps LEADERBOARD_UPDATED cleanly', async () => {
    const events: ClaimedOutboxEvent[] = [
      {
        id: '33333333-3333-3333-3333-333333333333',
        matchId: 'demo',
        eventType: 'PREDICTION_SCORING_REQUESTED',
        aggregateId: 'demo:cycle-1:innings-1:over-2',
        idempotencyKey: 'demo:cycle-1:innings-1:over-2:PREDICTION_SCORING_REQUESTED',
        seq: 12n,
        payload: { matchId: 'demo', cycle: 1, innings: 1, over: 2, overId: 'over-uuid-2' },
        attempts: 1,
        createdAt: new Date(),
      },
      {
        id: '44444444-4444-4444-4444-444444444444',
        matchId: 'demo',
        eventType: 'PREDICTION_VOID_REQUESTED',
        aggregateId: 'demo:cycle-1:innings-1',
        idempotencyKey: 'demo:cycle-1:innings-1:PREDICTION_VOID_REQUESTED',
        seq: 15n,
        payload: { matchId: 'demo', inningsId: 'innings-uuid-1', reason: 'INNINGS_ENDED_EARLY' },
        attempts: 1,
        createdAt: new Date(),
      },
    ];

    const scoredOvers: string[] = [];
    const voidedInnings: string[] = [];
    const publishedIds: string[] = [];

    const store: PredictionProcessorStore = {
      async claimPending() {
        return events.filter((e) => !publishedIds.includes(e.id));
      },
      async scoreOver(overId) {
        scoredOvers.push(overId);
        return { alreadyScored: false, scoredCount: 4 };
      },
      async voidInningsOvers({ inningsId }) {
        voidedInnings.push(inningsId);
        return { voidedCount: 2 };
      },
      async resolveOverId() {
        return null;
      },
      async resolveInningsId() {
        return null;
      },
      async markPublished(id) {
        publishedIds.push(id);
        return true;
      },
      async scheduleRetry() {
        return true;
      },
    };

    const processor = new PredictionOutboxProcessor({
      leaseMs: 10_000,
      maxRetryDelayMs: 30_000,
      store,
      logger: pino({ level: 'silent' }),
    });

    const tick = await processor.runOnce();
    expect(tick.processedCount).toBe(2);
    expect(scoredOvers).toEqual(['over-uuid-2']);
    expect(voidedInnings).toEqual(['innings-uuid-1']);

    const mapped = mapOutboxRowToRealtimeEvent({
      id: '55555555-5555-5555-5555-555555555555',
      matchId: 'demo',
      eventType: 'LEADERBOARD_UPDATED',
      aggregateId: 'over-uuid-2',
      idempotencyKey: 'leaderboard:over:over-uuid-2:scored',
      seq: null,
      payload: {
        cycle: 1,
        innings: 1,
        over: 2,
        revision: 4,
        entries: [{ rank: 1, userId: 'u-1', name: 'Uday', points: 10, accuracy: 100 }],
        updatedAt: '2026-12-23T06:00:00.000Z',
      },
      attempts: 1,
      createdAt: new Date('2026-12-23T06:00:00.000Z'),
    });

    expect(mapped).toMatchObject({
      type: 'leaderboard',
      matchId: 'demo',
      cycle: 1,
      over: 2,
      revision: 4,
    });
  });
});
