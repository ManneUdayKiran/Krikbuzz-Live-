import type { AskIntent } from '@krikbuzz/shared';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  getBoundariesAnalyticsTool,
  getCurrentPartnershipTool,
  getExtrasOrDotAnalyticsTool,
  getFallOfWicketsTool,
  getWicketsInLastNBallsTool,
} from './analytics-tools.js';
import {
  getBattingLeaderTool,
  getPlayerBattingTool,
  verifyPlayerRunsTool,
} from './batting-tools.js';
import { getBowlingLeaderTool, getPlayerBowlingTool } from './bowling-tools.js';
import {
  compareBattersTool,
  compareBowlersTool,
  compareInningsAtOverTool,
  compareTeamScoresTool,
  playerHeadToHeadTool,
} from './comparison-tools.js';
import {
  getChaseMetricTool,
  getCurrentBattersTool,
  getCurrentBowlerTool,
  getCurrentRunRateTool,
  getCurrentScoreTool,
  getMatchResultTool,
  getOversCompletedTool,
  getProjectedScoreTool,
  getTeamOrPhaseInfoTool,
  verifyTeamScoreTool,
} from './match-tools.js';
import {
  getLastBallTool,
  getLastNBallsTool,
  getLastNOversTool,
  getLastOverTool,
  getOverExtremumTool,
  getScoreAfterOversTool,
  getSpecificOverTool,
} from './over-tools.js';
import type { AskToolContext } from './tool-helpers.js';

export type AllowlistedToolHandler = (ctx: AskToolContext) => VerifiedFactPayload;

export const ALLOWLISTED_TOOL_REGISTRY: Readonly<Record<AskIntent, AllowlistedToolHandler>> = {
  CURRENT_SCORE: getCurrentScoreTool,
  CURRENT_BATTERS: getCurrentBattersTool,
  CURRENT_BOWLER: getCurrentBowlerTool,
  CURRENT_RUN_RATE: getCurrentRunRateTool,
  OVERS_COMPLETED: getOversCompletedTool,
  BALLS_REMAINING: (ctx) => getChaseMetricTool(ctx, 'BALLS_REMAINING'),
  TARGET: (ctx) => getChaseMetricTool(ctx, 'TARGET'),
  RUNS_REQUIRED: (ctx) => getChaseMetricTool(ctx, 'RUNS_REQUIRED'),
  REQUIRED_RUN_RATE: (ctx) => getChaseMetricTool(ctx, 'REQUIRED_RUN_RATE'),
  BATTING_TEAM: (ctx) => getTeamOrPhaseInfoTool(ctx, 'BATTING_TEAM'),
  BOWLING_TEAM: (ctx) => getTeamOrPhaseInfoTool(ctx, 'BOWLING_TEAM'),
  CURRENT_INNINGS: (ctx) => getTeamOrPhaseInfoTool(ctx, 'CURRENT_INNINGS'),
  MATCH_STATUS: (ctx) => getTeamOrPhaseInfoTool(ctx, 'MATCH_STATUS'),
  CURRENT_PHASE: (ctx) => getTeamOrPhaseInfoTool(ctx, 'CURRENT_PHASE'),
  MATCH_RESULT: (ctx) => getMatchResultTool(ctx, false),
  PREVIOUS_MATCH_RESULT: (ctx) => getMatchResultTool(ctx, true),

  TOP_SCORER: (ctx) => getBattingLeaderTool(ctx, 'TOP_SCORER'),
  PLAYER_RUNS: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_RUNS'),
  PLAYER_BALLS_FACED: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_BALLS_FACED'),
  PLAYER_FOURS: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_FOURS'),
  PLAYER_SIXES: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_SIXES'),
  PLAYER_STRIKE_RATE: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_STRIKE_RATE'),
  PLAYER_BATTING_SUMMARY: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_BATTING_SUMMARY'),
  PLAYER_DISMISSAL_STATUS: (ctx) => getPlayerBattingTool(ctx, 'PLAYER_DISMISSAL_STATUS'),
  HIGHEST_STRIKE_RATE: (ctx) => getBattingLeaderTool(ctx, 'HIGHEST_STRIKE_RATE'),
  MOST_SIXES: (ctx) => getBattingLeaderTool(ctx, 'MOST_SIXES'),
  MOST_FOURS: (ctx) => getBattingLeaderTool(ctx, 'MOST_FOURS'),

  TOP_WICKET_TAKER: (ctx) => getBowlingLeaderTool(ctx, 'TOP_WICKET_TAKER'),
  PLAYER_WICKETS: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_WICKETS'),
  PLAYER_ECONOMY: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_ECONOMY'),
  PLAYER_OVERS_BOWLED: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_OVERS_BOWLED'),
  PLAYER_RUNS_CONCEDED: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_RUNS_CONCEDED'),
  PLAYER_DOT_BALLS: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_DOT_BALLS'),
  PLAYER_BOWLING_SUMMARY: (ctx) => getPlayerBowlingTool(ctx, 'PLAYER_BOWLING_SUMMARY'),
  BEST_ECONOMY: (ctx) => getBowlingLeaderTool(ctx, 'BEST_ECONOMY'),
  MOST_DOT_BALLS: (ctx) => getBowlingLeaderTool(ctx, 'MOST_DOT_BALLS'),
  MOST_RUNS_CONCEDED: (ctx) => getBowlingLeaderTool(ctx, 'MOST_RUNS_CONCEDED'),
  WICKET_DETAILS: (ctx) => getPlayerBowlingTool(ctx, 'WICKET_DETAILS'),

  LAST_BALL: getLastBallTool,
  LAST_OVER: getLastOverTool,
  SPECIFIC_OVER: getSpecificOverTool,
  LAST_N_BALLS: getLastNBallsTool,
  LAST_N_OVERS: getLastNOversTool,
  HIGHEST_SCORING_OVER: (ctx) => getOverExtremumTool(ctx, 'HIGHEST_SCORING_OVER'),
  LOWEST_SCORING_OVER: (ctx) => getOverExtremumTool(ctx, 'LOWEST_SCORING_OVER'),
  CURRENT_PARTNERSHIP: getCurrentPartnershipTool,
  TOTAL_BOUNDARIES: (ctx) => getBoundariesAnalyticsTool(ctx, 'TOTAL_BOUNDARIES'),
  TOTAL_FOURS: (ctx) => getBoundariesAnalyticsTool(ctx, 'TOTAL_FOURS'),
  TOTAL_SIXES: (ctx) => getBoundariesAnalyticsTool(ctx, 'TOTAL_SIXES'),
  TOTAL_DOT_BALLS: (ctx) => getExtrasOrDotAnalyticsTool(ctx, 'TOTAL_DOT_BALLS'),
  TOTAL_WIDES: (ctx) => getExtrasOrDotAnalyticsTool(ctx, 'TOTAL_WIDES'),
  TOTAL_NO_BALLS: (ctx) => getExtrasOrDotAnalyticsTool(ctx, 'TOTAL_NO_BALLS'),
  TOTAL_EXTRAS: (ctx) => getExtrasOrDotAnalyticsTool(ctx, 'TOTAL_EXTRAS'),
  EXTRAS_BREAKDOWN: (ctx) => getExtrasOrDotAnalyticsTool(ctx, 'EXTRAS_BREAKDOWN'),
  POWERPLAY_SCORE: (ctx) => getScoreAfterOversTool(ctx, true),
  SCORE_AFTER_OVERS: (ctx) => getScoreAfterOversTool(ctx, false),
  FALL_OF_WICKETS: (ctx) => getFallOfWicketsTool(ctx, null),
  SPECIFIC_WICKET: (ctx) => getFallOfWicketsTool(ctx, ctx.structuredIntent.wicketNumber ?? 1),
  RUNS_FROM_BOUNDARIES: (ctx) => getBoundariesAnalyticsTool(ctx, 'RUNS_FROM_BOUNDARIES'),
  BOUNDARY_RUN_PERCENTAGE: (ctx) => getBoundariesAnalyticsTool(ctx, 'BOUNDARY_RUN_PERCENTAGE'),
  WICKETS_LAST_N_BALLS: getWicketsInLastNBallsTool,

  COMPARE_BATTERS: compareBattersTool,
  COMPARE_BOWLERS: compareBowlersTool,
  COMPARE_TEAM_SCORES: compareTeamScoresTool,
  COMPARE_INNINGS_AT_OVER: compareInningsAtOverTool,
  PLAYER_HEAD_TO_HEAD: playerHeadToHeadTool,

  VERIFY_PLAYER_RUNS: (ctx) => verifyPlayerRunsTool(ctx, false),
  VERIFY_PLAYER_MILESTONE: (ctx) => verifyPlayerRunsTool(ctx, true),
  VERIFY_TEAM_SCORE: verifyTeamScoreTool,

  PROJECTED_SCORE_AT_CURRENT_RATE: getProjectedScoreTool,

  CLARIFICATION_REQUIRED: (ctx) => ({
    status: 'AMBIGUOUS',
    answerType: 'clarification',
    intent: 'CLARIFICATION_REQUIRED',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    statisticLabel: 'Clarification',
    language: ctx.structuredIntent.language,
    facts: {},
    allowedNumbers: [],
    allowedEntities: [],
    clarificationMessage:
      'Could you clarify which player, team, or innings statistic you would like to check?',
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  }),

  UNSUPPORTED: (ctx) => ({
    status: 'UNSUPPORTED',
    answerType: 'refusal',
    intent: 'UNSUPPORTED',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    statisticLabel: 'Unsupported request',
    language: ctx.structuredIntent.language,
    facts: {},
    allowedNumbers: [],
    allowedEntities: [],
    refusalCategory: 'UNAVAILABLE_DATA',
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  }),
};

export function executeAllowlistedTool(ctx: AskToolContext): VerifiedFactPayload {
  const handler = ALLOWLISTED_TOOL_REGISTRY[ctx.structuredIntent.intent];
  if (!handler) {
    return ALLOWLISTED_TOOL_REGISTRY.UNSUPPORTED(ctx);
  }
  return handler(ctx);
}
