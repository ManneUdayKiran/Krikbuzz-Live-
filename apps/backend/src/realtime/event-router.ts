import type { BallEvent, RealtimeMatchEvent } from '@krikbuzz/shared';
import type pino from 'pino';
import type { BroadcastService } from '../websocket/broadcast.service.js';
import type { ConnectionManager } from '../websocket/connection-manager.js';
import type { RealtimeMatchDataSource } from '../websocket/websocket.types.js';
import type { WebSocketMetricsCollector } from '../websocket/websocket-metrics.js';
import { GapRecoveryService } from './gap-recovery.service.js';

interface MatchCoordinatorState {
  matchId: string;
  latestContiguousSeq: number;
  latestKnownDatabaseSeq: number;
  ballsPerOver: number;
  pendingEvents: Map<number, BallEvent>;
  activeGapRecovery: Promise<void> | null;
  initPromise: Promise<void> | null;
  initialized: boolean;
}

export class MatchEventCoordinator {
  private readonly matches = new Map<string, MatchCoordinatorState>();
  private readonly lastLeaderboardRevision = new Map<string, number>();
  private readonly seenCommentaryVersions = new Map<string, Map<number, number>>();
  private readonly seenSummaryVersions = new Map<string, number>();
  private readonly seenChatMessageIds = new Map<string, Set<string>>();
  private readonly maxSeenChatIdsPerMatch = 1000;
  private readonly dataSource: RealtimeMatchDataSource;
  private readonly gapRecovery: GapRecoveryService;
  private readonly broadcast: BroadcastService;
  private readonly connections: ConnectionManager;
  private readonly metrics: WebSocketMetricsCollector;
  private readonly reconciliationIntervalMs: number;
  private readonly logger: pino.Logger;

  private reconciliationTimer: ReturnType<typeof setTimeout> | null = null;
  private reconciliationRunning = false;
  private reconciliationActive = false;

  constructor(options: {
    dataSource: RealtimeMatchDataSource;
    broadcast: BroadcastService;
    connections: ConnectionManager;
    metrics: WebSocketMetricsCollector;
    replayBatchSize: number;
    reconciliationIntervalMs: number;
    logger: pino.Logger;
  }) {
    this.dataSource = options.dataSource;
    this.gapRecovery = new GapRecoveryService(options.dataSource, options.replayBatchSize);
    this.broadcast = options.broadcast;
    this.connections = options.connections;
    this.metrics = options.metrics;
    this.reconciliationIntervalMs = options.reconciliationIntervalMs;
    this.logger = options.logger;
  }

  private getOrCreateState(matchId: string): MatchCoordinatorState {
    let state = this.matches.get(matchId);
    if (!state) {
      state = {
        matchId,
        latestContiguousSeq: 0,
        latestKnownDatabaseSeq: 0,
        ballsPerOver: 6,
        pendingEvents: new Map(),
        activeGapRecovery: null,
        initPromise: null,
        initialized: false,
      };
      this.matches.set(matchId, state);
    }
    return state;
  }

  public async ensureMatchInitialized(matchId: string): Promise<MatchCoordinatorState> {
    const state = this.getOrCreateState(matchId);
    if (state.initialized) {
      return state;
    }

    if (!state.initPromise) {
      state.initPromise = (async () => {
        const watermark = await this.dataSource.getMatchWatermark(matchId);
        if (watermark.exists) {
          state.latestContiguousSeq = Math.max(state.latestContiguousSeq, watermark.currentSeq);
          state.latestKnownDatabaseSeq = Math.max(
            state.latestKnownDatabaseSeq,
            watermark.currentSeq,
          );
          state.ballsPerOver = watermark.ballsPerOver;
          this.metrics.recordCommittedSeq(matchId, watermark.currentSeq);
        }
        state.initialized = true;
      })().finally(() => {
        state.initPromise = null;
      });
    }

    await state.initPromise;
    return state;
  }

  public getLatestContiguousSeq(matchId: string): number {
    return this.matches.get(matchId)?.latestContiguousSeq ?? 0;
  }

  public async handleIncomingEvent(matchId: string, event: RealtimeMatchEvent): Promise<void> {
    if (event.type !== 'ball') {
      if (event.type === 'leaderboard' && typeof event.revision === 'number') {
        const lastRev = this.lastLeaderboardRevision.get(matchId) ?? 0;
        if (event.revision <= lastRev) {
          this.metrics.recordDuplicateEvent();
          return;
        }
        this.lastLeaderboardRevision.set(matchId, event.revision);
      }

      if (event.type === 'commentary' && typeof event.version === 'number') {
        let versionsBySeq = this.seenCommentaryVersions.get(matchId);
        if (!versionsBySeq) {
          versionsBySeq = new Map<number, number>();
          this.seenCommentaryVersions.set(matchId, versionsBySeq);
        }
        const prevVersion = versionsBySeq.get(event.seq) ?? 0;
        if (event.version <= prevVersion) {
          this.metrics.recordDuplicateEvent();
          return;
        }
        versionsBySeq.set(event.seq, event.version);
        if (versionsBySeq.size > 1000) {
          const oldestSeq = versionsBySeq.keys().next().value;
          if (typeof oldestSeq === 'number') {
            versionsBySeq.delete(oldestSeq);
          }
        }
      }

      if (event.type === 'summary' && typeof event.version === 'number') {
        const summaryKey = event.inningsId ?? `${matchId}:${event.cycle}:${event.innings}`;
        const prevVersion = this.seenSummaryVersions.get(summaryKey) ?? 0;
        if (event.version <= prevVersion) {
          this.metrics.recordDuplicateEvent();
          return;
        }
        this.seenSummaryVersions.set(summaryKey, event.version);
      }

      if (event.type === 'chat' && typeof event.message?.id === 'string') {
        let seen = this.seenChatMessageIds.get(matchId);
        if (!seen) {
          seen = new Set<string>();
          this.seenChatMessageIds.set(matchId, seen);
        }
        if (seen.has(event.message.id)) {
          this.metrics.recordDuplicateEvent();
          return;
        }
        seen.add(event.message.id);
        if (seen.size > this.maxSeenChatIdsPerMatch) {
          const oldestKey = seen.values().next().value;
          if (typeof oldestKey === 'string') {
            seen.delete(oldestKey);
          }
        }
      }

      // Commentary, chat, leaderboard, presence, and lifecycle notifications do not mutate ball seq.
      if (this.connections.getConnectionCount(matchId) > 0) {
        this.broadcast.broadcastNonBallEvent(matchId, event);
      }
      return;
    }

    const state = await this.ensureMatchInitialized(matchId);
    this.metrics.recordCommittedSeq(matchId, event.seq);
    if (event.seq > state.latestKnownDatabaseSeq) {
      state.latestKnownDatabaseSeq = event.seq;
    }

    if (event.seq <= state.latestContiguousSeq) {
      this.metrics.recordDuplicateEvent();
      return;
    }

    if (event.seq === state.latestContiguousSeq + 1) {
      this.emitInOrder(state, event);
      this.drainPending(state);
      return;
    }

    // Gap detected: buffer out-of-order/future delivery and coalesce DB gap recovery.
    state.pendingEvents.set(event.seq, event);
    this.metrics.recordGapRecovery();
    await this.triggerGapRecovery(state, event.seq);
  }

  private emitInOrder(state: MatchCoordinatorState, event: BallEvent): void {
    if (event.seq !== state.latestContiguousSeq + 1) {
      return;
    }
    this.broadcast.broadcastBall(state.matchId, event);
    state.latestContiguousSeq = event.seq;
    state.pendingEvents.delete(event.seq);
  }

  private drainPending(state: MatchCoordinatorState): void {
    while (true) {
      const nextSeq = state.latestContiguousSeq + 1;
      const queued = state.pendingEvents.get(nextSeq);
      if (!queued) {
        break;
      }
      this.emitInOrder(state, queued);
    }
  }

  private async triggerGapRecovery(state: MatchCoordinatorState, targetSeq: number): Promise<void> {
    if (state.activeGapRecovery) {
      await state.activeGapRecovery;
      if (state.latestContiguousSeq >= targetSeq || !state.pendingEvents.has(targetSeq)) {
        return;
      }
    }

    const run = (async () => {
      while (state.latestContiguousSeq < targetSeq) {
        let highestBuffered = targetSeq;
        for (const seq of state.pendingEvents.keys()) {
          if (seq > highestBuffered) {
            highestBuffered = seq;
          }
        }
        const effectiveTarget = Math.max(highestBuffered, state.latestKnownDatabaseSeq);
        if (effectiveTarget <= state.latestContiguousSeq) {
          break;
        }

        const missing = await this.gapRecovery.fetchAllInRange({
          matchId: state.matchId,
          afterSeq: state.latestContiguousSeq,
          upToSeq: effectiveTarget,
          ballsPerOver: state.ballsPerOver,
        });

        for (const ball of missing) {
          if (ball.seq <= state.latestContiguousSeq) {
            continue;
          }
          if (ball.seq === state.latestContiguousSeq + 1) {
            this.emitInOrder(state, ball);
          } else {
            state.pendingEvents.set(ball.seq, ball);
          }
        }

        const beforeDrain = state.latestContiguousSeq;
        this.drainPending(state);
        if (state.latestContiguousSeq === beforeDrain) {
          break;
        }
      }
    })().finally(() => {
      if (state.activeGapRecovery === run) {
        state.activeGapRecovery = null;
      }
    });

    state.activeGapRecovery = run;
    await run;
  }

  public startReconciliationLoop(): void {
    if (this.reconciliationRunning) {
      return;
    }
    this.reconciliationRunning = true;
    this.scheduleReconciliation(this.reconciliationIntervalMs);
  }

  public async stopReconciliationLoop(): Promise<void> {
    this.reconciliationRunning = false;
    if (this.reconciliationTimer) {
      clearTimeout(this.reconciliationTimer);
      this.reconciliationTimer = null;
    }
  }

  private scheduleReconciliation(delayMs: number): void {
    if (!this.reconciliationRunning) {
      return;
    }
    if (this.reconciliationTimer) {
      clearTimeout(this.reconciliationTimer);
    }
    this.reconciliationTimer = setTimeout(() => {
      this.reconciliationTimer = null;
      void this.reconciliationStep();
    }, delayMs);
    this.reconciliationTimer.unref();
  }

  private async reconciliationStep(): Promise<void> {
    if (!this.reconciliationRunning) {
      return;
    }

    try {
      await this.reconcileActiveMatches();
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Database reconciliation sweep failed',
      );
    } finally {
      this.scheduleReconciliation(this.reconciliationIntervalMs);
    }
  }

  public async reconcileActiveMatches(): Promise<void> {
    if (this.reconciliationActive) {
      return;
    }

    const activeMatchIds = this.connections.getActiveMatchIds();
    if (activeMatchIds.length === 0) {
      return;
    }

    this.reconciliationActive = true;
    this.metrics.recordReconciliationRun();

    try {
      const watermarks = await this.dataSource.getBatchWatermarks(activeMatchIds);
      for (const matchId of activeMatchIds) {
        const wm = watermarks.get(matchId);
        if (!wm) {
          continue;
        }

        const state = await this.ensureMatchInitialized(matchId);
        state.ballsPerOver = wm.ballsPerOver;
        if (wm.currentSeq > state.latestKnownDatabaseSeq) {
          state.latestKnownDatabaseSeq = wm.currentSeq;
          this.metrics.recordCommittedSeq(matchId, wm.currentSeq);
        }

        if (wm.currentSeq > state.latestContiguousSeq) {
          this.metrics.recordGapRecovery();
          await this.triggerGapRecovery(state, wm.currentSeq);
        }
      }
    } finally {
      this.reconciliationActive = false;
    }
  }
}
