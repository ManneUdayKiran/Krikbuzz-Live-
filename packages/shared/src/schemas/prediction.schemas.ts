import { z } from 'zod';
import { PREDICTION_BUCKETS, PREDICTION_STATUSES } from '../constants/index.js';

export const predictionStatusSchema = z.enum(PREDICTION_STATUSES);

export const submitPredictionSchema = z
  .object({
    innings: z
      .number({
        required_error: 'Innings number is required',
        invalid_type_error: 'Innings must be an integer',
      })
      .int('Innings must be an integer')
      .min(1, 'Innings must be at least 1')
      .max(2, 'Innings cannot exceed 2'),
    over: z
      .number({
        required_error: 'Over number is required',
        invalid_type_error: 'Over must be an integer',
      })
      .int('Over must be an integer')
      .min(1, 'Over must be at least 1')
      .max(50, 'Over exceeds supported limit'),
    bucket: z.enum(PREDICTION_BUCKETS, {
      errorMap: () => ({ message: 'Bucket must be one of "0-5", "6-10", or "11+"' }),
    }),
  })
  .strict();

export const predictionHistoryQuerySchema = z.object({
  cycle: z.coerce.number().int().min(1).optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
  status: predictionStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().uuid().optional(),
});

export const leaderboardQuerySchema = z.object({
  cycle: z.coerce.number().int().min(1).optional(),
  scope: z.enum(['current', 'all']).default('current'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
