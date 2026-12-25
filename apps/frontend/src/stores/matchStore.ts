import { create } from 'zustand';
import type {
  BallEvent,
  CommentaryItemDto,
  InningsSummaryDto,
  PublicLeaderboardEntry,
  RealtimeMatchEvent,
} from '@krikbuzz/shared';

export function buildInningsSummaryKey(cycle: number, innings: number): string {
  return `${cycle}:${innings}`;
}

export interface CommentaryRevisionEntry {
  seq: number;
  text: string;
  version: number;
  source: 'ai' | 'template';
  status: string;
  model: string | null;
  generatedAt: string | null;
}

const MAX_RETAINED_COMMENTARY_OVERRIDES = 300;

function trimCommentaryRecord(
  record: Record<number, CommentaryRevisionEntry>,
): Record<number, CommentaryRevisionEntry> {
  const keys = Object.keys(record);
  if (keys.length <= MAX_RETAINED_COMMENTARY_OVERRIDES) {
    return record;
  }
  const sortedNumeric = keys.map(Number).sort((a, b) => a - b);
  const removeCount = sortedNumeric.length - MAX_RETAINED_COMMENTARY_OVERRIDES;
  const next = { ...record };
  for (let i = 0; i < removeCount; i += 1) {
    const k = sortedNumeric[i];
    if (k !== undefined) {
      delete next[k];
    }
  }
  return next;
}

function mergeBallWithRevision(
  ball: BallEvent,
  rev: CommentaryRevisionEntry | undefined,
): BallEvent {
  if (!rev) {
    return ball;
  }
  const existingVersion = ball.commentaryVersion ?? 0;
  if (rev.version <= existingVersion && ball.commentaryStatus === 'COMPLETED') {
    return ball;
  }
  if (rev.version < existingVersion) {
    return ball;
  }
  if (rev.version === existingVersion && ball.commentary === rev.text) {
    return ball;
  }
  return {
    ...ball,
    commentary: rev.text,
    commentaryStatus: rev.status,
    commentarySource: rev.source,
    commentaryVersion: rev.version,
    commentaryModel: rev.model,
    commentaryGeneratedAt: rev.generatedAt,
  };
}
import type {
  FirstInningsSummary,
  LiveBatterSummary,
  LiveBowlerSummary,
  MatchSnapshotResponse,
  MatchTeamSummary,
} from '../services/matchApi';
import type { ClientSocketLifecycleState } from '../services/matchWebSocket';
import {
  calculateFormattedEconomy,
  calculateFormattedStrikeRate,
} from '../utils/cricketFormatters';
import { appendRecentDeliveries, insertBufferedBall } from '../utils/sequence';

export interface PartnershipWidgetState {
  batter1Name?: string;
  batter1Runs?: number;
  batter2Name?: string;
  batter2Runs?: number;
  runs: number;
  balls: number;
  extras: number;
}

export interface MatchStoreState {
  matchId: string | null;
  matchTitle: string;
  format: string;
  isDemo: boolean;
  oversPerInnings: number;
  ballsPerOver: number;
  currentCycle: number | null;
  currentInnings: number | null;
  currentOverNumber: number | null;
  teamA: MatchTeamSummary | null;
  teamB: MatchTeamSummary | null;
  battingTeam: MatchTeamSummary | null;
  bowlingTeam: MatchTeamSummary | null;
  firstInningsSummary: FirstInningsSummary | null;
  score: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  remainingRuns: number | null;
  remainingBalls: number | null;
  matchPhase: 'POWERPLAY' | 'MIDDLE' | 'DEATH';
  freeHitPending: boolean;
  striker: { id?: string; name: string; shortName?: string } | null;
  nonStriker: { id?: string; name: string; shortName?: string } | null;
  bowler: { id?: string; name: string; shortName?: string } | null;
  strikerStats: LiveBatterSummary | null;
  nonStrikerStats: LiveBatterSummary | null;
  bowlerStats: LiveBowlerSummary | null;
  partnership: PartnershipWidgetState | null;
  currentOverDeliveries: BallEvent[];
  recentDeliveries: BallEvent[];
  pendingBalls: Record<number, BallEvent>;
  lastProcessedSeq: number;
  snapshotSeq: number;
  latestLiveBall: BallEvent | null;
  latestLiveSeq: number;
  connectionStatus: ClientSocketLifecycleState;
  connectionMessage: string | null;
  reconnectAttempt: number;
  lastUpdatedAt: string | null;
  isReplaying: boolean;
  isRecovering: boolean;
  needsSnapshotRefresh: boolean;
  latestResultDescription: string | null;
  cycleRolloverNotice: number | null;
  inningsTransitionNotice: number | null;
  leaderboardRevision: number;
  leaderboardEntries: PublicLeaderboardEntry[] | null;
  lastLeaderboardUpdatedAt: string | null;
  commentaryBySeq: Record<number, CommentaryRevisionEntry>;
  pendingCommentaryBySeq: Record<number, CommentaryRevisionEntry>;
  summariesByKey: Record<string, InningsSummaryDto>;
  isOfflineSnapshot: boolean;
  offlineSavedAt: string | null;
  error: string | null;

  initializeSnapshot: (snapshot: MatchSnapshotResponse) => void;
  applyBall: (
    ball: BallEvent,
    options?: { isLive?: boolean },
  ) => { action: 'applied' | 'ignored' | 'gap'; gapSince?: number };
  applyNonBallEvent: (event: RealtimeMatchEvent) => void;
  upsertInningsSummary: (summary: InningsSummaryDto) => void;
  applyCommentaryBatch: (matchId: string, items: CommentaryItemDto[]) => void;
  setConnectionStatus: (
    status: ClientSocketLifecycleState,
    message?: string | null,
    reconnectAttempt?: number,
  ) => void;
  startRecovery: () => void;
  completeRecovery: (matchId: string, balls: BallEvent[]) => void;
  failRecovery: (message: string) => void;
  setError: (message: string | null) => void;
  dismissNotices: () => void;
  clearSnapshotRefreshFlag: () => void;
  setOfflineState: (isOfflineSnapshot: boolean, savedAt?: string | null) => void;
  resetMatch: () => void;
}

const initialMatchState = {
  matchId: null as string | null,
  matchTitle: '',
  format: 'T20',
  isDemo: true,
  oversPerInnings: 20,
  ballsPerOver: 6,
  currentCycle: null as number | null,
  currentInnings: null as number | null,
  currentOverNumber: null as number | null,
  teamA: null as MatchTeamSummary | null,
  teamB: null as MatchTeamSummary | null,
  battingTeam: null as MatchTeamSummary | null,
  bowlingTeam: null as MatchTeamSummary | null,
  firstInningsSummary: null as FirstInningsSummary | null,
  score: 0,
  wickets: 0,
  overs: '0.0',
  legalBalls: 0,
  runRate: 0,
  target: null as number | null,
  requiredRunRate: null as number | null,
  remainingRuns: null as number | null,
  remainingBalls: null as number | null,
  matchPhase: 'POWERPLAY' as 'POWERPLAY' | 'MIDDLE' | 'DEATH',
  freeHitPending: false,
  striker: null as { id?: string; name: string; shortName?: string } | null,
  nonStriker: null as { id?: string; name: string; shortName?: string } | null,
  bowler: null as { id?: string; name: string; shortName?: string } | null,
  strikerStats: null as LiveBatterSummary | null,
  nonStrikerStats: null as LiveBatterSummary | null,
  bowlerStats: null as LiveBowlerSummary | null,
  partnership: null as PartnershipWidgetState | null,
  currentOverDeliveries: [] as BallEvent[],
  recentDeliveries: [] as BallEvent[],
  pendingBalls: {} as Record<number, BallEvent>,
  lastProcessedSeq: 0,
  snapshotSeq: 0,
  latestLiveBall: null as BallEvent | null,
  latestLiveSeq: 0,
  connectionStatus: 'IDLE' as ClientSocketLifecycleState,
  connectionMessage: null as string | null,
  reconnectAttempt: 0,
  lastUpdatedAt: null as string | null,
  isReplaying: false,
  isRecovering: false,
  needsSnapshotRefresh: false,
  latestResultDescription: null as string | null,
  cycleRolloverNotice: null as number | null,
  inningsTransitionNotice: null as number | null,
  leaderboardRevision: 0,
  leaderboardEntries: null as PublicLeaderboardEntry[] | null,
  lastLeaderboardUpdatedAt: null as string | null,
  commentaryBySeq: {} as Record<number, CommentaryRevisionEntry>,
  pendingCommentaryBySeq: {} as Record<number, CommentaryRevisionEntry>,
  summariesByKey: {} as Record<string, InningsSummaryDto>,
  isOfflineSnapshot: false,
  offlineSavedAt: null as string | null,
  error: null as string | null,
};

function updateIncrementalPlayerStats(
  state: MatchStoreState,
  ball: BallEvent,
): Pick<MatchStoreState, 'strikerStats' | 'nonStrikerStats' | 'bowlerStats' | 'partnership'> {
  // Update batter stats only when delivery matches cached batter names; otherwise snapshot refresh fills gaps cleanly.
  const batterCandidates = [state.strikerStats, state.nonStrikerStats].filter(
    (b): b is LiveBatterSummary => Boolean(b),
  );

  const matchBatter = (name: string): LiveBatterSummary | null => {
    const found = batterCandidates.find((b) => b.name === name);
    if (!found) {
      return null;
    }
    if (name !== ball.batsman) {
      return { ...found, isStriker: false };
    }
    const nextRuns = found.runs + ball.runsOffBat;
    const nextBalls =
      found.ballsFaced + (ball.extraType !== 'WIDE' && ball.extraType !== 'NO_BALL' ? 1 : 0);
    return {
      ...found,
      runs: nextRuns,
      ballsFaced: nextBalls,
      fours: found.fours + (ball.boundaryType === 'FOUR' ? 1 : 0),
      sixes: found.sixes + (ball.boundaryType === 'SIX' ? 1 : 0),
      strikeRate: Number(calculateFormattedStrikeRate(nextRuns, nextBalls)),
      isStriker: true,
    };
  };

  let bowlerStats = state.bowlerStats;
  if (bowlerStats && bowlerStats.name === ball.bowler) {
    const nextLegalBalls = bowlerStats.legalBalls + (ball.isLegal ? 1 : 0);
    const conceded =
      ball.runsOffBat +
      (ball.extraType === 'WIDE' || ball.extraType === 'NO_BALL' ? ball.extras : 0);
    const nextConceded = bowlerStats.runsConceded + conceded;
    bowlerStats = {
      ...bowlerStats,
      legalBalls: nextLegalBalls,
      overs: `${Math.floor(nextLegalBalls / state.ballsPerOver)}.${nextLegalBalls % state.ballsPerOver}`,
      runsConceded: nextConceded,
      wickets: bowlerStats.wickets + (ball.isWicket && ball.wicketType !== 'RUN_OUT' ? 1 : 0),
      wides: bowlerStats.wides + (ball.extraType === 'WIDE' ? 1 : 0),
      noBalls: bowlerStats.noBalls + (ball.extraType === 'NO_BALL' ? 1 : 0),
      economy:
        nextLegalBalls > 0
          ? Number(calculateFormattedEconomy(nextConceded, nextLegalBalls, state.ballsPerOver))
          : 0,
    };
  } else if (bowlerStats && bowlerStats.name !== ball.bowler) {
    bowlerStats = null;
  }

  let partnership = state.partnership;
  if (ball.isWicket) {
    partnership = {
      batter1Name: ball.batsman === ball.dismissedPlayer ? undefined : ball.batsman,
      batter1Runs: 0,
      batter2Name: ball.nonStriker === ball.dismissedPlayer ? undefined : ball.nonStriker,
      batter2Runs: 0,
      runs: 0,
      balls: 0,
      extras: 0,
    };
  } else if (partnership) {
    const b1Runs =
      partnership.batter1Name === ball.batsman
        ? (partnership.batter1Runs ?? 0) + ball.runsOffBat
        : (partnership.batter1Runs ?? 0);
    const b2Runs =
      partnership.batter2Name === ball.batsman
        ? (partnership.batter2Runs ?? 0) + ball.runsOffBat
        : (partnership.batter2Runs ?? 0);
    partnership = {
      ...partnership,
      batter1Runs: b1Runs,
      batter2Runs: b2Runs,
      runs: partnership.runs + ball.runs,
      balls: partnership.balls + (ball.isLegal ? 1 : 0),
      extras: partnership.extras + ball.extras,
    };
  }

  return {
    strikerStats: matchBatter(ball.batsman),
    nonStrikerStats: matchBatter(ball.nonStriker),
    bowlerStats,
    partnership,
  };
}

function applySequentialBallTransition(
  state: MatchStoreState,
  ball: BallEvent,
  isLiveDelivery: boolean,
): Partial<MatchStoreState> {
  const nextPending = { ...state.pendingBalls };
  delete nextPending[ball.seq];

  const cycleChanged = state.currentCycle !== null && ball.cycle !== state.currentCycle;
  const inningsChanged = state.currentInnings !== null && ball.innings !== state.currentInnings;
  const overChanged =
    state.currentOverNumber !== null &&
    (ball.over !== state.currentOverNumber || cycleChanged || inningsChanged);

  const maxLegalBalls = state.oversPerInnings * state.ballsPerOver;
  const remainingBalls = Math.max(0, maxLegalBalls - ball.score.legalBalls);
  const remainingRuns = state.target !== null ? Math.max(0, state.target - ball.score.runs) : null;
  const requiredRunRate =
    state.target !== null && remainingRuns !== null
      ? remainingBalls > 0
        ? Number(((remainingRuns / remainingBalls) * state.ballsPerOver).toFixed(2))
        : 0
      : null;

  const incrementalStats =
    cycleChanged || inningsChanged
      ? { strikerStats: null, nonStrikerStats: null, bowlerStats: null, partnership: null }
      : updateIncrementalPlayerStats(state, ball);

  const bufferedCommentary =
    state.pendingCommentaryBySeq[ball.seq] ?? state.commentaryBySeq[ball.seq];
  const mergedBall = mergeBallWithRevision(ball, bufferedCommentary);

  let nextPendingCommentary = state.pendingCommentaryBySeq;
  if (state.pendingCommentaryBySeq[ball.seq]) {
    nextPendingCommentary = { ...state.pendingCommentaryBySeq };
    delete nextPendingCommentary[ball.seq];
  }

  const nextCurrentOverDeliveries = overChanged
    ? [mergedBall]
    : appendRecentDeliveries(state.currentOverDeliveries, [mergedBall], 30);

  const shouldRefresh =
    state.needsSnapshotRefresh ||
    cycleChanged ||
    inningsChanged ||
    mergedBall.isWicket ||
    incrementalStats.bowlerStats === null;

  return {
    currentCycle: mergedBall.cycle,
    currentInnings: mergedBall.innings,
    currentOverNumber: mergedBall.over,
    score: mergedBall.score.runs,
    wickets: mergedBall.score.wickets,
    overs: mergedBall.score.overs,
    legalBalls: mergedBall.score.legalBalls,
    runRate: mergedBall.score.runRate,
    remainingRuns,
    remainingBalls,
    requiredRunRate,
    matchPhase:
      (mergedBall.matchPhase as 'POWERPLAY' | 'MIDDLE' | 'DEATH' | null) ?? state.matchPhase,
    freeHitPending: mergedBall.extraType === 'NO_BALL',
    striker: { name: mergedBall.batsman },
    nonStriker: { name: mergedBall.nonStriker },
    bowler: { name: mergedBall.bowler },
    ...incrementalStats,
    currentOverDeliveries: nextCurrentOverDeliveries,
    recentDeliveries: appendRecentDeliveries(state.recentDeliveries, [mergedBall]),
    pendingBalls: nextPending,
    pendingCommentaryBySeq: nextPendingCommentary,
    lastProcessedSeq: mergedBall.seq,
    lastUpdatedAt: mergedBall.timestamp,
    latestLiveBall: isLiveDelivery ? mergedBall : state.latestLiveBall,
    latestLiveSeq: isLiveDelivery ? mergedBall.seq : state.latestLiveSeq,
    cycleRolloverNotice: cycleChanged ? mergedBall.cycle : state.cycleRolloverNotice,
    inningsTransitionNotice:
      inningsChanged && !cycleChanged ? mergedBall.innings : state.inningsTransitionNotice,
    needsSnapshotRefresh: shouldRefresh,
    error: null,
  };
}

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  ...initialMatchState,

  initializeSnapshot: (snapshot) => {
    const current = get();
    // Refuse to let an older REST snapshot overwrite newer WebSocket delivery state.
    if (
      current.matchId === snapshot.id &&
      current.lastProcessedSeq > snapshot.currentSeq &&
      snapshot.currentSeq > 0
    ) {
      set({
        teamA: snapshot.teamA ?? current.teamA,
        teamB: snapshot.teamB ?? current.teamB,
        firstInningsSummary: snapshot.firstInningsSummary ?? current.firstInningsSummary,
        strikerStats: snapshot.strikerStats ?? current.strikerStats,
        nonStrikerStats: snapshot.nonStrikerStats ?? current.nonStrikerStats,
        bowlerStats: snapshot.bowlerStats ?? current.bowlerStats,
        partnership: snapshot.partnership
          ? {
              ...(snapshot.partnership.batter1Name !== undefined
                ? { batter1Name: snapshot.partnership.batter1Name }
                : {}),
              ...(snapshot.partnership.batter1Runs !== undefined
                ? { batter1Runs: snapshot.partnership.batter1Runs }
                : {}),
              ...(snapshot.partnership.batter2Name !== undefined
                ? { batter2Name: snapshot.partnership.batter2Name }
                : {}),
              ...(snapshot.partnership.batter2Runs !== undefined
                ? { batter2Runs: snapshot.partnership.batter2Runs }
                : {}),
              runs: snapshot.partnership.runs,
              balls: snapshot.partnership.legalBalls ?? snapshot.partnership.balls ?? 0,
              extras: snapshot.partnership.extras ?? 0,
            }
          : current.partnership,
        needsSnapshotRefresh: false,
      });
      return;
    }

    const switchingMatch = current.matchId !== snapshot.id;

    set({
      matchId: snapshot.id,
      matchTitle: snapshot.title,
      format: snapshot.format,
      isDemo: snapshot.isDemo ?? true,
      oversPerInnings: snapshot.oversPerInnings ?? 20,
      ballsPerOver: snapshot.ballsPerOver ?? 6,
      currentCycle: snapshot.cycle,
      currentInnings: snapshot.innings,
      currentOverNumber: snapshot.currentOver?.overNumber ?? null,
      teamA: snapshot.teamA ?? null,
      teamB: snapshot.teamB ?? null,
      battingTeam: snapshot.battingTeam,
      bowlingTeam: snapshot.bowlingTeam,
      firstInningsSummary: snapshot.firstInningsSummary ?? null,
      score: snapshot.score.runs,
      wickets: snapshot.score.wickets,
      overs: snapshot.score.overs,
      legalBalls: snapshot.score.legalBalls,
      runRate: snapshot.score.runRate,
      target: snapshot.target,
      requiredRunRate: snapshot.requiredRunRate,
      remainingRuns: snapshot.remainingRuns,
      remainingBalls: snapshot.remainingBalls,
      matchPhase: snapshot.matchPhase,
      freeHitPending: snapshot.freeHitPending,
      striker: snapshot.striker,
      nonStriker: snapshot.nonStriker,
      bowler: snapshot.bowler,
      strikerStats: snapshot.strikerStats ?? null,
      nonStrikerStats: snapshot.nonStrikerStats ?? null,
      bowlerStats: snapshot.bowlerStats ?? null,
      partnership: snapshot.partnership
        ? {
            ...(snapshot.partnership.batter1Name !== undefined
              ? { batter1Name: snapshot.partnership.batter1Name }
              : {}),
            ...(snapshot.partnership.batter1Runs !== undefined
              ? { batter1Runs: snapshot.partnership.batter1Runs }
              : {}),
            ...(snapshot.partnership.batter2Name !== undefined
              ? { batter2Name: snapshot.partnership.batter2Name }
              : {}),
            ...(snapshot.partnership.batter2Runs !== undefined
              ? { batter2Runs: snapshot.partnership.batter2Runs }
              : {}),
            runs: snapshot.partnership.runs,
            balls: snapshot.partnership.legalBalls ?? snapshot.partnership.balls ?? 0,
            extras: snapshot.partnership.extras ?? 0,
          }
        : null,
      currentOverDeliveries: (snapshot.currentOverDeliveries ?? []).map((b) =>
        mergeBallWithRevision(b, switchingMatch ? undefined : current.commentaryBySeq[b.seq]),
      ),
      recentDeliveries: (switchingMatch
        ? appendRecentDeliveries([], snapshot.recentBalls)
        : appendRecentDeliveries(current.recentDeliveries, snapshot.recentBalls)
      ).map((b) =>
        mergeBallWithRevision(b, switchingMatch ? undefined : current.commentaryBySeq[b.seq]),
      ),
      ...(switchingMatch
        ? { commentaryBySeq: {}, pendingCommentaryBySeq: {}, summariesByKey: {} }
        : {}),
      pendingBalls: {},
      lastProcessedSeq: snapshot.currentSeq,
      snapshotSeq: snapshot.currentSeq,
      lastUpdatedAt:
        snapshot.recentBalls[snapshot.recentBalls.length - 1]?.timestamp ??
        current.lastUpdatedAt ??
        new Date().toISOString(),
      latestResultDescription: snapshot.latestCompletedCycle?.resultDescription ?? null,
      needsSnapshotRefresh: false,
      error: null,
    });
  },

  applyBall: (ball, options) => {
    const state = get();
    if (state.matchId && ball.matchId !== state.matchId) {
      return { action: 'ignored' };
    }

    if (ball.seq <= state.lastProcessedSeq) {
      return { action: 'ignored' };
    }

    const isLive = options?.isLive ?? true;

    if (ball.seq === state.lastProcessedSeq + 1) {
      let nextPatch = applySequentialBallTransition(state, ball, isLive);
      let cursor = ball.seq;
      let pendingMap = nextPatch.pendingBalls ?? state.pendingBalls;
      let mergedRecent = nextPatch.recentDeliveries ?? state.recentDeliveries;

      while (pendingMap[cursor + 1]) {
        const queued = pendingMap[cursor + 1]!;
        const tempState = {
          ...state,
          ...nextPatch,
          pendingBalls: pendingMap,
          recentDeliveries: mergedRecent,
          lastProcessedSeq: cursor,
        } as MatchStoreState;
        nextPatch = applySequentialBallTransition(tempState, queued, isLive);
        cursor = queued.seq;
        pendingMap = nextPatch.pendingBalls ?? pendingMap;
        mergedRecent = nextPatch.recentDeliveries ?? mergedRecent;
      }

      set({
        ...nextPatch,
        isRecovering: Object.keys(pendingMap).length > 0 ? state.isRecovering : false,
      });

      return { action: 'applied' };
    }

    const nextPending = insertBufferedBall(state.pendingBalls, ball, state.lastProcessedSeq);
    set({
      pendingBalls: nextPending,
      isRecovering: true,
    });
    return { action: 'gap', gapSince: state.lastProcessedSeq };
  },

  applyNonBallEvent: (event) => {
    if (event.type === 'ball') {
      return;
    }

    set((state) => {
      if (state.matchId && event.matchId !== state.matchId) {
        return state;
      }

      if (event.type === 'commentary') {
        const incomingVersion = typeof event.version === 'number' ? event.version : 1;
        const existingOverride = state.commentaryBySeq[event.seq];
        const matchingBall = state.recentDeliveries.find((item) => item.seq === event.seq);
        const currentVersion = Math.max(
          existingOverride?.version ?? 0,
          matchingBall?.commentaryVersion ?? 0,
        );

        // Ignore duplicate or older commentary revisions cleanly without altering score or timeline order.
        if (incomingVersion < currentVersion) {
          return state;
        }
        if (
          incomingVersion === currentVersion &&
          existingOverride &&
          existingOverride.text === event.text
        ) {
          return state;
        }

        const nextRev: CommentaryRevisionEntry = {
          seq: event.seq,
          text: event.text,
          version: incomingVersion,
          source: event.source ?? 'ai',
          status: event.status ?? 'COMPLETED',
          model: event.model ?? null,
          generatedAt: event.generatedAt ?? event.timestamp,
        };

        const nextOverrides = trimCommentaryRecord({
          ...state.commentaryBySeq,
          [event.seq]: nextRev,
        });

        if (!matchingBall) {
          // Ball has not arrived yet: buffer commentary revision so applyBall merges it upon arrival
          return {
            commentaryBySeq: nextOverrides,
            pendingCommentaryBySeq: trimCommentaryRecord({
              ...state.pendingCommentaryBySeq,
              [event.seq]: nextRev,
            }),
          };
        }

        return {
          commentaryBySeq: nextOverrides,
          recentDeliveries: state.recentDeliveries.map((item) =>
            item.seq === event.seq ? mergeBallWithRevision(item, nextRev) : item,
          ),
          currentOverDeliveries: state.currentOverDeliveries.map((item) =>
            item.seq === event.seq ? mergeBallWithRevision(item, nextRev) : item,
          ),
        };
      }

      if (event.type === 'match_end') {
        return {
          latestResultDescription: event.resultDescription ?? state.latestResultDescription,
          needsSnapshotRefresh: true,
        };
      }

      if (event.type === 'match_start') {
        if (state.currentCycle !== null && event.cycle < state.currentCycle) {
          return state;
        }
        return {
          currentCycle: event.cycle,
          cycleRolloverNotice: event.cycle,
          needsSnapshotRefresh: true,
        };
      }

      if (event.type === 'innings_end') {
        return {
          inningsTransitionNotice: event.innings,
          needsSnapshotRefresh: true,
        };
      }
      if (event.type === 'summary' && event.summary && event.highlights) {
        const key = buildInningsSummaryKey(event.cycle, event.innings);
        const existing = state.summariesByKey[key];
        const nextVersion = event.version ?? 1;
        const nextSource = event.source ?? 'ai';
        if (existing) {
          if (nextVersion < existing.version) {
            return state;
          }
          if (nextVersion === existing.version && existing.source === 'ai' && nextSource !== 'ai') {
            return state;
          }
        }
        const dto: InningsSummaryDto = {
          matchId: event.matchId,
          cycle: event.cycle,
          innings: event.innings,
          inningsId: event.inningsId ?? existing?.inningsId ?? key,
          team: event.team ?? existing?.team ?? `Innings ${event.innings}`,
          score: event.score ?? existing?.score ?? { runs: 0, wickets: 0, overs: '0.0' },
          summary: event.summary,
          highlights: event.highlights.slice(0, 3),
          source: nextSource,
          status: event.status ?? (nextSource === 'ai' ? 'COMPLETED' : 'FALLBACK'),
          version: nextVersion,
          sourceSeq: event.sourceSeq ?? existing?.sourceSeq ?? null,
          model: event.model ?? null,
          generatedAt: event.generatedAt ?? event.timestamp,
        };
        return {
          summariesByKey: {
            ...state.summariesByKey,
            [key]: dto,
          },
        };
      }

      if (event.type === 'leaderboard') {
        // Ignore leaderboard events from older match cycles or stale/duplicate revisions.
        if (
          event.cycle !== undefined &&
          event.cycle !== null &&
          state.currentCycle !== null &&
          event.cycle < state.currentCycle
        ) {
          return state;
        }
        const incomingRev = typeof event.revision === 'number' ? event.revision : 0;
        if (incomingRev > 0 && incomingRev <= state.leaderboardRevision) {
          return state;
        }
        const parsedEntries: PublicLeaderboardEntry[] = event.entries.map((entry, idx) => ({
          rank: typeof entry['rank'] === 'number' ? entry['rank'] : idx + 1,
          userId: typeof entry['userId'] === 'string' ? entry['userId'] : `user-${idx}`,
          name: typeof entry['name'] === 'string' ? entry['name'] : 'Fan',
          points: typeof entry['points'] === 'number' ? entry['points'] : 0,
          correctPredictions:
            typeof entry['correctPredictions'] === 'number' ? entry['correctPredictions'] : 0,
          adjacentPredictions:
            typeof entry['adjacentPredictions'] === 'number' ? entry['adjacentPredictions'] : 0,
          totalPredictions:
            typeof entry['totalPredictions'] === 'number' ? entry['totalPredictions'] : 0,
          accuracy: typeof entry['accuracy'] === 'number' ? entry['accuracy'] : 0,
        }));
        return {
          leaderboardRevision: Math.max(state.leaderboardRevision + 1, incomingRev),
          leaderboardEntries: parsedEntries,
          lastLeaderboardUpdatedAt: event.updatedAt ?? event.timestamp,
        };
      }

      return state;
    });
  },

  upsertInningsSummary: (summary) => {
    set((state) => {
      if (state.matchId !== summary.matchId) {
        return state;
      }
      const key = buildInningsSummaryKey(summary.cycle, summary.innings);
      const existing = state.summariesByKey[key];
      if (existing) {
        if (summary.version < existing.version) {
          return state;
        }
        if (
          summary.version === existing.version &&
          existing.source === 'ai' &&
          summary.source !== 'ai'
        ) {
          return state;
        }
      }
      return {
        summariesByKey: {
          ...state.summariesByKey,
          [key]: summary,
        },
      };
    });
  },

  applyCommentaryBatch: (matchId, items) => {
    if (items.length === 0) return;
    set((state) => {
      if (state.matchId && state.matchId !== matchId) {
        return state;
      }

      let nextOverrides = state.commentaryBySeq;
      let changed = false;

      for (const item of items) {
        const existingOverride = nextOverrides[item.seq];
        const matchingBall = state.recentDeliveries.find((b) => b.seq === item.seq);
        const currentVer = Math.max(
          existingOverride?.version ?? 0,
          matchingBall?.commentaryVersion ?? 0,
        );
        if (
          item.version <= currentVer &&
          (matchingBall?.commentary === item.text || existingOverride)
        ) {
          continue;
        }
        const rev: CommentaryRevisionEntry = {
          seq: item.seq,
          text: item.text,
          version: item.version,
          source: item.source,
          status: item.status,
          model: item.model,
          generatedAt: item.generatedAt,
        };
        if (!changed) {
          nextOverrides = { ...nextOverrides };
          changed = true;
        }
        nextOverrides[item.seq] = rev;
      }

      if (!changed) {
        return state;
      }

      const trimmedOverrides = trimCommentaryRecord(nextOverrides);
      return {
        commentaryBySeq: trimmedOverrides,
        recentDeliveries: state.recentDeliveries.map((item) =>
          mergeBallWithRevision(item, trimmedOverrides[item.seq]),
        ),
        currentOverDeliveries: state.currentOverDeliveries.map((item) =>
          mergeBallWithRevision(item, trimmedOverrides[item.seq]),
        ),
      };
    });
  },

  setConnectionStatus: (status, message = null, reconnectAttempt = 0) => {
    set({
      connectionStatus: status,
      connectionMessage: message,
      reconnectAttempt,
      isReplaying: status === 'CONNECTING' || status === 'RECONNECTING',
    });
  },

  startRecovery: () => {
    set({ isRecovering: true });
  },

  completeRecovery: (matchId, balls) => {
    const state = get();
    if (state.matchId && state.matchId !== matchId) {
      return;
    }

    const combinedMap: Record<number, BallEvent> = { ...state.pendingBalls };
    for (const ball of balls) {
      if (ball.seq > state.lastProcessedSeq) {
        combinedMap[ball.seq] = ball;
      }
    }

    let workingState: MatchStoreState = {
      ...state,
      pendingBalls: combinedMap,
    };

    let advanced = false;
    while (workingState.pendingBalls[workingState.lastProcessedSeq + 1]) {
      const nextBall = workingState.pendingBalls[workingState.lastProcessedSeq + 1]!;
      // Replayed/recovered balls must NOT trigger live boundary/wicket celebrations.
      const patch = applySequentialBallTransition(workingState, nextBall, false);
      workingState = {
        ...workingState,
        ...patch,
      };
      advanced = true;
    }

    const hasRemainingGap = Object.keys(workingState.pendingBalls).length > 0;
    set({
      ...(advanced
        ? {
            currentCycle: workingState.currentCycle,
            currentInnings: workingState.currentInnings,
            currentOverNumber: workingState.currentOverNumber,
            score: workingState.score,
            wickets: workingState.wickets,
            overs: workingState.overs,
            legalBalls: workingState.legalBalls,
            runRate: workingState.runRate,
            remainingRuns: workingState.remainingRuns,
            remainingBalls: workingState.remainingBalls,
            requiredRunRate: workingState.requiredRunRate,
            freeHitPending: workingState.freeHitPending,
            striker: workingState.striker,
            nonStriker: workingState.nonStriker,
            bowler: workingState.bowler,
            strikerStats: workingState.strikerStats,
            nonStrikerStats: workingState.nonStrikerStats,
            bowlerStats: workingState.bowlerStats,
            partnership: workingState.partnership,
            currentOverDeliveries: workingState.currentOverDeliveries,
            recentDeliveries: workingState.recentDeliveries,
            lastProcessedSeq: workingState.lastProcessedSeq,
            lastUpdatedAt: workingState.lastUpdatedAt,
            needsSnapshotRefresh: workingState.needsSnapshotRefresh,
          }
        : {}),
      pendingBalls: workingState.pendingBalls,
      isRecovering: hasRemainingGap,
      error: null,
    });
  },

  failRecovery: (message) => {
    set({
      isRecovering: false,
      error: message,
    });
  },

  setError: (message) => {
    set({ error: message });
  },

  dismissNotices: () => {
    set({ cycleRolloverNotice: null, inningsTransitionNotice: null });
  },

  clearSnapshotRefreshFlag: () => {
    set({ needsSnapshotRefresh: false });
  },

  setOfflineState: (isOfflineSnapshot, savedAt) => {
    set((state) => ({
      isOfflineSnapshot,
      offlineSavedAt: savedAt !== undefined ? savedAt : state.offlineSavedAt,
    }));
  },

  resetMatch: () => {
    set({ ...initialMatchState });
  },
}));
