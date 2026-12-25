import WebSocket from 'ws';
import { WS_CLOSE_CODES } from '@krikbuzz/shared';
import type pino from 'pino';
import type { ConnectionManager } from './connection-manager.js';
import type { ClientConnection, WebSocketServerConfig } from './websocket.types.js';
import type { WebSocketMetricsCollector } from './websocket-metrics.js';

export class BackpressureService {
  private readonly connections: ConnectionManager;
  private readonly config: WebSocketServerConfig;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly logger: pino.Logger;

  constructor(options: {
    connections: ConnectionManager;
    config: WebSocketServerConfig;
    metrics: WebSocketMetricsCollector;
    logger: pino.Logger;
  }) {
    this.connections = options.connections;
    this.config = options.config;
    this.metrics = options.metrics;
    this.logger = options.logger;
  }

  public sendLiveFrame(client: ClientConnection, serializedJson: string): boolean {
    if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    const buffered = client.socket.bufferedAmount;
    client.bufferedBytes = buffered;
    this.metrics.recordBufferedBytes(buffered);

    if (buffered > this.config.maxBufferedBytes) {
      this.metrics.recordSlowClientClosure();
      this.logger.warn(
        {
          connectionId: client.connectionId,
          matchId: client.matchId,
          bufferedAmount: buffered,
          maxBufferedBytes: this.config.maxBufferedBytes,
        },
        'Closing slow WebSocket client exceeding backpressure threshold',
      );
      this.connections.closeConnection(
        client,
        WS_CLOSE_CODES.TRY_AGAIN_LATER,
        'Slow consumer; reconnect from last processed sequence',
        true,
      );
      return false;
    }

    try {
      client.socket.send(serializedJson);
      client.lastActivityAt = Date.now();
      return true;
    } catch (err) {
      this.logger.warn(
        {
          connectionId: client.connectionId,
          matchId: client.matchId,
          err: err instanceof Error ? err.message : String(err),
        },
        'Failed to send live WebSocket message; closing client',
      );
      this.connections.closeConnection(
        client,
        WS_CLOSE_CODES.TRY_AGAIN_LATER,
        'Socket send failed',
        true,
      );
      return false;
    }
  }

  public async pauseIfReplayBackpressured(client: ClientConnection): Promise<boolean> {
    if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    const buffered = client.socket.bufferedAmount;
    client.bufferedBytes = buffered;
    this.metrics.recordBufferedBytes(buffered);

    if (buffered <= this.config.maxBufferedBytes) {
      return true;
    }

    // Yield briefly for socket buffer to drain during large historical replays.
    const startedAt = Date.now();
    const maxWaitMs = 2000;
    while (
      !client.aborted &&
      client.socket.readyState === WebSocket.OPEN &&
      client.socket.bufferedAmount > this.config.maxBufferedBytes
    ) {
      if (Date.now() - startedAt > maxWaitMs) {
        this.metrics.recordSlowClientClosure();
        this.connections.closeConnection(
          client,
          WS_CLOSE_CODES.TRY_AGAIN_LATER,
          'Replay buffer drain timeout; reconnect from last sequence',
          true,
        );
        return false;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 15));
    }

    return !client.aborted && client.socket.readyState === WebSocket.OPEN;
  }
}
