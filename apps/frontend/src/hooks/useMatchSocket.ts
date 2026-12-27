import { useCallback, useEffect } from 'react';
import {
  hydrateStoreFromOfflineStorage,
  persistCurrentStoreSnapshotNow,
  scheduleOfflineSnapshotSync,
} from '../pwa/offlineSync';
import { fetchMatchBallsSince, fetchMatchSnapshot } from '../services/matchApi';
import { MatchWebSocketClient } from '../services/matchWebSocket';
import { useChatStore } from '../stores/chatStore';
import { useMatchStore } from '../stores/matchStore';
import { getBrowserOnlineStatus } from './useOnlineStatus';

interface SharedMatchConnectionEntry {
  client: MatchWebSocketClient;
  refCount: number;
  recoveryInFlight: boolean;
  snapshotInFlight: boolean;
  disposed: boolean;
  teardownTimer: ReturnType<typeof setTimeout> | null;
}

const activeConnections = new Map<string, SharedMatchConnectionEntry>();

async function runGapRecovery(matchId: string, entry: SharedMatchConnectionEntry): Promise<void> {
  if (entry.recoveryInFlight || entry.disposed) {
    return;
  }
  entry.recoveryInFlight = true;
  useMatchStore.getState().startRecovery();

  try {
    const since = useMatchStore.getState().lastProcessedSeq;
    const response = await fetchMatchBallsSince(matchId, since);
    if (entry.disposed) {
      return;
    }
    useMatchStore.getState().completeRecovery(matchId, response.balls);
    useMatchStore.getState().setOfflineState(false, new Date().toISOString());
    scheduleOfflineSnapshotSync(matchId);
  } catch (err) {
    if (!entry.disposed) {
      useMatchStore
        .getState()
        .failRecovery(err instanceof Error ? err.message : 'Failed to recover missed deliveries');
    }
  } finally {
    entry.recoveryInFlight = false;
  }
}

async function refreshAuthoritativeSnapshot(
  matchId: string,
  entry: SharedMatchConnectionEntry,
): Promise<void> {
  if (entry.snapshotInFlight || entry.disposed) {
    return;
  }
  entry.snapshotInFlight = true;

  try {
    const snapshot = await fetchMatchSnapshot(matchId);
    if (entry.disposed) {
      return;
    }
    useMatchStore.getState().initializeSnapshot(snapshot);
    useMatchStore.getState().setOfflineState(false, new Date().toISOString());
    void persistCurrentStoreSnapshotNow(matchId);
  } catch {
    // Next delivery or manual retry will resync cleanly.
  } finally {
    entry.snapshotInFlight = false;
  }
}

function acquireMatchConnection(matchId: string): SharedMatchConnectionEntry {
  const existing = activeConnections.get(matchId);
  if (existing) {
    if (existing.teardownTimer !== null) {
      clearTimeout(existing.teardownTimer);
      existing.teardownTimer = null;
    }
    existing.refCount += 1;
    existing.disposed = false;
    return existing;
  }

  const entry: SharedMatchConnectionEntry = {
    client: new MatchWebSocketClient({
      getSinceCursor: () => useMatchStore.getState().lastProcessedSeq,
    }),
    refCount: 1,
    recoveryInFlight: false,
    snapshotInFlight: false,
    disposed: false,
    teardownTimer: null,
  };

  entry.client.subscribe({
    onStatusChange: (update) => {
      if (entry.disposed) {
        return;
      }
      if (!getBrowserOnlineStatus()) {
        useMatchStore.getState().setConnectionStatus('OFFLINE', 'Browser is offline', 0);
        useMatchStore.getState().setOfflineState(true);
        return;
      }
      useMatchStore
        .getState()
        .setConnectionStatus(update.state, update.reason ?? null, update.reconnectAttempt);
      if (update.state === 'CONNECTED') {
        useMatchStore.getState().setOfflineState(false);
        scheduleOfflineSnapshotSync(matchId);
      }
    },
    onError: (message) => {
      if (!entry.disposed) {
        useMatchStore.getState().setError(message);
      }
    },
    onEvent: (event) => {
      if (entry.disposed) {
        return;
      }

      if (event.type !== 'ball') {
        if (event.type === 'chat') {
          useChatStore.getState().receiveWebSocketChat(event.matchId, {
            id: event.message.id,
            matchId: event.matchId,
            chatSeq: event.message.chatSeq,
            user: event.message.user,
            text: event.message.text,
            replyTo: event.message.replyTo,
            createdAt: event.message.createdAt,
          });
        } else if (event.type === 'chat_hidden') {
          useChatStore.getState().hideWebSocketChat(event.matchId, event.messageId);
        } else if (event.type === 'presence') {
          useChatStore
            .getState()
            .setConnectedSessions(event.matchId, event.connectedSessions ?? event.viewers ?? null);
        }

        useMatchStore.getState().applyNonBallEvent(event);
        if (useMatchStore.getState().needsSnapshotRefresh) {
          void refreshAuthoritativeSnapshot(matchId, entry);
        }
        return;
      }

      const result = useMatchStore.getState().applyBall(event, { isLive: true });
      if (result.action === 'applied') {
        useMatchStore.getState().setOfflineState(false, new Date().toISOString());
        scheduleOfflineSnapshotSync(matchId);
      } else if (result.action === 'gap') {
        void runGapRecovery(matchId, entry);
      }
      if (useMatchStore.getState().needsSnapshotRefresh) {
        void refreshAuthoritativeSnapshot(matchId, entry);
      }
    },
  });

  activeConnections.set(matchId, entry);

  void (async () => {
    if (!getBrowserOnlineStatus()) {
      const offline = await hydrateStoreFromOfflineStorage(matchId);
      if (entry.disposed) return;
      if (offline.hydrated) {
        useMatchStore.getState().setOfflineState(true, offline.savedAt);
        useMatchStore
          .getState()
          .setConnectionStatus('OFFLINE', 'Viewing saved offline snapshot', 0);
      } else {
        useMatchStore.getState().setOfflineState(true, null);
        useMatchStore.getState().setConnectionStatus('OFFLINE', 'You are offline', 0);
      }
      return;
    }

    try {
      const snapshot = await fetchMatchSnapshot(matchId);
      if (entry.disposed) {
        return;
      }
      useMatchStore.getState().initializeSnapshot(snapshot);
      useMatchStore.getState().setOfflineState(false, new Date().toISOString());
      void persistCurrentStoreSnapshotNow(matchId);
      entry.client.connect(matchId, snapshot.currentSeq);
    } catch (err) {
      if (entry.disposed) {
        return;
      }
      const offline = await hydrateStoreFromOfflineStorage(matchId);
      if (entry.disposed) return;
      if (offline.hydrated) {
        useMatchStore.getState().setOfflineState(true, offline.savedAt);
        useMatchStore
          .getState()
          .setConnectionStatus(
            getBrowserOnlineStatus() ? 'RECONNECTING' : 'OFFLINE',
            'Showing locally saved snapshot',
            0,
          );
        if (getBrowserOnlineStatus()) {
          entry.client.connect(matchId, offline.lastProcessedSeq);
        }
        return;
      }

      const message = err instanceof Error ? err.message : 'Unable to load match snapshot';
      useMatchStore.getState().setError(message);
      useMatchStore
        .getState()
        .setConnectionStatus(getBrowserOnlineStatus() ? 'ERROR' : 'OFFLINE', message);
    }
  })();

  return entry;
}

function releaseMatchConnection(matchId: string, entry: SharedMatchConnectionEntry): void {
  entry.refCount = Math.max(0, entry.refCount - 1);
  if (entry.refCount > 0) {
    return;
  }

  // Defer teardown across React Strict Mode synchronous unmount -> remount cycle.
  entry.teardownTimer = setTimeout(() => {
    entry.teardownTimer = null;
    if (entry.refCount > 0) {
      return;
    }
    entry.disposed = true;
    entry.client.disconnect();
    activeConnections.delete(matchId);
  }, 50);
}

export function useMatchSocket(matchId: string) {
  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const isRecovering = useMatchStore((s) => s.isRecovering);
  const lastProcessedSeq = useMatchStore((s) => s.lastProcessedSeq);
  const error = useMatchStore((s) => s.error);

  useEffect(() => {
    const entry = acquireMatchConnection(matchId);

    const onBrowserOffline = () => {
      entry.client.disconnect();
      useMatchStore.getState().setOfflineState(true);
      useMatchStore.getState().setConnectionStatus('OFFLINE', 'Browser is offline', 0);
    };

    const onBrowserOnline = () => {
      const s = useMatchStore.getState();
      useMatchStore.getState().setConnectionStatus('RECONNECTING', 'Reconnecting...', 0);
      if (s.matchId === matchId && s.lastProcessedSeq > 0) {
        entry.client.connect(matchId, s.lastProcessedSeq);
        void refreshAuthoritativeSnapshot(matchId, entry);
      } else {
        void refreshAuthoritativeSnapshot(matchId, entry).then(() => {
          const seq = useMatchStore.getState().lastProcessedSeq;
          entry.client.connect(matchId, seq);
        });
      }
    };

    window.addEventListener('offline', onBrowserOffline);
    window.addEventListener('online', onBrowserOnline);

    return () => {
      window.removeEventListener('offline', onBrowserOffline);
      window.removeEventListener('online', onBrowserOnline);
      releaseMatchConnection(matchId, entry);
    };
  }, [matchId]);

  const retryConnection = useCallback(async () => {
    const entry = activeConnections.get(matchId);
    if (!entry) {
      return;
    }

    const currentState = useMatchStore.getState();
    if (currentState.matchId !== matchId || currentState.lastProcessedSeq === 0) {
      try {
        const snapshot = await fetchMatchSnapshot(matchId);
        useMatchStore.getState().initializeSnapshot(snapshot);
        entry.client.connect(matchId, snapshot.currentSeq);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reconnect';
        useMatchStore.getState().setError(msg);
        useMatchStore.getState().setConnectionStatus('ERROR', msg);
      }
      return;
    }

    entry.client.reconnect(currentState.lastProcessedSeq);
  }, [matchId]);

  return {
    connectionStatus,
    isConnected: connectionStatus === 'CONNECTED',
    isRecovering,
    lastProcessedSeq,
    error,
    retryConnection,
  };
}
