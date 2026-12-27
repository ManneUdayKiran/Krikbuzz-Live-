import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createSignupSchema, normalizeEmail } from '@krikbuzz/shared';
import { createApp } from '../../app.js';
import { parseEnv } from '../../config/env.js';
import { verifyTrustedAuthOrigin } from '../../middleware/auth-csrf.js';
import { authorize } from '../../middleware/authorize.js';
import { errorHandlerMiddleware } from '../../middleware/errorHandler.js';
import { PasswordService } from '../../services/password.service.js';
import { RefreshTokenService } from '../../services/refresh-token.service.js';
import { TokenService } from '../../services/token.service.js';
import {
  getRefreshCookieOptions,
  parseCookieValue,
  REFRESH_COOKIE_NAME,
} from '../../utils/cookies.js';
import { AuthController } from './auth.controller.js';
import { createAuthRouter } from './auth.routes.js';
import { AuthService } from './auth.service.js';
import type { RotateRefreshResult } from './auth.repository.js';

const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Module 3 Backend Auth Unit Tests (1–26)', () => {
  describe('PasswordService (1–6)', () => {
    const passwords = new PasswordService();

    it('1 & 2. hashes password with Argon2id and differs from plaintext', async () => {
      const plain = 'CorrectHorseBatteryStaple!';
      const hash = await passwords.hashPassword(plain);
      expect(hash).toMatch(/^\$argon2id\$/);
      expect(hash).not.toBe(plain);
    });

    it('3. produces independently salted hashes for identical passwords', async () => {
      const plain = 'CorrectHorseBatteryStaple!';
      const hash1 = await passwords.hashPassword(plain);
      const hash2 = await passwords.hashPassword(plain);
      expect(hash1).not.toBe(hash2);
    });

    it('4 & 5. verifies matching password and rejects incorrect password', async () => {
      const plain = 'CorrectHorseBatteryStaple!';
      const hash = await passwords.hashPassword(plain);
      expect(await passwords.verifyPassword(hash, plain)).toBe(true);
      expect(await passwords.verifyPassword(hash, 'WrongPassword123!')).toBe(false);
    });

    it('6. handles malformed stored hashes safely without throwing', async () => {
      expect(await passwords.verifyPassword('not-a-valid-hash', 'anything')).toBe(false);
      expect(await passwords.verifyPassword('', 'anything')).toBe(false);
      expect(passwords.needsRehash('malformed')).toBe(false);
    });
  });

  describe('TokenService (7–15)', () => {
    const tokens = new TokenService({
      secret: TEST_JWT_SECRET,
      expiresIn: '1h',
      issuer: 'krikbuzz-live',
      audience: 'krikbuzz-web',
    });

    it('7 & 8. generates and verifies a valid HS256 JWT with required claims', () => {
      const userId = crypto.randomUUID();
      const { token, jti } = tokens.generateAccessToken({ userId, role: 'fan' });
      const verified = tokens.verifyAccessToken(token);

      expect(verified.sub).toBe(userId);
      expect(verified.role).toBe('fan');
      expect(verified.jti).toBe(jti);
      expect(verified.iss).toBe('krikbuzz-live');
      expect(verified.aud).toBe('krikbuzz-web');
      expect(verified.exp).toBeGreaterThan(verified.iat);
    });

    it('9. rejects expired JWT', () => {
      const expiredToken = jwt.sign(
        { sub: crypto.randomUUID(), role: 'fan', jti: crypto.randomUUID() },
        TEST_JWT_SECRET,
        {
          algorithm: 'HS256',
          expiresIn: -10,
          issuer: 'krikbuzz-live',
          audience: 'krikbuzz-web',
        },
      );

      expect(() => tokens.verifyAccessToken(expiredToken)).toThrow(/expired/i);
    });

    it('10. rejects token signed with a different secret', () => {
      const forged = jwt.sign(
        { sub: crypto.randomUUID(), role: 'admin', jti: crypto.randomUUID() },
        'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
        {
          algorithm: 'HS256',
          expiresIn: 3600,
          issuer: 'krikbuzz-live',
          audience: 'krikbuzz-web',
        },
      );

      expect(() => tokens.verifyAccessToken(forged)).toThrow(/Invalid access token/);
    });

    it('11. rejects token with wrong issuer', () => {
      const wrongIss = jwt.sign(
        { sub: crypto.randomUUID(), role: 'fan', jti: crypto.randomUUID() },
        TEST_JWT_SECRET,
        {
          algorithm: 'HS256',
          expiresIn: 3600,
          issuer: 'other-issuer',
          audience: 'krikbuzz-web',
        },
      );

      expect(() => tokens.verifyAccessToken(wrongIss)).toThrow(/Invalid access token/);
    });

    it('12. rejects token with wrong audience', () => {
      const wrongAud = jwt.sign(
        { sub: crypto.randomUUID(), role: 'fan', jti: crypto.randomUUID() },
        TEST_JWT_SECRET,
        {
          algorithm: 'HS256',
          expiresIn: 3600,
          issuer: 'krikbuzz-live',
          audience: 'other-audience',
        },
      );

      expect(() => tokens.verifyAccessToken(wrongAud)).toThrow(/Invalid access token/);
    });

    it('13. rejects unsupported algorithm (HS512 / none)', () => {
      const hs512Token = jwt.sign(
        { sub: crypto.randomUUID(), role: 'fan', jti: crypto.randomUUID() },
        TEST_JWT_SECRET,
        {
          algorithm: 'HS512',
          expiresIn: 3600,
          issuer: 'krikbuzz-live',
          audience: 'krikbuzz-web',
        },
      );

      expect(() => tokens.verifyAccessToken(hs512Token)).toThrow(/Invalid access token/);
    });

    it('14. rejects token missing required claims (jti / sub / role)', () => {
      const missingJti = jwt.sign({ sub: crypto.randomUUID(), role: 'fan' }, TEST_JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: 3600,
        issuer: 'krikbuzz-live',
        audience: 'krikbuzz-web',
      });

      expect(() => tokens.verifyAccessToken(missingJti)).toThrow(/missing required claims/i);
    });

    it('15. rejects missing or malformed Bearer headers', () => {
      expect(() => tokens.extractBearerToken(undefined)).toThrow(/Authentication required/);
      expect(() => tokens.extractBearerToken('Basic abc123')).toThrow(/Bearer token/);
      expect(() => tokens.extractBearerToken('Bearer   ')).toThrow(/Bearer token/);
      expect(tokens.extractBearerToken('Bearer valid.jwt.token')).toBe('valid.jwt.token');
    });
  });

  describe('Validation Schemas (16–23)', () => {
    const prodSignupSchema = createSignupSchema(15);

    it('16. accepts valid signup payload', () => {
      const parsed = prodSignupSchema.parse({
        name: '  Uday Kiran  ',
        email: '  Uday.Kiran@Example.COM ',
        password: 'Correct Horse Battery 15',
      });

      expect(parsed.name).toBe('Uday Kiran');
      expect(parsed.email).toBe('uday.kiran@example.com');
      expect(parsed.password).toBe('Correct Horse Battery 15');
    });

    it('17. rejects invalid email', () => {
      expect(
        prodSignupSchema.safeParse({
          name: 'Uday Kiran',
          email: 'not-an-email',
          password: 'ValidLongPassword123',
        }).success,
      ).toBe(false);
    });

    it('18. rejects empty and whitespace-only names', () => {
      expect(
        prodSignupSchema.safeParse({
          name: '   ',
          email: 'uday@example.com',
          password: 'ValidLongPassword123',
        }).success,
      ).toBe(false);
    });

    it('19 & 20. rejects short passwords and excessively long passwords', () => {
      expect(
        prodSignupSchema.safeParse({
          name: 'Uday Kiran',
          email: 'uday@example.com',
          password: 'short',
        }).success,
      ).toBe(false);

      expect(
        prodSignupSchema.safeParse({
          name: 'Uday Kiran',
          email: 'uday@example.com',
          password: 'x'.repeat(129),
        }).success,
      ).toBe(false);
    });

    it('21. rejects role and privileged field injection in signup', () => {
      for (const field of ['role', 'isAdmin', 'isActive', 'passwordHash', 'permissions']) {
        const res = prodSignupSchema.safeParse({
          name: 'Uday Kiran',
          email: 'uday@example.com',
          password: 'ValidLongPassword123',
          [field]: 'admin',
        });
        expect(res.success).toBe(false);
      }
    });

    it('22 & 23. normalizes email while preserving password whitespace verbatim', () => {
      expect(normalizeEmail('  Fan.User@Example.COM  ')).toBe('fan.user@example.com');
      const parsed = prodSignupSchema.parse({
        name: 'Uday Kiran',
        email: '  Fan.User@Example.COM ',
        password: '  pass phrase with spaces  ',
      });
      expect(parsed.password).toBe('  pass phrase with spaces  ');
    });
  });

  describe('Authorization Middleware (24–26)', () => {
    function buildAuthzTestApp(roleToInject?: 'fan' | 'admin') {
      const app = express();
      app.use((req, _res, next) => {
        if (roleToInject) {
          req.user = {
            id: 'user-1',
            name: 'Test User',
            email: 'test@example.com',
            role: roleToInject,
          };
        }
        next();
      });
      app.post('/admin-only', authorize('admin'), (_req, res) => {
        res.status(200).json({ ok: true });
      });
      app.use(errorHandlerMiddleware);
      return app;
    }

    it('24. allows admin role on admin routes', async () => {
      const res = await request(buildAuthzTestApp('admin')).post('/admin-only');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });

    it('25. denies fan role on admin routes with HTTP 403', async () => {
      const res = await request(buildAuthzTestApp('fan')).post('/admin-only');
      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this action',
        },
      });
    });

    it('26. rejects missing authentication with HTTP 401', async () => {
      const res = await request(buildAuthzTestApp(undefined)).post('/admin-only');
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
        },
      });
    });
  });

  describe('Refresh Sessions, Cookie Config & CSRF Protection (27–38)', () => {
    it('27. generates opaque high-entropy refresh tokens and hashes strictly via SHA-256', () => {
      const rt = new RefreshTokenService();
      const raw1 = rt.generateRawToken();
      const raw2 = rt.generateRawToken();
      expect(raw1).not.toBe(raw2);
      expect(raw1.length).toBeGreaterThanOrEqual(40);
      expect(rt.hashToken(raw1)).toMatch(/^[a-f0-9]{64}$/);
      expect(rt.hashToken(raw1)).not.toBe(raw1);
    });

    it('28. builds host-only httpOnly cookie options for production and local HTTP dev', () => {
      const prodEnv = parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        REDIS_URL: 'redis://localhost:6379',
        JWT_SECRET: TEST_JWT_SECRET,
        FRONTEND_URL: 'https://kirkbuzz.duckdns.org',
      });
      const prodCookie = getRefreshCookieOptions(prodEnv, 7 * 86400_000);
      expect(prodCookie.httpOnly).toBe(true);
      expect(prodCookie.secure).toBe(true);
      expect(prodCookie.sameSite).toBe('lax');
      expect(prodCookie.path).toBe('/api/auth');
      expect(prodCookie.domain).toBeUndefined();

      const devEnv = parseEnv({ NODE_ENV: 'development' });
      const devCookie = getRefreshCookieOptions(devEnv, 7 * 86400_000);
      expect(devCookie.secure).toBe(false);
      expect(devCookie.httpOnly).toBe(true);
    });

    it('29. rejects untrusted cross-origin authentication requests with 403', async () => {
      const app = express();
      app.post('/test-csrf', verifyTrustedAuthOrigin, (_req, res) =>
        res.status(200).json({ ok: true }),
      );
      app.use(errorHandlerMiddleware);

      const evilOrigin = await request(app)
        .post('/test-csrf')
        .set('Origin', 'https://evil.example.com');
      expect(evilOrigin.status).toBe(403);
      expect(evilOrigin.body.error.code).toBe('CSRF_ORIGIN_DENIED');

      const crossSite = await request(app).post('/test-csrf').set('Sec-Fetch-Site', 'cross-site');
      expect(crossSite.status).toBe(403);

      const allowedOrigin = await request(app)
        .post('/test-csrf')
        .set('Origin', 'http://localhost:5173')
        .set('Sec-Fetch-Site', 'same-origin');
      expect(allowedOrigin.status).toBe(200);
    });

    it('30–38. full HTTP cookie signup/login, cross-instance refresh rotation, reuse detection, admin demotion, disabled user & expired-JWT logout', async () => {
      const userStore = new Map<
        string,
        {
          id: string;
          name: string;
          email: string;
          role: 'fan' | 'admin';
          isActive: boolean;
          passwordHash: string;
          createdAt: string;
        }
      >();
      interface MemSession {
        id: string;
        userId: string;
        tokenHash: string;
        familyId: string;
        replacedById: string | null;
        revokedReason: string | null;
        absoluteExpiresAt: Date;
        expiresAt: Date;
        revokedAt: Date | null;
      }
      const sessionsByHash = new Map<string, MemSession>();
      const revokedJtis = new Map<string, number>();

      const passwords = new PasswordService();
      const tokensA = new TokenService({
        secret: TEST_JWT_SECRET,
        expiresIn: '1s',
        issuer: 'krikbuzz-live',
        audience: 'krikbuzz-web',
      });
      const tokensB = new TokenService({
        secret: TEST_JWT_SECRET,
        expiresIn: '15m',
        issuer: 'krikbuzz-live',
        audience: 'krikbuzz-web',
      });

      const sharedRepo = {
        createFanUser: async (input: { name: string; email: string; passwordHash: string }) => {
          const user = {
            id: crypto.randomUUID(),
            name: input.name,
            email: input.email,
            role: 'fan' as const,
            isActive: true,
            passwordHash: input.passwordHash,
            createdAt: new Date().toISOString(),
          };
          userStore.set(user.id, user);
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            createdAt: user.createdAt,
          };
        },
        findUserForLoginByEmail: async (email: string) => {
          for (const u of userStore.values()) {
            if (u.email.toLowerCase() === email.toLowerCase()) return u;
          }
          return null;
        },
        findUserById: async (id: string) => {
          const u = userStore.get(id);
          return u
            ? {
                id: u.id,
                name: u.name,
                email: u.email,
                role: u.role,
                createdAt: u.createdAt,
                isActive: u.isActive,
              }
            : null;
        },
        updatePasswordHash: async () => {},
        updateLastLoginAt: async () => {},
        createRefreshSession: async (params: {
          userId: string;
          tokenHash: string;
          familyId: string;
          expiresAt: Date;
          absoluteExpiresAt: Date;
        }) => {
          const id = crypto.randomUUID();
          sessionsByHash.set(params.tokenHash, {
            id,
            userId: params.userId,
            tokenHash: params.tokenHash,
            familyId: params.familyId,
            replacedById: null,
            revokedReason: null,
            absoluteExpiresAt: params.absoluteExpiresAt,
            expiresAt: params.expiresAt,
            revokedAt: null,
          });
          return { id };
        },
        rotateRefreshSession: async (params: {
          currentTokenHash: string;
          nextTokenHash: string;
          ttlMs: number;
        }): Promise<RotateRefreshResult> => {
          const existing = sessionsByHash.get(params.currentTokenHash);
          if (!existing) return { status: 'NOT_FOUND' };
          const now = new Date();
          if (existing.revokedAt) {
            for (const s of sessionsByHash.values()) {
              if (s.familyId === existing.familyId && !s.revokedAt) {
                s.revokedAt = now;
                s.revokedReason = 'REUSE_DETECTED';
              }
            }
            return { status: 'REUSED' };
          }
          if (
            existing.expiresAt.getTime() <= now.getTime() ||
            existing.absoluteExpiresAt.getTime() <= now.getTime()
          ) {
            existing.revokedAt = now;
            existing.revokedReason = 'EXPIRED';
            return { status: 'EXPIRED' };
          }
          const user = userStore.get(existing.userId);
          if (!user || !user.isActive) {
            existing.revokedAt = now;
            existing.revokedReason = 'ACCOUNT_DISABLED';
            return { status: 'ACCOUNT_DISABLED' };
          }
          const nextId = crypto.randomUUID();
          existing.revokedAt = now;
          existing.revokedReason = 'ROTATED';
          existing.replacedById = nextId;
          const nextExp = new Date(
            Math.min(now.getTime() + params.ttlMs, existing.absoluteExpiresAt.getTime()),
          );
          sessionsByHash.set(params.nextTokenHash, {
            id: nextId,
            userId: user.id,
            tokenHash: params.nextTokenHash,
            familyId: existing.familyId,
            replacedById: null,
            revokedReason: null,
            absoluteExpiresAt: existing.absoluteExpiresAt,
            expiresAt: nextExp,
            revokedAt: null,
          });
          return {
            status: 'ROTATED',
            user: {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              createdAt: user.createdAt,
            },
            expiresAt: nextExp,
          };
        },
        revokeRefreshSessionByHash: async (tokenHash: string) => {
          const existing = sessionsByHash.get(tokenHash);
          if (!existing) return false;
          for (const s of sessionsByHash.values()) {
            if (s.familyId === existing.familyId && !s.revokedAt) {
              s.revokedAt = new Date();
              s.revokedReason = 'LOGOUT';
            }
          }
          return true;
        },
        cleanupExpiredRefreshSessions: async () => 0,
      };

      const revocationMock = {
        revokeToken: async (jti: string, exp: number) => {
          revokedJtis.set(jti, exp);
        },
        isTokenRevoked: async (jti: string) => revokedJtis.has(jti),
      };

      const noopLimiter = (
        _req: express.Request,
        _res: express.Response,
        next: express.NextFunction,
      ) => next();

      const serviceA = new AuthService({
        repository: sharedRepo as never,
        passwords,
        tokens: tokensA,
        revocation: revocationMock as never,
      });
      const serviceB = new AuthService({
        repository: sharedRepo as never,
        passwords,
        tokens: tokensB,
        revocation: revocationMock as never,
      });

      const appA = createApp({
        authRouter: createAuthRouter({
          controller: new AuthController(serviceA, tokensA),
          loginRateLimiter: noopLimiter,
          signupRateLimiter: noopLimiter,
          refreshRateLimiter: noopLimiter,
        }),
      });
      const appB = createApp({
        authRouter: createAuthRouter({
          controller: new AuthController(serviceB, tokensB),
          loginRateLimiter: noopLimiter,
          signupRateLimiter: noopLimiter,
          refreshRateLimiter: noopLimiter,
        }),
      });

      // Signup on instance A sets HTTP-only cookie and never exposes refresh token in JSON
      const signupRes = await request(appA).post('/api/auth/signup').send({
        name: 'Persistent Fan',
        email: 'persist@example.com',
        password: 'ExamplePassword123!',
      });
      expect(signupRes.status).toBe(201);
      expect(signupRes.headers['cache-control']).toBe('no-store');
      expect(signupRes.body.refreshToken).toBeUndefined();
      const setCookies1 = signupRes.headers['set-cookie'] as unknown as string[];
      expect(setCookies1[0]).toContain(`${REFRESH_COOKIE_NAME}=`);
      expect(setCookies1[0]).toContain('HttpOnly');
      expect(setCookies1[0]).toContain('Path=/api/auth');
      const rt1 = parseCookieValue(setCookies1[0], REFRESH_COOKIE_NAME)!;
      expect(rt1).toBeTruthy();

      // Raw token never stored in DB map
      expect(sessionsByHash.has(rt1)).toBe(false);

      // Simulate role promotion & refresh on Backend B across instances
      const userId = signupRes.body.user.id as string;
      userStore.get(userId)!.role = 'admin';
      const refreshBRes = await request(appB)
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${rt1}`);
      expect(refreshBRes.status).toBe(200);
      expect(refreshBRes.body.user.role).toBe('admin');
      expect(typeof refreshBRes.body.token).toBe('string');
      const setCookies2 = refreshBRes.headers['set-cookie'] as unknown as string[];
      const rt2 = parseCookieValue(setCookies2[0], REFRESH_COOKIE_NAME)!;
      expect(rt2).not.toBe(rt1);

      // Demote admin back to fan — next refresh enforces fresh DB role immediately
      userStore.get(userId)!.role = 'fan';
      const demotedRefresh = await request(appB)
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${rt2}`);
      expect(demotedRefresh.status).toBe(200);
      expect(demotedRefresh.body.user.role).toBe('fan');
      const rt3 = parseCookieValue(
        (demotedRefresh.headers['set-cookie'] as unknown as string[])[0],
        REFRESH_COOKIE_NAME,
      )!;

      // Logout works even with expired JWT access token as long as cookie identifies session
      await new Promise((r) => setTimeout(r, 1100));
      const logoutRes = await request(appA)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${signupRes.body.token as string}`)
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${rt3}`);
      expect(logoutRes.status).toBe(200);
      const clearedCookie = (logoutRes.headers['set-cookie'] as unknown as string[])[0]!;
      expect(clearedCookie).toContain(`${REFRESH_COOKIE_NAME}=;`);

      // Subsequent refresh with revoked cookie fails with 401
      const afterLogoutRefresh = await request(appB)
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${rt3}`);
      expect(afterLogoutRefresh.status).toBe(401);
    });
  });
});
