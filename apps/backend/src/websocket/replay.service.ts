import WebSocket from 'ws';
import { WS_CLOSE_CODES, type BallEvent } from '@krikbuzz/shared';
import type pino from 'pino';
import type { BackpressureService } from './backpressure.service.js';
import type { ConnectionManager } from './connection-manager.js';
import type {
  ClientConnection,
  RealtimeMatchDataSource,
  ReplayTestHooks,
  WebSocketServerConfig,
} from './websocket.types.js';
import type { WebSocketMetricsCollector } from './websocket-metrics.js';

export class ReplayService {
  private readonly dataSource: RealtimeMatchDataSource;
  private readonly connections: ConnectionManager;
  private readonly backpressure: BackpressureService;
  private readonly config: WebSocketServerConfig;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly logger: pino.Logger;
  private readonly testHooks?: ReplayTestHooks;

  constructor(options: {
    dataSource: RealtimeMatchDataSource;
    connections: ConnectionManager;
    backpressure: BackpressureService;
    config: WebSocketServerConfig;
    metrics: WebSocketMetricsCollector;
    logger: pino.Logger;
    testHooks?: ReplayTestHooks;
  }) {
    this.dataSource = options.dataSource;
    this.connections = options.connections;
    this.backpressure = options.backpressure;
    this.config = options.config;
    this.metrics = options.metrics;
    this.logger = options.logger;
    this.testHooks = options.testHooks ?? options.config.replayTestHooks;
  }

  public async replayAndTransitionToLive(client: ClientConnection): Promise<void> {
    this.metrics.recordReplayRequest();
    let cursor = client.sinceCursor;
    let batchIndex = 0;

    try {
      // Read high watermark AFTER client is registered in REPLAYING state so any concurrent
      // live broadcasts during or after the read are guaranteed to sit in pendingLiveEvents.
      const watermark = await this.dataSource.getMatchWatermark(client.matchId);
      if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
        return;
      }

      if (!watermark.exists) {
        this.connections.closeConnection(
          client,
          WS_CLOSE_CODES.POLICY_VIOLATION,
          `Match "${client.matchId}" not found`,
          true,
        );
        return;
      }

      const highWatermark = watermark.currentSeq;
      client.replayHighWatermark = highWatermark;

      while (!client.aborted && cursor < highWatermark) {
        const canContinue = await this.backpressure.pauseIfReplayBackpressured(client);
        if (!canContinue || client.aborted) {
          return;
        }

        const batch = await this.dataSource.getBallsInRange({
          matchId: client.matchId,
          afterSeq: cursor,
          upToSeq: highWatermark,
          batchSize: this.config.replayBatchSize,
        });

        if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
          return;
        }

        if (batch.events.length === 0) {
          break;
        }

        const sentInBatch = this.sendReplaySlice(client, batch.events);
        cursor = batch.lastSeq;
        batchIndex += 1;

        if (this.testHooks?.afterBatch) {
          await this.testHooks.afterBatch(batchIndex, sentInBatch);
        }

        if (client.aborted || !batch.hasMore || cursor >= highWatermark) {
          break;
        }

        // Yield between batches so live event broadcasting for other clients stays responsive.
        await new Promise<void>((resolve) => setImmediate(resolve));
      }

      await this.drainAndTransitionAtomically(client);
    } catch (err) {
      if (!client.aborted) {
        this.logger.warn(
          {
            connectionId: client.connectionId,
            matchId: client.matchId,
            err: err instanceof Error ? err.message : String(err),
          },
          'WebSocket replay failed; closing client with retryable error',
        );
        this.connections.closeConnection(
          client,
          WS_CLOSE_CODES.INTERNAL_ERROR,
          'Replay failed; please reconnect',
          true,
        );
      }
    }
  }

  private sendReplaySlice(client: ClientConnection, events: BallEvent[]): BallEvent[] {
    const sent: BallEvent[] = [];
    for (const event of events) {
      if (client.aborted || client.socket.readyState !== WebSocket.OPEN) {
        break;
      }
      if (event.seq <= client.lastEnqueuedSeq) {
        continue;
      }
      const ok = this.backpressure.sendLiveFrame(client, JSON.stringify(event));
      if (!ok) {
        break;
      }
      client.lastEnqueuedSeq = event.seq;
      sent.push(event);
      this.metrics.recordReplayedDeliveries(1);
    }
    return sent;
  }

  private async drainAndTransitionAtomically(client: ClientConnection): Promise<void> {
    if (client.aborted) {
      return;
    }

    if (this.testHooks?.beforeFinalTransition) {
      await this.testHooks.beforeFinalTransition();
    }

    while (!client.aborted && client.socket.readyState === WebSocket.OPEN) {
      if (client.pendingLiveEvents.length === 0) {
        // Atomic switch inside synchronous JS execution: no `await` before switching to LIVE.
        client.replayState = 'LIVE';
        return;
      }

      const buffered = client.pendingLiveEvents.splice(0, client.pendingLiveEvents.length);
      buffered.sort((a, b) => a.seq - b.seq);

      const firstRelevant = buffered.find((e) => e.seq > client.lastEnqueuedSeq);
      if (firstRelevant && firstRelevant.seq > client.lastEnqueuedSeq + 1) {
        // Fill any intermediate sequences between replay watermark and buffered live event from DB.
        let gapCursor = client.lastEnqueuedSeq;
        const targetUpTo = firstRelevant.seq - 1;
        while (!client.aborted && gapCursor < targetUpTo) {
          const gapBatch = await this.dataSource.getBallsInRange({
            matchId: client.matchId,
            afterSeq: gapCursor,
            upToSeq: targetUpTo,
            batchSize: this.config.replayBatchSize,
          });
          if (gapBatch.events.length === 0) {
            break;
          }
          this.sendReplaySlice(client, gapBatch.events);
          if (gapBatch.lastSeq <= gapCursor || !gapBatch.hasMore) {
            break;
          }
          gapCursor = gapBatch.lastSeq;
        }
      }

      if (client.aborted) {
        return;
      }

      this.sendReplaySlice(client, buffered);
    }
  }
}
