import {
  ADJACENT_PREDICTION_POINTS,
  CORRECT_PREDICTION_POINTS,
  PREDICTION_BUCKETS,
  type PredictionBucket,
} from '@krikbuzz/shared';
import { getPredictionBucket } from '../utils/overs.js';

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export type PredictionAwardedPoints = 0 | 3 | 10;

export function calculatePredictionPoints(
  predictedBucket: PredictionBucket,
  actualBucket: PredictionBucket,
): PredictionAwardedPoints {
  if (!(predictedBucket in BUCKET_INDEX)) {
    throw new Error(`Invalid predicted bucket: ${String(predictedBucket)}`);
  }
  if (!(actualBucket in BUCKET_INDEX)) {
    throw new Error(`Invalid actual bucket: ${String(actualBucket)}`);
  }

  const distance = Math.abs(BUCKET_INDEX[predictedBucket] - BUCKET_INDEX[actualBucket]);
  if (distance === 0) {
    return CORRECT_PREDICTION_POINTS;
  }
  if (distance === 1) {
    return ADJACENT_PREDICTION_POINTS;
  }
  return 0;
}

export function classifyAndScorePrediction(
  predictedBucket: PredictionBucket,
  overTotalRuns: number,
): { actualBucket: PredictionBucket; points: PredictionAwardedPoints } {
  const actualBucket = getPredictionBucket(overTotalRuns);
  return {
    actualBucket,
    points: calculatePredictionPoints(predictedBucket, actualBucket),
  };
}

export { PREDICTION_BUCKETS, getPredictionBucket };
