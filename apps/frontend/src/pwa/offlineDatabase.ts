import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BallEvent, InningsSummaryDto } from '@krikbuzz/shared';
import {
  OFFLINE_DB_NAME,
  OFFLINE_DB_VERSION,
  OFFLINE_MAX_DELIVERIES_PER_MATCH,
} from '@krikbuzz/shared';
import type {
  MatchInfoResponse,
  MatchScorecardResponse,
  MatchSnapshotResponse,
} from '../services/matchApi';

export interface StoredMatchSnapshotRecord {
  matchId: string;
  cycle: number;
  innings: number;
  lastProcessedSeq: number;
  savedAt: string;
  snapshot: MatchSnapshotResponse;
  schemaVersion: number;
}

export interface StoredScorecardRecord {
  key: string;
  matchId: string;
  cycle: number;
  lastProcessedSeq: number;
  savedAt: string;
  scorecard: MatchScorecardResponse;
  schemaVersion: number;
}

export interface StoredDeliveriesRecord {
  key: string;
  matchId: string;
  cycle: number;
  lastProcessedSeq: number;
  savedAt: string;
  deliveries: BallEvent[];
  schemaVersion: number;
}

export interface StoredInningsSummaryRecord {
  key: string;
  matchId: string;
  cycle: number;
  innings: number;
  savedAt: string;
  summary: InningsSummaryDto;
  schemaVersion: number;
}

export interface StoredMatchMetadataRecord {
  matchId: string;
  savedAt: string;
  info: MatchInfoResponse;
  schemaVersion: number;
}

export interface OfflinePreferenceRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

interface KrikbuzzOfflineDbSchema extends DBSchema {
  matchSnapshots: {
    key: string;
    value: StoredMatchSnapshotRecord;
  };
  scorecards: {
    key: string;
    value: StoredScorecardRecord;
    indexes: { 'by-match': string };
  };
  recentDeliveries: {
    key: string;
    value: StoredDeliveriesRecord;
    indexes: { 'by-match': string };
  };
  inningsSummaries: {
    key: string;
    value: StoredInningsSummaryRecord;
    indexes: { 'by-match': string };
  };
  matchMetadata: {
    key: string;
    value: StoredMatchMetadataRecord;
  };
  offlinePreferences: {
    key: string;
    value: OfflinePreferenceRecord;
  };
}

const MAX_RETAINED_CYCLES_PER_MATCH = 5;

let dbPromise: Promise<IDBPDatabase<KrikbuzzOfflineDbSchema> | null> | null = null;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

export async function getOfflineDb(): Promise<IDBPDatabase<KrikbuzzOfflineDbSchema> | null> {
  if (!isIndexedDbAvailable()) {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<KrikbuzzOfflineDbSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('matchSnapshots')) {
          db.createObjectStore('matchSnapshots', { keyPath: 'matchId' });
        }
        if (!db.objectStoreNames.contains('scorecards')) {
          const scStore = db.createObjectStore('scorecards', { keyPath: 'key' });
          scStore.createIndex('by-match', 'matchId');
        }
        if (!db.objectStoreNames.contains('recentDeliveries')) {
          const delStore = db.createObjectStore('recentDeliveries', { keyPath: 'key' });
          delStore.createIndex('by-match', 'matchId');
        }
        if (!db.objectStoreNames.contains('inningsSummaries')) {
          const sumStore = db.createObjectStore('inningsSummaries', { keyPath: 'key' });
          sumStore.createIndex('by-match', 'matchId');
        }
        if (!db.objectStoreNames.contains('matchMetadata')) {
          db.createObjectStore('matchMetadata', { keyPath: 'matchId' });
        }
        if (!db.objectStoreNames.contains('offlinePreferences')) {
          db.createObjectStore('offlinePreferences', { keyPath: 'key' });
        }
      },
    }).catch(() => {
      dbPromise = null;
      return null;
    });
  }
  return dbPromise;
}

function toJsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))) as T;
}

/**
 * Persists authoritative match snapshot only if `(cycle, seq)` is at least as fresh as stored state.
 */
export async function saveMatchSnapshotOffline(params: {
  matchId: string;
  cycle: number;
  innings: number;
  lastProcessedSeq: number;
  snapshot: MatchSnapshotResponse;
}): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;

    const existing = await db.get('matchSnapshots', params.matchId);
    if (
      existing &&
      existing.schemaVersion === OFFLINE_DB_VERSION &&
      (existing.cycle > params.cycle ||
        (existing.cycle === params.cycle && existing.lastProcessedSeq > params.lastProcessedSeq))
    ) {
      return false;
    }

    const sanitizedSnapshot = toJsonSafe(params.snapshot);
    await db.put('matchSnapshots', {
      matchId: params.matchId,
      cycle: params.cycle,
      innings: params.innings,
      lastProcessedSeq: params.lastProcessedSeq,
      savedAt: new Date().toISOString(),
      snapshot: sanitizedSnapshot,
      schemaVersion: OFFLINE_DB_VERSION,
    });
    return true;
  } catch {
    return false;
  }
}

export async function getOfflineMatchSnapshot(
  matchId: string,
): Promise<StoredMatchSnapshotRecord | null> {
  try {
    const db = await getOfflineDb();
    if (!db) return null;
    const rec = await db.get('matchSnapshots', matchId);
    if (!rec || rec.schemaVersion !== OFFLINE_DB_VERSION || !rec.snapshot) {
      return null;
    }
    return rec;
  } catch {
    return null;
  }
}

export async function saveScorecardOffline(params: {
  matchId: string;
  cycle: number;
  lastProcessedSeq: number;
  scorecard: MatchScorecardResponse;
}): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;
    const key = `${params.matchId}:${params.cycle}`;
    const existing = await db.get('scorecards', key);
    if (
      existing &&
      existing.schemaVersion === OFFLINE_DB_VERSION &&
      existing.lastProcessedSeq > params.lastProcessedSeq
    ) {
      return false;
    }

    await db.put('scorecards', {
      key,
      matchId: params.matchId,
      cycle: params.cycle,
      lastProcessedSeq: params.lastProcessedSeq,
      savedAt: new Date().toISOString(),
      scorecard: toJsonSafe(params.scorecard),
      schemaVersion: OFFLINE_DB_VERSION,
    });

    // Bounded cycle eviction
    const allForMatch = await db.getAllFromIndex('scorecards', 'by-match', params.matchId);
    if (allForMatch.length > MAX_RETAINED_CYCLES_PER_MATCH) {
      const sorted = [...allForMatch].sort((a, b) => b.cycle - a.cycle);
      const toDelete = sorted.slice(MAX_RETAINED_CYCLES_PER_MATCH);
      await Promise.all(toDelete.map((item) => db.delete('scorecards', item.key)));
    }
    return true;
  } catch {
    return false;
  }
}

export async function getOfflineScorecard(
  matchId: string,
  cycle?: number,
): Promise<StoredScorecardRecord | null> {
  try {
    const db = await getOfflineDb();
    if (!db) return null;

    if (cycle !== undefined) {
      const rec = await db.get('scorecards', `${matchId}:${cycle}`);
      return rec && rec.schemaVersion === OFFLINE_DB_VERSION && rec.scorecard ? rec : null;
    }

    const all = await db.getAllFromIndex('scorecards', 'by-match', matchId);
    const valid = all.filter((r) => r.schemaVersion === OFFLINE_DB_VERSION && r.scorecard);
    if (valid.length === 0) return null;
    valid.sort((a, b) => b.cycle - a.cycle || b.lastProcessedSeq - a.lastProcessedSeq);
    return valid[0] ?? null;
  } catch {
    return null;
  }
}

export async function saveRecentDeliveriesOffline(params: {
  matchId: string;
  cycle: number;
  lastProcessedSeq: number;
  deliveries: BallEvent[];
}): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;
    const key = `${params.matchId}:${params.cycle}`;
    const existing = await db.get('recentDeliveries', key);
    if (
      existing &&
      existing.schemaVersion === OFFLINE_DB_VERSION &&
      existing.lastProcessedSeq > params.lastProcessedSeq
    ) {
      return false;
    }

    const bounded = [...params.deliveries]
      .sort((a, b) => b.seq - a.seq)
      .slice(0, OFFLINE_MAX_DELIVERIES_PER_MATCH);

    await db.put('recentDeliveries', {
      key,
      matchId: params.matchId,
      cycle: params.cycle,
      lastProcessedSeq: params.lastProcessedSeq,
      savedAt: new Date().toISOString(),
      deliveries: toJsonSafe(bounded),
      schemaVersion: OFFLINE_DB_VERSION,
    });

    const allForMatch = await db.getAllFromIndex('recentDeliveries', 'by-match', params.matchId);
    if (allForMatch.length > MAX_RETAINED_CYCLES_PER_MATCH) {
      const sorted = [...allForMatch].sort((a, b) => b.cycle - a.cycle);
      await Promise.all(
        sorted
          .slice(MAX_RETAINED_CYCLES_PER_MATCH)
          .map((item) => db.delete('recentDeliveries', item.key)),
      );
    }
    return true;
  } catch {
    return false;
  }
}

export async function getOfflineRecentDeliveries(
  matchId: string,
  cycle?: number,
): Promise<StoredDeliveriesRecord | null> {
  try {
    const db = await getOfflineDb();
    if (!db) return null;
    if (cycle !== undefined) {
      const rec = await db.get('recentDeliveries', `${matchId}:${cycle}`);
      return rec && Array.isArray(rec.deliveries) ? rec : null;
    }
    const all = await db.getAllFromIndex('recentDeliveries', 'by-match', matchId);
    if (all.length === 0) return null;
    all.sort((a, b) => b.cycle - a.cycle);
    return all[0] ?? null;
  } catch {
    return null;
  }
}

export async function saveInningsSummaryOffline(summary: InningsSummaryDto): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;
    const key = `${summary.matchId}:${summary.cycle}:${summary.innings}`;
    const existing = await db.get('inningsSummaries', key);
    if (existing && existing.summary.version > summary.version) {
      return false;
    }
    await db.put('inningsSummaries', {
      key,
      matchId: summary.matchId,
      cycle: summary.cycle,
      innings: summary.innings,
      savedAt: new Date().toISOString(),
      summary: toJsonSafe(summary),
      schemaVersion: OFFLINE_DB_VERSION,
    });
    return true;
  } catch {
    return false;
  }
}

export async function getOfflineInningsSummary(params: {
  matchId: string;
  cycle: number;
  innings: number;
}): Promise<StoredInningsSummaryRecord | null> {
  try {
    const db = await getOfflineDb();
    if (!db) return null;
    const rec = await db.get(
      'inningsSummaries',
      `${params.matchId}:${params.cycle}:${params.innings}`,
    );
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function saveMatchMetadataOffline(
  matchId: string,
  info: MatchInfoResponse,
): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;
    await db.put('matchMetadata', {
      matchId,
      savedAt: new Date().toISOString(),
      info: toJsonSafe(info),
      schemaVersion: OFFLINE_DB_VERSION,
    });
    return true;
  } catch {
    return false;
  }
}

export async function getOfflineMatchMetadata(
  matchId: string,
): Promise<StoredMatchMetadataRecord | null> {
  try {
    const db = await getOfflineDb();
    if (!db) return null;
    return (await db.get('matchMetadata', matchId)) ?? null;
  } catch {
    return null;
  }
}

export async function getOfflineStorageSummary(matchId: string): Promise<{
  available: boolean;
  hasSavedSnapshot: boolean;
  hasSavedScorecard: boolean;
  lastSavedAt: string | null;
  lastSavedSeq: number | null;
  scorecardSavedAt: string | null;
  scorecardSeq: number | null;
}> {
  if (!isIndexedDbAvailable()) {
    return {
      available: false,
      hasSavedSnapshot: false,
      hasSavedScorecard: false,
      lastSavedAt: null,
      lastSavedSeq: null,
      scorecardSavedAt: null,
      scorecardSeq: null,
    };
  }
  const [snap, sc] = await Promise.all([
    getOfflineMatchSnapshot(matchId),
    getOfflineScorecard(matchId),
  ]);
  return {
    available: true,
    hasSavedSnapshot: Boolean(snap),
    hasSavedScorecard: Boolean(sc),
    lastSavedAt: snap?.savedAt ?? sc?.savedAt ?? null,
    lastSavedSeq: snap?.lastProcessedSeq ?? null,
    scorecardSavedAt: sc?.savedAt ?? null,
    scorecardSeq: sc?.lastProcessedSeq ?? null,
  };
}

export function formatSavedTimestamp(iso: string | null): { date: string; time: string } | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return {
    date: dt.toLocaleDateString(),
    time: dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

export async function clearAllOfflineMatchData(): Promise<boolean> {
  try {
    const db = await getOfflineDb();
    if (!db) return false;
    await Promise.all([
      db.clear('matchSnapshots'),
      db.clear('scorecards'),
      db.clear('recentDeliveries'),
      db.clear('inningsSummaries'),
      db.clear('matchMetadata'),
    ]);
    return true;
  } catch {
    return false;
  }
}
