import { z } from 'zod';
import type { RealtimeMatchEvent } from '../types/websocket.types.js';

const safeNonNegativeInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const safePositiveInt = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

export const ballEventScoreSnapshotSchema = z.object({
  runs: z.number().int().min(0),
  wickets: z.number().int().min(0).max(10),
  overs: z.string().min(1),
  legalBalls: z.number().int().min(0),
  runRate: z.number().min(0),
});

export const ballEventSchema = z.object({
  type: z.literal('ball'),
  matchId: z.string().min(1),
  seq: safePositiveInt,
  cycle: z.number().int().min(1),
  innings: z.number().int().min(1),
  over: z.number().int().min(1),
  ball: z.number().int().min(1).nullable(),
  deliveryNumber: z.number().int().min(1),
  displayBall: z.string().min(1),
  batsman: z.string().min(1),
  nonStriker: z.string().min(1),
  bowler: z.string().min(1),
  runs: z.number().int().min(0),
  runsOffBat: z.number().int().min(0),
  extras: z.number().int().min(0),
  extraType: z.string().min(1),
  isLegal: z.boolean(),
  isWicket: z.boolean(),
  wicketType: z.string().nullable(),
  dismissedPlayer: z.string().nullable(),
  fielder: z.string().nullable(),
  isFreeHit: z.boolean(),
  boundaryType: z.string().nullable(),
  matchPhase: z.string().nullable(),
  shotType: z.string().nullable(),
  shotDirection: z.string().nullable(),
  score: ballEventScoreSnapshotSchema,
  commentary: z.string().nullable(),
  commentaryStatus: z.string().min(1),
  commentarySource: z.enum(['ai', 'template']).nullable().optional(),
  commentaryVersion: z.number().int().min(0).optional(),
  commentaryModel: z.string().nullable().optional(),
  commentaryGeneratedAt: z.string().nullable().optional(),
  timestamp: z.string().min(1),
});

export const commentaryEventSchema = z.object({
  type: z.literal('commentary'),
  matchId: z.string().min(1),
  seq: safeNonNegativeInt,
  cycle: z.number().int().min(1).optional(),
  innings: z.number().int().min(1).optional(),
  ballId: z.string().optional(),
  version: z.number().int().min(1).optional(),
  text: z.string(),
  source: z.enum(['ai', 'template']).optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FALLBACK', 'FAILED']).optional(),
  model: z.string().nullable().optional(),
  generatedAt: z.string().nullable().optional(),
  timestamp: z.string().min(1),
});

export const chatBroadcastMessageSchema = z
  .object({
    id: z.string().min(1),
    chatSeq: safePositiveInt,
    user: z.object({
      id: z.string().min(1),
      name: z.string().min(1),
    }),
    text: z.string().min(1),
    replyTo: z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        text: z.string(),
      })
      .nullable(),
    createdAt: z.string().min(1),
    matchId: z.string().min(1).optional(),
  })
  .passthrough();

export const chatEventSchema = z.object({
  type: z.literal('chat'),
  matchId: z.string().min(1),
  message: chatBroadcastMessageSchema,
  timestamp: z.string().min(1),
});

export const leaderboardEventSchema = z.object({
  type: z.literal('leaderboard'),
  matchId: z.string().min(1),
  cycle: z.number().int().min(1).nullable().optional(),
  innings: z.number().int().min(1).max(2).optional(),
  over: z.number().int().min(1).optional(),
  revision: z.number().int().min(0).optional(),
  entries: z.array(z.record(z.unknown())),
  updatedAt: z.string().min(1).optional(),
  timestamp: z.string().min(1),
});

export const predictionResultEventSchema = z.object({
  type: z.literal('prediction_result'),
  matchId: z.string().min(1),
  innings: z.number().int().min(1),
  over: z.number().int().min(1),
  actualBucket: z.string().optional(),
  timestamp: z.string().min(1),
});

export const inningsEndEventSchema = z.object({
  type: z.literal('innings_end'),
  matchId: z.string().min(1),
  cycle: z.number().int().min(1),
  innings: z.number().int().min(1),
  runs: z.number().int().min(0),
  wickets: z.number().int().min(0),
  seq: safePositiveInt.optional(),
  timestamp: z.string().min(1),
});

export const matchStartEventSchema = z.object({
  type: z.literal('match_start'),
  matchId: z.string().min(1),
  cycle: z.number().int().min(1),
  seq: safePositiveInt.optional(),
  timestamp: z.string().min(1),
});

export const matchEndEventSchema = z.object({
  type: z.literal('match_end'),
  matchId: z.string().min(1),
  cycle: z.number().int().min(1),
  resultType: z.string().nullable().optional(),
  resultDescription: z.string().nullable().optional(),
  winnerTeamId: z.string().nullable().optional(),
  seq: safePositiveInt.optional(),
  timestamp: z.string().min(1),
});

export const summaryEventSchema = z.object({
  type: z.literal('summary'),
  matchId: z.string().min(1),
  cycle: z.number().int().min(1),
  innings: z.number().int().min(1),
  inningsId: z.string().uuid().optional(),
  version: z.number().int().min(1).optional(),
  sourceSeq: safePositiveInt.nullable().optional(),
  team: z.string().min(1).optional(),
  score: z
    .object({
      runs: z.number().int().min(0),
      wickets: z.number().int().min(0),
      overs: z.string().min(1),
    })
    .optional(),
  summary: z.string().optional(),
  highlights: z.array(z.string()).optional(),
  source: z.enum(['ai', 'template']).optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FALLBACK', 'FAILED']).optional(),
  model: z.string().nullable().optional(),
  generatedAt: z.string().nullable().optional(),
  timestamp: z.string().min(1),
});

export const presenceEventSchema = z.object({
  type: z.literal('presence'),
  matchId: z.string().min(1),
  connectedSessions: z.number().int().min(0).optional(),
  viewers: z.number().int().min(0).optional(),
  timestamp: z.string().min(1),
});

export const chatHiddenEventSchema = z.object({
  type: z.literal('chat_hidden'),
  matchId: z.string().min(1),
  messageId: z.string().uuid(),
  hiddenAt: z.string().min(1),
  timestamp: z.string().min(1),
});

export const realtimeMatchEventSchema = z.discriminatedUnion('type', [
  ballEventSchema,
  commentaryEventSchema,
  chatEventSchema,
  chatHiddenEventSchema,
  leaderboardEventSchema,
  predictionResultEventSchema,
  inningsEndEventSchema,
  matchStartEventSchema,
  matchEndEventSchema,
  summaryEventSchema,
  presenceEventSchema,
]);

export function parseRealtimeMatchEvent(raw: unknown): RealtimeMatchEvent | null {
  const parsed = realtimeMatchEventSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  if (parsed.data.type === 'presence') {
    const count = parsed.data.connectedSessions ?? parsed.data.viewers ?? 0;
    return {
      type: 'presence',
      matchId: parsed.data.matchId,
      connectedSessions: count,
      viewers: parsed.data.viewers ?? count,
      timestamp: parsed.data.timestamp,
    };
  }
  return parsed.data as RealtimeMatchEvent;
}

/**
 * Validates a raw WebSocket `since` cursor query parameter into a safe integer.
 */
export function parseWebSocketCursor(raw: unknown): number {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < 0) {
      throw new Error(`Invalid replay cursor: ${String(raw)}`);
    }
    return raw;
  }

  if (typeof raw === 'string') {
    if (!/^\d+$/.test(raw)) {
      throw new Error(`Invalid replay cursor string: "${raw}"`);
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new Error(`Replay cursor exceeds Number.MAX_SAFE_INTEGER: "${raw}"`);
    }
    return parsed;
  }

  throw new Error('Invalid replay cursor: expected a non-negative integer');
}
