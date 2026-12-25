import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { WS_CLOSE_CODES } from '@krikbuzz/shared';
import type { ClientConnection } from './websocket.types.js';
import type { WebSocketMetricsCollector } from './websocket-metrics.js';

export class ConnectionManager {
  private readonly rooms = new Map<string, Set<ClientConnection>>();
  private readonly metrics: WebSocketMetricsCollector;
  private generationCounter = 0;

  constructor(metrics: WebSocketMetricsCollector) {
    this.metrics = metrics;
  }

  public registerConnection(params: {
    socket: WebSocket;
    matchId: string;
    sinceCursor: number;
    highWatermark: number;
  }): ClientConnection {
    const now = Date.now();
    this.generationCounter += 1;

    const client: ClientConnection = {
      connectionId: randomUUID(),
      socket: params.socket,
      matchId: params.matchId,
      sinceCursor: params.sinceCursor,
      connectedAt: now,
      lastEnqueuedSeq: params.sinceCursor,
      replayState: 'REPLAYING',
      replayHighWatermark: params.highWatermark,
      pendingLiveEvents: [],
      isAlive: true,
      lastPongAt: now,
      lastActivityAt: now,
      bufferedBytes: 0,
      aborted: false,
      generation: this.generationCounter,
    };

    let room = this.rooms.get(params.matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(params.matchId, room);
    }
    room.add(client);
    this.metrics.recordConnectionOpened(params.matchId);

    return client;
  }

  public removeConnection(client: ClientConnection, abnormal = false): boolean {
    client.aborted = true;
    client.replayState = 'CLOSED';
    client.pendingLiveEvents.length = 0;

    const room = this.rooms.get(client.matchId);
    if (!room || !room.has(client)) {
      return false;
    }

    room.delete(client);
    if (room.size === 0) {
      this.rooms.delete(client.matchId);
    }

    this.metrics.recordConnectionClosed(client.matchId, abnormal);
    return true;
  }

  public getConnectionsForMatch(matchId: string): ReadonlySet<ClientConnection> {
    return this.rooms.get(matchId) ?? new Set();
  }

  public getActiveMatchIds(): string[] {
    return Array.from(this.rooms.keys());
  }

  public getConnectionCount(matchId: string): number {
    return this.rooms.get(matchId)?.size ?? 0;
  }

  public getTotalConnections(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  public getAllConnections(): ClientConnection[] {
    const all: ClientConnection[] = [];
    for (const room of this.rooms.values()) {
      for (const client of room) {
        all.push(client);
      }
    }
    return all;
  }

  public closeConnection(
    client: ClientConnection,
    code: number = WS_CLOSE_CODES.NORMAL,
    reason = 'Connection closed',
    abnormal = false,
  ): void {
    if (client.aborted || client.replayState === 'CLOSED') {
      return;
    }

    client.aborted = true;
    client.replayState = 'CLOSING';
    this.removeConnection(client, abnormal);

    try {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.close(code, reason);
      } else if (client.socket.readyState === WebSocket.CONNECTING) {
        client.socket.terminate();
      }
    } catch {
      try {
        client.socket.terminate();
      } catch {
        // Ignore already-closed socket errors
      }
    }
  }

  public closeAllConnections(
    code: number = WS_CLOSE_CODES.GOING_AWAY,
    reason = 'Server shutting down',
  ): void {
    for (const client of this.getAllConnections()) {
      this.closeConnection(client, code, reason, false);
    }
    this.rooms.clear();
  }
}
