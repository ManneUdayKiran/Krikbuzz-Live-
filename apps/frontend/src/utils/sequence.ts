import type { BallEvent } from '@krikbuzz/shared';

export const MAX_CLIENT_RECENT_DELIVERIES = 150;
export const MAX_CLIENT_PENDING_EVENTS = 500;

export function insertBufferedBall(
  pending: Record<number, BallEvent>,
  ball: BallEvent,
  lastProcessedSeq: number,
): Record<number, BallEvent> {
  if (ball.seq <= lastProcessedSeq || pending[ball.seq]) {
    return pending;
  }

  const keys = Object.keys(pending);
  if (keys.length >= MAX_CLIENT_PENDING_EVENTS) {
    // Keep the earliest missing-horizon keys bounded cleanly.
    const next: Record<number, BallEvent> = { ...pending };
    const sorted = keys.map(Number).sort((a, b) => a - b);
    const highest = sorted[sorted.length - 1];
    if (highest !== undefined && ball.seq < highest) {
      delete next[highest];
      next[ball.seq] = ball;
    }
    return next;
  }

  return {
    ...pending,
    [ball.seq]: ball,
  };
}

export function appendRecentDeliveries(
  current: BallEvent[],
  incoming: BallEvent[],
  limit = MAX_CLIENT_RECENT_DELIVERIES,
): BallEvent[] {
  const bySeq = new Map<number, BallEvent>();
  for (const item of current) {
    bySeq.set(item.seq, item);
  }
  for (const item of incoming) {
    bySeq.set(item.seq, item);
  }
  const merged = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  if (merged.length <= limit) {
    return merged;
  }
  return merged.slice(merged.length - limit);
}
