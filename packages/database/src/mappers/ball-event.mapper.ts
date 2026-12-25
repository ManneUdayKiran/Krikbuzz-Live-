import { calculateCurrentRunRate, formatOvers, type MatchPhase } from '@krikbuzz/cricket-engine';
import type { Ball } from '@prisma/client';
import { toSafeSeqNumber } from '../utils/serialization.js';

export interface BallEventScoreSnapshot {
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
}

export interface BallEventPayload {
  type: 'ball';
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball: number | null;
  deliveryNumber: number;
  displayBall: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  runsOffBat: number;
  extras: number;
  extraType: Ball['extraType'];
  isLegal: boolean;
  isWicket: boolean;
  wicketType: Ball['wicketType'];
  dismissedPlayer: string | null;
  fielder: string | null;
  isFreeHit: boolean;
  boundaryType: string | null;
  matchPhase: MatchPhase | null;
  shotType: string | null;
  shotDirection: string | null;
  score: BallEventScoreSnapshot;
  commentary: string | null;
  commentaryStatus: Ball['commentaryStatus'];
  commentarySource?: 'ai' | 'template' | null;
  commentaryVersion?: number;
  commentaryModel?: string | null;
  commentaryGeneratedAt?: string | null;
  timestamp: string;
}

export interface BallMapperContext {
  cycleNumber: number;
  inningsNumber: number;
  overNumber: number;
  ballsPerOver: number;
  batsmanName: string;
  nonStrikerName: string;
  bowlerName: string;
  dismissedPlayerName: string | null;
  fielderName: string | null;
}

export function toBallEventPayload(ball: Ball, ctx: BallMapperContext): BallEventPayload {
  const seq = toSafeSeqNumber(ball.seq);
  const extras = ball.wideRuns + ball.noBallRuns + ball.byeRuns + ball.legByeRuns;
  const completedOversBefore = ctx.overNumber - 1;
  const displayBall =
    ball.legalBallNumber !== null
      ? `${completedOversBefore}.${ball.legalBallNumber}`
      : `${completedOversBefore}.${Math.max(0, ball.inningsLegalBallsAfter - completedOversBefore * ctx.ballsPerOver)}*`;

  return {
    type: 'ball',
    matchId: ball.matchId,
    seq,
    cycle: ctx.cycleNumber,
    innings: ctx.inningsNumber,
    over: ctx.overNumber,
    ball: ball.legalBallNumber,
    deliveryNumber: ball.deliveryNumber,
    displayBall,
    batsman: ctx.batsmanName,
    nonStriker: ctx.nonStrikerName,
    bowler: ctx.bowlerName,
    runs: ball.totalRuns,
    runsOffBat: ball.runsOffBat,
    extras,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayer: ctx.dismissedPlayerName,
    fielder: ctx.fielderName,
    isFreeHit: ball.isFreeHit,
    boundaryType: ball.boundaryType,
    matchPhase: (ball.matchPhase as MatchPhase | null) ?? null,
    shotType: ball.shotType,
    shotDirection: ball.shotDirection,
    score: {
      runs: ball.inningsRunsAfter,
      wickets: ball.inningsWicketsAfter,
      overs: formatOvers(ball.inningsLegalBallsAfter, ctx.ballsPerOver),
      legalBalls: ball.inningsLegalBallsAfter,
      runRate: calculateCurrentRunRate(
        ball.inningsRunsAfter,
        ball.inningsLegalBallsAfter,
        ctx.ballsPerOver,
      ),
    },
    commentary: ball.commentary,
    commentaryStatus: ball.commentaryStatus,
    commentarySource:
      ball.commentarySource === 'AI'
        ? 'ai'
        : ball.commentarySource === 'TEMPLATE'
          ? 'template'
          : null,
    commentaryVersion: ball.commentaryVersion,
    commentaryModel: ball.commentaryModel,
    commentaryGeneratedAt: ball.commentaryGeneratedAt
      ? ball.commentaryGeneratedAt.toISOString()
      : null,
    timestamp: ball.occurredAt.toISOString(),
  };
}
