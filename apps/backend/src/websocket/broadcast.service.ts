import { WS_CLOSE_CODES, type BallEvent, type RealtimeMatchEvent } from '@krikbuzz/shared';
import type pino from 'pino';
import type { BackpressureService } from './backpressure.service.js';
import type { ConnectionManager } from './connection-manager.js';
import type { ClientConnection, WebSocketServerConfig } from './websocket.types.js';
import type { WebSocketMetricsCollector } from './websocket-metrics.js';

export class BroadcastService {
  private readonly connections: ConnectionManager;
  private readonly backpressure: BackpressureService;
  private readonly config: WebSocketServerConfig;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly logger: pino.Logger;

  constructor(options: {
    connections: ConnectionManager;
    backpressure: BackpressureService;
    config: WebSocketServerConfig;
    metrics: WebSocketMetricsCollector;
    logger: pino.Logger;
  }) {
    this.connections = options.connections;
    this.backpressure = options.backpressure;
    this.config = options.config;
    this.metrics = options.metrics;
    this.logger = options.logger;
  }

  public broadcastBall(matchId: string, event: BallEvent): number {
    const startedAt = Date.now();
    const room = this.connections.getConnectionsForMatch(matchId);
    if (room.size === 0) {
      this.metrics.recordBroadcastSeq(matchId, event.seq);
      return 0;
    }

    // Serialize once for every healthy client in the match room.
    const serializedJson = JSON.stringify(event);
    let sentCount = 0;

    for (const client of Array.from(room)) {
      if (client.aborted) {
        continue;
      }

      if (client.replayState === 'LIVE') {
        if (event.seq <= client.lastEnqueuedSeq) {
          this.metrics.recordDuplicateEvent();
          continue;
        }
        if (this.backpressure.sendLiveFrame(client, serializedJson)) {
          client.lastEnqueuedSeq = event.seq;
          sentCount += 1;
        }
        continue;
      }

      if (client.replayState === 'REPLAYING' || client.replayState === 'CONNECTING') {
        this.bufferDuringReplay(client, event);
      }
    }

    this.metrics.recordLiveDeliveries(sentCount);
    this.metrics.recordBroadcastSeq(matchId, event.seq);
    this.metrics.recordBroadcastDuration(Date.now() - startedAt);
    return sentCount;
  }

  public broadcastNonBallEvent(matchId: string, event: RealtimeMatchEvent): number {
    const room = this.connections.getConnectionsForMatch(matchId);
    if (room.size === 0) {
      return 0;
    }

    const serializedJson = JSON.stringify(event);
    let sentCount = 0;

    for (const client of Array.from(room)) {
      if (client.aborted || client.replayState !== 'LIVE') {
        continue;
      }
      if (this.backpressure.sendLiveFrame(client, serializedJson)) {
        sentCount += 1;
      }
    }

    return sentCount;
  }

  private bufferDuringReplay(client: ClientConnection, event: BallEvent): void {
    if (event.seq <= client.lastEnqueuedSeq) {
      return;
    }

    if (client.pendingLiveEvents.length >= this.config.maxPendingEvents) {
      this.metrics.recordSlowClientClosure();
      this.logger.warn(
        {
          connectionId: client.connectionId,
          matchId: client.matchId,
          pendingCount: client.pendingLiveEvents.length,
        },
        'Replay live-event buffer overflowed; closing client for safe catch-up',
      );
      this.connections.closeConnection(
        client,
        WS_CLOSE_CODES.TRY_AGAIN_LATER,
        'Replay buffer limit exceeded; please reconnect',
        true,
      );
      return;
    }

    client.pendingLiveEvents.push(event);
  }
}
