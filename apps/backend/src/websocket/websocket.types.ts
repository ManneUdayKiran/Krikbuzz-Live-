import type WebSocket from 'ws';
import type { BallEvent, RealtimeMatchEvent } from '@krikbuzz/shared';

export type ServerConnectionState = 'CONNECTING' | 'REPLAYING' | 'LIVE' | 'CLOSING' | 'CLOSED';

export interface ReplayTestHooks {
  afterBatch?: (batchIndex: number, sentEvents: BallEvent[]) => Promise<void>;
  beforeFinalTransition?: () => Promise<void>;
}

export interface ClientConnection {
  readonly connectionId: string;
  readonly socket: WebSocket;
  readonly matchId: string;
  readonly sinceCursor: number;
  readonly connectedAt: number;
  readonly generation: number;
  replayState: ServerConnectionState;
  lastEnqueuedSeq: number;
  replayHighWatermark: number;
  pendingLiveEvents: BallEvent[];
  isAlive: boolean;
  lastPongAt: number;
  lastActivityAt: number;
  bufferedBytes: number;
  aborted: boolean;
}

export interface WebSocketServerConfig {
  wsPath: string;
  heartbeatIntervalMs: number;
  maxBufferedBytes: number;
  replayBatchSize: number;
  maxPendingEvents: number;
  reconciliationIntervalMs: number;
  maxPayloadBytes: number;
  redisChannelPrefix: string;
  allowedOrigins: string[];
  enablePresenceBroadcast?: boolean;
  replayTestHooks?: ReplayTestHooks;
}

export interface MatchWatermark {
  exists: boolean;
  currentSeq: number;
  ballsPerOver: number;
}

export interface BallRangeResult {
  events: BallEvent[];
  lastSeq: number;
  hasMore: boolean;
}

export interface RealtimeMatchDataSource {
  getMatchWatermark(matchId: string): Promise<MatchWatermark>;
  getBallsInRange(params: {
    matchId: string;
    afterSeq: number;
    upToSeq: number;
    batchSize: number;
    ballsPerOver?: number;
  }): Promise<BallRangeResult>;
  getBatchWatermarks(
    matchIds: string[],
  ): Promise<Map<string, { currentSeq: number; ballsPerOver: number }>>;
}

export interface RealtimeEventBus {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  onEvent(handler: (matchId: string, event: RealtimeMatchEvent) => void): () => void;
  onReconnect(handler: () => void): () => void;
}
