import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createSignupSchema, normalizeEmail } from '@krikbuzz/shared';
import { authorize } from '../../middleware/authorize.js';
import { errorHandlerMiddleware } from '../../middleware/errorHandler.js';
import { PasswordService } from '../../services/password.service.js';
import { TokenService } from '../../services/token.service.js';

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
});
