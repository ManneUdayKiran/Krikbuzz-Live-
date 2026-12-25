import {
  MODERATION_CATEGORIES,
  type BlockedModerationCategory,
  type ModerationCategory,
} from '@krikbuzz/shared';
import { z } from 'zod';

export const moderationCategorySchema = z.enum(MODERATION_CATEGORIES);

/**
 * Validates structured moderation output strictly:
 * - allowed=true requires category === 'SAFE'
 * - allowed=false requires category !== 'SAFE'
 */
export const structuredModerationDecisionSchema = z
  .object({
    allowed: z.boolean(),
    category: moderationCategorySchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.allowed && data.category !== 'SAFE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Allowed decisions must use category SAFE',
      });
    }
    if (!data.allowed && data.category === 'SAFE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Blocked decisions cannot use category SAFE',
      });
    }
  });

export type ValidatedModerationDecision = z.infer<typeof structuredModerationDecisionSchema>;

export interface ModerationProviderInput {
  displayText: string;
  normalizedText: string;
}

export interface ModerationProvider {
  classify(input: ModerationProviderInput): Promise<ValidatedModerationDecision>;
}

export type ModerationServiceResult =
  | {
      allowed: true;
      category: 'SAFE';
      source: 'groq';
    }
  | {
      allowed: false;
      category: BlockedModerationCategory;
      source: 'local' | 'groq';
    };

export interface ModerationMetricsSnapshot {
  totalAttempts: number;
  approvedCount: number;
  localBlockedCount: number;
  llmBlockedCount: number;
  providerFailureCount: number;
  rateLimitedCount: number;
  persistedCount: number;
  broadcastDurationAvgMs: number;
  persistDurationAvgMs: number;
  duplicateBroadcastSuppressed: number;
}

export type { ModerationCategory, BlockedModerationCategory };
