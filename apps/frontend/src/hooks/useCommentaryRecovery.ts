import { useCallback, useEffect, useRef } from 'react';
import { COMMENTARY_RECOVERY_BATCH_MAX } from '@krikbuzz/shared';
import { fetchCommentaryRange } from '../services/matchApi';
import { useMatchStore } from '../stores/matchStore';

/**
 * Coalesces missed commentary recovery across visible/recent deliveries when:
 * - WebSocket transitions back to CONNECTED after a disconnection
 * - Browser window returns to focus
 * - Recent deliveries remain PENDING/FALLBACK beyond a short maturity window
 */
export function useCommentaryRecovery(matchId: string) {
  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const recentDeliveries = useMatchStore((s) => s.recentDeliveries);
  const applyCommentaryBatch = useMatchStore((s) => s.applyCommentaryBatch);

  const prevStatusRef = useRef(connectionStatus);
  const inFlightRef = useRef(false);

  const reconcileRange = useCallback(async () => {
    if (inFlightRef.current) return;
    const deliveries = useMatchStore.getState().recentDeliveries;
    if (deliveries.length === 0) return;

    const candidates = deliveries.filter(
      (b) =>
        b.commentaryStatus === 'PENDING' ||
        b.commentaryStatus === 'PROCESSING' ||
        b.commentaryStatus === 'FAILED' ||
        b.commentaryStatus === 'FALLBACK',
    );
    if (candidates.length === 0) return;

    let minSeq = candidates[0]!.seq;
    let maxSeq = candidates[0]!.seq;
    for (const c of candidates) {
      if (c.seq < minSeq) minSeq = c.seq;
      if (c.seq > maxSeq) maxSeq = c.seq;
    }

    if (maxSeq - minSeq + 1 > COMMENTARY_RECOVERY_BATCH_MAX) {
      minSeq = Math.max(1, maxSeq - COMMENTARY_RECOVERY_BATCH_MAX + 1);
    }

    inFlightRef.current = true;
    try {
      const res = await fetchCommentaryRange(matchId, minSeq, maxSeq);
      applyCommentaryBatch(matchId, res.commentaries);
    } catch {
      // Transient recovery failures are retried cleanly on next reconnect/focus/interval
    } finally {
      inFlightRef.current = false;
    }
  }, [matchId, applyCommentaryBatch]);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = connectionStatus;

    const wasOffline =
      prev === 'RECONNECTING' || prev === 'OFFLINE' || prev === 'ERROR' || prev === 'CLOSED';
    if (wasOffline && connectionStatus === 'CONNECTED') {
      void reconcileRange();
    }
  }, [connectionStatus, reconcileRange]);

  useEffect(() => {
    const onFocus = () => {
      if (useMatchStore.getState().connectionStatus === 'CONNECTED') {
        void reconcileRange();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reconcileRange]);

  useEffect(() => {
    const hasPendingOlderThan6s = recentDeliveries.some((b) => {
      if (b.commentaryStatus !== 'PENDING' && b.commentaryStatus !== 'PROCESSING') {
        return false;
      }
      const age = Date.now() - Date.parse(b.timestamp);
      return Number.isFinite(age) && age > 6_000;
    });

    if (!hasPendingOlderThan6s) {
      return;
    }

    const timer = setTimeout(() => {
      void reconcileRange();
    }, 8_000);
    return () => clearTimeout(timer);
  }, [recentDeliveries, reconcileRange]);
}
