import {
  findBallEventRange,
  findMatchById,
  findMatchesWatermarks,
  toSafeSeqNumber,
} from '@krikbuzz/database';
import type { BallEvent } from '@krikbuzz/shared';
import type {
  BallRangeResult,
  MatchWatermark,
  RealtimeMatchDataSource,
} from '../websocket/websocket.types.js';

export class PrismaRealtimeMatchDataSource implements RealtimeMatchDataSource {
  public async getMatchWatermark(matchId: string): Promise<MatchWatermark> {
    const match = await findMatchById(matchId);
    if (!match) {
      return { exists: false, currentSeq: 0, ballsPerOver: 6 };
    }

    return {
      exists: true,
      currentSeq: toSafeSeqNumber(match.currentSeq),
      ballsPerOver: match.ballsPerOver,
    };
  }

  public async getBallsInRange(params: {
    matchId: string;
    afterSeq: number;
    upToSeq: number;
    batchSize: number;
    ballsPerOver?: number;
  }): Promise<BallRangeResult> {
    const result = await findBallEventRange({
      matchId: params.matchId,
      afterSeq: BigInt(params.afterSeq),
      upToSeq: BigInt(params.upToSeq),
      batchSize: params.batchSize,
      ballsPerOver: params.ballsPerOver ?? 6,
    });

    return {
      events: result.events as BallEvent[],
      lastSeq: toSafeSeqNumber(result.lastSeq),
      hasMore: result.hasMore,
    };
  }

  public async getBatchWatermarks(
    matchIds: string[],
  ): Promise<Map<string, { currentSeq: number; ballsPerOver: number }>> {
    const rawMap = await findMatchesWatermarks(matchIds);
    const out = new Map<string, { currentSeq: number; ballsPerOver: number }>();

    for (const [matchId, row] of rawMap.entries()) {
      out.set(matchId, {
        currentSeq: toSafeSeqNumber(row.currentSeq),
        ballsPerOver: row.ballsPerOver,
      });
    }

    return out;
  }
}

export class GapRecoveryService {
  private readonly dataSource: RealtimeMatchDataSource;
  private readonly batchSize: number;

  constructor(dataSource: RealtimeMatchDataSource, batchSize = 100) {
    this.dataSource = dataSource;
    this.batchSize = batchSize;
  }

  public async fetchAllInRange(params: {
    matchId: string;
    afterSeq: number;
    upToSeq: number;
    ballsPerOver?: number;
  }): Promise<BallEvent[]> {
    if (params.upToSeq <= params.afterSeq) {
      return [];
    }

    const collected: BallEvent[] = [];
    let cursor = params.afterSeq;

    while (cursor < params.upToSeq) {
      const batch = await this.dataSource.getBallsInRange({
        matchId: params.matchId,
        afterSeq: cursor,
        upToSeq: params.upToSeq,
        batchSize: this.batchSize,
        ...(params.ballsPerOver !== undefined ? { ballsPerOver: params.ballsPerOver } : {}),
      });

      if (batch.events.length === 0) {
        break;
      }

      collected.push(...batch.events);
      if (batch.lastSeq <= cursor || !batch.hasMore) {
        break;
      }
      cursor = batch.lastSeq;
    }

    return collected;
  }
}
