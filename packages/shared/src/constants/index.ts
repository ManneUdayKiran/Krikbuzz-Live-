export const DEMO_MATCH_ID = 'demo' as const;
export const DEFAULT_SIMULATION_INTERVAL_MS = 2000 as const;
export const MAX_CHAT_MESSAGES = 5 as const;
export const CHAT_RATE_LIMIT_MAX = 5 as const;
export const CHAT_RATE_LIMIT_WINDOW_MS = 10000 as const;
export const CHAT_MAX_MESSAGE_LENGTH = 500 as const;
export const CHAT_HISTORY_DEFAULT_LIMIT = 50 as const;
export const CHAT_HISTORY_MAX_LIMIT = 100 as const;
export const CHAT_PRIVILEGED_FIELDS = [
  'userId',
  'username',
  'role',
  'moderationStatus',
  'moderationCategory',
  'allowed',
  'approvedAt',
  'deletedAt',
  'points',
  'chatSeq',
  'user',
] as const;
export const MODERATION_CATEGORIES = [
  'SAFE',
  'HARASSMENT',
  'HATE',
  'THREAT',
  'SEXUAL_ABUSE',
  'SPAM',
  'OTHER_ABUSE',
] as const;
export const DEFAULT_GROQ_MODERATION_MODEL = 'llama-3.1-8b-instant' as const;
export const DEFAULT_GROQ_COMMENTARY_MODEL = 'llama-3.1-8b-instant' as const;
export const DEFAULT_GROQ_QA_MODEL = 'llama-3.3-70b-versatile' as const;
export const DEFAULT_GROQ_SUMMARY_MODEL = 'llama-3.1-8b-instant' as const;
export const DEFAULT_SUMMARY_QUEUE_NAME = 'krikbuzz-innings-summary' as const;
export const SUMMARY_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FALLBACK',
  'FAILED',
] as const;
export const SUMMARY_SOURCES = ['ai', 'template'] as const;
export const DEFAULT_PUSH_QUEUE_NAME = 'krikbuzz-wicket-notifications' as const;
export const PUSH_DELIVERY_STATUSES = ['PENDING', 'SENT', 'FAILED', 'EXPIRED', 'SKIPPED'] as const;
export const VOICE_LANGUAGES = ['en-IN', 'en-US', 'hi-IN', 'te-IN'] as const;
export const DEFAULT_VOICE_LANGUAGE = 'en-IN' as const;
export const OFFLINE_DB_NAME = 'krikbuzz-live' as const;
export const OFFLINE_DB_VERSION = 1 as const;
export const OFFLINE_MAX_DELIVERIES_PER_MATCH = 200 as const;
export const DEFAULT_TRUSTED_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  'wns.windows.com',
] as const;
export const ASK_MAX_QUESTION_LENGTH = 500 as const;
export const ASK_PRIVILEGED_FIELDS = [
  'facts',
  'userId',
  'role',
  'isAdmin',
  'permissions',
  'sql',
  'query',
  'systemPrompt',
  'databaseName',
  'tableName',
  'playerStats',
  'matchScore',
  'previousAnswers',
  'answer',
  'evidence',
] as const;

export const ASK_INTENTS = [
  // Match information
  'CURRENT_SCORE',
  'CURRENT_BATTERS',
  'CURRENT_BOWLER',
  'CURRENT_RUN_RATE',
  'OVERS_COMPLETED',
  'BALLS_REMAINING',
  'TARGET',
  'RUNS_REQUIRED',
  'REQUIRED_RUN_RATE',
  'BATTING_TEAM',
  'BOWLING_TEAM',
  'CURRENT_INNINGS',
  'MATCH_STATUS',
  'CURRENT_PHASE',
  'MATCH_RESULT',
  'PREVIOUS_MATCH_RESULT',
  // Batting statistics
  'TOP_SCORER',
  'PLAYER_RUNS',
  'PLAYER_BALLS_FACED',
  'PLAYER_FOURS',
  'PLAYER_SIXES',
  'PLAYER_STRIKE_RATE',
  'PLAYER_BATTING_SUMMARY',
  'PLAYER_DISMISSAL_STATUS',
  'HIGHEST_STRIKE_RATE',
  'MOST_SIXES',
  'MOST_FOURS',
  // Bowling statistics
  'TOP_WICKET_TAKER',
  'PLAYER_WICKETS',
  'PLAYER_ECONOMY',
  'PLAYER_OVERS_BOWLED',
  'PLAYER_RUNS_CONCEDED',
  'PLAYER_DOT_BALLS',
  'PLAYER_BOWLING_SUMMARY',
  'BEST_ECONOMY',
  'MOST_DOT_BALLS',
  'MOST_RUNS_CONCEDED',
  'WICKET_DETAILS',
  // Match analytics
  'LAST_BALL',
  'LAST_OVER',
  'SPECIFIC_OVER',
  'LAST_N_BALLS',
  'LAST_N_OVERS',
  'HIGHEST_SCORING_OVER',
  'LOWEST_SCORING_OVER',
  'CURRENT_PARTNERSHIP',
  'TOTAL_BOUNDARIES',
  'TOTAL_FOURS',
  'TOTAL_SIXES',
  'TOTAL_DOT_BALLS',
  'TOTAL_WIDES',
  'TOTAL_NO_BALLS',
  'TOTAL_EXTRAS',
  'EXTRAS_BREAKDOWN',
  'POWERPLAY_SCORE',
  'SCORE_AFTER_OVERS',
  'FALL_OF_WICKETS',
  'SPECIFIC_WICKET',
  'RUNS_FROM_BOUNDARIES',
  'BOUNDARY_RUN_PERCENTAGE',
  'WICKETS_LAST_N_BALLS',
  // Comparisons
  'COMPARE_BATTERS',
  'COMPARE_BOWLERS',
  'COMPARE_TEAM_SCORES',
  'COMPARE_INNINGS_AT_OVER',
  'PLAYER_HEAD_TO_HEAD',
  // Verification
  'VERIFY_PLAYER_RUNS',
  'VERIFY_PLAYER_MILESTONE',
  'VERIFY_TEAM_SCORE',
  // Derived mathematical projections
  'PROJECTED_SCORE_AT_CURRENT_RATE',
  // Special
  'CLARIFICATION_REQUIRED',
  'UNSUPPORTED',
] as const;

export const ASK_SCOPES = [
  'CURRENT_INNINGS',
  'FIRST_INNINGS',
  'SECOND_INNINGS',
  'CURRENT_MATCH',
  'PREVIOUS_MATCH',
  'SPECIFIC_INNINGS',
  'SPECIFIC_OVER',
] as const;

export const ASK_LANGUAGES = ['en', 'hi', 'hinglish', 'te', 'tenglish', 'other'] as const;
export const COMMENTARY_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FALLBACK',
  'FAILED',
] as const;
export const COMMENTARY_SOURCES = ['ai', 'template'] as const;
export const COMMENTARY_MAX_CHARACTERS_DEFAULT = 200 as const;
export const COMMENTARY_RECOVERY_BATCH_MAX = 200 as const;
export const DEFAULT_COMMENTARY_QUEUE_NAME = 'krikbuzz-commentary' as const;
export const CORRECT_PREDICTION_POINTS = 10 as const;
export const ADJACENT_PREDICTION_POINTS = 3 as const;
export const LEGAL_BALLS_PER_OVER = 6 as const;
export const DEFAULT_OVERS_PER_INNINGS = 20 as const;

export const AUTH_NAME_MIN_LENGTH = 2 as const;
export const AUTH_NAME_MAX_LENGTH = 80 as const;
export const AUTH_EMAIL_MAX_LENGTH = 254 as const;
export const AUTH_PASSWORD_MIN_LENGTH_PROD = 15 as const;
export const AUTH_PASSWORD_MIN_LENGTH_DEMO = 8 as const;
export const AUTH_PASSWORD_MAX_LENGTH = 128 as const;

export const AUTH_PRIVILEGED_FIELDS = [
  'role',
  'isAdmin',
  'isActive',
  'passwordHash',
  'permissions',
] as const;

export const USER_ROLES = ['fan', 'admin'] as const;
export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export const PREDICTION_STATUSES = ['submitted', 'locked', 'scored', 'void'] as const;
export const MATCH_STATUSES = ['scheduled', 'live', 'completed'] as const;
export const WEBSOCKET_EVENT_TYPES = [
  'ball',
  'commentary',
  'chat',
  'chat_hidden',
  'leaderboard',
  'prediction_result',
  'innings_end',
  'match_start',
  'match_end',
  'summary',
  'presence',
] as const;

export const DEFAULT_WS_PATH = '/ws' as const;
export const DEFAULT_REDIS_CHANNEL_PREFIX = 'krikbuzz' as const;
export const DEFAULT_WS_HEARTBEAT_INTERVAL_MS = 25_000 as const;
export const DEFAULT_WS_MAX_BUFFERED_BYTES = 1_048_576 as const;
export const DEFAULT_WS_REPLAY_BATCH_SIZE = 100 as const;
export const DEFAULT_WS_MAX_PENDING_EVENTS = 500 as const;
export const DEFAULT_WS_RECONCILIATION_INTERVAL_MS = 300 as const;
export const DEFAULT_WS_RECONNECT_INITIAL_MS = 500 as const;
export const DEFAULT_WS_RECONNECT_MAX_MS = 15_000 as const;

export const WS_CLOSE_CODES = {
  NORMAL: 1000,
  GOING_AWAY: 1001,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
  INTERNAL_ERROR: 1011,
  TRY_AGAIN_LATER: 1013,
} as const;

export function getMatchEventsChannel(
  matchId: string,
  prefix: string = DEFAULT_REDIS_CHANNEL_PREFIX,
): string {
  const cleanPrefix = prefix.trim() || DEFAULT_REDIS_CHANNEL_PREFIX;
  return `${cleanPrefix}:match:${matchId}:events`;
}
