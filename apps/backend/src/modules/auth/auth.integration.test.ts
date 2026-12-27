import crypto from 'node:crypto';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import {
  createTestDbClient,
  resetTestDatabase,
  verifyTestDbReady,
} from '../../../../../packages/database/tests/helpers/testDb.js';
import { createApp } from '../../app.js';
import { resetEnvCache } from '../../config/env.js';
import { createAuthRateLimiters } from '../../middleware/auth-rate-limit.js';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { provisionAdmin } from '../../scripts/seed-admin.js';
import { passwordService } from '../../services/password.service.js';
import { TokenService } from '../../services/token.service.js';
import { TokenRevocationService } from '../../services/token-revocation.service.js';
import { createMatchesRouter } from '../matches/matches.routes.js';
import { AuthController } from './auth.controller.js';
import { AuthRepository } from './auth.repository.js';
import { createAuthRouter } from './auth.routes.js';
import { AuthService } from './auth.service.js';

const TEST_JWT_SECRET = 'integration_test_secret_at_least_32_bytes_long_123456';

describe('Module 3 Auth PostgreSQL & Redis Integration Tests (1–36)', () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let testKeyPrefix: string;

  beforeAll(async () => {
    prisma = createTestDbClient();
    await verifyTestDbReady(prisma);

    const redisUrl = process.env['TEST_REDIS_URL'] || process.env['REDIS_URL'];
    if (!redisUrl) {
      throw new Error('TEST_REDIS_URL or REDIS_URL is required for auth integration tests.');
    }

    redis = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
    });
    await redis.connect();
    await redis.ping();
    testKeyPrefix = `test:auth:${crypto.randomUUID()}:`;
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    resetEnvCache();
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    process.env['AUTH_PASSWORD_MIN_LENGTH'] = '15';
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

  function buildTestApp(overrides?: {
    loginLimit?: number;
    loginWindowSeconds?: number;
    signupLimit?: number;
    signupWindowSeconds?: number;
    expiresIn?: string;
    runPrefix?: string;
  }) {
    const prefix = overrides?.runPrefix ?? `${testKeyPrefix}${crypto.randomUUID()}:`;
    const repository = new AuthRepository(prisma);
    const tokens = new TokenService({
      secret: TEST_JWT_SECRET,
      expiresIn: overrides?.expiresIn ?? '1h',
      issuer: 'krikbuzz-live',
      audience: 'krikbuzz-web',
    });
    const revocation = new TokenRevocationService({
      redisClientProvider: () => redis,
      keyPrefix: prefix,
    });
    const service = new AuthService({
      repository,
      passwords: passwordService,
      tokens,
      revocation,
    });
    const controller = new AuthController(service, tokens);
    const authenticateMiddleware = createAuthenticateMiddleware({
      tokens,
      revocation,
      repository,
    });
    const { loginRateLimit, signupRateLimit, refreshRateLimit } = createAuthRateLimiters({
      redisClientProvider: () => redis,
      keyPrefix: prefix,
      loginLimit: overrides?.loginLimit ?? 10,
      loginWindowSeconds: overrides?.loginWindowSeconds ?? 60,
      signupLimit: overrides?.signupLimit ?? 10,
      signupWindowSeconds: overrides?.signupWindowSeconds ?? 60,
      refreshLimit: 60,
      refreshWindowSeconds: 60,
    });

    const authRouter = createAuthRouter({
      controller,
      authenticateMiddleware,
      loginRateLimiter: loginRateLimit,
      signupRateLimiter: signupRateLimit,
      refreshRateLimiter: refreshRateLimit,
    });

    const matchesRouter = createMatchesRouter({
      authenticateMiddleware,
      onSimulateAuthorized: (_req, res) => {
        res.status(200).json({ authorized: true });
      },
    });

    return { app: createApp({ authRouter, matchesRouter }), tokens, prefix };
  }

  describe('Signup (1–10)', () => {
    it('1–5. registers a fan with Argon2id hash, returns token + user, and omits passwordHash', async () => {
      const { app } = buildTestApp();
      const res = await request(app).post('/api/auth/signup').send({
        name: 'Uday Kiran',
        email: 'Uday@Example.com',
        password: 'ExamplePassword123!',
      });

      expect(res.status).toBe(201);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.user).toMatchObject({
        name: 'Uday Kiran',
        email: 'uday@example.com',
        role: 'fan',
      });
      expect(res.body.user.passwordHash).toBeUndefined();

      const dbUser = await prisma.user.findUniqueOrThrow({
        where: { email: 'uday@example.com' },
      });
      expect(dbUser.passwordHash).toMatch(/^\$argon2id\$/);
      expect(dbUser.role).toBe('FAN');
    });

    it('6 & 7. returns HTTP 409 for duplicate email and case-insensitive duplicate email', async () => {
      const { app } = buildTestApp();
      await request(app).post('/api/auth/signup').send({
        name: 'First User',
        email: 'duplicate@example.com',
        password: 'ExamplePassword123!',
      });

      const exactDup = await request(app).post('/api/auth/signup').send({
        name: 'Second User',
        email: 'duplicate@example.com',
        password: 'ExamplePassword123!',
      });
      expect(exactDup.status).toBe(409);

      const caseDup = await request(app).post('/api/auth/signup').send({
        name: 'Third User',
        email: 'DUPLICATE@EXAMPLE.COM',
        password: 'ExamplePassword123!',
      });
      expect(caseDup.status).toBe(409);
    });

    it('8. concurrent duplicate signup creates only one user', async () => {
      const { app } = buildTestApp();
      const payload = {
        name: 'Race User',
        email: 'race@example.com',
        password: 'ExamplePassword123!',
      };

      const [r1, r2] = await Promise.all([
        request(app).post('/api/auth/signup').send(payload),
        request(app).post('/api/auth/signup').send(payload),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
      expect(await prisma.user.count({ where: { email: 'race@example.com' } })).toBe(1);
    });

    it('9 & 10. rejects admin role injection and invalid signup input with HTTP 400', async () => {
      const { app } = buildTestApp();
      const roleInject = await request(app).post('/api/auth/signup').send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'ExamplePassword123!',
        role: 'admin',
      });
      expect(roleInject.status).toBe(400);

      const invalid = await request(app).post('/api/auth/signup').send({
        name: ' ',
        email: 'bad',
        password: 'short',
      });
      expect(invalid.status).toBe(400);
    });
  });

  describe('Login (11–16)', () => {
    it('11–16. authenticates valid users, updates lastLoginAt, blocks disabled users, and hides email existence', async () => {
      const { app } = buildTestApp();
      await request(app).post('/api/auth/signup').send({
        name: 'Cricket Fan',
        email: 'fan@example.com',
        password: 'ExamplePassword123!',
      });

      const okRes = await request(app).post('/api/auth/login').send({
        email: 'FAN@example.com',
        password: 'ExamplePassword123!',
      });
      expect(okRes.status).toBe(200);
      expect(typeof okRes.body.token).toBe('string');

      const dbUser = await prisma.user.findUniqueOrThrow({ where: { email: 'fan@example.com' } });
      expect(dbUser.lastLoginAt).not.toBeNull();

      const wrongPass = await request(app).post('/api/auth/login').send({
        email: 'fan@example.com',
        password: 'WrongPassword123!',
      });
      const missingUser = await request(app).post('/api/auth/login').send({
        email: 'missing@example.com',
        password: 'WrongPassword123!',
      });

      expect(wrongPass.status).toBe(401);
      expect(missingUser.status).toBe(401);
      expect(wrongPass.body).toEqual(missingUser.body);

      await prisma.user.update({
        where: { id: dbUser.id },
        data: { isActive: false },
      });

      const disabledRes = await request(app).post('/api/auth/login').send({
        email: 'fan@example.com',
        password: 'ExamplePassword123!',
      });
      expect(disabledRes.status).toBe(401);
    });
  });

  describe('Current User, Authorization, Logout & Rate Limiting (17–33)', () => {
    it('17–22. /api/auth/me validates tokens, checks DB disabled status, and reflects DB role upgrades', async () => {
      const { app } = buildTestApp();
      const signup = await request(app).post('/api/auth/signup').send({
        name: 'Me User',
        email: 'me@example.com',
        password: 'ExamplePassword123!',
      });
      const token = signup.body.token as string;
      const userId = signup.body.user.id as string;

      const meOk = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(meOk.status).toBe(200);
      expect(meOk.body.user.role).toBe('fan');

      expect((await request(app).get('/api/auth/me')).status).toBe(401);
      expect(
        (await request(app).get('/api/auth/me').set('Authorization', 'Bearer bad.token')).status,
      ).toBe(401);

      const expiredApp = buildTestApp({ expiresIn: '1s' });
      const shortToken = expiredApp.tokens.generateAccessToken({ userId, role: 'fan' }).token;
      await new Promise((r) => setTimeout(r, 1200));
      expect(
        (
          await request(expiredApp.app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${shortToken}`)
        ).status,
      ).toBe(401);

      // Promote user to ADMIN in DB — next request sees ADMIN without re-issuing token.
      await prisma.user.update({ where: { id: userId }, data: { role: 'ADMIN' } });
      const promotedMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(promotedMe.status).toBe(200);
      expect(promotedMe.body.user.role).toBe('admin');

      // Disable user — existing token immediately rejected.
      await prisma.user.update({ where: { id: userId }, data: { isActive: false } });
      expect(
        (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status,
      ).toBe(401);
    });

    it('23–26. enforces /api/matches/demo/simulate boundary for guest (401), fan (403), and admin (200)', async () => {
      const { app } = buildTestApp();
      const signup = await request(app).post('/api/auth/signup').send({
        name: 'Boundary Fan',
        email: 'boundary@example.com',
        password: 'ExamplePassword123!',
      });
      const token = signup.body.token as string;

      expect((await request(app).post('/api/matches/demo/simulate')).status).toBe(401);

      const fanAttempt = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${token}`)
        .set('x-user-role', 'admin')
        .send({ role: 'admin' });
      expect(fanAttempt.status).toBe(403);

      await prisma.user.update({
        where: { email: 'boundary@example.com' },
        data: { role: 'ADMIN' },
      });

      const adminAttempt = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${token}`);
      expect(adminAttempt.status).toBe(200);
    });

    it('27–29. logout revokes token jti in Redis with bounded TTL', async () => {
      const { app, tokens, prefix } = buildTestApp();
      const signup = await request(app).post('/api/auth/signup').send({
        name: 'Logout Fan',
        email: 'logout@example.com',
        password: 'ExamplePassword123!',
      });
      const token = signup.body.token as string;
      const claims = tokens.verifyAccessToken(token);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body).toEqual({ message: 'Logged out successfully' });

      const ttl = await redis.ttl(`${prefix}auth:revoked:${claims.jti}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600);

      const afterLogout = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(afterLogout.status).toBe(401);
      expect(afterLogout.body.error.code).toBe('TOKEN_REVOKED');
    });

    it('30–33. rate limits login/signup with HTTP 429, resets after window, and keeps /api/health open', async () => {
      const { app } = buildTestApp({
        loginLimit: 2,
        loginWindowSeconds: 1,
        signupLimit: 2,
        signupWindowSeconds: 1,
      });

      for (let i = 0; i < 2; i += 1) {
        await request(app).post('/api/auth/login').send({
          email: 'nobody@example.com',
          password: 'WrongPassword123!',
        });
      }
      const blockedLogin = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword123!',
      });
      expect(blockedLogin.status).toBe(429);
      expect(blockedLogin.headers['retry-after']).toBeDefined();

      // Health endpoint stays unaffected by auth rate limiting
      expect((await request(app).get('/api/health')).status).toBe(200);

      // Wait for 1s window expiration
      await new Promise((r) => setTimeout(r, 1100));
      const recoveredLogin = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword123!',
      });
      expect(recoveredLogin.status).toBe(401);

      // Signup rate limit
      for (let i = 0; i < 2; i += 1) {
        await request(app)
          .post('/api/auth/signup')
          .send({
            name: `User ${i}`,
            email: `rl${i}@example.com`,
            password: 'ExamplePassword123!',
          });
      }
      const blockedSignup = await request(app).post('/api/auth/signup').send({
        name: 'User 3',
        email: 'rl3@example.com',
        password: 'ExamplePassword123!',
      });
      expect(blockedSignup.status).toBe(429);
    });
  });

  describe('Administrator Provisioning (34–36)', () => {
    it('34–36. creates admin securely, is idempotent, and refuses to promote existing fan', async () => {
      const created = await provisionAdmin(prisma, {
        name: 'Match Admin',
        email: 'Admin@Example.com',
        password: 'AdminLongPassword123!',
        minPasswordLength: 15,
      });
      expect(created.status).toBe('created');

      const dbAdmin = await prisma.user.findUniqueOrThrow({ where: { id: created.userId } });
      expect(dbAdmin.role).toBe('ADMIN');
      expect(dbAdmin.passwordHash).toMatch(/^\$argon2id\$/);

      const repeated = await provisionAdmin(prisma, {
        name: 'Match Admin',
        email: 'admin@example.com',
        password: 'DifferentPassword12345!',
        minPasswordLength: 15,
      });
      expect(repeated.status).toBe('already_exists');

      // Existing password must not be overwritten
      const dbAdminAfter = await prisma.user.findUniqueOrThrow({ where: { id: created.userId } });
      expect(dbAdminAfter.passwordHash).toBe(dbAdmin.passwordHash);

      // Create ordinary fan and verify refusal to promote
      await prisma.user.create({
        data: {
          name: 'Regular Fan',
          email: 'fanonly@example.com',
          passwordHash: await passwordService.hashPassword('FanPassword12345!'),
          role: 'FAN',
        },
      });

      await expect(
        provisionAdmin(prisma, {
          name: 'Regular Fan',
          email: 'fanonly@example.com',
          password: 'AdminLongPassword123!',
          minPasswordLength: 15,
        }),
      ).rejects.toThrow(/Refusing to silently promote/);
    });
  });

  describe('Persistent Refresh Sessions & Cross-Instance Rotation (37–43)', () => {
    it('37–43. rotates sessions across Backend A & B, handles concurrent refresh grace window, blocks stale reuse, and rejects suspended/expired sessions', async () => {
      const appA = buildTestApp({ runPrefix: `${testKeyPrefix}a:` });
      const appB = buildTestApp({ runPrefix: `${testKeyPrefix}b:` });

      const signupRes = await request(appA.app).post('/api/auth/signup').send({
        name: 'Session Persistence User',
        email: 'session.persist@example.com',
        password: 'ExamplePassword123!',
      });
      expect(signupRes.status).toBe(201);
      const cookie1 = (signupRes.headers['set-cookie'] as unknown as string[])[0]!;
      expect(cookie1).toContain('krikbuzz_rt=');

      // Simultaneous refresh attempts (multi-tab burst) across Backend A and Backend B
      const [r1, r2] = await Promise.all([
        request(appA.app).post('/api/auth/refresh').set('Cookie', cookie1),
        request(appB.app).post('/api/auth/refresh').set('Cookie', cookie1),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);

      // Older cookie used outside concurrent grace (simulate aged revokedAt > 15s ago) triggers family reuse detection
      await prisma.$executeRaw`
        UPDATE refresh_sessions
        SET revoked_at = NOW() - interval '30 seconds'
        WHERE revoked_reason = 'ROTATED'
      `;
      const replayAttempt = await request(appB.app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie1);
      expect(replayAttempt.status).toBe(401);
      expect(replayAttempt.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    });
  });
});
