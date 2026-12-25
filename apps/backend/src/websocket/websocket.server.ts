import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { parseWebSocketCursor, WS_CLOSE_CODES } from '@krikbuzz/shared';
import type pino from 'pino';
import { WebSocketServer, type WebSocket } from 'ws';
import { logger as defaultLogger } from '../config/logger.js';
import { MatchEventCoordinator } from '../realtime/event-router.js';
import { PrismaRealtimeMatchDataSource } from '../realtime/gap-recovery.service.js';
import { RedisRealtimeSubscriber } from '../realtime/redis-subscriber.js';
import { BackpressureService } from './backpressure.service.js';
import { BroadcastService } from './broadcast.service.js';
import { ConnectionManager } from './connection-manager.js';
import { HeartbeatService } from './heartbeat.service.js';
import { PresenceService } from './presence.service.js';
import { ReplayService } from './replay.service.js';
import { getWebSocketConfig } from './websocket.config.js';
import { rejectWebSocketUpgrade, WebSocketUpgradeError } from './websocket.errors.js';
import type {
  RealtimeEventBus,
  RealtimeMatchDataSource,
  ReplayTestHooks,
  WebSocketServerConfig,
} from './websocket.types.js';
import { WebSocketMetricsCollector, webSocketMetrics } from './websocket-metrics.js';

export interface RealtimeWebSocketRuntimeOptions {
  httpServer: HttpServer;
  config?: Partial<WebSocketServerConfig>;
  dataSource?: RealtimeMatchDataSource;
  eventBus?: RealtimeEventBus;
  redisUrl?: string;
  metrics?: WebSocketMetricsCollector;
  logger?: pino.Logger;
  instanceId?: string;
  replayTestHooks?: ReplayTestHooks;
}

export class RealtimeWebSocketRuntime {
  public readonly wss: WebSocketServer;
  public readonly config: WebSocketServerConfig;
  public readonly metrics: WebSocketMetricsCollector;
  public readonly connections: ConnectionManager;
  public readonly coordinator: MatchEventCoordinator;
  public readonly heartbeat: HeartbeatService;
  public readonly presence: PresenceService;
  public readonly eventBus: RealtimeEventBus;

  private readonly httpServer: HttpServer;
  private readonly dataSource: RealtimeMatchDataSource;
  private readonly replay: ReplayService;
  private readonly logger: pino.Logger;
  private readonly unsubscribes: Array<() => void> = [];
  private isShuttingDown = false;

  private readonly onUpgradeBound = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void => {
    void this.handleUpgrade(request, socket, head);
  };

  constructor(options: RealtimeWebSocketRuntimeOptions) {
    this.httpServer = options.httpServer;
    this.config = getWebSocketConfig(options.config);
    this.metrics = options.metrics ?? new WebSocketMetricsCollector();
    this.logger = options.logger ?? defaultLogger;
    this.dataSource = options.dataSource ?? new PrismaRealtimeMatchDataSource();

    this.connections = new ConnectionManager(this.metrics);
    const backpressure = new BackpressureService({
      connections: this.connections,
      config: this.config,
      metrics: this.metrics,
      logger: this.logger,
    });
    const broadcast = new BroadcastService({
      connections: this.connections,
      backpressure,
      config: this.config,
      metrics: this.metrics,
      logger: this.logger,
    });

    this.coordinator = new MatchEventCoordinator({
      dataSource: this.dataSource,
      broadcast,
      connections: this.connections,
      metrics: this.metrics,
      replayBatchSize: this.config.replayBatchSize,
      reconciliationIntervalMs: this.config.reconciliationIntervalMs,
      logger: this.logger,
    });

    this.replay = new ReplayService({
      dataSource: this.dataSource,
      connections: this.connections,
      backpressure,
      config: this.config,
      metrics: this.metrics,
      logger: this.logger,
      ...(options.replayTestHooks ? { testHooks: options.replayTestHooks } : {}),
    });

    this.heartbeat = new HeartbeatService({
      connections: this.connections,
      intervalMs: this.config.heartbeatIntervalMs,
      logger: this.logger,
    });

    this.presence = new PresenceService({
      instanceId: options.instanceId,
      redisUrl: options.redisUrl,
      channelPrefix: this.config.redisChannelPrefix,
      connections: this.connections,
      broadcast,
      logger: this.logger,
      enableBroadcast: Boolean(this.config.enablePresenceBroadcast ?? options.redisUrl),
    });

    this.eventBus =
      options.eventBus ??
      new RedisRealtimeSubscriber({
        redisUrl: options.redisUrl,
        channelPrefix: this.config.redisChannelPrefix,
        metrics: this.metrics,
        logger: this.logger,
      });

    this.wss = new WebSocketServer({
      noServer: true,
      perMessageDeflate: false,
      maxPayload: this.config.maxPayloadBytes,
    });

    this.wss.on('error', (err: Error) => {
      this.logger.error({ err: err.message }, 'WebSocketServer error');
    });

    this.unsubscribes.push(
      this.eventBus.onEvent((matchId, event) => {
        void this.coordinator.handleIncomingEvent(matchId, event).catch((err: unknown) => {
          this.logger.warn(
            { matchId, err: err instanceof Error ? err.message : String(err) },
            'Failed processing inbound realtime event',
          );
        });
      }),
    );

    this.unsubscribes.push(
      this.eventBus.onReconnect(() => {
        void this.coordinator.reconcileActiveMatches().catch((err: unknown) => {
          this.logger.warn(
            { err: err instanceof Error ? err.message : String(err) },
            'Failed database reconciliation after Redis reconnect',
          );
        });
      }),
    );
  }

  public async start(): Promise<void> {
    this.httpServer.on('upgrade', this.onUpgradeBound);
    this.heartbeat.start();
    this.presence.start();
    this.coordinator.startReconciliationLoop();
    await this.eventBus.connect();
    this.logger.info(
      {
        wsPath: this.config.wsPath,
        heartbeatIntervalMs: this.config.heartbeatIntervalMs,
        reconciliationIntervalMs: this.config.reconciliationIntervalMs,
        replayBatchSize: this.config.replayBatchSize,
      },
      'Native WebSocket server attached',
    );
  }

  public async shutdown(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }
    this.isShuttingDown = true;

    this.httpServer.off('upgrade', this.onUpgradeBound);
    this.heartbeat.stop();
    await this.presence.shutdown();
    await this.coordinator.stopReconciliationLoop();
    this.connections.closeAllConnections(WS_CLOSE_CODES.GOING_AWAY, 'Server shutting down');

    for (const unsub of this.unsubscribes) {
      unsub();
    }
    this.unsubscribes.length = 0;

    await Promise.allSettled([
      this.eventBus.disconnect(),
      new Promise<void>((resolve) => {
        this.wss.close(() => resolve());
      }),
    ]);
  }

  private parseUpgradeParams(request: IncomingMessage): { matchId: string; since: number } {
    const host = request.headers.host || 'localhost';
    let url: URL;
    try {
      url = new URL(request.url ?? '/', `http://${host}`);
    } catch {
      throw new WebSocketUpgradeError(400, 'INVALID_URL', 'Malformed WebSocket upgrade URL');
    }

    if (url.pathname !== this.config.wsPath) {
      throw new WebSocketUpgradeError(404, 'NOT_FOUND', `Unsupported WebSocket path`);
    }

    // Validate Origin when supplied by a browser while allowing non-browser WS evaluators without Origin.
    const origin = request.headers.origin;
    if (origin && this.config.allowedOrigins.length > 0) {
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      const allowed = this.config.allowedOrigins.some(
        (item) => item.trim().replace(/\/+$/, '') === normalizedOrigin,
      );
      if (!allowed) {
        throw new WebSocketUpgradeError(
          403,
          'ORIGIN_NOT_ALLOWED',
          'WebSocket Origin is not allowed',
        );
      }
    }

    const matchIds = url.searchParams.getAll('matchId');
    if (matchIds.length === 0) {
      throw new WebSocketUpgradeError(
        400,
        'MISSING_MATCH_ID',
        'Query parameter "matchId" is required',
      );
    }
    if (matchIds.length > 1) {
      throw new WebSocketUpgradeError(
        400,
        'DUPLICATE_PARAM',
        'Duplicate "matchId" query parameter is not allowed',
      );
    }

    const matchId = matchIds[0]!.trim();
    if (!matchId || matchId.length > 64) {
      throw new WebSocketUpgradeError(400, 'INVALID_MATCH_ID', 'Invalid "matchId" query parameter');
    }

    const sinceValues = url.searchParams.getAll('since');
    if (sinceValues.length > 1) {
      throw new WebSocketUpgradeError(
        400,
        'DUPLICATE_PARAM',
        'Duplicate "since" query parameter is not allowed',
      );
    }

    let since = 0;
    if (sinceValues.length === 1 && sinceValues[0] !== '') {
      try {
        since = parseWebSocketCursor(sinceValues[0]);
      } catch (err) {
        throw new WebSocketUpgradeError(
          400,
          'INVALID_CURSOR',
          err instanceof Error ? err.message : 'Invalid "since" cursor',
        );
      }
    }

    return { matchId, since };
  }

  private async handleUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const onSocketError = (err: Error) => {
      this.logger.warn(
        { err: err.message },
        'Socket error on pre-upgrade WebSocket HTTP connection',
      );
    };
    socket.on('error', onSocketError);

    try {
      if (this.isShuttingDown) {
        rejectWebSocketUpgrade(socket, 503, 'SERVER_SHUTTING_DOWN', 'Server is shutting down');
        return;
      }

      const { matchId, since } = this.parseUpgradeParams(request);
      const watermark = await this.dataSource.getMatchWatermark(matchId);

      if (!watermark.exists) {
        rejectWebSocketUpgrade(socket, 404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
        return;
      }

      if (since > watermark.currentSeq) {
        rejectWebSocketUpgrade(
          socket,
          409,
          'FUTURE_CURSOR',
          `Cursor ${since} exceeds committed match sequence ${watermark.currentSeq}; refresh match snapshot`,
        );
        return;
      }

      await this.coordinator.ensureMatchInitialized(matchId);

      if (socket.destroyed || this.isShuttingDown) {
        return;
      }

      this.wss.handleUpgrade(request, socket, head, (ws: WebSocket) => {
        socket.off('error', onSocketError);
        this.onConnection(ws, matchId, since, watermark.currentSeq);
      });
    } catch (err) {
      socket.off('error', onSocketError);
      if (err instanceof WebSocketUpgradeError) {
        rejectWebSocketUpgrade(socket, err.statusCode, err.code, err.message);
        return;
      }
      this.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'Unexpected error during WebSocket upgrade',
      );
      rejectWebSocketUpgrade(
        socket,
        503,
        'REALTIME_UNAVAILABLE',
        'Unable to verify match state for WebSocket connection',
      );
    }
  }

  private onConnection(
    ws: WebSocket,
    matchId: string,
    sinceCursor: number,
    highWatermark: number,
  ): void {
    const client = this.connections.registerConnection({
      socket: ws,
      matchId,
      sinceCursor,
      highWatermark,
    });

    const onPong = () => {
      client.isAlive = true;
      client.lastPongAt = Date.now();
    };

    const onMessage = (rawData: Buffer | ArrayBuffer | Buffer[]) => {
      // Public match feed is server-driven: safely ignore or close oversized/malicious client frames
      // without ever trusting client-supplied score mutations or delivery injections.
      client.lastActivityAt = Date.now();
      const text = typeof rawData === 'string' ? rawData : rawData.toString();
      if (text.length > this.config.maxPayloadBytes) {
        this.connections.closeConnection(
          wsClient(client),
          WS_CLOSE_CODES.MESSAGE_TOO_BIG,
          'Too big',
          true,
        );
      }
    };

    const onError = (err: Error) => {
      this.logger.warn(
        { connectionId: client.connectionId, matchId: client.matchId, err: err.message },
        'WebSocket client socket error',
      );
      if (this.connections.removeConnection(client, true)) {
        this.presence.notifyConnectionChanged(client.matchId);
      }
    };

    const onClose = (code: number) => {
      const abnormal =
        code !== WS_CLOSE_CODES.NORMAL && code !== WS_CLOSE_CODES.GOING_AWAY && code !== 1005;
      ws.off('pong', onPong);
      ws.off('message', onMessage);
      ws.off('error', onError);
      ws.off('close', onClose);
      if (this.connections.removeConnection(client, abnormal)) {
        this.presence.notifyConnectionChanged(client.matchId);
      }
    };

    ws.on('pong', onPong);
    ws.on('message', onMessage);
    ws.on('error', onError);
    ws.on('close', onClose);

    void this.replay.replayAndTransitionToLive(client).finally(() => {
      if (!client.aborted && client.replayState === 'LIVE') {
        this.presence.notifyConnectionChanged(client.matchId);
      }
    });
  }
}

function wsClient(c: ReturnType<ConnectionManager['registerConnection']>) {
  return c;
}

export function createWebSocketRuntime(
  options: Omit<RealtimeWebSocketRuntimeOptions, 'metrics'> & {
    metrics?: WebSocketMetricsCollector;
  },
): RealtimeWebSocketRuntime {
  return new RealtimeWebSocketRuntime({
    metrics: options.metrics ?? webSocketMetrics,
    ...options,
  });
}
