import { Redis } from 'ioredis';
import type { ClaimedOutboxEvent } from '@krikbuzz/database';
import {
  getMatchEventsChannel,
  parseRealtimeMatchEvent,
  type RealtimeMatchEvent,
} from '@krikbuzz/shared';
import type pino from 'pino';

export interface OutboxPublishResult {
  channel: string;
  event: RealtimeMatchEvent | null;
}

export interface RealtimeEventPublisher {
  publishOutboxEvent(row: ClaimedOutboxEvent): Promise<OutboxPublishResult>;
  disconnect(): Promise<void>;
}

/**
 * Converts a committed database OutboxEvent into a canonical RealtimeMatchEvent payload.
 * Returns null for internal milestone markers that have no external broadcast schema yet
 * while still keeping non-ball event types strictly decoupled from `ball.seq`.
 */
export function mapOutboxRowToRealtimeEvent(row: ClaimedOutboxEvent): RealtimeMatchEvent | null {
  const payload =
    row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {};
  const timestamp = row.createdAt.toISOString();
  const seqNum = row.seq !== null ? Number(row.seq) : undefined;

  switch (row.eventType) {
    case 'BALL_CREATED': {
      return parseRealtimeMatchEvent(payload);
    }
    case 'INNINGS_COMPLETED': {
      return parseRealtimeMatchEvent({
        type: 'innings_end',
        matchId: row.matchId,
        cycle: typeof payload['cycle'] === 'number' ? payload['cycle'] : 1,
        innings: typeof payload['innings'] === 'number' ? payload['innings'] : 1,
        runs: typeof payload['runs'] === 'number' ? payload['runs'] : 0,
        wickets: typeof payload['wickets'] === 'number' ? payload['wickets'] : 0,
        ...(seqNum !== undefined && Number.isSafeInteger(seqNum) && seqNum > 0
          ? { seq: seqNum }
          : {}),
        timestamp,
      });
    }
    case 'MATCH_COMPLETED': {
      return parseRealtimeMatchEvent({
        type: 'match_end',
        matchId: row.matchId,
        cycle: typeof payload['cycle'] === 'number' ? payload['cycle'] : 1,
        resultType:
          typeof payload['resultType'] === 'string' || payload['resultType'] === null
            ? payload['resultType']
            : null,
        resultDescription:
          typeof payload['resultDescription'] === 'string' || payload['resultDescription'] === null
            ? payload['resultDescription']
            : null,
        winnerTeamId:
          typeof payload['winnerTeamId'] === 'string' || payload['winnerTeamId'] === null
            ? payload['winnerTeamId']
            : null,
        ...(seqNum !== undefined && Number.isSafeInteger(seqNum) && seqNum > 0
          ? { seq: seqNum }
          : {}),
        timestamp,
      });
    }
    case 'MATCH_STARTED': {
      return parseRealtimeMatchEvent({
        type: 'match_start',
        matchId: row.matchId,
        cycle: typeof payload['cycle'] === 'number' ? payload['cycle'] : 1,
        ...(seqNum !== undefined && Number.isSafeInteger(seqNum) && seqNum > 0
          ? { seq: seqNum }
          : {}),
        timestamp,
      });
    }
    case 'CHAT_APPROVED': {
      return parseRealtimeMatchEvent({
        type: 'chat',
        matchId: row.matchId,
        message: payload,
        timestamp,
      });
    }
    case 'CHAT_MESSAGE_HIDDEN': {
      return parseRealtimeMatchEvent({
        type: 'chat_hidden',
        matchId: row.matchId,
        messageId:
          typeof payload['messageId'] === 'string' ? payload['messageId'] : row.aggregateId,
        hiddenAt: typeof payload['hiddenAt'] === 'string' ? payload['hiddenAt'] : timestamp,
        timestamp,
      });
    }
    case 'COMMENTARY_GENERATED': {
      return parseRealtimeMatchEvent({
        ...payload,
        type: 'commentary',
        matchId: row.matchId,
        seq: typeof payload['seq'] === 'number' ? payload['seq'] : (seqNum ?? 0),
        timestamp: typeof payload['timestamp'] === 'string' ? payload['timestamp'] : timestamp,
      });
    }
    case 'LEADERBOARD_UPDATED': {
      return parseRealtimeMatchEvent({
        type: 'leaderboard',
        matchId: row.matchId,
        ...(typeof payload['cycle'] === 'number' || payload['cycle'] === null
          ? { cycle: payload['cycle'] }
          : {}),
        ...(typeof payload['innings'] === 'number' ? { innings: payload['innings'] } : {}),
        ...(typeof payload['over'] === 'number' ? { over: payload['over'] } : {}),
        ...(typeof payload['revision'] === 'number' ? { revision: payload['revision'] } : {}),
        entries: Array.isArray(payload['entries'])
          ? (payload['entries'] as Array<Record<string, unknown>>)
          : [],
        ...(typeof payload['updatedAt'] === 'string' ? { updatedAt: payload['updatedAt'] } : {}),
        timestamp,
      });
    }
    case 'SUMMARY_GENERATED': {
      return parseRealtimeMatchEvent({
        ...payload,
        type: 'summary',
        matchId: row.matchId,
        timestamp: typeof payload['timestamp'] === 'string' ? payload['timestamp'] : timestamp,
      });
    }
    case 'OVER_COMPLETED':
    case 'OVER_ABANDONED':
    default:
      // Future modules will broadcast derived prediction/over summaries explicitly.
      return null;
  }
}

export class RedisRealtimeEventPublisher implements RealtimeEventPublisher {
  private client: Redis | null = null;
  private readonly redisUrl: string | undefined;
  private readonly channelPrefix: string;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string | undefined;
    channelPrefix: string;
    logger: pino.Logger;
  }) {
    this.redisUrl = options.redisUrl;
    this.channelPrefix = options.channelPrefix;
    this.logger = options.logger;
  }

  private getClient(): Redis {
    if (!this.redisUrl) {
      throw new Error('REDIS_URL is not configured for worker event publisher');
    }

    if (!this.client) {
      const client = new Redis(this.redisUrl, {
        lazyConnect: false,
        connectTimeout: 2000,
        commandTimeout: 2000,
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
        retryStrategy: (times: number) => Math.min(times * 200, 2000),
      });

      client.on('error', (err: Error) => {
        this.logger.warn(
          { err: err.message || err.name || String(err) },
          'Redis publisher client error',
        );
      });

      this.client = client;
    }

    return this.client;
  }

  public async publishOutboxEvent(row: ClaimedOutboxEvent): Promise<OutboxPublishResult> {
    const channel = getMatchEventsChannel(row.matchId, this.channelPrefix);
    const event = mapOutboxRowToRealtimeEvent(row);

    if (!event) {
      return { channel, event: null };
    }

    const client = this.getClient();
    const serialized = JSON.stringify(event);
    await client.publish(channel, serialized);

    return { channel, event };
  }

  public async disconnect(): Promise<void> {
    if (!this.client) {
      return;
    }

    const client = this.client;
    this.client = null;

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
