import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChatHistoryResponse, ChatMessageDto } from '@krikbuzz/shared';
import { AiServiceError } from '@krikbuzz/ai';
import type { Redis } from 'ioredis';
import { createApp } from '../../apps/backend/src/app.js';
import { createAuthenticateMiddleware } from '../../apps/backend/src/middleware/authenticate.js';
import { ChatSlidingWindowRateLimiter } from '../../apps/backend/src/middleware/chat-rate-limit.js';
import { ChatController } from '../../apps/backend/src/modules/chat/chat.controller.js';
import { createChatRouter } from '../../apps/backend/src/modules/chat/chat.routes.js';
import {
  ChatService,
  type ChatStoreAdapter,
} from '../../apps/backend/src/modules/chat/chat.service.js';
import { ModerationService } from '../../apps/backend/src/modules/moderation/moderation.service.js';
import type { ModerationProvider } from '../../apps/backend/src/modules/moderation/moderation.types.js';
import { TokenService } from '../../apps/backend/src/services/token.service.js';
import { ChatRepositoryError } from '@krikbuzz/database';

function createInMemorySlidingRedisMock(nowMsRef: { value: number }): Redis {
  const buckets = new Map<string, Array<{ score: number; member: string }>>();

  return {
    status: 'ready',
    async connect() {},
    async eval(
      script: string,
      _numKeys: number,
      key: string,
      windowMsStr: string,
      maxStr: string,
      member: string,
    ) {
      expect(script).toContain('ZREMRANGEBYSCORE');
      const nowMs = nowMsRef.value;
      const windowMs = Number(windowMsStr);
      const maxCount = Number(maxStr);
      const cutoff = nowMs - windowMs;

      const list = (buckets.get(key) ?? []).filter((entry) => entry.score > cutoff);
      buckets.set(key, list);

      if (list.length >= maxCount) {
        const oldestScore = list[0]?.score ?? nowMs;
        const retryMs = Math.max(1, windowMs - (nowMs - oldestScore));
        return [0, 0, retryMs];
      }

      list.push({ score: nowMs, member });
      list.sort((a, b) => a.score - b.score);
      buckets.set(key, list);
      return [1, maxCount - list.length, 0];
    },
  } as unknown as Redis;
}

describe('Fan Chat REST API Contract Tests (Module 8)', () => {
  const tokenService = new TokenService({
    secret: 'contract_test_jwt_secret_minimum_32_bytes_long',
    expiresIn: '1h',
    issuer: 'krikbuzz-live',
    audience: 'krikbuzz-web',
  });

  let fanToken: string;
  let adminToken: string;
  const fanId = '11111111-1111-4111-8111-111111111111';
  const adminId = '22222222-2222-4222-8222-222222222222';

  beforeAll(() => {
    fanToken = tokenService.generateAccessToken({ userId: fanId, role: 'fan' }).token;
    adminToken = tokenService.generateAccessToken({ userId: adminId, role: 'admin' }).token;
  });

  function setupHarness(options?: {
    moderationClassify?: ModerationProvider['classify'];
    redisAvailable?: boolean;
  }) {
    const nowRef = { value: 1_700_000_000_000 };
    const storedMessages: ChatMessageDto[] = [];
    const clientKeys = new Map<string, ChatMessageDto>();
    const outboxRecords: Array<{ id: string; eventType: string }> = [];
    let seqCounter = 0;

    const store: ChatStoreAdapter = {
      async assertChatTargetValid({ matchId, replyToId }) {
        if (matchId !== 'demo') {
          throw new ChatRepositoryError(404, 'MATCH_NOT_FOUND', 'Match not found');
        }
        if (replyToId && !storedMessages.some((m) => m.id === replyToId)) {
          throw new ChatRepositoryError(400, 'INVALID_REPLY_TARGET', 'Invalid reply target');
        }
      },
      async findExistingIdempotentChatMessage({ matchId, userId, clientMessageId, text }) {
        const key = `${userId}:${matchId}:${clientMessageId}`;
        const existing = clientKeys.get(key);
        if (!existing) return null;
        if (existing.text !== text) {
          throw new ChatRepositoryError(409, 'CLIENT_MESSAGE_CONFLICT', 'Conflict');
        }
        return existing;
      },
      async createApprovedChatMessageTransactional({
        matchId,
        userId,
        text,
        replyToId,
        clientMessageId,
      }) {
        seqCounter += 1;
        const parent = replyToId ? (storedMessages.find((m) => m.id === replyToId) ?? null) : null;
        const dto: ChatMessageDto = {
          id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(seqCounter).padStart(12, '0')}`,
          matchId,
          chatSeq: seqCounter,
          user: {
            id: userId,
            name: userId === adminId ? 'Admin User' : 'Uday Kiran',
          },
          text,
          replyTo: parent ? { id: parent.id, name: parent.user.name, text: parent.text } : null,
          createdAt: new Date(nowRef.value).toISOString(),
        };
        storedMessages.push(dto);
        outboxRecords.push({ id: dto.id, eventType: 'CHAT_APPROVED' });
        if (clientMessageId) {
          clientKeys.set(`${userId}:${matchId}:${clientMessageId}`, dto);
        }
        return { message: dto, deduplicated: false };
      },
      async findApprovedChatHistory({
        matchId,
        before,
        since,
        limit = 50,
      }): Promise<ChatHistoryResponse> {
        if (matchId !== 'demo') {
          throw new ChatRepositoryError(404, 'MATCH_NOT_FOUND', 'Match not found');
        }
        if (before !== undefined && since !== undefined) {
          throw new ChatRepositoryError(400, 'VALIDATION_ERROR', 'Invalid dual cursor');
        }
        let filtered = [...storedMessages];
        if (since !== undefined) {
          filtered = filtered.filter((m) => m.chatSeq > since);
          return {
            messages: filtered.slice(0, limit),
            hasMore: filtered.length > limit,
            latestChatSeq: seqCounter,
          };
        }
        if (before !== undefined) {
          filtered = filtered.filter((m) => m.chatSeq < before);
        }
        const start = Math.max(0, filtered.length - limit);
        return {
          messages: filtered.slice(start),
          hasMore: filtered.length > limit,
          latestChatSeq: seqCounter,
        };
      },
    };

    const classifyMock = vi.fn(
      options?.moderationClassify ??
        (async ({ displayText }) => {
          if (displayText.includes('TRIGGER_ABUSE')) {
            return { allowed: false as const, category: 'HARASSMENT' as const };
          }
          return { allowed: true as const, category: 'SAFE' as const };
        }),
    );

    const redisMock =
      options?.redisAvailable === false ? null : createInMemorySlidingRedisMock(nowRef);

    const rateLimiter = new ChatSlidingWindowRateLimiter({
      redisClientProvider: () => redisMock,
      limit: 5,
      windowMs: 10_000,
    });

    const service = new ChatService({
      store,
      moderation: new ModerationService({ classify: classifyMock }),
      rateLimiter,
    });

    const authMiddleware = createAuthenticateMiddleware({
      tokens: tokenService,
      revocation: {
        isTokenRevoked: async () => false,
      } as never,
      repository: {
        findUserById: async (userId: string) => ({
          id: userId,
          name: userId === adminId ? 'Admin User' : 'Uday Kiran',
          email: userId === adminId ? 'admin@example.com' : 'fan@example.com',
          role: userId === adminId ? 'admin' : 'fan',
          isActive: true,
          createdAt: new Date().toISOString(),
        }),
      } as never,
    });

    const app = createApp({
      chatRouter: createChatRouter(new ChatController(service), authMiddleware),
    });

    return { app, nowRef, storedMessages, outboxRecords, classifyMock };
  }

  it('allows guests to read approved history and authenticates fan/admin submissions cleanly', async () => {
    const { app, storedMessages, outboxRecords } = setupHarness();

    const emptyHist = await request(app).get('/api/matches/demo/chat');
    expect(emptyHist.status).toBe(200);
    expect(emptyHist.body).toEqual({ messages: [], hasMore: false, latestChatSeq: 0 });

    const guestPost = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'Hello from guest' });
    expect(guestPost.status).toBe(401);

    const fanPost = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'What an incredible six!' });
    expect(fanPost.status).toBe(201);
    expect(fanPost.body.message).toMatchObject({
      matchId: 'demo',
      chatSeq: 1,
      user: { id: fanId, name: 'Uday Kiran' },
      text: 'What an incredible six!',
    });

    const adminPost = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        text: 'Massive strike!',
        replyToId: fanPost.body.message.id,
      });
    expect(adminPost.status).toBe(201);
    expect(adminPost.body.message.replyTo).toEqual({
      id: fanPost.body.message.id,
      name: 'Uday Kiran',
      text: 'What an incredible six!',
    });

    expect(storedMessages).toHaveLength(2);
    expect(outboxRecords).toHaveLength(2);

    const hist = await request(app).get('/api/matches/demo/chat?since=1');
    expect(hist.status).toBe(200);
    expect(hist.body.messages).toHaveLength(1);
    expect(hist.body.messages[0].text).toBe('Massive strike!');
    expect(hist.body.messages[0].user.email).toBeUndefined();
  });

  it('rejects blocked content with 422 without persisting and rate-limits 6th message in 10s with 429 before LLM call', async () => {
    const { app, nowRef, storedMessages, outboxRecords, classifyMock } = setupHarness();

    // Abuse rejected with HTTP 422 without saving or creating outbox events (uses 1 RL slot)
    const blockedRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'TRIGGER_ABUSE right now' });
    expect(blockedRes.status).toBe(422);
    expect(blockedRes.body).toEqual({
      error: {
        code: 'MESSAGE_BLOCKED',
        message: 'Your message violates the chat guidelines.',
      },
    });
    expect(storedMessages).toHaveLength(0);
    expect(outboxRecords).toHaveLength(0);

    // Next 4 valid attempts succeed (total 5 slots consumed in window)
    for (let i = 0; i < 4; i += 1) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Cheering message ${i + 1}` });
      expect(ok.status).toBe(201);
    }

    const callsBeforeRateLimit = classifyMock.mock.calls.length;

    // 6th attempt inside 10s fails with HTTP 429 BEFORE Groq moderation is called
    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Sixth message within 10s' });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('10');
    expect(limited.headers['x-ratelimit-limit']).toBe('5');
    expect(limited.headers['x-ratelimit-remaining']).toBe('0');
    expect(limited.body.error.code).toBe('CHAT_RATE_LIMIT_EXCEEDED');
    expect(limited.body.error.retryAfterSeconds).toBe(10);
    expect(classifyMock.mock.calls.length).toBe(callsBeforeRateLimit);

    // After sliding window expires (10,001ms later), user can send again
    nowRef.value += 10_001;
    const recovered = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Allowed again after 10s' });
    expect(recovered.status).toBe(201);
  });

  it('returns 503 when AI moderation or Redis rate limiter is unavailable, and supports idempotency without double charge', async () => {
    const unavailableMod = setupHarness({
      moderationClassify: async () => {
        throw new AiServiceError({
          code: 'PROVIDER_ERROR',
          message: 'Groq 503',
          isRetryable: false,
        });
      },
    });
    const modDownRes = await request(unavailableMod.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Nice shot' });
    expect(modDownRes.status).toBe(503);
    expect(modDownRes.body.error.code).toBe('MODERATION_UNAVAILABLE');

    const unavailableRedis = setupHarness({ redisAvailable: false });
    const redisDownRes = await request(unavailableRedis.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Nice shot' });
    expect(redisDownRes.status).toBe(503);

    // Idempotent retry returns committed message cleanly
    const idem = setupHarness();
    const first = await request(idem.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Idempotent six!', clientMessageId: 'cid-123' });
    const second = await request(idem.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Idempotent six!', clientMessageId: 'cid-123' });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.message.id).toBe(first.body.message.id);
    expect(idem.storedMessages).toHaveLength(1);
    expect(idem.classifyMock).toHaveBeenCalledTimes(1);
  });
});
