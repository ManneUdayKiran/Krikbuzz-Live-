import { Redis } from 'ioredis';
import {
  DEFAULT_REDIS_CHANNEL_PREFIX,
  parseRealtimeMatchEvent,
  type RealtimeMatchEvent,
} from '@krikbuzz/shared';
import type pino from 'pino';
import type { RealtimeEventBus } from '../websocket/websocket.types.js';
import type { WebSocketMetricsCollector } from '../websocket/websocket-metrics.js';

type EventHandler = (matchId: string, event: RealtimeMatchEvent) => void;
type ReconnectHandler = () => void;

export class RedisRealtimeSubscriber implements RealtimeEventBus {
  private client: Redis | null = null;
  private readonly redisUrl: string | undefined;
  private readonly channelPrefix: string;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly logger: pino.Logger;
  private readonly eventHandlers = new Set<EventHandler>();
  private readonly reconnectHandlers = new Set<ReconnectHandler>();
  private hasConnectedBefore = false;

  constructor(options: {
    redisUrl: string | undefined;
    channelPrefix?: string;
    metrics: WebSocketMetricsCollector;
    logger: pino.Logger;
  }) {
    this.redisUrl = options.redisUrl;
    this.channelPrefix = (options.channelPrefix || DEFAULT_REDIS_CHANNEL_PREFIX).trim();
    this.metrics = options.metrics;
    this.logger = options.logger;
  }

  public isConnected(): boolean {
    return this.client?.status === 'ready';
  }

  public onEvent(handler: EventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => {
      this.eventHandlers.delete(handler);
    };
  }

  public onReconnect(handler: ReconnectHandler): () => void {
    this.reconnectHandlers.add(handler);
    return () => {
      this.reconnectHandlers.delete(handler);
    };
  }

  private extractMatchIdFromChannel(channel: string): string | null {
    const prefixToken = `${this.channelPrefix}:match:`;
    const suffixToken = ':events';
    if (!channel.startsWith(prefixToken) || !channel.endsWith(suffixToken)) {
      return null;
    }
    const matchId = channel.slice(prefixToken.length, channel.length - suffixToken.length);
    return matchId.length > 0 ? matchId : null;
  }

  public handleRawMessage(channel: string, rawPayload: string): void {
    const channelMatchId = this.extractMatchIdFromChannel(channel);
    if (!channelMatchId) {
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawPayload);
    } catch {
      this.logger.warn({ channel }, 'Ignoring malformed non-JSON message from Redis Pub/Sub');
      return;
    }

    const event = parseRealtimeMatchEvent(parsedJson);
    if (!event) {
      this.logger.warn({ channel }, 'Ignoring schema-invalid event payload from Redis Pub/Sub');
      return;
    }

    if (event.matchId !== channelMatchId) {
      this.logger.warn(
        { channel, channelMatchId, payloadMatchId: event.matchId },
        'Ignoring mismatched matchId event from Redis Pub/Sub',
      );
      return;
    }

    for (const handler of this.eventHandlers) {
      try {
        handler(channelMatchId, event);
      } catch (err) {
        this.logger.error(
          { err: err instanceof Error ? err.message : String(err), matchId: channelMatchId },
          'Unhandled error inside realtime event handler',
        );
      }
    }
  }

  public async connect(): Promise<void> {
    if (!this.redisUrl || this.client) {
      return;
    }

    const pattern = `${this.channelPrefix}:match:*:events`;
    const client = new Redis(this.redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy: (times: number) => Math.min(times * 250, 3000),
    });

    client.on('error', (err: Error) => {
      this.metrics.setRedisConnected(false);
      this.logger.warn(
        { err: err.message || err.name || String(err) },
        'Redis subscriber client error',
      );
    });

    client.on('close', () => {
      this.metrics.setRedisConnected(false);
    });

    client.on('ready', () => {
      this.metrics.setRedisConnected(true);
      void client.psubscribe(pattern).catch((err: unknown) => {
        this.logger.warn(
          { pattern, err: err instanceof Error ? err.message : String(err) },
          'Failed to restore Redis pattern subscription',
        );
      });

      if (this.hasConnectedBefore) {
        this.metrics.recordRedisReconnect();
        for (const handler of this.reconnectHandlers) {
          handler();
        }
      }
      this.hasConnectedBefore = true;
    });

    client.on('pmessage', (_pattern: string, channel: string, message: string) => {
      this.handleRawMessage(channel, message);
    });

    this.client = client;

    try {
      await client.connect();
    } catch (err) {
      this.metrics.setRedisConnected(false);
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Initial Redis subscriber connection failed; falling back to PostgreSQL reconciliation until Redis recovers',
      );
    }
  }

  public async disconnect(): Promise<void> {
    this.metrics.setRedisConnected(false);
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
