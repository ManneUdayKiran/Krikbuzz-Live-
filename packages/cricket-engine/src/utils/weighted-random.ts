export type RngFn = () => number;

/**
 * Deterministic Mulberry32 PRNG for reproducible tests and accelerated simulation runs.
 */
export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function validateWeights<T extends string>(weights: Record<T, number>): number {
  let sum = 0;
  for (const key of Object.keys(weights) as T[]) {
    const value = weights[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`Invalid probability weight for "${key}": ${String(value)}`);
    }
    sum += value;
  }
  if (sum <= 0) {
    throw new Error('Sum of probability weights must be greater than zero');
  }
  return sum;
}

export function sampleWeighted<T extends string>(
  weights: Record<T, number>,
  rng: RngFn = Math.random,
): T {
  const keys = Object.keys(weights) as T[];
  const totalWeight = validateWeights(weights);
  const rawRoll = rng();
  const clampedRoll = Number.isFinite(rawRoll) ? Math.min(Math.max(rawRoll, 0), 0.999999999999) : 0;
  const threshold = clampedRoll * totalWeight;

  let cumulative = 0;
  for (const key of keys) {
    cumulative += weights[key];
    if (threshold < cumulative) {
      return key;
    }
  }

  return keys[keys.length - 1]!;
}
