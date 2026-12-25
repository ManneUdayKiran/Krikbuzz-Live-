import type { RealtimeMetricsSnapshot } from '@krikbuzz/shared';

export class WebSocketMetricsCollector {
  private totalSuccessfulConnections = 0;
  private totalDisconnections = 0;
  private abnormalDisconnections = 0;
  private replayRequests = 0;
  private replayedDeliveryCount = 0;
  private liveDeliveryCount = 0;
  private duplicateEventCount = 0;
  private gapRecoveryCount = 0;
  private redisReconnectCount = 0;
  private slowClientClosures = 0;
  private lastBroadcastDurationMs = 0;
  private maxBroadcastDurationMs = 0;
  private maxBufferedBytes = 0;
  private redisConnected = false;
  private reconciliationRuns = 0;

  private readonly activeConnectionsByMatch = new Map<string, number>();
  private readonly lastCommittedSeqByMatch = new Map<string, number>();
  private readonly lastBroadcastSeqByMatch = new Map<string, number>();

  public recordConnectionOpened(matchId: string): void {
    this.totalSuccessfulConnections += 1;
    this.activeConnectionsByMatch.set(
      matchId,
      (this.activeConnectionsByMatch.get(matchId) ?? 0) + 1,
    );
  }

  public recordConnectionClosed(matchId: string, abnormal: boolean): void {
    this.totalDisconnections += 1;
    if (abnormal) {
      this.abnormalDisconnections += 1;
    }
    const next = Math.max(0, (this.activeConnectionsByMatch.get(matchId) ?? 0) - 1);
    if (next === 0) {
      this.activeConnectionsByMatch.delete(matchId);
    } else {
      this.activeConnectionsByMatch.set(matchId, next);
    }
  }

  public recordReplayRequest(): void {
    this.replayRequests += 1;
  }

  public recordReplayedDeliveries(count: number): void {
    this.replayedDeliveryCount += count;
  }

  public recordLiveDeliveries(count: number): void {
    this.liveDeliveryCount += count;
  }

  public recordDuplicateEvent(): void {
    this.duplicateEventCount += 1;
  }

  public recordGapRecovery(): void {
    this.gapRecoveryCount += 1;
  }

  public recordRedisReconnect(): void {
    this.redisReconnectCount += 1;
  }

  public setRedisConnected(connected: boolean): void {
    this.redisConnected = connected;
  }

  public recordSlowClientClosure(): void {
    this.slowClientClosures += 1;
  }

  public recordBroadcastDuration(durationMs: number): void {
    this.lastBroadcastDurationMs = durationMs;
    if (durationMs > this.maxBroadcastDurationMs) {
      this.maxBroadcastDurationMs = durationMs;
    }
  }

  public recordBufferedBytes(bytes: number): void {
    if (bytes > this.maxBufferedBytes) {
      this.maxBufferedBytes = bytes;
    }
  }

  public recordCommittedSeq(matchId: string, seq: number): void {
    const prev = this.lastCommittedSeqByMatch.get(matchId) ?? 0;
    if (seq > prev) {
      this.lastCommittedSeqByMatch.set(matchId, seq);
    }
  }

  public recordBroadcastSeq(matchId: string, seq: number): void {
    const prev = this.lastBroadcastSeqByMatch.get(matchId) ?? 0;
    if (seq > prev) {
      this.lastBroadcastSeqByMatch.set(matchId, seq);
    }
  }

  public recordReconciliationRun(): void {
    this.reconciliationRuns += 1;
  }

  public getSnapshot(): RealtimeMetricsSnapshot {
    let totalActive = 0;
    const activeObj: Record<string, number> = {};
    for (const [matchId, count] of this.activeConnectionsByMatch.entries()) {
      totalActive += count;
      activeObj[matchId] = count;
    }

    return {
      totalActiveConnections: totalActive,
      activeConnectionsByMatch: activeObj,
      totalSuccessfulConnections: this.totalSuccessfulConnections,
      totalDisconnections: this.totalDisconnections,
      abnormalDisconnections: this.abnormalDisconnections,
      replayRequests: this.replayRequests,
      replayedDeliveryCount: this.replayedDeliveryCount,
      liveDeliveryCount: this.liveDeliveryCount,
      duplicateEventCount: this.duplicateEventCount,
      gapRecoveryCount: this.gapRecoveryCount,
      redisReconnectCount: this.redisReconnectCount,
      slowClientClosures: this.slowClientClosures,
      lastBroadcastDurationMs: this.lastBroadcastDurationMs,
      maxBroadcastDurationMs: this.maxBroadcastDurationMs,
      maxBufferedBytes: this.maxBufferedBytes,
      lastCommittedSeqByMatch: Object.fromEntries(this.lastCommittedSeqByMatch.entries()),
      lastBroadcastSeqByMatch: Object.fromEntries(this.lastBroadcastSeqByMatch.entries()),
      redisConnected: this.redisConnected,
      reconciliationRuns: this.reconciliationRuns,
    };
  }
}

export const webSocketMetrics = new WebSocketMetricsCollector();
