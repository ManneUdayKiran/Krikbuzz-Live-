import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { GroqAskClassifier } from '@krikbuzz/ai';
import { errorHandlerMiddleware } from '../../apps/backend/src/middleware/errorHandler.js';
import {
  AskSlidingWindowRateLimiter,
  createAskRateLimitMiddleware,
} from '../../apps/backend/src/middleware/ask-rate-limit.js';
import { AskMetricsCollector } from '../../apps/backend/src/modules/ask/ask.metrics.js';
import { AskController } from '../../apps/backend/src/modules/ask/ask.controller.js';
import { createAskRouter } from '../../apps/backend/src/modules/ask/ask.routes.js';
import { AskMatchService } from '../../apps/backend/src/modules/ask/ask.service.js';
import { AskCacheService } from '../../apps/backend/src/modules/ask/cache/ask-cache.js';
import { AskConversationContextStore } from '../../apps/backend/src/modules/ask/context/conversation-context.js';
import { buildDeterministicAskSnapshot } from './fixture.js';

function createTestAskApp(options?: {
  guestLimit?: number;
  authUserId?: string;
  simulateDelayMs?: number;
  classifierFail?: boolean;
}) {
  let snapshot = buildDeterministicAskSnapshot();

  const classifier = new GroqAskClassifier({
    client: {
      createStructuredJsonCompletionWithUsage: async ({ userPrompt }) => {
        if (options?.simulateDelayMs) {
          await new Promise((r) => setTimeout(r, options.simulateDelayMs));
        }
        if (options?.classifierFail) {
          throw new Error('Groq outage');
        }
        if (/sixes/i.test(userPrompt) && /he|his/i.test(userPrompt)) {
          return {
            data: {
              intent: 'PLAYER_SIXES',
              scope: 'CURRENT_MATCH',
              player: null,
              secondPlayer: null,
              team: null,
              innings: null,
              over: null,
              count: null,
              wicketNumber: null,
              comparisonValue: null,
              language: 'en',
              followUp: true,
            },
            inputTokens: 40,
            outputTokens: 20,
            latencyMs: 25,
          };
        }
        if (/ambiguous\s+unknown/i.test(userPrompt)) {
          throw new Error('Non-fallback ambiguous error');
        }
        return {
          data: {
            intent: /sixes/i.test(userPrompt) ? 'PLAYER_SIXES' : 'TOP_SCORER',
            scope: 'CURRENT_MATCH',
            player: /sixes/i.test(userPrompt) ? 'Virat Kohli' : null,
            secondPlayer: null,
            team: null,
            innings: null,
            over: null,
            count: null,
            wicketNumber: null,
            comparisonValue: null,
            language: 'en',
            followUp: false,
          },
          inputTokens: 45,
          outputTokens: 20,
          latencyMs: 30,
        };
      },
    },
    maxRetries: 0,
  });

  const service = new AskMatchService({
    classifier,
    cache: new AskCacheService({ redisClientProvider: () => null }),
    contextStore: new AskConversationContextStore({ redisClientProvider: () => null }),
    snapshotLoader: {
      findMatchSnapshotSeq: async (matchId) =>
        matchId === 'demo'
          ? { id: 'demo', currentSeq: snapshot.currentSeq, currentCycleId: 'cycle-2' }
          : null,
      loadMatchAskSnapshot: async () => snapshot,
    },
    metrics: new AskMetricsCollector(),
    enabled: true,
  });

  const controller = new AskController(service);
  const limiter = new AskSlidingWindowRateLimiter({
    redisClientProvider: () => null,
    guestLimit: options?.guestLimit ?? 15,
    authLimit: 30,
    windowMs: 60_000,
  });

  const fakeAuth = (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    if (options?.authUserId) {
      req.user = {
        id: options.authUserId,
        name: 'Fan User',
        email: 'fan@example.com',
        role: 'fan',
        createdAt: new Date(),
      };
    }
    next();
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/matches',
    createAskRouter(controller, fakeAuth, createAskRateLimitMiddleware(limiter)),
  );
  app.use(errorHandlerMiddleware);

  return {
    app,
    advanceLiveSnapshotScore(extraRuns: number) {
      const next = buildDeterministicAskSnapshot();
      const inn2 = next.cycle!.innings[1]!;
      inn2.totalRuns += extraRuns;
      next.currentSeq += 2;
      snapshot = next;
    },
  };
}

describe('Module 10 Ask REST API & Concurrent Snapshot Consistency Tests (Sections 45 & 46)', () => {
  it('satisfies mandatory POST /api/matches/:id/ask contract returning exact { answer } and optional ?includeEvidence=true', async () => {
    const { app } = createTestAskApp();

    const defaultRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });

    expect(defaultRes.status).toBe(200);
    expect(Object.keys(defaultRes.body)).toEqual(['answer']);
    expect(defaultRes.body.answer).toContain('Virat Kohli');
    expect(defaultRes.body.answer).toContain('47 runs');

    const evidenceRes = await request(app)
      .post('/api/matches/demo/ask?includeEvidence=true')
      .send({ question: 'Who is the top scorer?' });

    expect(evidenceRes.status).toBe(200);
    expect(evidenceRes.body.answer).toContain('Virat Kohli');
    expect(evidenceRes.body.conversationId).toBeTypeOf('string');
    expect(evidenceRes.body.evidence.snapshotSeq).toBe(52);
    expect(evidenceRes.body.evidence.cycle).toBe(2);
  });

  it('rejects empty, oversized, privileged-field injections with 400, unknown match with 404, rate limits with 429, and non-fallback outages with 503', async () => {
    const { app } = createTestAskApp({ guestLimit: 2 });

    const empty = await request(app).post('/api/matches/demo/ask').send({ question: '   ' });
    expect(empty.status).toBe(400);

    const oversized = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'a'.repeat(501) });
    expect(oversized.status).toBe(400);

    const injected = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who won?', sql: 'DROP TABLE users' });
    expect(injected.status).toBe(400);

    const unknown = await request(app)
      .post('/api/matches/non-existent/ask')
      .send({ question: 'Who is batting?' });
    expect(unknown.status).toBe(404);

    // Rate limit enforcement (unknown match above consumed 1 token, next succeeds, 3rd returns 429)
    const second = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is top scorer?' });
    expect(second.status).toBe(200);
    const limited = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is top scorer?' });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();

    // Provider outage when deterministic fallback cannot safely infer ambiguous custom question -> 503
    const { app: outageApp } = createTestAskApp({ classifierFail: true });
    const outage = await request(outageApp)
      .post('/api/matches/demo/ask')
      .send({ question: 'Explain an obscure custom edge metric please?' });
    expect(outage.status).toBe(503);
    expect(outage.body.error.code).toBe('ASK_PROVIDER_UNAVAILABLE');
  });

  it('captures a consistent post-LLM database snapshot even while live deliveries arrive during classification', async () => {
    const { app, advanceLiveSnapshotScore } = createTestAskApp({ simulateDelayMs: 60 });

    // Start question while seq=51; during 60ms LLM delay, simulator advances seq -> 53
    const reqPromise = request(app)
      .post('/api/matches/demo/ask?includeEvidence=true')
      .send({ question: 'Who is the top scorer?' });

    await new Promise((r) => setTimeout(r, 15));
    advanceLiveSnapshotScore(6);

    const res = await reqPromise;
    expect(res.status).toBe(200);
    expect(res.body.evidence.snapshotSeq).toBe(54);
  });

  it('preserves follow-up conversation context per user and blocks cross-user context reuse', async () => {
    const { app: userAApp } = createTestAskApp({ authUserId: 'user-a' });
    const { app: userBApp } = createTestAskApp({ authUserId: 'user-b' });

    const first = await request(userAApp)
      .post('/api/matches/demo/ask?includeEvidence=true')
      .send({ question: 'Who is the top scorer?' });
    const convId = first.body.conversationId as string;
    expect(convId).toBeTruthy();

    // User A asks pronoun follow-up using valid conversationId
    const followA = await request(userAApp)
      .post('/api/matches/demo/ask?includeEvidence=true')
      .send({ question: 'How many sixes has he hit?', conversationId: convId });
    expect(followA.status).toBe(200);
    expect(followA.body.answer).toContain('Virat Kohli');

    // User B tries to use User A's conversationId -> isolated, asks for clarification cleanly
    const stealAttempt = await request(userBApp)
      .post('/api/matches/demo/ask?includeEvidence=true')
      .send({ question: 'How many sixes has he hit?', conversationId: convId });
    expect(stealAttempt.status).toBe(200);
    expect(stealAttempt.body.answer).toContain('Which player');
  });
});
