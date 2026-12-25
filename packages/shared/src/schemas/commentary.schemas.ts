import { z } from 'zod';
import { COMMENTARY_RECOVERY_BATCH_MAX } from '../constants/index.js';

const positiveSeqSchema = z.preprocess((val) => {
  if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
    return Number(val.trim());
  }
  return val;
}, z.number().int().min(1).max(Number.MAX_SAFE_INTEGER));

export const commentaryRangeQuerySchema = z
  .object({
    fromSeq: positiveSeqSchema,
    toSeq: positiveSeqSchema,
  })
  .superRefine((data, ctx) => {
    if (data.toSeq < data.fromSeq) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'toSeq must be greater than or equal to fromSeq',
      });
      return;
    }
    if (data.toSeq - data.fromSeq + 1 > COMMENTARY_RECOVERY_BATCH_MAX) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Requested range cannot exceed ${COMMENTARY_RECOVERY_BATCH_MAX} deliveries`,
      });
    }
  });

export type CommentaryRangeQueryInput = z.infer<typeof commentaryRangeQuerySchema>;
