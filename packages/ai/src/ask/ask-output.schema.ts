import {
  askIntentEnumSchema,
  askLanguageEnumSchema,
  askScopeEnumSchema,
  type AskStructuredIntent,
} from '@krikbuzz/shared';
import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORBIDDEN_FRAGMENT_RE =
  /(?:;\s*(?:select|drop|insert|update|delete|alter)|union\s+select|--|\/\*|\*\/|<\/?script|javascript:|\beval\s*\()/i;

function createSafeEntityField(maxLen: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(maxLen)
    .refine((val) => !UUID_PATTERN.test(val), 'Model must return entity names, not raw UUIDs')
    .refine((val) => !FORBIDDEN_FRAGMENT_RE.test(val), 'Disallowed fragment in extracted entity')
    .nullable();
}

export const structuredAskIntentSchema: z.ZodType<AskStructuredIntent> = z
  .object({
    intent: askIntentEnumSchema,
    scope: askScopeEnumSchema,
    player: createSafeEntityField(80),
    secondPlayer: createSafeEntityField(80),
    team: createSafeEntityField(80),
    innings: z.number().int().min(1).max(2).nullable(),
    over: z.number().int().min(1).max(50).nullable(),
    count: z.number().int().min(1).max(100).nullable(),
    wicketNumber: z.number().int().min(1).max(10).nullable(),
    comparisonValue: z.number().finite().min(0).max(2000).nullable(),
    language: askLanguageEnumSchema,
    followUp: z.boolean(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.intent === 'SPECIFIC_OVER' || val.intent === 'SCORE_AFTER_OVERS') &&
      val.over !== null &&
      (val.over < 1 || val.over > 50)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['over'],
        message: 'Over number out of bounds',
      });
    }
    if (val.intent === 'SPECIFIC_WICKET' && val.wicketNumber !== null && val.wicketNumber > 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['wicketNumber'],
        message: 'Wicket number cannot exceed 10',
      });
    }
  });
