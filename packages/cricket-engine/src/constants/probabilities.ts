import type { EngineWicketType, MatchPhase } from '../types/delivery.types.js';

export type DeliveryOutcomeCategory =
  | 'DOT'
  | 'SINGLE'
  | 'DOUBLE'
  | 'TRIPLE'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'WIDE'
  | 'NO_BALL'
  | 'BYE_OR_LEG_BYE';

export type PhaseProbabilityWeights = Record<DeliveryOutcomeCategory, number>;

export const PHASE_PROBABILITY_WEIGHTS: Record<MatchPhase, PhaseProbabilityWeights> = {
  POWERPLAY: {
    DOT: 29,
    SINGLE: 28,
    DOUBLE: 10,
    TRIPLE: 2,
    FOUR: 16,
    SIX: 7,
    WICKET: 4,
    WIDE: 2,
    NO_BALL: 1,
    BYE_OR_LEG_BYE: 1,
  },
  MIDDLE: {
    DOT: 28,
    SINGLE: 36,
    DOUBLE: 13,
    TRIPLE: 2,
    FOUR: 10,
    SIX: 4,
    WICKET: 3,
    WIDE: 2,
    NO_BALL: 1,
    BYE_OR_LEG_BYE: 1,
  },
  DEATH: {
    DOT: 18,
    SINGLE: 24,
    DOUBLE: 10,
    TRIPLE: 2,
    FOUR: 18,
    SIX: 16,
    WICKET: 7,
    WIDE: 2,
    NO_BALL: 2,
    BYE_OR_LEG_BYE: 1,
  },
};

export const WICKET_TYPE_WEIGHTS: Record<EngineWicketType, number> = {
  CAUGHT: 48,
  BOWLED: 24,
  LBW: 15,
  RUN_OUT: 8,
  STUMPED: 4,
  HIT_WICKET: 1,
};
