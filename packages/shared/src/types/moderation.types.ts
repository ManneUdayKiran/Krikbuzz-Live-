import type { MODERATION_CATEGORIES } from '../constants/index.js';

export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number];

export type BlockedModerationCategory = Exclude<ModerationCategory, 'SAFE'>;

export interface StructuredModerationDecision {
  allowed: boolean;
  category: ModerationCategory;
}

export type LocalModerationResult =
  | {
      decision: 'BLOCK';
      category: BlockedModerationCategory;
      reason: string;
    }
  | {
      decision: 'REVIEW';
      normalizedText: string;
      obfuscationDetected: boolean;
    };
