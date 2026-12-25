import crypto from 'node:crypto';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { createApp } from '../../apps/backend/src/app.js';
import { resetEnvCache } from '../../apps/backend/src/config/env.js';
import { createAuthRateLimiters } from '../../apps/backend/src/middleware/auth-rate-limit.js';
import { createAuthenticateMiddleware } from '../../apps/backend/src/middleware/authenticate.js';
import { AuthController } from '../../apps/backend/src/modules/auth/auth.controller.js';
import { AuthRepository } from '../../apps/backend/src/modules/auth/auth.repository.js';
import { createAuthRouter } from '../../apps/backend/src/modules/auth/auth.routes.js';
import { AuthService } from '../../apps/backend/src/modules/auth/auth.service.js';
import { MatchController } from '../../apps/backend/src/modules/matches/match.controller.js';
import { MatchService } from '../../apps/backend/src/modules/matches/match.service.js';
import { createMatchesRouter } from '../../apps/backend/src/modules/matches/matches.routes.js';
import { passwordService } from '../../apps/backend/src/services/password.service.js';
import { TokenService } from '../../apps/backend/src/services/token.service.js';
import { TokenRevocationService } from '../../apps/backend/src/services/token-revocation.service.js';
import { seedDatabase } from '../../packages/database/prisma/seed.js';
import {
  createTestDbClient,
  resetTestDatabase,
  verifyTestDbReady,
} from '../../packages/database/tests/helpers/testDb.js';

const TEST_JWT_SECRET = 'contract_integration_jwt_secret_at_least_32_bytes_12345';

describe('Matches API Full Contract Integration Tests (Section 43)', () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let testKeyPrefix: string;

  beforeAll(async () => {
    prisma = createTestDbClient();
    await verifyTestDbReady(prisma);

    const redisUrl = process.env['TEST_REDIS_URL'] || process.env['REDIS_URL'];
    if (!redisUrl) {
      throw new Error(
        'TEST_REDIS_URL or REDIS_URL is required for matches contract integration tests.',
      );
    }

    redis = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
    });
    await redis.connect();
    await redis.ping();
    testKeyPrefix = `test:matches:${crypto.randomUUID()}:`;
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await seedDatabase(prisma);
    resetEnvCache();
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  afterAll(async () => {
    if (redis && testKeyPrefix) {
      const keys = await redis.keys(`${testKeyPrefix}*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
      await redis.quit();
    }
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  function buildContractApp() {
    const repository = new AuthRepository(prisma);
    const tokens = new TokenService({
      secret: TEST_JWT_SECRET,
      expiresIn: '1h',
      issuer: 'krikbuzz-live',
      audience: 'krikbuzz-web',
    });
    const revocation = new TokenRevocationService({
      redisClientProvider: () => redis,
      keyPrefix: testKeyPrefix,
    });
    const authService = new AuthService({
      repository,
      passwords: passwordService,
      tokens,
      revocation,
    });
    const authenticateMiddleware = createAuthenticateMiddleware({
      tokens,
      revocation,
      repository,
    });
    const { loginRateLimit, signupRateLimit } = createAuthRateLimiters({
      redisClientProvider: () => redis,
      keyPrefix: testKeyPrefix,
    });
    const authRouter = createAuthRouter({
      controller: new AuthController(authService),
      authenticateMiddleware,
      loginRateLimiter: loginRateLimit,
      signupRateLimiter: signupRateLimit,
    });
    const matchController = new MatchController(new MatchService(prisma));
    const matchesRouter = createMatchesRouter({
      authenticateMiddleware,
      controller: matchController,
    });

    return { app: createApp({ authRouter, matchesRouter }), tokens };
  }

  it('verifies /api/health, /api/matches, /api/matches/demo, /balls replay, /scorecard, /overs, /innings, and /simulate RBAC', async () => {
    const { app } = buildContractApp();

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.text).toBe('{"status":"ok"}');

    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Contract Fan',
      email: 'contractfan@example.com',
      password: 'ContractPassword123!',
    });
    const token = signup.body.token as string;

    // Guest -> 401, Fan -> 403
    expect((await request(app).post('/api/matches/demo/simulate')).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/simulate')
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(403);

    // Promote to admin -> 200 and generates 1 delivery per call
    await prisma.user.update({
      where: { email: 'contractfan@example.com' },
      data: { role: 'ADMIN' },
    });

    for (let i = 1; i <= 7; i += 1) {
      const sim = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${token}`);
      expect(sim.status).toBe(200);
      expect(sim.body.ball.type).toBe('ball');
      expect(sim.body.ball.seq).toBe(i);
    }

    const matchesRes = await request(app).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches[0]).toMatchObject({
      id: 'demo',
      currentSeq: 7,
      teamA: { shortName: 'IND' },
      teamB: { shortName: 'AUS' },
    });

    const snapshotRes = await request(app).get('/api/matches/demo');
    expect(snapshotRes.status).toBe(200);
    expect(snapshotRes.body.currentSeq).toBe(7);

    const replayAll = await request(app).get('/api/matches/demo/balls?since=0');
    expect(replayAll.status).toBe(200);
    expect(replayAll.body.balls).toHaveLength(7);
    expect(replayAll.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    const replaySince5 = await request(app).get('/api/matches/demo/balls?since=5');
    expect(replaySince5.status).toBe(200);
    expect(replaySince5.body.balls.map((b: { seq: number }) => b.seq)).toEqual([6, 7]);

    const replayBeyond = await request(app).get('/api/matches/demo/balls?since=99');
    expect(replayBeyond.status).toBe(200);
    expect(replayBeyond.body.balls).toEqual([]);

    expect((await request(app).get('/api/matches/unknown')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=abc')).status).toBe(400);

    const scorecard = await request(app).get('/api/matches/demo/scorecard');
    expect(scorecard.status).toBe(200);
    expect(scorecard.body.matchId).toBe('demo');
    expect(scorecard.body.innings.length).toBeGreaterThanOrEqual(1);

    const overs = await request(app).get('/api/matches/demo/overs');
    expect(overs.status).toBe(200);
    expect(overs.body.overs).toHaveLength(20);

    const innings = await request(app).get('/api/matches/demo/innings');
    expect(innings.status).toBe(200);
    expect(innings.body.innings).toHaveLength(2);
  });
});
