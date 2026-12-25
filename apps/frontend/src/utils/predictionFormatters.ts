import type { PredictionBucket, PredictionStatus } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../theme/tokens';

export interface BucketPresentation {
  bucket: PredictionBucket;
  label: string;
  hint: string;
  accentColor: string;
}

export const BUCKET_OPTIONS: readonly BucketPresentation[] = [
  {
    bucket: '0-5',
    label: '0–5',
    hint: 'Tight over',
    accentColor: DESIGN_TOKENS.colors.primaryMain,
  },
  {
    bucket: '6-10',
    label: '6–10',
    hint: 'Steady scoring',
    accentColor: DESIGN_TOKENS.colors.secondaryMain,
  },
  {
    bucket: '11+',
    label: '11+',
    hint: 'Big over',
    accentColor: DESIGN_TOKENS.colors.boundarySix,
  },
] as const;

export function formatPredictionBucketLabel(bucket: PredictionBucket): string {
  switch (bucket) {
    case '0-5':
      return '0–5 runs';
    case '6-10':
      return '6–10 runs';
    case '11+':
      return '11+ runs';
  }
}

export function formatPredictionStatusLabel(status: PredictionStatus): string {
  switch (status) {
    case 'submitted':
      return 'Submitted';
    case 'locked':
      return 'Locked';
    case 'scored':
      return 'Scored';
    case 'void':
      return 'Voided';
  }
}

export function formatVoidReason(reason: string | null | undefined): string {
  switch (reason) {
    case 'OVER_ABANDONED':
      return 'The innings ended before this over was completed.';
    case 'OVER_NEVER_STARTED':
      return 'The innings finished before this over began.';
    case 'INNINGS_ENDED_EARLY':
    default:
      return 'The innings ended before this over was completed.';
  }
}
