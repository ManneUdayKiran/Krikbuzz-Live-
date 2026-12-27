import {
  deleteUserPushSubscription,
  findMatchById,
  getPushDatabaseStats,
  listUserPushSubscriptions,
  markPushSubscriptionExpired,
  prisma,
  upsertPushSubscriptionForUser,
  type PushSubscriptionEntity,
} from '@krikbuzz/database';
import type {
  PushPublicKeyResponse,
  PushStatusResponse,
  PushSubscribeRequest,
  PushSubscribeResponse,
  PushSubscriptionSummary,
  PushTestNotificationResponse,
  PushUnsubscribeResponse,
} from '@krikbuzz/shared';
import * as webpush from 'web-push';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import {
  maskPushEndpoint,
  validatePushEndpointUrl,
  validatePushKeyBytes,
} from './push-endpoint-validator.js';

export interface WebPushSender {
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
      TTL?: number;
      urgency?: 'very-low' | 'low' | 'normal' | 'high';
    },
  ): Promise<{ statusCode: number }>;
}

const defaultSender: WebPushSender = {
  async sendNotification(subscription, payload, options) {
    const res = await webpush.sendNotification(subscription, payload, options);
    return { statusCode: res.statusCode };
  },
};

function toSummaryDto(sub: PushSubscriptionEntity): PushSubscriptionSummary {
  return {
    id: sub.id,
    endpointMasked: maskPushEndpoint(sub.endpoint),
    enabled: sub.enabled,
    matchId: sub.matchId,
    currentMatchOnly: sub.currentMatchOnly,
    selectedTeamId: sub.selectedTeamId,
    deviceLabel: sub.deviceLabel,
    failureCount: sub.failureCount,
    lastSuccessAt: sub.lastSuccessAt ? sub.lastSuccessAt.toISOString() : null,
    lastUsedAt: sub.lastUsedAt ? sub.lastUsedAt.toISOString() : null,
    createdAt: sub.createdAt.toISOString(),
    updatedAt: sub.updatedAt.toISOString(),
  };
}

export interface NotificationsServiceDeps {
  sender?: WebPushSender;
  repo?: {
    findMatchById: typeof findMatchById;
    upsertPushSubscriptionForUser: typeof upsertPushSubscriptionForUser;
    listUserPushSubscriptions: typeof listUserPushSubscriptions;
    deleteUserPushSubscription: typeof deleteUserPushSubscription;
    markPushSubscriptionExpired: typeof markPushSubscriptionExpired;
    findSubscriptionByIdRaw: (id: string) => Promise<{ id: string; userId: string } | null>;
  };
}

export class NotificationsService {
  private readonly sender: WebPushSender;
  private readonly repo: NonNullable<NotificationsServiceDeps['repo']>;

  constructor(deps: NotificationsServiceDeps = {}) {
    this.sender = deps.sender ?? defaultSender;
    this.repo = deps.repo ?? {
      findMatchById: (id) => findMatchById(id),
      upsertPushSubscriptionForUser: (p) => upsertPushSubscriptionForUser(p),
      listUserPushSubscriptions: (uid) => listUserPushSubscriptions(uid),
      deleteUserPushSubscription: (id, uid) => deleteUserPushSubscription(id, uid),
      markPushSubscriptionExpired: (id, errCode) => markPushSubscriptionExpired(id, errCode),
      findSubscriptionByIdRaw: async (id: string) =>
        prisma.pushSubscription.findUnique({ where: { id }, select: { id: true, userId: true } }),
    };
  }

  public isConfigured(): { configured: boolean; publicKey: string | null; subject: string | null } {
    const env = getEnv();
    const hasPublic = Boolean(env.VAPID_PUBLIC_KEY?.trim());
    const hasPrivate = Boolean(env.VAPID_PRIVATE_KEY?.trim());
    const subject = env.VAPID_SUBJECT?.trim() || 'mailto:notifications@krikbuzz.local';

    return {
      configured: env.PUSH_NOTIFICATIONS_ENABLED && hasPublic && hasPrivate,
      publicKey: hasPublic ? env.VAPID_PUBLIC_KEY!.trim() : null,
      subject,
    };
  }

  public getPublicKey(): PushPublicKeyResponse {
    const env = getEnv();
    const { configured, publicKey } = this.isConfigured();
    return {
      publicKey: configured ? publicKey : null,
      enabled: env.PUSH_NOTIFICATIONS_ENABLED,
      configured,
    };
  }

  public async subscribe(
    userId: string,
    input: PushSubscribeRequest,
  ): Promise<PushSubscribeResponse> {
    const env = getEnv();
    const { configured } = this.isConfigured();
    if (!configured) {
      throw new AppError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Web Push notifications are not configured on the server.',
      );
    }

    const endpointCheck = validatePushEndpointUrl(
      input.subscription.endpoint,
      env.PUSH_TRUSTED_ENDPOINT_HOSTS,
    );
    if (!endpointCheck.valid) {
      throw new AppError(400, 'INVALID_PUSH_ENDPOINT', endpointCheck.reason);
    }

    const keysCheck = validatePushKeyBytes(input.subscription.keys);
    if (!keysCheck.valid) {
      throw new AppError(400, 'INVALID_PUSH_KEYS', keysCheck.reason);
    }

    if (input.matchId) {
      const match = await this.repo.findMatchById(input.matchId);
      if (!match) {
        throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${input.matchId}" not found`);
      }
    }

    const { subscription, created } = await this.repo.upsertPushSubscriptionForUser({
      userId,
      endpoint: endpointCheck.url.toString(),
      p256dh: input.subscription.keys.p256dh,
      auth: input.subscription.keys.auth,
      expirationTime: input.subscription.expirationTime ?? null,
      matchId: input.matchId ?? null,
      currentMatchOnly: input.currentMatchOnly ?? true,
      selectedTeamId: input.selectedTeamId ?? null,
      deviceLabel: input.deviceLabel ?? null,
    });

    return {
      subscription: toSummaryDto(subscription),
      created,
    };
  }

  public async getStatus(userId: string): Promise<PushStatusResponse> {
    const env = getEnv();
    const { configured } = this.isConfigured();
    const subs = await this.repo.listUserPushSubscriptions(userId);
    return {
      configured,
      enabled: env.PUSH_NOTIFICATIONS_ENABLED,
      subscriptions: subs.map(toSummaryDto),
    };
  }

  public async unsubscribe(id: string, userId: string): Promise<PushUnsubscribeResponse> {
    const existing = await this.repo.findSubscriptionByIdRaw(id);
    if (!existing) {
      throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Push subscription not found');
    }
    if (existing.userId !== userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to remove another user’s subscription.',
      );
    }

    const deleted = await this.repo.deleteUserPushSubscription(id, userId);
    if (!deleted) {
      throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Push subscription not found');
    }
    return { deleted: true, id };
  }

  public async sendTestNotification(
    userId: string,
    params: { subscriptionId?: string; matchId?: string },
  ): Promise<PushTestNotificationResponse> {
    const env = getEnv();
    const { configured, publicKey, subject } = this.isConfigured();
    if (!configured || !publicKey || !env.VAPID_PRIVATE_KEY || !subject) {
      throw new AppError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Web Push notifications are not configured on the server.',
      );
    }

    const allUserSubs = await this.repo.listUserPushSubscriptions(userId);
    const targets = allUserSubs.filter(
      (s) => s.enabled && (!params.subscriptionId || s.id === params.subscriptionId),
    );

    if (targets.length === 0) {
      throw new AppError(
        404,
        'SUBSCRIPTION_NOT_FOUND',
        'No active push subscription found for your account.',
      );
    }

    const targetMatchId = params.matchId ?? targets[0]?.matchId ?? 'demo';
    const payload = JSON.stringify({
      type: 'wicket',
      matchId: targetMatchId,
      ballId: 'test-notification',
      cycle: 0,
      innings: 1,
      seq: 0,
      title: 'Krikbuzz Live Test Alert',
      body: 'Wicket notifications are active on this device.',
      url: `/match/${targetMatchId}`,
      tag: `krikbuzz-test-${userId.slice(0, 8)}-${Date.now()}`,
      renotify: true,
      wicketType: null,
      dismissedPlayer: null,
      dismissedPlayerRuns: null,
      dismissedPlayerBalls: null,
      bowler: null,
      fielder: null,
      battingTeam: null,
      bowlingTeam: null,
      score: { runs: 0, wickets: 0, overs: '0.0' },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    let acceptedCount = 0;
    let failedCount = 0;
    let lastErrorDetail: string | null = null;

    for (const sub of targets) {
      try {
        await this.sender.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          {
            vapidDetails: {
              subject,
              publicKey,
              privateKey: env.VAPID_PRIVATE_KEY,
            },
            TTL: Math.min(60, env.PUSH_NOTIFICATION_TTL_SECONDS),
            urgency: 'high',
          },
        );
        acceptedCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          await this.repo.markPushSubscriptionExpired(sub.id, `HTTP_${statusCode}`);
        }
        lastErrorDetail = statusCode
          ? `HTTP ${statusCode}`
          : err instanceof Error
            ? err.message
            : 'Unknown push delivery error';
      }
    }

    return {
      sent: acceptedCount > 0,
      acceptedCount,
      failedCount,
      message:
        acceptedCount > 0
          ? `Test notification accepted by push service (${acceptedCount} device${acceptedCount === 1 ? '' : 's'}).`
          : `Push service rejected the test notification${lastErrorDetail ? ` (${lastErrorDetail})` : ''}.`,
    };
  }

  public async getAdminMetrics() {
    const env = getEnv();
    const { configured } = this.isConfigured();
    const stats = await getPushDatabaseStats();
    return {
      ...stats,
      configured,
      enabled: env.PUSH_NOTIFICATIONS_ENABLED,
    };
  }
}

export const notificationsService = new NotificationsService();
