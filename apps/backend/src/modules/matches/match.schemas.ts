import { z } from 'zod';
import { parseReplayCursor } from '@krikbuzz/database';

export const matchIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const ballsReplayQuerySchema = z.object({
  since: z
    .unknown()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined || raw === '') {
        return 0n;
      }
      if (Array.isArray(raw)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'since must be a single non-negative integer',
        });
        return z.NEVER;
      }
      try {
        return parseReplayCursor(raw);
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err instanceof Error ? err.message : 'Invalid since cursor',
        });
        return z.NEVER;
      }
    }),
});

export const commentaryFilterValues = [
  'all',
  'boundaries',
  'wickets',
  'fours',
  'sixes',
  'extras',
] as const;

export type CommentaryFilter = (typeof commentaryFilterValues)[number];

export const matchHistoryQuerySchema = z.object({
  before: z
    .unknown()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined || raw === '') {
        return undefined;
      }
      if (Array.isArray(raw)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'before must be a single positive integer',
        });
        return z.NEVER;
      }
      try {
        const parsed = parseReplayCursor(raw);
        if (parsed <= 0n) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'before cursor must be greater than 0',
          });
          return z.NEVER;
        }
        return parsed;
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err instanceof Error ? err.message : 'Invalid before cursor',
        });
        return z.NEVER;
      }
    }),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  filter: z.enum(commentaryFilterValues).default('all'),
  cycle: z.coerce.number().int().min(1).optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
});

export const optionalCycleInningsQuerySchema = z.object({
  cycle: z.coerce.number().int().min(1).optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
});
