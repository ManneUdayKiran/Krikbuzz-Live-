import os from 'node:os';
import type {
  AdminInstanceSnapshot,
  AdminRealtimeMetricsResponse,
  RealtimeMetricsSnapshot,
} from '@krikbuzz/shared';
import type { Redis } from 'ioredis';
import { getEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { getRedisClient } from '../../services/redis.js';
import type { WebSocketMetricsCollector } from '../../websocket/websocket-metrics.js';

export const ADMIN_INSTANCE_KEY_PREFIX = 'krikbuzz:admin:instance:';
export const ADMIN_SERVICE_KEY_PREFIX = 'krikbuzz:admin:service:';
const INSTANCE_TTL_SECONDS = 20;
const PUBLISH_INTERVAL_MS = 5000;

export interface ServiceHeartbeatSnapshot {
  service: 'simulator' | 'worker';
  instanceId: string;
  pid: number;
  uptimeSeconds: number;
  updatedAt: string;
  status: string;
  metadata?: Record<string, unknown>;
}

export class AdminInstanceMetricsPublisher {
  private readonly processGenerationId: string;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly startedAt = Date.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(params: { processGenerationId: string; metrics: WebSocketMetricsCollector }) {
    this.processGenerationId = params.processGenerationId;
    this.metrics = params.metrics;
  }

  public start(): void {
    if (this.timer) {
      return;
    }
    this.stopped = false;
    void this.publishNow();
    this.timer = setInterval(() => {
      void this.publishNow();
    }, PUBLISH_INTERVAL_MS);
    this.timer.unref();
  }

  public async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    try {
      const redis = getRedisClient();
      if (redis && redis.status === 'ready') {
        await redis.del(`${ADMIN_INSTANCE_KEY_PREFIX}${this.processGenerationId}`);
      }
    } catch {
      // Ignore cleanup errors on shutdown
    }
  }

  public buildLocalSnapshot(): AdminInstanceSnapshot {
    const env = getEnv();
    const snap = this.metrics.getSnapshot();
    return {
      instanceId: env.INSTANCE_ID,
      processGenerationId: this.processGenerationId,
      hostname: os.hostname(),
      pid: process.pid,
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      redisConnected: snap.redisConnected,
      updatedAt: new Date().toISOString(),
      metrics: snap,
    };
  }

  public async publishNow(): Promise<void> {
    if (this.stopped) {
      return;
    }
    const redis = getRedisClient();
    if (!redis || redis.status !== 'ready') {
      return;
    }
    try {
      const payload = JSON.stringify(this.buildLocalSnapshot());
      await redis.set(
        `${ADMIN_INSTANCE_KEY_PREFIX}${this.processGenerationId}`,
        payload,
        'EX',
        INSTANCE_TTL_SECONDS,
      );
    } catch (err) {
      logger.debug(
        { err: err instanceof Error ? err.message : String(err) },
        'Failed to publish backend instance metrics snapshot to Redis',
      );
    }
  }
}

export function aggregateInstanceSnapshots(
  localInstanceId: string,
  localSnapshot: RealtimeMetricsSnapshot,
  remoteSnapshots: AdminInstanceSnapshot[],
): AdminRealtimeMetricsResponse {
  const validInstances = remoteSnapshots.length > 0 ? remoteSnapshots : [];

  if (validInstances.length === 0) {
    const matches: Record<string, { lastCommittedSeq: number; lastBroadcastSeq: number }> = {};
    for (const [mId, seq] of Object.entries(localSnapshot.lastCommittedSeqByMatch)) {
      matches[mId] = {
        lastCommittedSeq: seq,
        lastBroadcastSeq: localSnapshot.lastBroadcastSeqByMatch[mId] ?? 0,
      };
    }

    return {
      instanceId: localInstanceId,
      aggregationMode: 'single-instance-fallback',
      activeInstanceCount: 1,
      instances: [
        {
          instanceId: localInstanceId,
          processGenerationId: `${localInstanceId}:local`,
          hostname: os.hostname(),
          pid: process.pid,
          uptimeSeconds: Math.round(process.uptime()),
          redisConnected: localSnapshot.redisConnected,
          updatedAt: new Date().toISOString(),
          metrics: localSnapshot,
        },
      ],
      ...localSnapshot,
      matches,
    };
  }

  const activeConnectionsByMatch: Record<string, number> = {};
  const lastCommittedSeqByMatch: Record<string, number> = {};
  const lastBroadcastSeqByMatch: Record<string, number> = {};

  let totalActiveConnections = 0;
  let totalSuccessfulConnections = 0;
  let totalDisconnections = 0;
  let abnormalDisconnections = 0;
  let replayRequests = 0;
  let replayedDeliveryCount = 0;
  let liveDeliveryCount = 0;
  let duplicateEventCount = 0;
  let gapRecoveryCount = 0;
  let redisReconnectCount = 0;
  let slowClientClosures = 0;
  let lastBroadcastDurationMs = 0;
  let maxBroadcastDurationMs = 0;
  let maxBufferedBytes = 0;
  let reconciliationRuns = 0;
  let anyRedisConnected = false;

  for (const inst of validInstances) {
    const m = inst.metrics;
    totalActiveConnections += m.totalActiveConnections;
    totalSuccessfulConnections += m.totalSuccessfulConnections;
    totalDisconnections += m.totalDisconnections;
    abnormalDisconnections += m.abnormalDisconnections;
    replayRequests += m.replayRequests;
    replayedDeliveryCount += m.replayedDeliveryCount;
    liveDeliveryCount += m.liveDeliveryCount;
    duplicateEventCount += m.duplicateEventCount;
    gapRecoveryCount += m.gapRecoveryCount;
    redisReconnectCount += m.redisReconnectCount;
    slowClientClosures += m.slowClientClosures;
    lastBroadcastDurationMs = Math.max(lastBroadcastDurationMs, m.lastBroadcastDurationMs);
    maxBroadcastDurationMs = Math.max(maxBroadcastDurationMs, m.maxBroadcastDurationMs);
    maxBufferedBytes = Math.max(maxBufferedBytes, m.maxBufferedBytes);
    reconciliationRuns += m.reconciliationRuns;
    if (m.redisConnected) {
      anyRedisConnected = true;
    }

    for (const [matchId, count] of Object.entries(m.activeConnectionsByMatch)) {
      activeConnectionsByMatch[matchId] = (activeConnectionsByMatch[matchId] ?? 0) + count;
    }
    for (const [matchId, seq] of Object.entries(m.lastCommittedSeqByMatch)) {
      lastCommittedSeqByMatch[matchId] = Math.max(lastCommittedSeqByMatch[matchId] ?? 0, seq);
    }
    for (const [matchId, seq] of Object.entries(m.lastBroadcastSeqByMatch)) {
      lastBroadcastSeqByMatch[matchId] = Math.max(lastBroadcastSeqByMatch[matchId] ?? 0, seq);
    }
  }

  const matches: Record<string, { lastCommittedSeq: number; lastBroadcastSeq: number }> = {};
  const allMatchIds = new Set([
    ...Object.keys(lastCommittedSeqByMatch),
    ...Object.keys(lastBroadcastSeqByMatch),
  ]);
  for (const mId of allMatchIds) {
    matches[mId] = {
      lastCommittedSeq: lastCommittedSeqByMatch[mId] ?? 0,
      lastBroadcastSeq: lastBroadcastSeqByMatch[mId] ?? 0,
    };
  }

  return {
    instanceId: localInstanceId,
    aggregationMode: 'redis-multi-instance',
    activeInstanceCount: validInstances.length,
    instances: validInstances.sort((a, b) => a.instanceId.localeCompare(b.instanceId)),
    totalActiveConnections,
    activeConnectionsByMatch,
    totalSuccessfulConnections,
    totalDisconnections,
    abnormalDisconnections,
    replayRequests,
    replayedDeliveryCount,
    liveDeliveryCount,
    duplicateEventCount,
    gapRecoveryCount,
    redisReconnectCount,
    slowClientClosures,
    lastBroadcastDurationMs,
    maxBroadcastDurationMs,
    maxBufferedBytes,
    lastCommittedSeqByMatch,
    lastBroadcastSeqByMatch,
    redisConnected: anyRedisConnected,
    reconciliationRuns,
    matches,
  };
}

export async function readAggregatedRealtimeMetrics(
  metrics: WebSocketMetricsCollector,
  redisOverride?: Redis | null,
): Promise<AdminRealtimeMetricsResponse> {
  const localInstanceId = getEnv().INSTANCE_ID;
  const localSnapshot = metrics.getSnapshot();
  const redis = redisOverride !== undefined ? redisOverride : getRedisClient();

  if (!redis || redis.status !== 'ready') {
    return aggregateInstanceSnapshots(localInstanceId, localSnapshot, []);
  }

  try {
    const keys = await redis.keys(`${ADMIN_INSTANCE_KEY_PREFIX}*`);
    if (keys.length === 0) {
      return aggregateInstanceSnapshots(localInstanceId, localSnapshot, []);
    }
    const rawValues = await redis.mget(...keys);
    const parsed: AdminInstanceSnapshot[] = [];
    for (const val of rawValues) {
      if (!val) continue;
      try {
        const obj = JSON.parse(val) as AdminInstanceSnapshot;
        if (obj && typeof obj.instanceId === 'string' && obj.metrics) {
          parsed.push(obj);
        }
      } catch {
        // Ignore malformed cache entries
      }
    }
    return aggregateInstanceSnapshots(localInstanceId, localSnapshot, parsed);
  } catch {
    return aggregateInstanceSnapshots(localInstanceId, localSnapshot, []);
  }
}

export async function readServiceHeartbeat(
  service: 'simulator' | 'worker',
  redisOverride?: Redis | null,
): Promise<ServiceHeartbeatSnapshot | null> {
  const redis = redisOverride !== undefined ? redisOverride : getRedisClient();
  if (!redis || redis.status !== 'ready') {
    return null;
  }
  try {
    const raw = await redis.get(`${ADMIN_SERVICE_KEY_PREFIX}${service}`);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as ServiceHeartbeatSnapshot;
  } catch {
    return null;
  }
}
