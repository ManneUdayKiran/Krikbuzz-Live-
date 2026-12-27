import { describe, expect, it } from 'vitest';
import {
  ADJACENT_PREDICTION_POINTS,
  CHAT_RATE_LIMIT_WINDOW_MS,
  CORRECT_PREDICTION_POINTS,
  DEFAULT_OVERS_PER_INNINGS,
  DEFAULT_SIMULATION_INTERVAL_MS,
  DEMO_MATCH_ID,
  LEGAL_BALLS_PER_OVER,
  MATCH_STATUSES,
  MAX_CHAT_MESSAGES,
  PREDICTION_BUCKETS,
  USER_ROLES,
  WEBSOCKET_EVENT_TYPES,
  predictionBucketSchema,
} from './index.js';

describe('@krikbuzz/shared constants and schemas', () => {
  it('defines the exact prediction buckets', () => {
    expect(PREDICTION_BUCKETS).toEqual(['0-5', '6-10', '11+']);
    expect(predictionBucketSchema.safeParse('0-5').success).toBe(true);
    expect(predictionBucketSchema.safeParse('6-10').success).toBe(true);
    expect(predictionBucketSchema.safeParse('11+').success).toBe(true);
    expect(predictionBucketSchema.safeParse('12+').success).toBe(false);
  });

  it('defines the exact shared cricket and scoring constants', () => {
    expect(DEMO_MATCH_ID).toBe('demo');
    expect(DEFAULT_SIMULATION_INTERVAL_MS).toBe(2000);
    expect(MAX_CHAT_MESSAGES).toBe(5);
    expect(CHAT_RATE_LIMIT_WINDOW_MS).toBe(10000);
    expect(CORRECT_PREDICTION_POINTS).toBe(10);
    expect(ADJACENT_PREDICTION_POINTS).toBe(3);
    expect(LEGAL_BALLS_PER_OVER).toBe(6);
    expect(DEFAULT_OVERS_PER_INNINGS).toBe(20);
    expect(USER_ROLES).toEqual(['fan', 'admin']);
    expect(MATCH_STATUSES).toEqual(['scheduled', 'live', 'completed']);
    expect(WEBSOCKET_EVENT_TYPES).toEqual([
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
    ]);
  });
});
