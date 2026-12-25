import { randomUUID } from 'node:crypto';
import type { PresenceEvent } from '@krikbuzz/shared';
import { getMatchEventsChannel } from '@krikbuzz/shared';
import { Redis } from 'ioredis';
import type pino from 'pino';
import type { BroadcastService } from './broadcast.service.js';
import type { ConnectionManager } from './connection-manager.js';

export interface PresenceServiceOptions {
  instanceId?: string;
  redisUrl?: string;
  channelPrefix?: string;
  connections: ConnectionManager;
  broadcast: BroadcastService;
  logger: pino.Logger;
  heartbeatIntervalMs?: number;
  presenceTtlSeconds?: number;
  broadcastMinIntervalMs?: number;
  enableBroadcast?: boolean;
}

interface StoredPresenceRecord {
  count: number;
  expiresAtMs: number;
}

/**
 * Distributed-safe WebSocket session presence tracker.
 * - Single-instance mode reports exact ConnectionManager room counts.
 * - Multi-instance mode stores per-instance match session leases with expiry in Redis hashes,
 *   aggregates active instances across restarts, expires stale entries on crash, and throttles
 *   room broadcasts so bursts or ping heartbeats never flood clients.
 */
export class PresenceService {
  public readonly instanceId: string;
  private readonly redisUrl: string | undefined;
  private readonly channelPrefix: string;
  private readonly connections: ConnectionManager;
  private readonly broadcast: BroadcastService;
  private readonly logger: pino.Logger;
  private readonly heartbeatIntervalMs: number;
  private readonly presenceTtlSeconds: number;
  private readonly broadcastMinIntervalMs: number;
  private readonly enableBroadcast: boolean;

  private redisClient: Redis | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly lastBroadcastAt = new Map<string, number>();
  private readonly trailingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: PresenceServiceOptions) {
    this.instanceId = options.instanceId ?? randomUUID();
    this.redisUrl = options.redisUrl;
    this.channelPrefix = (options.channelPrefix || 'krikbuzz').trim();
    this.connections = options.connections;
    this.broadcast = options.broadcast;
    this.logger = options.logger;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 15_000;
    this.presenceTtlSeconds = options.presenceTtlSeconds ?? 45;
    this.broadcastMinIntervalMs = options.broadcastMinIntervalMs ?? 800;
    this.enableBroadcast = options.enableBroadcast ?? true;
  }

  private getMatchPresenceKey(matchId: string): string {
    return `${this.channelPrefix}:presence:match:${matchId}`;
  }

  public start(): void {
    if (this.redisUrl && !this.redisClient) {
      const client = new Redis(this.redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        commandTimeout: 2000,
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
      });
      client.on('error', (err: Error) => {
        this.logger.warn({ err: err.message }, 'Presence Redis client error');
      });
      this.redisClient = client;
      void client.connect().catch(() => {
        // Presence falls back cleanly to local socket count if Redis is unavailable.
      });
    }

    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        void this.refreshAllActiveMatchLeases();
      }, this.heartbeatIntervalMs);
      this.heartbeatTimer.unref();
    }
  }

  public async shutdown(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const timer of this.trailingTimers.values()) {
      clearTimeout(timer);
    }
    this.trailingTimers.clear();

    if (this.redisClient) {
      const activeIds = new Set<string>([
        ...this.connections.getActiveMatchIds(),
        ...this.lastBroadcastAt.keys(),
      ]);
      if (this.redisClient.status === 'ready') {
        await Promise.allSettled(
          Array.from(activeIds).map((matchId) =>
            this.redisClient!.hdel(this.getMatchPresenceKey(matchId), this.instanceId),
          ),
        );
      }

      const client = this.redisClient;
      this.redisClient = null;
      try {
        if (client.status === 'ready' || client.status === 'connecting') {
          await client.quit();
        } else {
          client.disconnect();
        }
      } catch {
        client.disconnect();
      }
    }
  }

  public async getConnectedSessionsCount(matchId: string): Promise<number> {
    const localCount = this.connections.getConnectionCount(matchId);
    if (!this.redisClient || this.redisClient.status !== 'ready') {
      return localCount;
    }

    try {
      const key = this.getMatchPresenceKey(matchId);
      const all = await this.redisClient.hgetall(key);
      const now = Date.now();
      let total = 0;
      const staleFields: string[] = [];

      for (const [instId, rawValue] of Object.entries(all)) {
        if (instId === this.instanceId) {
          continue;
        }
        try {
          const parsed = JSON.parse(rawValue) as StoredPresenceRecord;
          if (parsed.expiresAtMs > now && parsed.count > 0) {
            total += parsed.count;
          } else {
            staleFields.push(instId);
          }
        } catch {
          staleFields.push(instId);
        }
      }

      if (staleFields.length > 0) {
        void this.redisClient.hdel(key, ...staleFields).catch(() => {});
      }

      return total + localCount;
    } catch {
      return localCount;
    }
  }

  private async writeLocalInstanceLease(matchId: string, localCount: number): Promise<void> {
    if (!this.redisClient || this.redisClient.status !== 'ready') {
      return;
    }
    const key = this.getMatchPresenceKey(matchId);
    try {
      if (localCount <= 0) {
        await this.redisClient.hdel(key, this.instanceId);
        return;
      }
      const payload: StoredPresenceRecord = {
        count: localCount,
        expiresAtMs: Date.now() + this.presenceTtlSeconds * 1000,
      };
      await this.redisClient.hset(key, this.instanceId, JSON.stringify(payload));
      await this.redisClient.expire(key, this.presenceTtlSeconds * 2);
    } catch {
      // Fall back cleanly without interrupting socket registration.
    }
  }

  private async refreshAllActiveMatchLeases(): Promise<void> {
    for (const matchId of this.connections.getActiveMatchIds()) {
      await this.writeLocalInstanceLease(matchId, this.connections.getConnectionCount(matchId));
    }
  }

  public notifyConnectionChanged(matchId: string): void {
    const localCount = this.connections.getConnectionCount(matchId);
    void this.writeLocalInstanceLease(matchId, localCount).then(() => {
      if (this.enableBroadcast) {
        this.schedulePresenceBroadcast(matchId);
      }
    });
  }

  private schedulePresenceBroadcast(matchId: string): void {
    const now = Date.now();
    const last = this.lastBroadcastAt.get(matchId) ?? 0;
    const elapsed = now - last;

    if (elapsed >= this.broadcastMinIntervalMs) {
      const existing = this.trailingTimers.get(matchId);
      if (existing) {
        clearTimeout(existing);
        this.trailingTimers.delete(matchId);
      }
      this.lastBroadcastAt.set(matchId, now);
      void this.emitPresenceEvent(matchId);
      return;
    }

    if (!this.trailingTimers.has(matchId)) {
      const delay = this.broadcastMinIntervalMs - elapsed;
      const timer = setTimeout(() => {
        this.trailingTimers.delete(matchId);
        this.lastBroadcastAt.set(matchId, Date.now());
        void this.emitPresenceEvent(matchId);
      }, delay);
      timer.unref();
      this.trailingTimers.set(matchId, timer);
    }
  }

  private async emitPresenceEvent(matchId: string): Promise<void> {
    if (this.connections.getConnectionCount(matchId) === 0) {
      return;
    }

    const connectedSessions = await this.getConnectedSessionsCount(matchId);
    const event: PresenceEvent = {
      type: 'presence',
      matchId,
      connectedSessions,
      viewers: connectedSessions,
      timestamp: new Date().toISOString(),
    };

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.publish(
          getMatchEventsChannel(matchId, this.channelPrefix),
          JSON.stringify(event),
        );
        return;
      } catch {
        // Fallback to local broadcast if Redis publish temporarily fails.
      }
    }

    this.broadcast.broadcastNonBallEvent(matchId, event);
  }
}
