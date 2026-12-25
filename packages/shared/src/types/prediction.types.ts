import type { PREDICTION_STATUSES } from '../constants/index.js';
import type { PredictionBucket } from './index.js';

export type PredictionStatus = (typeof PREDICTION_STATUSES)[number];

export interface SubmitPredictionRequest {
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface PredictionRecordView {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: PredictionStatus;
  points: number | null;
  actualBucket: PredictionBucket | null;
  actualRuns: number | null;
  voidReason: string | null;
  createdAt: string;
  lockedAt: string | null;
  scoredAt: string | null;
}

export interface SubmitPredictionResponse {
  prediction: PredictionRecordView;
  message: string;
}

export interface PredictionAvailabilityResponse {
  matchId: string;
  cycle: number | null;
  innings: number | null;
  currentOver: number | null;
  currentOverRemainingLegalBalls: number | null;
  availableOver: number | null;
  battingTeam: string | null;
  isOpen: boolean;
  currentSeq: number;
  buckets: readonly PredictionBucket[];
  reason?: string;
}

export interface UserPredictionHistoryResponse {
  matchId: string;
  cycle: number | null;
  predictions: PredictionRecordView[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface PersonalPredictionStatsResponse {
  matchId: string;
  cycle: number | null;
  totalPredictions: number;
  scoredPredictions: number;
  correctPredictions: number;
  adjacentPredictions: number;
  incorrectPredictions: number;
  pendingPredictions: number;
  voidPredictions: number;
  totalPoints: number;
  accuracy: number | null;
  currentStreak: number;
  bestStreak: number;
  rank: number | null;
}
