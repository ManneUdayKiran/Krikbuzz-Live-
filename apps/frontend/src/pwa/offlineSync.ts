import type { BallEvent } from '@krikbuzz/shared';
import type { MatchSnapshotResponse } from '../services/matchApi';
import { useMatchStore } from '../stores/matchStore';
import {
  getOfflineMatchSnapshot,
  getOfflineRecentDeliveries,
  saveMatchSnapshotOffline,
  saveRecentDeliveriesOffline,
} from './offlineDatabase';

let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let latestQueuedMatchId: string | null = null;

function buildSnapshotFromStoreState(matchId: string): MatchSnapshotResponse | null {
  const s = useMatchStore.getState();
  if (s.matchId !== matchId || !s.battingTeam || !s.bowlingTeam) {
    return null;
  }
  return {
    id: s.matchId,
    title: s.matchTitle || `${s.battingTeam.name} vs ${s.bowlingTeam.name}`,
    format: s.format || 'T20',
    oversPerInnings: s.oversPerInnings,
    ballsPerOver: s.ballsPerOver,
    status: 'live',
    cycle: s.currentCycle,
    innings: s.currentInnings,
    currentSeq: s.lastProcessedSeq,
    battingTeam: s.battingTeam,
    bowlingTeam: s.bowlingTeam,
    firstInningsSummary: s.firstInningsSummary,
    score: {
      runs: s.score,
      wickets: s.wickets,
      overs: s.overs,
      legalBalls: s.legalBalls,
      runRate: s.runRate,
    },
    target: s.target,
    remainingRuns: s.remainingRuns,
    remainingBalls: s.remainingBalls,
    requiredRunRate: s.requiredRunRate,
    matchPhase: s.matchPhase,
    freeHitPending: s.freeHitPending,
    currentOver:
      s.currentOverNumber !== null
        ? {
            id: 'offline-over',
            overNumber: s.currentOverNumber,
            status: 'IN_PROGRESS',
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            totalDeliveries: 0,
          }
        : null,
    striker: s.striker
      ? {
          id: s.striker.id ?? 'striker',
          name: s.striker.name,
          shortName: s.striker.shortName ?? s.striker.name,
        }
      : null,
    nonStriker: s.nonStriker
      ? {
          id: s.nonStriker.id ?? 'non-striker',
          name: s.nonStriker.name,
          shortName: s.nonStriker.shortName ?? s.nonStriker.name,
        }
      : null,
    bowler: s.bowler
      ? {
          id: s.bowler.id ?? 'bowler',
          name: s.bowler.name,
          shortName: s.bowler.shortName ?? s.bowler.name,
        }
      : null,
    strikerStats: s.strikerStats,
    nonStrikerStats: s.nonStrikerStats,
    bowlerStats: s.bowlerStats,
    partnership: s.partnership,
    currentOverDeliveries: s.currentOverDeliveries,
    recentBalls: s.recentDeliveries,
    latestCompletedCycle: s.latestResultDescription
      ? {
          cycleNumber: Math.max(1, (s.currentCycle ?? 1) - 1),
          resultType: null,
          resultDescription: s.latestResultDescription,
          winnerTeamId: null,
        }
      : null,
  };
}

export async function persistCurrentStoreSnapshotNow(matchId: string): Promise<void> {
  const s = useMatchStore.getState();
  if (s.matchId !== matchId || s.lastProcessedSeq <= 0 || s.currentCycle === null) {
    return;
  }
  const snapshot = buildSnapshotFromStoreState(matchId);
  if (!snapshot) {
    return;
  }
  await Promise.all([
    saveMatchSnapshotOffline({
      matchId,
      cycle: s.currentCycle,
      innings: s.currentInnings ?? 1,
      lastProcessedSeq: s.lastProcessedSeq,
      snapshot,
    }),
    saveRecentDeliveriesOffline({
      matchId,
      cycle: s.currentCycle,
      lastProcessedSeq: s.lastProcessedSeq,
      deliveries: s.recentDeliveries,
    }),
  ]);
}

/**
 * Batches high-frequency WebSocket ball persistence onto IndexedDB off the critical render tick.
 */
export function scheduleOfflineSnapshotSync(matchId: string): void {
  latestQueuedMatchId = matchId;
  if (pendingTimer !== null) {
    return;
  }
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    const id = latestQueuedMatchId;
    if (id) {
      void persistCurrentStoreSnapshotNow(id);
    }
  }, 450);
}

export async function hydrateStoreFromOfflineStorage(matchId: string): Promise<{
  hydrated: boolean;
  savedAt: string | null;
  lastProcessedSeq: number;
}> {
  const snapRecord = await getOfflineMatchSnapshot(matchId);
  if (!snapRecord) {
    return { hydrated: false, savedAt: null, lastProcessedSeq: 0 };
  }

  const deliveriesRec = await getOfflineRecentDeliveries(matchId, snapRecord.cycle);
  const currentSeq = useMatchStore.getState().lastProcessedSeq;
  if (useMatchStore.getState().matchId === matchId && currentSeq > snapRecord.lastProcessedSeq) {
    return {
      hydrated: false,
      savedAt: snapRecord.savedAt,
      lastProcessedSeq: currentSeq,
    };
  }

  const mergedBalls: BallEvent[] =
    deliveriesRec && deliveriesRec.deliveries.length > 0
      ? deliveriesRec.deliveries
      : (snapRecord.snapshot.recentBalls ?? []);

  useMatchStore.getState().initializeSnapshot({
    ...snapRecord.snapshot,
    recentBalls: mergedBalls,
  });

  return {
    hydrated: true,
    savedAt: snapRecord.savedAt,
    lastProcessedSeq: snapRecord.lastProcessedSeq,
  };
}
