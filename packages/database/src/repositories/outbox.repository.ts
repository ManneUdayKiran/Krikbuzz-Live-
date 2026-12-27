import type { OutboxEventType, Prisma } from '@prisma/client';
import { prisma } from '../client.js';
import type { DbClient } from '../utils/transaction.js';

/**
 * Only the real-time match event types owned by the Module 5 WebSocket outbox dispatcher.
 * Future worker queues (AI commentary, prediction scoring, innings summaries, push alerts)
 * consume their own event types independently.
 */
export const REALTIME_OUTBOX_EVENT_TYPES: readonly OutboxEventType[] = [
  'BALL_CREATED',
  'OVER_COMPLETED',
  'OVER_ABANDONED',
  'INNINGS_COMPLETED',
  'LEADERBOARD_UPDATED',
  'MATCH_COMPLETED',
  'MATCH_STARTED',
] as const;

export const PREDICTION_OUTBOX_EVENT_TYPES: readonly OutboxEventType[] = [
  'PREDICTION_SCORING_REQUESTED',
  'PREDICTION_VOID_REQUESTED',
] as const;

export const CHAT_OUTBOX_EVENT_TYPES: readonly OutboxEventType[] = [
  'CHAT_APPROVED',
  'CHAT_MESSAGE_HIDDEN',
] as const;

export const COMMENTARY_REQUESTED_EVENT_TYPES: readonly OutboxEventType[] = [
  'COMMENTARY_REQUESTED',
] as const;

export const COMMENTARY_GENERATED_EVENT_TYPES: readonly OutboxEventType[] = [
  'COMMENTARY_GENERATED',
] as const;

export const SUMMARY_REQUESTED_EVENT_TYPES: readonly OutboxEventType[] = [
  'SUMMARY_REQUESTED',
] as const;

export const SUMMARY_GENERATED_EVENT_TYPES: readonly OutboxEventType[] = [
  'SUMMARY_GENERATED',
] as const;

export const WICKET_NOTIFICATION_OUTBOX_EVENT_TYPES: readonly OutboxEventType[] = [
  'WICKET_NOTIFICATION_REQUESTED',
] as const;

export interface ClaimedOutboxEvent {
  id: string;
  matchId: string;
  eventType: OutboxEventType;
  aggregateId: string;
  idempotencyKey: string;
  seq: bigint | null;
  payload: Prisma.JsonValue;
  attempts: number;
  createdAt: Date;
}

interface RawClaimedOutboxRow {
  id: string;
  match_id: string;
  event_type: OutboxEventType;
  aggregate_id: string;
  idempotency_key: string;
  seq: bigint | null;
  payload: Prisma.JsonValue;
  attempts: number;
  created_at: Date;
}

export interface ClaimOutboxParams {
  workerId: string;
  batchSize: number;
  leaseMs: number;
  eventTypes?: readonly OutboxEventType[];
  client?: DbClient;
}

/**
 * Atomically claims a bounded batch of due realtime outbox events (plus stale expired leases)
 * using PostgreSQL `FOR UPDATE SKIP LOCKED` so concurrent workers never claim the same row
 * and `BALL_CREATED` events take priority over transition notifications.
 */
export async function claimPendingRealtimeOutboxEvents(
  params: ClaimOutboxParams,
): Promise<ClaimedOutboxEvent[]> {
  const client = params.client ?? prisma;
  const eventTypes = params.eventTypes ?? REALTIME_OUTBOX_EVENT_TYPES;
  if (eventTypes.length === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(params.batchSize, 500));
  const leaseSeconds = Math.max(1, Math.ceil(params.leaseMs / 1000));
  const typeStrings = eventTypes.map(String);

  const rows = await client.$queryRaw<RawClaimedOutboxRow[]>`
    WITH candidates AS (
      SELECT id
      FROM outbox_events
      WHERE event_type::text = ANY(${typeStrings}::text[])
        AND (
          (status IN ('PENDING', 'FAILED') AND available_at <= NOW())
          OR (status = 'PROCESSING' AND locked_at <= NOW() - make_interval(secs => ${leaseSeconds}))
        )
      ORDER BY
        CASE WHEN event_type = 'BALL_CREATED' THEN 0 ELSE 1 END ASC,
        available_at ASC,
        seq ASC NULLS LAST,
        created_at ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE outbox_events AS o
    SET status = 'PROCESSING',
        locked_by = ${params.workerId},
        locked_at = NOW(),
        attempts = o.attempts + 1,
        updated_at = NOW()
    FROM candidates
    WHERE o.id = candidates.id
    RETURNING
      o.id,
      o.match_id,
      o.event_type,
      o.aggregate_id,
      o.idempotency_key,
      o.seq,
      o.payload,
      o.attempts,
      o.created_at
  `;

  return rows.map((row) => ({
    id: row.id,
    matchId: row.match_id,
    eventType: row.event_type,
    aggregateId: row.aggregate_id,
    idempotencyKey: row.idempotency_key,
    seq: row.seq,
    payload: row.payload,
    attempts: row.attempts,
    createdAt: row.created_at,
  }));
}

export async function claimPendingPredictionOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: PREDICTION_OUTBOX_EVENT_TYPES,
  });
}

/**
 * Dedicated CHAT_APPROVED outbox claim queue so high-volume fan chat bursts never starve
 * latency-critical BALL_CREATED delivery dispatchers.
 */
export async function claimPendingChatOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: CHAT_OUTBOX_EVENT_TYPES,
  });
}

export async function claimPendingCommentaryRequestOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: COMMENTARY_REQUESTED_EVENT_TYPES,
  });
}

export async function claimPendingCommentaryGeneratedOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: COMMENTARY_GENERATED_EVENT_TYPES,
  });
}

export async function claimPendingSummaryRequestOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: SUMMARY_REQUESTED_EVENT_TYPES,
  });
}

export async function claimPendingSummaryGeneratedOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: SUMMARY_GENERATED_EVENT_TYPES,
  });
}

export async function claimPendingWicketNotificationOutboxEvents(
  params: Omit<ClaimOutboxParams, 'eventTypes'>,
): Promise<ClaimedOutboxEvent[]> {
  return claimPendingRealtimeOutboxEvents({
    ...params,
    eventTypes: WICKET_NOTIFICATION_OUTBOX_EVENT_TYPES,
  });
}

/**
 * Ownership-safe publication completion: only succeeds if this worker still holds the active lease.
 */
export async function markOutboxEventPublished(
  eventId: string,
  workerId: string,
  client: DbClient = prisma,
): Promise<boolean> {
  const updatedCount = await client.$executeRaw`
    UPDATE outbox_events
    SET status = 'PUBLISHED',
        published_at = NOW(),
        locked_by = NULL,
        locked_at = NULL,
        last_error = NULL,
        updated_at = NOW()
    WHERE id = ${eventId}::uuid
      AND status = 'PROCESSING'
      AND locked_by = ${workerId}
  `;

  return Number(updatedCount) > 0;
}

/**
 * Ownership-safe retry scheduling using bounded exponential backoff while keeping `available_at`
 * indexed for subsequent reclaim passes.
 */
export async function scheduleOutboxEventRetry(params: {
  eventId: string;
  workerId: string;
  errorMessage: string;
  retryDelayMs: number;
  client?: DbClient;
}): Promise<boolean> {
  const client = params.client ?? prisma;
  const delaySeconds = Math.max(0.05, params.retryDelayMs / 1000);
  const safeError = params.errorMessage.slice(0, 1000);

  const updatedCount = await client.$executeRaw`
    UPDATE outbox_events
    SET status = 'FAILED',
        available_at = NOW() + make_interval(secs => ${delaySeconds}),
        locked_by = NULL,
        locked_at = NULL,
        last_error = ${safeError},
        updated_at = NOW()
    WHERE id = ${params.eventId}::uuid
      AND status = 'PROCESSING'
      AND locked_by = ${params.workerId}
  `;

  return Number(updatedCount) > 0;
}
