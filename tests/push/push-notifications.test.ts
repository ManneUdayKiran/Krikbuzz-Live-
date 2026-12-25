import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthoritativeWicketRecord, PushSubscriptionEntity } from '@krikbuzz/database';
import { resetEnvCache } from '../../apps/backend/src/config/env.js';
import { errorHandlerMiddleware } from '../../apps/backend/src/middleware/errorHandler.js';
import { createNotificationsRouter } from '../../apps/backend/src/modules/notifications/notifications.routes.js';
import { NotificationsController } from '../../apps/backend/src/modules/notifications/notifications.controller.js';
import { NotificationsService } from '../../apps/backend/src/modules/notifications/notifications.service.js';
import {
  maskPushEndpoint,
  validatePushEndpointUrl,
  validatePushKeyBytes,
} from '../../apps/backend/src/modules/notifications/push-endpoint-validator.js';
import { WicketNotificationJobProcessor } from '../../apps/worker/src/processors/wicket-notification.processor.js';
import { WicketNotificationOutboxProcessor } from '../../apps/worker/src/processors/wicket-notification-outbox.processor.js';
import { PushMetricsService } from '../../apps/worker/src/services/push-metrics.service.js';
import { buildWicketPushPayload } from '../../apps/worker/src/services/wicket-notification-builder.js';

const silence = pino({ level: 'silent' });
const VALID_P256DH = Buffer.alloc(65, 4).toString('base64url');
const VALID_AUTH = Buffer.alloc(16, 7).toString('base64url');

function makeSubEntity(overrides: Partial<PushSubscriptionEntity> = {}): PushSubscriptionEntity {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-a',
    endpoint: 'https://fcm.googleapis.com/fcm/send/token-abc-123456',
    p256dh: VALID_P256DH,
    auth: VALID_AUTH,
    enabled: true,
    matchId: 'demo',
    currentMatchOnly: true,
    selectedTeamId: null,
    deviceLabel: 'Chrome Desktop',
    expirationTime: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastErrorCode: null,
    failureCount: 0,
    createdAt: new Date('2026-12-23T10:00:00.000Z'),
    updatedAt: new Date('2026-12-23T10:00:00.000Z'),
    lastUsedAt: null,
    ...overrides,
  };
}

function makeWicketRecord(
  overrides: Partial<AuthoritativeWicketRecord> = {},
): AuthoritativeWicketRecord {
  return {
    ballId: '22222222-2222-4222-8222-222222222222',
    matchId: 'demo',
    cycleId: 'c1',
    cycleNumber: 4,
    inningsId: 'i1',
    inningsNumber: 1,
    inningsCompleted: false,
    seq: 121,
    isWicket: true,
    wicketType: 'CAUGHT',
    creditedToBowler: true,
    battingTeamId: 'team-ind',
    battingTeamName: 'India',
    battingTeamShortName: 'IND',
    bowlingTeamId: 'team-aus',
    bowlingTeamName: 'Australia',
    bowlingTeamShortName: 'AUS',
    dismissedPlayerId: 'kohli',
    dismissedPlayerName: 'Virat Kohli',
    dismissedPlayerRuns: 68,
    dismissedPlayerBalls: 41,
    bowlerName: 'Mitchell Starc',
    fielderName: 'Pat Cummins',
    runs: 145,
    wickets: 4,
    overs: '16.3',
    occurredAt: new Date(),
    ...overrides,
  };
}

describe('Module 12 Web Push Notifications Unit Tests (Section 33: 1-20)', () => {
  const prevPublic = process.env['VAPID_PUBLIC_KEY'];
  const prevPrivate = process.env['VAPID_PRIVATE_KEY'];

  afterEach(() => {
    if (prevPublic === undefined) delete process.env['VAPID_PUBLIC_KEY'];
    else process.env['VAPID_PUBLIC_KEY'] = prevPublic;
    if (prevPrivate === undefined) delete process.env['VAPID_PRIVATE_KEY'];
    else process.env['VAPID_PRIVATE_KEY'] = prevPrivate;
    resetEnvCache();
  });

  it('validates HTTPS push endpoints strictly and blocks private/loopback/untrusted SSRF destinations', () => {
    expect(validatePushEndpointUrl('https://fcm.googleapis.com/fcm/send/abc').valid).toBe(true);
    expect(
      validatePushEndpointUrl('https://updates.push.services.mozilla.com/wpush/v2/xyz').valid,
    ).toBe(true);
    expect(validatePushEndpointUrl('https://wns2-bl2p.notify.windows.com/abc').valid).toBe(true);

    // Reject HTTP, loopback, private IPv4/IPv6, arbitrary SSRF hosts
    expect(validatePushEndpointUrl('http://fcm.googleapis.com/fcm/send/abc').valid).toBe(false);
    expect(validatePushEndpointUrl('https://localhost:5000/push').valid).toBe(false);
    expect(validatePushEndpointUrl('https://127.0.0.1/push').valid).toBe(false);
    expect(validatePushEndpointUrl('https://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validatePushEndpointUrl('https://10.0.0.5/hook').valid).toBe(false);
    expect(validatePushEndpointUrl('https://192.168.1.20/hook').valid).toBe(false);
    expect(validatePushEndpointUrl('https://[::1]/hook').valid).toBe(false);
    expect(validatePushEndpointUrl('https://evil-attacker.example.com/steal').valid).toBe(false);

    expect(validatePushKeyBytes({ p256dh: VALID_P256DH, auth: VALID_AUTH }).valid).toBe(true);
    expect(validatePushKeyBytes({ p256dh: 'short', auth: VALID_AUTH }).valid).toBe(false);
    expect(maskPushEndpoint('https://fcm.googleapis.com/fcm/send/secret-token-999999')).toBe(
      'https://fcm.googleapis.com/...999999',
    );
  });

  it('serves public key without private key, handles missing VAPID gracefully, enforces auth identity and ownership', async () => {
    delete process.env['VAPID_PUBLIC_KEY'];
    delete process.env['VAPID_PRIVATE_KEY'];
    resetEnvCache();

    const stored: PushSubscriptionEntity[] = [makeSubEntity({ userId: 'user-owner' })];
    const service = new NotificationsService({
      repo: {
        findMatchById: vi.fn().mockResolvedValue({ id: 'demo' } as never),
        upsertPushSubscriptionForUser: vi.fn().mockImplementation(async (p) => {
          const item = makeSubEntity({ userId: p.userId, endpoint: p.endpoint });
          return { subscription: item, created: true };
        }),
        listUserPushSubscriptions: vi
          .fn()
          .mockImplementation(async (uid) => stored.filter((s) => s.userId === uid)),
        deleteUserPushSubscription: vi.fn().mockImplementation(async (id, uid) => {
          const idx = stored.findIndex((s) => s.id === id && s.userId === uid);
          if (idx === -1) return false;
          stored.splice(idx, 1);
          return true;
        }),
        markPushSubscriptionExpired: vi.fn(),
        findSubscriptionByIdRaw: vi.fn().mockImplementation(async (id) => {
          const found = stored.find((s) => s.id === id);
          return found ? { id: found.id, userId: found.userId } : null;
        }),
      },
    });

    const controller = new NotificationsController(service);
    let currentUserId = 'user-owner';
    const app = express();
    app.use(express.json());
    app.use(
      '/api/notifications',
      createNotificationsRouter({
        controller,
        authenticate: (req, _res, next) => {
          req.user = { id: currentUserId, email: 'fan@example.com', role: 'fan', name: 'Fan' };
          next();
        },
        testRateLimiter: (_req, _res, next) => next(),
      }),
    );
    app.use(errorHandlerMiddleware);

    // 1. Missing VAPID keys returns configured: false and blocks fake subscribe with 503
    const unconfRes = await request(app).get('/api/notifications/public-key');
    expect(unconfRes.status).toBe(200);
    expect(unconfRes.body.configured).toBe(false);
    expect(unconfRes.body.publicKey).toBeNull();

    const failSubRes = await request(app)
      .post('/api/notifications/subscribe')
      .send({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/abc123456789012345',
          keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
        },
        matchId: 'demo',
      });
    expect(failSubRes.status).toBe(503);

    // 2. Configured VAPID returns ONLY publicKey (never private key)
    process.env['VAPID_PUBLIC_KEY'] = 'BPublicKeySampleValueForUnitTest';
    process.env['VAPID_PRIVATE_KEY'] = 'PrivateSecretShouldNeverLeakAnywhere';
    resetEnvCache();

    const pubRes = await request(app).get('/api/notifications/public-key');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.publicKey).toBe('BPublicKeySampleValueForUnitTest');
    expect(JSON.stringify(pubRes.body)).not.toContain('PrivateSecretShouldNeverLeakAnywhere');

    // 3. Rejects client-injected unknown field like userId via strict schema
    const injectedRes = await request(app)
      .post('/api/notifications/subscribe')
      .send({
        userId: 'attacker-spoof',
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/abc123456789012345',
          keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
        },
      });
    expect(injectedRes.status).toBe(400);

    // 4. Valid authenticated subscription returns 201 and masks endpoint cleanly
    const okSubRes = await request(app)
      .post('/api/notifications/subscribe')
      .send({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/abc123456789012345',
          keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
        },
        matchId: 'demo',
      });
    expect(okSubRes.status).toBe(201);
    expect(okSubRes.body.subscription.endpointMasked).toContain('fcm.googleapis.com');
    expect(okSubRes.body.subscription.p256dh).toBeUndefined();
    expect(okSubRes.body.subscription.auth).toBeUndefined();

    // 5. Ownership protection: another user cannot remove owner's subscription
    currentUserId = 'other-user';
    const forbiddenDel = await request(app).delete(
      '/api/notifications/subscriptions/11111111-1111-4111-8111-111111111111',
    );
    expect(forbiddenDel.status).toBe(403);

    currentUserId = 'user-owner';
    const allowedDel = await request(app).delete(
      '/api/notifications/subscriptions/11111111-1111-4111-8111-111111111111',
    );
    expect(allowedDel.status).toBe(200);
  });

  it('constructs factual payloads, excludes bowler credit on run-outs, suppresses duplicate deliveries, disables 410 expired devices, and retries 429', async () => {
    const caughtPayload = buildWicketPushPayload(makeWicketRecord(), 120);
    expect(caughtPayload.title).toBe('WICKET! IND 145/4');
    expect(caughtPayload.body).toContain('Virat Kohli c Pat Cummins b Mitchell Starc for 68 (41).');
    expect(caughtPayload.tag).toBe('wicket-demo-121');

    const runOutPayload = buildWicketPushPayload(
      makeWicketRecord({
        wicketType: 'RUN_OUT',
        creditedToBowler: false,
        bowlerName: 'Adam Zampa',
        fielderName: 'Glenn Maxwell',
      }),
      120,
    );
    expect(runOutPayload.body).toContain('run out (Glenn Maxwell)');
    expect(runOutPayload.body).not.toContain('Adam Zampa');
    expect(runOutPayload.bowler).toBeNull();

    const sentSlots = new Set<string>();
    const expiredSubs = new Set<string>();

    const subOk = makeSubEntity({
      id: 'sub-ok',
      endpoint: 'https://fcm.googleapis.com/fcm/send/ok',
    });
    const subGone = makeSubEntity({
      id: 'sub-gone',
      endpoint: 'https://fcm.googleapis.com/fcm/send/gone',
    });

    const senderMock = vi.fn().mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/gone')) {
        const err = new Error('Gone') as Error & { statusCode: number };
        err.statusCode = 410;
        throw err;
      }
      if (sub.endpoint.endsWith('/rate')) {
        const err = new Error('Too Many Requests') as Error & { statusCode: number };
        err.statusCode = 429;
        throw err;
      }
      return { statusCode: 201 };
    });

    const metrics = new PushMetricsService();
    const processor = new WicketNotificationJobProcessor({
      metrics,
      logger: silence,
      vapid: { publicKey: 'BPub', privateKey: 'BPriv', subject: 'mailto:test@krikbuzz.local' },
      sender: { sendNotification: senderMock },
      repo: {
        loadWicket: vi.fn().mockResolvedValue(makeWicketRecord()),
        findEligibleBatch: vi.fn().mockResolvedValue([subOk, subGone]),
        claimDeliverySlot: vi.fn().mockImplementation(async ({ subscriptionId, ballId }) => {
          const k = `${subscriptionId}:${ballId}`;
          if (sentSlots.has(k)) {
            return { claimed: false, alreadyFinalized: true };
          }
          sentSlots.add(k);
          return { claimed: true, alreadyFinalized: false };
        }),
        markSent: vi.fn().mockResolvedValue(undefined),
        markFailed: vi.fn().mockImplementation(async ({ subscriptionId, isExpired }) => {
          if (isExpired) expiredSubs.add(subscriptionId);
        }),
      },
    });

    const firstPass = await processor.processWicketJob({
      data: { ballId: '22222222-2222-4222-8222-222222222222', matchId: 'demo', seq: 121 },
      attemptsMade: 0,
      maxAttempts: 3,
    });
    expect(firstPass).toEqual({ accepted: 1, expired: 1, retryableFailures: 0, skipped: false });
    expect(expiredSubs.has('sub-gone')).toBe(true);

    // Duplicate execution suppresses cleanly
    const dupPass = await processor.processWicketJob({
      data: { ballId: '22222222-2222-4222-8222-222222222222', matchId: 'demo', seq: 121 },
      attemptsMade: 0,
      maxAttempts: 3,
    });
    expect(dupPass.accepted).toBe(0);
    expect(metrics.getSnapshot().duplicateSuppressions).toBe(2);

    // 429 temporary error triggers bounded throw so BullMQ backs off & retries
    const rateLimitedSub = makeSubEntity({
      id: 'sub-rate',
      endpoint: 'https://fcm.googleapis.com/fcm/send/rate',
    });
    const retrySlot = new Set<string>();
    const retryProc = new WicketNotificationJobProcessor({
      metrics: new PushMetricsService(),
      logger: silence,
      vapid: { publicKey: 'BPub', privateKey: 'BPriv', subject: 'mailto:test@krikbuzz.local' },
      sender: { sendNotification: senderMock },
      repo: {
        loadWicket: vi.fn().mockResolvedValue(makeWicketRecord()),
        findEligibleBatch: vi.fn().mockResolvedValue([rateLimitedSub]),
        claimDeliverySlot: vi.fn().mockImplementation(async ({ subscriptionId, ballId }) => {
          const key = `${subscriptionId}:${ballId}`;
          if (retrySlot.has(key)) return { claimed: false, alreadyFinalized: true };
          return { claimed: true, alreadyFinalized: false };
        }),
        markSent: vi.fn(),
        markFailed: vi.fn(),
      },
    });

    await expect(
      retryProc.processWicketJob({
        data: { ballId: '22222222-2222-4222-8222-222222222222', matchId: 'demo', seq: 121 },
        attemptsMade: 0,
        maxAttempts: 3,
      }),
    ).rejects.toThrow(/Temporary Web Push failures/);

    // Non-wicket ball is safely skipped
    const nonWicketProc = new WicketNotificationJobProcessor({
      metrics: new PushMetricsService(),
      logger: silence,
      vapid: { publicKey: 'BPub', privateKey: 'BPriv' },
      sender: { sendNotification: senderMock },
      repo: {
        loadWicket: vi.fn().mockResolvedValue(null),
        findEligibleBatch: vi.fn(),
        claimDeliverySlot: vi.fn(),
        markSent: vi.fn(),
        markFailed: vi.fn(),
      },
    });
    const skippedRes = await nonWicketProc.processWicketJob({
      data: { ballId: 'not-a-wicket', matchId: 'demo', seq: 122 },
      attemptsMade: 0,
      maxAttempts: 3,
    });
    expect(skippedRes.skipped).toBe(true);

    // Wicket outbox processor smoke check
    const queueStub = { enqueueWicketNotification: vi.fn().mockResolvedValue('wicket-123') };
    const outboxProc = new WicketNotificationOutboxProcessor({ queue: queueStub, logger: silence });
    expect(outboxProc.workerId).toContain('pushreq:');
  });
});
