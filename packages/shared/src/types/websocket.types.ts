import type { ChatMessageDto } from './chat.types.js';
import type { CommentarySourceType, CommentaryStatusType } from './commentary.types.js';

export type RealtimeExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';

export type RealtimeWicketType = 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET';

export type RealtimeCommentaryStatus =
  'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FALLBACK' | 'FAILED';

export type RealtimeMatchPhase = 'POWERPLAY' | 'MIDDLE' | 'DEATH';

export interface BallEventScoreSnapshot {
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
}

export interface BallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball: number | null;
  deliveryNumber: number;
  displayBall: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  runsOffBat: number;
  extras: number;
  extraType: RealtimeExtraType | string;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: RealtimeWicketType | string | null;
  dismissedPlayer: string | null;
  fielder: string | null;
  isFreeHit: boolean;
  boundaryType: string | null;
  matchPhase: RealtimeMatchPhase | string | null;
  shotType: string | null;
  shotDirection: string | null;
  score: BallEventScoreSnapshot;
  commentary: string | null;
  commentaryStatus: RealtimeCommentaryStatus | string;
  commentarySource?: CommentarySourceType | null;
  commentaryVersion?: number;
  commentaryModel?: string | null;
  commentaryGeneratedAt?: string | null;
  timestamp: string;
}

export interface CommentaryEvent {
  type: 'commentary';
  matchId: string;
  seq: number;
  cycle?: number;
  innings?: number;
  ballId?: string;
  version?: number;
  text: string;
  source?: CommentarySourceType;
  status?: CommentaryStatusType;
  model?: string | null;
  generatedAt?: string | null;
  timestamp: string;
}

export interface ChatEvent {
  type: 'chat';
  matchId: string;
  message: Omit<ChatMessageDto, 'matchId'> & { matchId?: string };
  timestamp: string;
}

export interface LeaderboardEvent {
  type: 'leaderboard';
  matchId: string;
  cycle?: number | null;
  innings?: number;
  over?: number;
  revision?: number;
  entries: Array<Record<string, unknown>>;
  updatedAt?: string;
  timestamp: string;
}

export interface PredictionResultEvent {
  type: 'prediction_result';
  matchId: string;
  innings: number;
  over: number;
  actualBucket?: string;
  timestamp: string;
}

export interface InningsEndEvent {
  type: 'innings_end';
  matchId: string;
  cycle: number;
  innings: number;
  runs: number;
  wickets: number;
  seq?: number;
  timestamp: string;
}

export interface MatchStartEvent {
  type: 'match_start';
  matchId: string;
  cycle: number;
  seq?: number;
  timestamp: string;
}

export interface MatchEndEvent {
  type: 'match_end';
  matchId: string;
  cycle: number;
  resultType?: string | null;
  resultDescription?: string | null;
  winnerTeamId?: string | null;
  seq?: number;
  timestamp: string;
}

export interface SummaryEvent {
  type: 'summary';
  matchId: string;
  cycle: number;
  innings: number;
  inningsId?: string;
  version?: number;
  sourceSeq?: number | null;
  team?: string;
  score?: {
    runs: number;
    wickets: number;
    overs: string;
  };
  summary?: string;
  highlights?: string[];
  source?: 'ai' | 'template';
  status?: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FALLBACK' | 'FAILED';
  model?: string | null;
  generatedAt?: string | null;
  timestamp: string;
}

export interface PresenceEvent {
  type: 'presence';
  matchId: string;
  connectedSessions: number;
  viewers?: number;
  timestamp: string;
}

export interface ChatHiddenEvent {
  type: 'chat_hidden';
  matchId: string;
  messageId: string;
  hiddenAt: string;
  timestamp: string;
}

export type RealtimeMatchEvent =
  | BallEvent
  | CommentaryEvent
  | ChatEvent
  | ChatHiddenEvent
  | LeaderboardEvent
  | PredictionResultEvent
  | InningsEndEvent
  | MatchStartEvent
  | MatchEndEvent
  | SummaryEvent
  | PresenceEvent;

export interface RealtimeMetricsSnapshot {
  totalActiveConnections: number;
  activeConnectionsByMatch: Record<string, number>;
  totalSuccessfulConnections: number;
  totalDisconnections: number;
  abnormalDisconnections: number;
  replayRequests: number;
  replayedDeliveryCount: number;
  liveDeliveryCount: number;
  duplicateEventCount: number;
  gapRecoveryCount: number;
  redisReconnectCount: number;
  slowClientClosures: number;
  lastBroadcastDurationMs: number;
  maxBroadcastDurationMs: number;
  maxBufferedBytes: number;
  lastCommittedSeqByMatch: Record<string, number>;
  lastBroadcastSeqByMatch: Record<string, number>;
  redisConnected: boolean;
  reconciliationRuns: number;
}
