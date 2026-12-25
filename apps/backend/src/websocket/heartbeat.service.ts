import WebSocket from 'ws';
import type pino from 'pino';
import type { ConnectionManager } from './connection-manager.js';

export class HeartbeatService {
  private readonly connections: ConnectionManager;
  private readonly intervalMs: number;
  private readonly logger: pino.Logger;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: {
    connections: ConnectionManager;
    intervalMs: number;
    logger: pino.Logger;
  }) {
    this.connections = options.connections;
    this.intervalMs = options.intervalMs;
    this.logger = options.logger;
  }

  public start(): void {
    if (this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      this.sweep();
    }, this.intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public sweep(): { pinged: number; terminated: number } {
    const clients = this.connections.getAllConnections();
    let pinged = 0;
    let terminated = 0;

    for (const client of clients) {
      if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
        this.connections.removeConnection(client, true);
        continue;
      }

      if (!client.isAlive) {
        terminated += 1;
        this.logger.info(
          { connectionId: client.connectionId, matchId: client.matchId },
          'Terminating unresponsive WebSocket client after missed pong heartbeat',
        );
        this.connections.removeConnection(client, true);
        try {
          client.socket.terminate();
        } catch {
          // Ignore already-terminated socket
        }
        continue;
      }

      client.isAlive = false;
      pinged += 1;
      try {
        client.socket.ping();
      } catch {
        this.connections.removeConnection(client, true);
        try {
          client.socket.terminate();
        } catch {
          // Ignore ping failure on closing socket
        }
      }
    }

    return { pinged, terminated };
  }
}
