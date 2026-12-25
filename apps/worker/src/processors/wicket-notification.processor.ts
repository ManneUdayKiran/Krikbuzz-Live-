import {
  claimNotificationDeliverySlot,
  findEligiblePushSubscriptionsBatch,
  loadAuthoritativeWicketBall,
  markNotificationDeliveryFailure,
  markNotificationDeliverySent,
  type AuthoritativeWicketRecord,
  type PushSubscriptionEntity,
} from '@krikbuzz/database';
import { DEFAULT_PUSH_QUEUE_NAME } from '@krikbuzz/shared';
import { Worker, type ConnectionOptions, type Job } from 'bullmq';
import type pino from 'pino';
import * as webpush from 'web-push';
import { createBullMqRedisConnection } from '../queues/commentary.queue.js';
import type { WicketPushJobData } from '../queues/push.queue.js';
import type { PushMetricsService } from '../services/push-metrics.service.js';
import { buildWicketPushPayload } from '../services/wicket-notification-builder.js';

export interface WorkerWebPushSender {
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
      TTL: number;
      urgency: 'high' | 'normal';
      topic?: string;
    },
  ): Promise<{ statusCode: number }>;
}

const defaultSender: WorkerWebPushSender = {
  async sendNotification(subscription, payload, options) {
    const res = await webpush.sendNotification(subscription, payload, options);
    return { statusCode: res.statusCode };
  },
};

export interface WicketPushRepository {
  loadWicket(ballId: string): Promise<AuthoritativeWicketRecord | null>;
  findEligibleBatch(params: {
    matchId: string;
    battingTeamId?: string;
    bowlingTeamId?: string;
    afterId?: string;
    limit: number;
  }): Promise<PushSubscriptionEntity[]>;
  claimDeliverySlot(params: {
    subscriptionId: string;
    matchId: string;
    ballId: string;
    eventType?: string;
  }): Promise<{ claimed: boolean; alreadyFinalized: boolean }>;
  markSent(params: {
    subscriptionId: string;
    ballId: string;
    providerStatusCode: number;
    eventType?: string;
  }): Promise<void>;
  markFailed(params: {
    subscriptionId: string;
    ballId: string;
    providerStatusCode?: number;
    errorCode: string;
    isExpired: boolean;
    eventType?: string;
  }): Promise<void>;
}

const defaultRepo: WicketPushRepository = {
  loadWicket: (ballId) => loadAuthoritativeWicketBall(ballId),
  findEligibleBatch: (p) => findEligiblePushSubscriptionsBatch(p),
  claimDeliverySlot: (p) => claimNotificationDeliverySlot(p),
  markSent: (p) => markNotificationDeliverySent(p),
  markFailed: (p) => markNotificationDeliveryFailure(p),
};

export interface VapidCredentialsConfig {
  publicKey?: string;
  privateKey?: string;
  subject?: string;
}

export class WicketNotificationJobProcessor {
  private readonly repo: WicketPushRepository;
  private readonly sender: WorkerWebPushSender;
  private readonly metrics: PushMetricsService;
  private readonly logger: pino.Logger;
  private readonly vapid: VapidCredentialsConfig;
  private readonly ttlSeconds: number;
  private readonly batchSize: number;
  private readonly sendConcurrency: number;

  constructor(options: {
    repo?: WicketPushRepository;
    sender?: WorkerWebPushSender;
    metrics: PushMetricsService;
    logger: pino.Logger;
    vapid: VapidCredentialsConfig;
    ttlSeconds?: number;
    batchSize?: number;
    sendConcurrency?: number;
  }) {
    this.repo = options.repo ?? defaultRepo;
    this.sender = options.sender ?? defaultSender;
    this.metrics = options.metrics;
    this.logger = options.logger;
    this.vapid = options.vapid;
    this.ttlSeconds = options.ttlSeconds ?? 120;
    this.batchSize = options.batchSize ?? 50;
    this.sendConcurrency = options.sendConcurrency ?? 5;
  }

  public isVapidConfigured(): boolean {
    return Boolean(this.vapid.publicKey?.trim() && this.vapid.privateKey?.trim());
  }

  public async processWicketJob(params: {
    data: WicketPushJobData;
    attemptsMade: number;
    maxAttempts: number;
  }): Promise<{ accepted: number; expired: number; retryableFailures: number; skipped: boolean }> {
    const startMs = Date.now();
    const { ballId } = params.data;

    if (!this.isVapidConfigured()) {
      this.metrics.recordConfigError();
      return { accepted: 0, expired: 0, retryableFailures: 0, skipped: true };
    }

    const wicket = await this.repo.loadWicket(ballId);
    if (!wicket || !wicket.isWicket) {
      this.metrics.recordDuplicateSuppressed();
      return { accepted: 0, expired: 0, retryableFailures: 0, skipped: true };
    }

    // Do not deliver stale wicket pushes after expiry window
    const ageMs = Date.now() - wicket.occurredAt.getTime();
    if (ageMs > this.ttlSeconds * 1000) {
      this.metrics.recordDuplicateSuppressed();
      return { accepted: 0, expired: 0, retryableFailures: 0, skipped: true };
    }

    const payloadObj = buildWicketPushPayload(wicket, this.ttlSeconds);
    const payloadJson = JSON.stringify(payloadObj);

    let afterId: string | undefined;
    let accepted = 0;
    let expired = 0;
    let retryableFailures = 0;
    let configFailed = false;

    while (true) {
      const batch = await this.repo.findEligibleBatch({
        matchId: wicket.matchId,
        battingTeamId: wicket.battingTeamId,
        bowlingTeamId: wicket.bowlingTeamId,
        ...(afterId ? { afterId } : {}),
        limit: this.batchSize,
      });
      if (batch.length === 0) {
        break;
      }

      afterId = batch[batch.length - 1]!.id;
      this.metrics.recordEligibleBatch(batch.length);

      for (let i = 0; i < batch.length; i += this.sendConcurrency) {
        const chunk = batch.slice(i, i + this.sendConcurrency);
        const results = await Promise.all(
          chunk.map((sub) => this.deliverToSubscription(sub, wicket, payloadJson, payloadObj.tag)),
        );

        for (const r of results) {
          if (r === 'accepted') accepted += 1;
          else if (r === 'expired') expired += 1;
          else if (r === 'retryable') retryableFailures += 1;
          else if (r === 'config') configFailed = true;
        }
      }

      if (batch.length < this.batchSize) {
        break;
      }
    }

    this.metrics.recordWicketProcessed(Date.now() - startMs);

    if (configFailed && retryableFailures === 0) {
      // Do not trigger uncontrolled retries on invalid VAPID credentials
      return { accepted, expired, retryableFailures: 0, skipped: false };
    }

    if (retryableFailures > 0 && params.attemptsMade + 1 < params.maxAttempts) {
      throw new Error(
        `Temporary Web Push failures for ${retryableFailures} subscription(s) on wicket seq=${wicket.seq}`,
      );
    }

    return { accepted, expired, retryableFailures, skipped: false };
  }

  private async deliverToSubscription(
    sub: PushSubscriptionEntity,
    wicket: AuthoritativeWicketRecord,
    payloadJson: string,
    tag: string,
  ): Promise<'accepted' | 'expired' | 'retryable' | 'config' | 'duplicate'> {
    const slot = await this.repo.claimDeliverySlot({
      subscriptionId: sub.id,
      matchId: wicket.matchId,
      ballId: wicket.ballId,
    });

    if (!slot.claimed) {
      this.metrics.recordDuplicateSuppressed();
      return 'duplicate';
    }

    this.metrics.recordAttempt();
    try {
      const response = await this.sender.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payloadJson,
        {
          vapidDetails: {
            subject: this.vapid.subject?.trim() || 'mailto:notifications@krikbuzz.local',
            publicKey: this.vapid.publicKey!.trim(),
            privateKey: this.vapid.privateKey!.trim(),
          },
          TTL: this.ttlSeconds,
          urgency: 'high',
          topic: tag.slice(0, 32),
        },
      );

      await this.repo.markSent({
        subscriptionId: sub.id,
        ballId: wicket.ballId,
        providerStatusCode: response.statusCode,
      });
      this.metrics.recordAccepted();
      return 'accepted';
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: unknown }).statusCode)
          : undefined;
      const isExpired = statusCode === 404 || statusCode === 410;
      const isConfigError = statusCode === 400 || statusCode === 401 || statusCode === 403;
      const errorCode = isExpired
        ? `SUBSCRIPTION_GONE_${statusCode}`
        : isConfigError
          ? `VAPID_AUTH_${statusCode}`
          : statusCode === 429
            ? 'PROVIDER_RATE_LIMITED'
            : statusCode !== undefined
              ? `PROVIDER_HTTP_${statusCode}`
              : 'PROVIDER_NETWORK_ERROR';

      await this.repo.markFailed({
        subscriptionId: sub.id,
        ballId: wicket.ballId,
        ...(statusCode !== undefined ? { providerStatusCode: statusCode } : {}),
        errorCode,
        isExpired,
      });

      if (isExpired) {
        this.metrics.recordExpired();
        return 'expired';
      }
      if (isConfigError) {
        this.metrics.recordConfigError();
        this.logger.error({ statusCode, subscriptionId: sub.id }, 'Web Push VAPID auth error');
        return 'config';
      }
      this.metrics.recordFailed();
      return 'retryable';
    }
  }
}

export class WicketNotificationWorkerRunner {
  private readonly worker: Worker<WicketPushJobData, void, string>;
  private readonly connection: ConnectionOptions;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string;
    concurrency: number;
    processor: WicketNotificationJobProcessor;
    logger: pino.Logger;
  }) {
    this.logger = options.logger;
    this.connection = createBullMqRedisConnection(options.redisUrl);

    this.worker = new Worker<WicketPushJobData, void, string>(
      DEFAULT_PUSH_QUEUE_NAME,
      async (job: Job<WicketPushJobData, void, string>) => {
        const maxAttempts =
          typeof job.opts.attempts === 'number' && job.opts.attempts > 0 ? job.opts.attempts : 3;
        await options.processor.processWicketJob({
          data: job.data,
          attemptsMade: job.attemptsMade,
          maxAttempts,
        });
      },
      {
        connection: this.connection,
        concurrency: options.concurrency,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.warn(
        { jobId: job?.id, ballId: job?.data?.ballId, err: err.message },
        'Wicket push job attempt failed',
      );
    });
  }

  public async stop(): Promise<void> {
    await this.worker.close();
    this.logger.info('BullMQ wicket push worker closed');
  }
}
