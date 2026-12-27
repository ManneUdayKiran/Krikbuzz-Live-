import os from 'node:os';
import { Redis } from 'ioredis';
import { GroundedCommentaryGenerator, GroundedSummaryGenerator } from '@krikbuzz/ai';
import { disconnectDatabase } from '@krikbuzz/database';
import { workerEnv, workerLogger } from './config/env.js';
import { ChatOutboxProcessor } from './processors/chat-outbox.processor.js';
import type { CommentaryQueueManager } from './queues/commentary.queue.js';
import type { PushQueueManager } from './queues/push.queue.js';
import type { SummaryQueueManager } from './queues/summary.queue.js';
import {
  CommentaryOutboxProcessor,
  CommentaryGeneratedOutboxProcessor,
} from './processors/commentary-outbox.processor.js';
import {
  CommentaryJobProcessor,
  CommentaryWorkerRunner,
} from './processors/commentary.processor.js';
import {
  SummaryGeneratedOutboxProcessor,
  SummaryOutboxProcessor,
} from './processors/summary-outbox.processor.js';
import { SummaryJobProcessor, SummaryWorkerRunner } from './processors/summary.processor.js';
import { WicketNotificationOutboxProcessor } from './processors/wicket-notification-outbox.processor.js';
import {
  WicketNotificationJobProcessor,
  WicketNotificationWorkerRunner,
} from './processors/wicket-notification.processor.js';
import { OutboxDispatcher } from './processors/outbox-dispatcher.js';
import { PredictionOutboxProcessor } from './processors/prediction-scoring.processor.js';
import { CommentaryMetricsService } from './services/commentary-metrics.service.js';
import { CommentaryRecoveryService } from './services/commentary-recovery.service.js';
import { PushMetricsService } from './services/push-metrics.service.js';
import { SummaryMetricsService } from './services/summary-metrics.service.js';
import { SummaryRecoveryService } from './services/summary-recovery.service.js';
import { RedisRealtimeEventPublisher } from './services/event-publisher.js';
import { ProviderCapacityService } from './services/provider-capacity.service.js';

const publisher = new RedisRealtimeEventPublisher({
  redisUrl: workerEnv.REDIS_URL,
  channelPrefix: workerEnv.REDIS_CHANNEL_PREFIX,
  logger: workerLogger,
});

const dispatcher = new OutboxDispatcher({
  pollIntervalMs: workerEnv.OUTBOX_POLL_INTERVAL_MS,
  batchSize: workerEnv.OUTBOX_BATCH_SIZE,
  leaseMs: workerEnv.OUTBOX_LEASE_MS,
  maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
  publisher,
  logger: workerLogger,
});

const predictionProcessor = new PredictionOutboxProcessor({
  pollIntervalMs: Math.max(75, workerEnv.OUTBOX_POLL_INTERVAL_MS),
  batchSize: 25,
  leaseMs: workerEnv.OUTBOX_LEASE_MS,
  maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
  logger: workerLogger,
});

const chatOutboxProcessor = new ChatOutboxProcessor({
  pollIntervalMs: Math.max(50, workerEnv.OUTBOX_POLL_INTERVAL_MS),
  batchSize: workerEnv.OUTBOX_BATCH_SIZE,
  leaseMs: workerEnv.OUTBOX_LEASE_MS,
  maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
  publisher,
  logger: workerLogger,
});

const commentaryGeneratedProcessor = new CommentaryGeneratedOutboxProcessor({
  pollIntervalMs: Math.max(60, workerEnv.OUTBOX_POLL_INTERVAL_MS),
  batchSize: workerEnv.OUTBOX_BATCH_SIZE,
  leaseMs: workerEnv.OUTBOX_LEASE_MS,
  maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
  publisher,
  logger: workerLogger,
});

const commentaryMetrics = new CommentaryMetricsService();
const commentaryCapacity = new ProviderCapacityService({
  failureThreshold: workerEnv.COMMENTARY_CIRCUIT_FAILURE_THRESHOLD,
  cooldownMs: workerEnv.COMMENTARY_CIRCUIT_COOLDOWN_MS,
  requestsPerMinute: workerEnv.COMMENTARY_REQUESTS_PER_MINUTE,
  dailyBudget: workerEnv.COMMENTARY_DAILY_REQUEST_BUDGET,
});

let commentaryQueue: CommentaryQueueManager | null = null;
let commentaryOutboxProcessor: CommentaryOutboxProcessor | null = null;
let commentaryWorkerRunner: CommentaryWorkerRunner | null = null;
let commentaryRecoveryService: CommentaryRecoveryService | null = null;

const summaryGeneratedProcessor = new SummaryGeneratedOutboxProcessor({
  pollIntervalMs: Math.max(80, workerEnv.OUTBOX_POLL_INTERVAL_MS),
  batchSize: workerEnv.OUTBOX_BATCH_SIZE,
  leaseMs: workerEnv.OUTBOX_LEASE_MS,
  maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
  publisher,
  logger: workerLogger,
});

const summaryMetrics = new SummaryMetricsService();
const summaryCapacity = new ProviderCapacityService({
  failureThreshold: 5,
  cooldownMs: 30_000,
});

let summaryQueue: SummaryQueueManager | null = null;
let workerHeartbeatRedis: Redis | null = null;
let workerHeartbeatTimer: ReturnType<typeof setInterval> | null = null;

function startWorkerHeartbeat(): void {
  if (!workerEnv.REDIS_URL || workerHeartbeatTimer) {
    return;
  }
  const client = new Redis(workerEnv.REDIS_URL, {
    lazyConnect: false,
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    retryStrategy: (times: number) => Math.min(times * 500, 3000),
  });
  client.on('error', () => {
    // Heartbeat failures are non-fatal
  });
  workerHeartbeatRedis = client;

  const publish = async () => {
    if (client.status !== 'ready') {
      return;
    }
    try {
      await client.set(
        'krikbuzz:admin:service:worker',
        JSON.stringify({
          service: 'worker',
          instanceId: dispatcher.workerId,
          hostname: os.hostname(),
          pid: process.pid,
          uptimeSeconds: Math.round(process.uptime()),
          updatedAt: new Date().toISOString(),
          status: 'HEALTHY',
        }),
        'EX',
        20,
      );
    } catch {
      // Ignore transient Redis heartbeat write failures
    }
  };

  void publish();
  workerHeartbeatTimer = setInterval(() => {
    void publish();
  }, 5000);
  workerHeartbeatTimer.unref();
}

async function stopWorkerHeartbeat(): Promise<void> {
  if (workerHeartbeatTimer) {
    clearInterval(workerHeartbeatTimer);
    workerHeartbeatTimer = null;
  }
  if (workerHeartbeatRedis) {
    const client = workerHeartbeatRedis;
    workerHeartbeatRedis = null;
    try {
      if (client.status === 'ready') {
        await client.del('krikbuzz:admin:service:worker');
      }
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
}
let summaryOutboxProcessor: SummaryOutboxProcessor | null = null;
let summaryWorkerRunner: SummaryWorkerRunner | null = null;
let summaryRecoveryService: SummaryRecoveryService | null = null;

async function initSummaryPipeline(): Promise<void> {
  if (!workerEnv.SUMMARY_ENABLED || !workerEnv.REDIS_URL) {
    workerLogger.info(
      {
        summaryEnabled: workerEnv.SUMMARY_ENABLED,
        redisConfigured: Boolean(workerEnv.REDIS_URL),
      },
      'BullMQ summary worker disabled (missing REDIS_URL or SUMMARY_ENABLED=false)',
    );
    return;
  }

  const { SummaryQueueManager } = await import('./queues/summary.queue.js');
  summaryQueue = new SummaryQueueManager({
    redisUrl: workerEnv.REDIS_URL,
    attempts: workerEnv.SUMMARY_JOB_ATTEMPTS,
    backoffMs: workerEnv.SUMMARY_BACKOFF_MS,
    logger: workerLogger,
  });

  const generator = new GroundedSummaryGenerator({
    apiKey: workerEnv.GROQ_API_KEY,
    model: workerEnv.GROQ_SUMMARY_MODEL,
    timeoutMs: workerEnv.SUMMARY_PROVIDER_TIMEOUT_MS,
    maxOutputTokens: workerEnv.SUMMARY_MAX_OUTPUT_TOKENS,
  });

  const summaryProcessor = new SummaryJobProcessor({
    generator,
    capacity: summaryCapacity,
    metrics: summaryMetrics,
    logger: workerLogger,
  });

  summaryOutboxProcessor = new SummaryOutboxProcessor({
    pollIntervalMs: Math.max(100, workerEnv.OUTBOX_POLL_INTERVAL_MS),
    batchSize: 15,
    leaseMs: workerEnv.OUTBOX_LEASE_MS,
    maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
    queue: summaryQueue,
    metrics: summaryMetrics,
    logger: workerLogger,
  });

  summaryWorkerRunner = new SummaryWorkerRunner({
    redisUrl: workerEnv.REDIS_URL,
    concurrency: workerEnv.SUMMARY_WORKER_CONCURRENCY,
    processor: summaryProcessor,
    logger: workerLogger,
  });

  summaryRecoveryService = new SummaryRecoveryService({
    intervalMs: workerEnv.SUMMARY_RECOVERY_INTERVAL_MS,
    batchSize: workerEnv.SUMMARY_RECOVERY_BATCH_SIZE,
    queue: summaryQueue,
    capacity: summaryCapacity,
    metrics: summaryMetrics,
    logger: workerLogger,
  });

  summaryOutboxProcessor.start();
  summaryRecoveryService.start();
}

const pushMetrics = new PushMetricsService();
let pushQueue: PushQueueManager | null = null;
let wicketOutboxProcessor: WicketNotificationOutboxProcessor | null = null;
let pushWorkerRunner: WicketNotificationWorkerRunner | null = null;

async function initPushPipeline(): Promise<void> {
  if (!workerEnv.PUSH_NOTIFICATIONS_ENABLED || !workerEnv.REDIS_URL) {
    workerLogger.info(
      {
        pushEnabled: workerEnv.PUSH_NOTIFICATIONS_ENABLED,
        redisConfigured: Boolean(workerEnv.REDIS_URL),
      },
      'BullMQ wicket push worker disabled (missing REDIS_URL or PUSH_NOTIFICATIONS_ENABLED=false)',
    );
    return;
  }

  const { PushQueueManager } = await import('./queues/push.queue.js');
  pushQueue = new PushQueueManager({
    redisUrl: workerEnv.REDIS_URL,
    attempts: workerEnv.PUSH_JOB_ATTEMPTS,
    backoffMs: workerEnv.PUSH_BACKOFF_MS,
    logger: workerLogger,
  });

  const pushJobProcessor = new WicketNotificationJobProcessor({
    metrics: pushMetrics,
    logger: workerLogger,
    vapid: {
      publicKey: workerEnv.VAPID_PUBLIC_KEY,
      privateKey: workerEnv.VAPID_PRIVATE_KEY,
      subject: workerEnv.VAPID_SUBJECT,
    },
    ttlSeconds: workerEnv.PUSH_NOTIFICATION_TTL_SECONDS,
    sendConcurrency: workerEnv.PUSH_WORKER_CONCURRENCY,
  });

  wicketOutboxProcessor = new WicketNotificationOutboxProcessor({
    pollIntervalMs: Math.max(80, workerEnv.OUTBOX_POLL_INTERVAL_MS),
    batchSize: 25,
    leaseMs: workerEnv.OUTBOX_LEASE_MS,
    maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
    queue: pushQueue,
    metrics: pushMetrics,
    logger: workerLogger,
  });

  pushWorkerRunner = new WicketNotificationWorkerRunner({
    redisUrl: workerEnv.REDIS_URL,
    concurrency: workerEnv.PUSH_WORKER_CONCURRENCY,
    processor: pushJobProcessor,
    logger: workerLogger,
  });

  wicketOutboxProcessor.start();
}

async function initCommentaryPipeline(): Promise<void> {
  if (!workerEnv.COMMENTARY_ENABLED || !workerEnv.REDIS_URL) {
    workerLogger.info(
      {
        commentaryEnabled: workerEnv.COMMENTARY_ENABLED,
        redisConfigured: Boolean(workerEnv.REDIS_URL),
      },
      'BullMQ commentary worker disabled (missing REDIS_URL or COMMENTARY_ENABLED=false)',
    );
    return;
  }

  const { CommentaryQueueManager } = await import('./queues/commentary.queue.js');
  commentaryQueue = new CommentaryQueueManager({
    redisUrl: workerEnv.REDIS_URL,
    attempts: workerEnv.COMMENTARY_JOB_ATTEMPTS,
    backoffMs: workerEnv.COMMENTARY_BACKOFF_MS,
    logger: workerLogger,
  });

  const generator = new GroundedCommentaryGenerator({
    apiKey: workerEnv.GROQ_API_KEY,
    model: workerEnv.GROQ_COMMENTARY_MODEL,
    timeoutMs: workerEnv.COMMENTARY_PROVIDER_TIMEOUT_MS,
    maxOutputTokens: workerEnv.COMMENTARY_MAX_OUTPUT_TOKENS,
    maxCharacters: workerEnv.COMMENTARY_MAX_CHARACTERS,
  });

  const jobProcessor = new CommentaryJobProcessor({
    generator,
    capacity: commentaryCapacity,
    metrics: commentaryMetrics,
    logger: workerLogger,
  });

  commentaryOutboxProcessor = new CommentaryOutboxProcessor({
    pollIntervalMs: Math.max(60, workerEnv.OUTBOX_POLL_INTERVAL_MS),
    batchSize: 25,
    leaseMs: workerEnv.OUTBOX_LEASE_MS,
    maxRetryDelayMs: workerEnv.OUTBOX_MAX_RETRY_DELAY_MS,
    queue: commentaryQueue,
    metrics: commentaryMetrics,
    logger: workerLogger,
  });

  commentaryWorkerRunner = new CommentaryWorkerRunner({
    redisUrl: workerEnv.REDIS_URL,
    concurrency: workerEnv.COMMENTARY_WORKER_CONCURRENCY,
    processor: jobProcessor,
    logger: workerLogger,
  });

  commentaryRecoveryService = new CommentaryRecoveryService({
    queue: commentaryQueue,
    capacity: commentaryCapacity,
    intervalMs: workerEnv.COMMENTARY_RECOVERY_INTERVAL_MS,
    batchSize: workerEnv.COMMENTARY_RECOVERY_BATCH_SIZE,
    hasApiKey: Boolean(workerEnv.GROQ_API_KEY),
    logger: workerLogger,
  });

  commentaryOutboxProcessor.start();
  commentaryRecoveryService.start();
}

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  workerLogger.info({ signal }, 'Worker shutdown signal received');

  const forceTimer = setTimeout(() => {
    workerLogger.error('Worker graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 5_000);
  forceTimer.unref();

  try {
    await Promise.allSettled([
      dispatcher.stop(),
      predictionProcessor.stop(),
      chatOutboxProcessor.stop(),
      commentaryGeneratedProcessor.stop(),
      commentaryOutboxProcessor?.stop(),
      commentaryRecoveryService?.stop(),
      commentaryWorkerRunner?.close(),
      commentaryQueue?.close(),
      summaryGeneratedProcessor.stop(),
      summaryOutboxProcessor?.stop(),
      summaryRecoveryService?.stop(),
      summaryWorkerRunner?.stop(),
      summaryQueue?.close(),
      wicketOutboxProcessor?.stop(),
      pushWorkerRunner?.stop(),
      pushQueue?.close(),
      stopWorkerHeartbeat(),
    ]);
    await Promise.allSettled([publisher.disconnect(), disconnectDatabase()]);
    clearTimeout(forceTimer);
    workerLogger.info('Worker shutdown complete');
    process.exit(0);
  } catch (err) {
    workerLogger.error({ err }, 'Error during worker shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

dispatcher.start();
predictionProcessor.start();
chatOutboxProcessor.start();
commentaryGeneratedProcessor.start();
summaryGeneratedProcessor.start();
startWorkerHeartbeat();
void initCommentaryPipeline().catch((err: unknown) => {
  workerLogger.error({ err }, 'Failed to initialize BullMQ commentary pipeline');
});
void initSummaryPipeline().catch((err: unknown) => {
  workerLogger.error({ err }, 'Failed to initialize BullMQ innings summary pipeline');
});
void initPushPipeline().catch((err: unknown) => {
  workerLogger.error({ err }, 'Failed to initialize BullMQ wicket push pipeline');
});

workerLogger.info(
  {
    workerId: dispatcher.workerId,
    predictionWorkerId: predictionProcessor.workerId,
    chatWorkerId: chatOutboxProcessor.workerId,
    commentaryOutboxWorkerId: commentaryGeneratedProcessor.workerId,
    commentaryModel: workerEnv.GROQ_COMMENTARY_MODEL,
    groqKeyConfigured: Boolean(workerEnv.GROQ_API_KEY),
    pollIntervalMs: workerEnv.OUTBOX_POLL_INTERVAL_MS,
    batchSize: workerEnv.OUTBOX_BATCH_SIZE,
    leaseMs: workerEnv.OUTBOX_LEASE_MS,
    redisConfigured: Boolean(workerEnv.REDIS_URL),
    databaseConfigured: Boolean(workerEnv.DATABASE_URL),
  },
  'Krikbuzz Live worker started with real-time outbox, prediction, chat & commentary processors',
);
